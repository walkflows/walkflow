-- WALKFLOW CRM, step 11B: phases on the project page.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0022.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
--
-- What it does:
--   * The checklist splits in two. Steps done once per job stay on the project (discovery, access and files,
--     handover, ask for a review, care plan, referral). Steps repeated for each phase move into the phase
--     (proposal, accepted, contract, deposit, build, review, changes, final approval, final payment).
--     Existing ticks, notes and dates are kept: the phase steps of every project move into its Phase 1.
--   * Each phase gets its own status, worked out from its own steps (until you mark it delivered or cancelled).
--   * Price and deadline now live on the phases. The project's price is the total of its phases and its deadline
--     is the latest phase deadline (both worked out automatically). All phases of a project use one currency.
--   * Proposals, contracts, invoices and payments tick the steps of THEIR phase, and an invoice is matched to the
--     planned deposit or final payment of its own phase.
--   * New owner-only functions to add, change, deliver, cancel, reopen and remove a phase, plan its deposit and
--     final payment from its own deposit %, add a document or payment to a phase, move a record to another phase,
--     and read the phases with value, paid and due.
-- No row is deleted. No invoice number, amount, date or payment changes.

begin;

do $$
begin
  if to_regclass('public.crm_project_phases') is null then
    raise exception 'Stop: run 0022 first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The step-0022 helper that copied a one-phase project's price into Phase 1 is replaced by the reverse:
-- the project now takes its price and deadline from its phases.
-- ---------------------------------------------------------------------------
drop trigger if exists crm_sync_single_phase on public.crm_projects;
drop function if exists public.crm_project_sync_single_phase();

-- The steps repeated in every phase. Everything else on the checklist is once per job.
create or replace function public.crm_phase_step_keys()
returns text[] language sql immutable set search_path = '' as $$
  select array['proposal_sent', 'accepted', 'contract', 'deposit', 'build', 'review', 'changes', 'final_approval', 'final_payment']
$$;

-- ---------------------------------------------------------------------------
-- Checklist steps: optional phase link
-- ---------------------------------------------------------------------------
alter table public.crm_project_steps add column if not exists phase_id uuid;
do $$
declare
  c text;
begin
  if not exists (select 1 from pg_constraint where conname = 'crm_project_steps_phase_fk') then
    alter table public.crm_project_steps add constraint crm_project_steps_phase_fk
      foreign key (phase_id, project_id) references public.crm_project_phases (id, project_id);
  end if;
  -- One step per key per project becomes: one per key per project (once-per-job steps) or per phase.
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.crm_project_steps'::regclass and con.contype = 'u'
      and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
           where a.attrelid = con.conrelid and a.attnum = any (con.conkey)) = array['project_id', 'step_key']
  loop
    execute format('alter table public.crm_project_steps drop constraint %I', c);
  end loop;
end $$;
create unique index if not exists crm_project_steps_job_key on public.crm_project_steps (project_id, step_key) where phase_id is null;
create unique index if not exists crm_project_steps_phase_key on public.crm_project_steps (phase_id, step_key) where phase_id is not null;
create index if not exists crm_project_steps_phase_idx on public.crm_project_steps (phase_id);

-- Existing phase steps move into Phase 1 (ticks, notes and dates unchanged).
update public.crm_project_steps s set phase_id = ph.id
from public.crm_project_phases ph
where ph.project_id = s.project_id and ph.number = 1 and s.phase_id is null and s.step_key = any (public.crm_phase_step_keys());

-- A phase step added without a phase (for example by "New project") goes to the project's current phase.
create or replace function public.crm_fill_step_phase()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.phase_id is null and new.step_key = any (public.crm_phase_step_keys()) then
    new.phase_id := public.crm_current_phase(new.project_id);
  end if;
  return new;
end $$;
drop trigger if exists crm_fill_step_phase on public.crm_project_steps;
create trigger crm_fill_step_phase before insert on public.crm_project_steps
  for each row execute function public.crm_fill_step_phase();

-- ---------------------------------------------------------------------------
-- Records follow their document: a payment made for an invoice, or a new version of a document,
-- belongs to the same phase as that document (replaces the 0022 version).
-- ---------------------------------------------------------------------------
create or replace function public.crm_fill_phase()
returns trigger language plpgsql set search_path = '' as $$
declare
  r jsonb := to_jsonb(new);  -- read by name, because the four tables have different columns
begin
  if new.project_id is null then
    new.phase_id := null;
  elsif new.phase_id is null and (tg_op = 'INSERT' or old.project_id is distinct from new.project_id) then
    if tg_table_name = 'crm_payments' and r ->> 'document_id' is not null then
      select d.phase_id into new.phase_id from public.crm_documents d
      where d.id = (r ->> 'document_id')::uuid and d.project_id = new.project_id;
    elsif tg_table_name = 'crm_documents' then
      select d.phase_id into new.phase_id from public.crm_documents d
      where d.kind = r ->> 'kind' and d.number = r ->> 'number' and d.project_id = new.project_id and d.phase_id is not null
      order by d.version desc limit 1;
    end if;
    new.phase_id := coalesce(new.phase_id, public.crm_current_phase(new.project_id));
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Phase status and project totals
-- ---------------------------------------------------------------------------
-- A phase's status read from its own steps. Delivered and cancelled are set by you and kept.
create or replace function public.crm_phase_refresh(p_phase uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v_status text;
  v_approved date;
begin
  select case
    when bool_or(s.step_key in ('final_approval', 'final_payment') and s.done_at is not null) then 'review'
    -- a deposit counts as "building" only when there is one (0% ticks the step with a note, nothing was paid)
    when bool_or(s.step_key in ('build', 'review', 'changes') and s.done_at is not null)
      or bool_or(s.step_key = 'deposit' and s.done_at is not null
                 and (select ph.deposit_percent from public.crm_project_phases ph where ph.id = p_phase) > 0) then 'building'
    when bool_or(s.step_key in ('accepted', 'contract') and s.done_at is not null) then 'approved'
    when bool_or(s.step_key = 'proposal_sent' and s.done_at is not null) then 'proposal'
    else 'planned' end,
    min((s.done_at at time zone 'Africa/Lagos')::date) filter (where s.step_key = 'accepted')
  into v_status, v_approved
  from public.crm_project_steps s where s.phase_id = p_phase;
  update public.crm_project_phases set
    status = case when status in ('delivered', 'cancelled') then status else coalesce(v_status, 'planned') end,
    approved_on = coalesce(approved_on, v_approved)
  where id = p_phase
    and (status not in ('delivered', 'cancelled') and status is distinct from coalesce(v_status, 'planned')
         or (approved_on is null and v_approved is not null));
end $$;

create or replace function public.crm_step_after()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.phase_id is not null then perform public.crm_phase_refresh(new.phase_id); end if;
  return null;
end $$;
drop trigger if exists crm_step_phase_status on public.crm_project_steps;
create trigger crm_step_phase_status after insert or update of done_at on public.crm_project_steps
  for each row execute function public.crm_step_after();

-- The project's price = total of its phases that are not cancelled; its deadline = their latest deadline.
create or replace function public.crm_project_rollup(p_project uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v_price numeric;
  v_cur   text;
  v_due   date;
begin
  select sum(ph.price_amount) filter (where ph.status <> 'cancelled'),
         (array_agg(ph.currency order by ph.number) filter (where ph.currency is not null))[1],
         max(ph.due_on) filter (where ph.status <> 'cancelled')
  into v_price, v_cur, v_due
  from public.crm_project_phases ph where ph.project_id = p_project;
  update public.crm_projects set
    price_amount = v_price,
    currency     = case when v_price is null then coalesce(v_cur, currency) else v_cur end,
    due_on       = v_due
  where id = p_project
    and (price_amount is distinct from v_price or due_on is distinct from v_due
         or currency is distinct from (case when v_price is null then coalesce(v_cur, currency) else v_cur end));
end $$;

create or replace function public.crm_phase_after()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform public.crm_project_rollup(case when tg_op = 'DELETE' then old.project_id else new.project_id end);
  return null;
end $$;
drop trigger if exists crm_phase_rollup on public.crm_project_phases;
create trigger crm_phase_rollup after insert or update or delete on public.crm_project_phases
  for each row execute function public.crm_phase_after();

-- ---------------------------------------------------------------------------
-- Money ticks the steps of its own phase
-- ---------------------------------------------------------------------------
create or replace function public.crm_phase_tick(p_phase uuid, p_step text)
returns void language sql set search_path = '' as $$
  update public.crm_project_steps set done_at = now()
  where phase_id = p_phase and step_key = p_step and done_at is null and meeting_mode is distinct from 'chat'
$$;

-- The 0016 helper now ticks only once-per-job steps; the triggers below tick phase steps.
create or replace function public.crm_money_tick(p_project uuid, p_step text)
returns void language sql set search_path = '' as $$
  update public.crm_project_steps set done_at = now()
  where project_id = p_project and phase_id is null and step_key = p_step and done_at is null and meeting_mode is distinct from 'chat'
$$;

create or replace function public.crm_payment_phase_tick()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.paid_on is not null and new.phase_id is not null then
    if new.kind = 'deposit' then
      perform public.crm_phase_tick(new.phase_id, 'deposit');
      -- 100% upfront: the deposit is the whole price, so the final payment is covered too.
      if (select ph.deposit_percent from public.crm_project_phases ph where ph.id = new.phase_id) = 100 then
        perform public.crm_phase_tick(new.phase_id, 'final_payment');
      end if;
    elsif new.kind = 'final' then
      perform public.crm_phase_tick(new.phase_id, 'final_payment');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists crm_payment_phase_tick on public.crm_payments;
create trigger crm_payment_phase_tick after insert or update of paid_on, kind, phase_id on public.crm_payments
  for each row execute function public.crm_payment_phase_tick();

create or replace function public.crm_document_phase_tick()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.phase_id is not null and new.status is distinct from old.status then
    if new.kind = 'proposal' and new.status in ('sent', 'accepted') then
      perform public.crm_phase_tick(new.phase_id, 'proposal_sent');
    end if;
    if new.kind = 'proposal' and new.status = 'accepted' then
      perform public.crm_phase_tick(new.phase_id, 'accepted');
    end if;
    if new.kind = 'contract' and new.status = 'signed' then
      perform public.crm_phase_tick(new.phase_id, 'contract');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists crm_document_phase_tick on public.crm_documents;
create trigger crm_document_phase_tick after update of status on public.crm_documents
  for each row execute function public.crm_document_phase_tick();

-- Status of every existing Phase 1, now from its own steps (delivered/cancelled kept).
select public.crm_phase_refresh(ph.id) from public.crm_project_phases ph;

-- ---------------------------------------------------------------------------
-- Owner functions
-- ---------------------------------------------------------------------------
-- The one currency of a project's phases (null when none is set yet).
create or replace function public.crm_phase_currency(p_project uuid, p_except uuid)
returns text language sql stable set search_path = '' as $$
  select ph.currency from public.crm_project_phases ph
  where ph.project_id = p_project and ph.currency is not null and ph.id is distinct from p_except
  order by ph.number limit 1
$$;

-- Checks shared by add and save. p: name, scope, price_amount, currency, deposit_percent, starts_on, due_on
create or replace function public.crm_phase_check(p_project uuid, p_except uuid, p jsonb)
returns void language plpgsql stable set search_path = '' as $$
declare
  v_cur   text := nullif(p ->> 'currency', '');
  v_other text := public.crm_phase_currency(p_project, p_except);
begin
  if char_length(btrim(coalesce(p ->> 'name', ''))) = 0 then raise exception 'Give the phase a name.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'price_amount', '') is not null and v_cur is null then
    raise exception 'Choose a currency for the price.' using errcode = 'P0001';
  end if;
  if v_cur is not null and v_other is not null and v_cur <> v_other then
    raise exception 'All phases of a project use the same currency (%).', v_other using errcode = 'P0001';
  end if;
  if nullif(p ->> 'starts_on', '') is not null and nullif(p ->> 'due_on', '') is not null and (p ->> 'due_on')::date < (p ->> 'starts_on')::date then
    raise exception 'The deadline is before the start date.' using errcode = 'P0001';
  end if;
end $$;

-- "No deposit" (0%): the deposit step is ticked with a note, so the checklist does not wait for money that is not coming.
create or replace function public.crm_phase_no_deposit(p_phase uuid)
returns void language sql set search_path = '' as $$
  update public.crm_project_steps set done_at = now(), note = coalesce(note, 'No deposit for this phase (0%).')
  where phase_id = p_phase and step_key = 'deposit' and done_at is null
    and (select ph.deposit_percent from public.crm_project_phases ph where ph.id = p_phase) = 0
$$;

-- Adds the next phase with its own copy of the phase steps. Returns {"id": ...}.
create or replace function public.crm_phase_add(p_project uuid, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  q        public.crm_projects;
  v_number integer;
  v_id     uuid;
  v_name   text;
begin
  perform public.crm_require_owner();
  select * into q from public.crm_projects where id = p_project for update;
  if not found then return null; end if;
  select coalesce(max(number), 0) + 1 into v_number from public.crm_project_phases where project_id = p_project;
  v_name := coalesce(nullif(btrim(coalesce(p ->> 'name', '')), ''), 'Phase ' || v_number);
  perform public.crm_phase_check(p_project, null, p || jsonb_build_object('name', v_name));
  insert into public.crm_project_phases (project_id, number, name, scope, price_amount, currency, deposit_percent, starts_on, due_on)
  values (p_project, v_number, v_name, nullif(btrim(coalesce(p ->> 'scope', '')), ''), nullif(p ->> 'price_amount', '')::numeric,
          coalesce(nullif(p ->> 'currency', ''), public.crm_phase_currency(p_project, null)),
          coalesce(nullif(p ->> 'deposit_percent', '')::integer, least(greatest(public.crm_money_number_setting('deposit_percent', 50), 0), 100)),
          nullif(p ->> 'starts_on', '')::date, nullif(p ->> 'due_on', '')::date)
  returning id into v_id;
  insert into public.crm_project_steps (project_id, phase_id, step_key, position, title, meeting_mode)
  select p_project, v_id, s.key, s.pos, s.title, s.mode
  from (values
    ('proposal_sent', 3, 'Proposal sent', null), ('accepted', 4, 'Client accepts', null), ('contract', 5, 'Contract sent and signed', null),
    ('deposit', 6, 'Deposit paid', null), ('build', 8, 'Build', null), ('review', 9, 'Review', 'call'), ('changes', 10, 'Changes', null),
    ('final_approval', 11, 'Final approval', null), ('final_payment', 12, 'Final payment', null)
  ) as s(key, pos, title, mode);
  perform public.crm_phase_no_deposit(v_id);
  if q.status in ('completed', 'cancelled') then
    update public.crm_projects set status = 'active' where id = p_project;
  end if;
  insert into public.crm_activities (client_id, project_id, kind, summary) values (q.client_id, p_project, 'system', v_name || ' added.');
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.crm_phase_save(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  ph public.crm_project_phases;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_id for update;
  if not found then return false; end if;
  perform public.crm_phase_check(ph.project_id, ph.id, p);
  update public.crm_project_phases set
    name            = btrim(p ->> 'name'),
    scope           = nullif(btrim(coalesce(p ->> 'scope', '')), ''),
    price_amount    = nullif(p ->> 'price_amount', '')::numeric,
    currency        = nullif(p ->> 'currency', ''),
    deposit_percent = coalesce(nullif(p ->> 'deposit_percent', '')::integer, deposit_percent),
    starts_on       = nullif(p ->> 'starts_on', '')::date,
    due_on          = nullif(p ->> 'due_on', '')::date
  where id = p_id;
  perform public.crm_phase_no_deposit(p_id);
  return true;
end $$;

-- p_action: 'delivered', 'cancelled' or 'reopen' (back to the status its steps show).
create or replace function public.crm_phase_set(p_id uuid, p_action text)
returns boolean language plpgsql set search_path = '' as $$
declare
  ph public.crm_project_phases;
  v_client uuid;
begin
  perform public.crm_require_owner();
  if p_action not in ('delivered', 'cancelled', 'reopen') then raise exception 'Choose delivered, cancelled or reopen.' using errcode = 'P0001'; end if;
  select * into ph from public.crm_project_phases where id = p_id for update;
  if not found then return false; end if;
  select client_id into v_client from public.crm_projects where id = ph.project_id;
  if p_action = 'reopen' then
    update public.crm_project_phases set status = 'planned', delivered_on = null where id = p_id;
    perform public.crm_phase_refresh(p_id);
  else
    update public.crm_project_phases set status = p_action,
      delivered_on = case when p_action = 'delivered' then coalesce(delivered_on, public.crm_today()) end
    where id = p_id;
  end if;
  insert into public.crm_activities (client_id, project_id, kind, summary)
  values (v_client, ph.project_id, 'system', ph.name || case p_action when 'delivered' then ' delivered.' when 'cancelled' then ' cancelled.' else ' reopened.' end);
  return true;
end $$;

-- Only the newest phase can be removed, never the only one, and only while nothing is recorded in it.
create or replace function public.crm_phase_delete(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  ph public.crm_project_phases;
  v_client uuid;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_id for update;
  if not found then return false; end if;
  if ph.number = 1 or exists (select 1 from public.crm_project_phases x where x.project_id = ph.project_id and x.number > ph.number) then
    raise exception 'Only the newest phase can be removed, and never Phase 1.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.crm_documents d where d.phase_id = p_id) or exists (select 1 from public.crm_payments x where x.phase_id = p_id)
     or exists (select 1 from public.crm_tasks t where t.phase_id = p_id) or exists (select 1 from public.crm_project_costs k where k.phase_id = p_id)
     or exists (select 1 from public.crm_project_steps s where s.phase_id = p_id and s.done_at is not null) then
    raise exception 'This phase has documents, payments, tasks, costs or ticked steps. Cancel it instead.' using errcode = 'P0001';
  end if;
  select client_id into v_client from public.crm_projects where id = ph.project_id;
  delete from public.crm_project_steps where phase_id = p_id;
  delete from public.crm_project_phases where id = p_id;
  insert into public.crm_activities (client_id, project_id, kind, summary) values (v_client, ph.project_id, 'system', ph.name || ' removed.');
  return true;
end $$;

-- Deposit (the phase's deposit %) and the rest, from the phase price. Adds only what is missing in that phase.
create or replace function public.crm_phase_plan(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  ph        public.crm_project_phases;
  v_client  uuid;
  v_deposit numeric;
  v_has_dep numeric;
  v_has_fin boolean;
  v_added   boolean := false;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_id for update;
  if not found then return false; end if;
  if ph.price_amount is null or ph.price_amount <= 0 or ph.currency is null then raise exception 'Set the phase price and currency first.' using errcode = 'P0001'; end if;
  select client_id into v_client from public.crm_projects where id = ph.project_id;
  select sum(x.amount) into v_has_dep from public.crm_payments x where x.phase_id = p_id and x.kind = 'deposit';
  v_has_fin := exists (select 1 from public.crm_payments x where x.phase_id = p_id and x.kind = 'final');
  v_deposit := round(ph.price_amount * ph.deposit_percent / 100.0, 2);
  if v_has_dep is null and v_deposit > 0 then
    insert into public.crm_payments (client_id, project_id, phase_id, kind, amount, currency, due_on)
    values (v_client, ph.project_id, p_id, 'deposit', v_deposit, ph.currency, public.crm_today() + public.crm_money_number_setting('invoice_due_days', 7));
    v_has_dep := v_deposit;
    v_added := true;
  end if;
  if not v_has_fin and ph.price_amount - coalesce(v_has_dep, 0) > 0 then
    insert into public.crm_payments (client_id, project_id, phase_id, kind, amount, currency, due_on)
    values (v_client, ph.project_id, p_id, 'final', ph.price_amount - coalesce(v_has_dep, 0), ph.currency, ph.due_on);
    v_added := true;
  end if;
  if not v_added then raise exception 'The payments for this phase are already listed.' using errcode = 'P0001'; end if;
  return true;
end $$;

-- A new draft document for a phase (same rules and numbering as crm_document_add).
create or replace function public.crm_phase_document_add(p_phase uuid, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph  public.crm_project_phases;
  v_r jsonb;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase;
  if not found then return null; end if;
  v_r := public.crm_document_add(p || jsonb_build_object('project_id', ph.project_id));
  if v_r is not null then update public.crm_documents set phase_id = p_phase where id = (v_r ->> 'id')::uuid; end if;
  return v_r;
end $$;

-- A new payment for a phase (same rules as crm_payment_save).
create or replace function public.crm_phase_payment_add(p_phase uuid, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph   public.crm_project_phases;
  v_r  jsonb;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase;
  if not found then return null; end if;
  v_r := public.crm_payment_save(null, p || jsonb_build_object('project_id', ph.project_id, 'client_id', '', 'document_id', ''));
  if v_r is null then return null; end if;
  update public.crm_payments set phase_id = p_phase where id = (v_r ->> 'id')::uuid and project_id = ph.project_id;
  return v_r;
end $$;

-- Moves one record to another phase of the same project. A document takes its payments with it.
-- p_kind: 'document', 'payment', 'task' or 'cost'.
create or replace function public.crm_record_phase(p_kind text, p_id uuid, p_phase uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_project uuid;
  v_number  text;
  v_dkind   text;
begin
  perform public.crm_require_owner();
  select project_id into v_project from public.crm_project_phases where id = p_phase;
  if not found then return false; end if;
  if p_kind = 'document' then
    select number, kind into v_number, v_dkind from public.crm_documents where id = p_id and project_id = v_project;
    if not found then return false; end if;
    update public.crm_documents set phase_id = p_phase where project_id = v_project and kind = v_dkind and number = v_number;
    update public.crm_payments x set phase_id = p_phase
    from public.crm_documents d where x.document_id = d.id and d.project_id = v_project and d.kind = v_dkind and d.number = v_number;
    return true;
  elsif p_kind = 'payment' then
    update public.crm_payments set phase_id = p_phase where id = p_id and project_id = v_project;
  elsif p_kind = 'task' then
    update public.crm_tasks set phase_id = p_phase where id = p_id and project_id = v_project;
  elsif p_kind = 'cost' then
    update public.crm_project_costs set phase_id = p_phase where id = p_id and project_id = v_project;
  else
    raise exception 'Unknown record.' using errcode = 'P0001';
  end if;
  return found;
end $$;

-- The phases of a project, each with its value, paid and still due, plus the project totals.
create or replace function public.crm_project_phases(p_project uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if not exists (select 1 from public.crm_projects where id = p_project) then return null; end if;
  return (
    with ph as (
      select f.*,
        coalesce((select sum(x.amount) from public.crm_payments x where x.phase_id = f.id and x.paid_on is not null), 0) as paid,
        coalesce((select sum(x.amount) from public.crm_payments x where x.phase_id = f.id and x.paid_on is null), 0) as listed_due
      from public.crm_project_phases f where f.project_id = p_project
    )
    select jsonb_build_object(
      'phases', coalesce((select jsonb_agg(to_jsonb(ph) - 'paid' - 'listed_due' || jsonb_build_object(
          'paid', ph.paid,
          'due', case when ph.status = 'cancelled' then ph.listed_due else greatest(coalesce(ph.price_amount, 0) - ph.paid, ph.listed_due) end)
        order by ph.number) from ph), '[]'),
      'totals', jsonb_build_object(
        'currency', (select ph.currency from ph where ph.currency is not null order by ph.number limit 1),
        'value', (select coalesce(sum(ph.price_amount), 0) from ph where ph.status <> 'cancelled'),
        'paid', (select coalesce(sum(ph.paid), 0) from ph),
        'due', (select coalesce(sum(case when ph.status = 'cancelled' then ph.listed_due else greatest(coalesce(ph.price_amount, 0) - ph.paid, ph.listed_due) end), 0) from ph),
        'unlinked_paid', coalesce((select sum(x.amount) from public.crm_payments x where x.project_id = p_project and x.phase_id is null and x.paid_on is not null), 0)))
  );
end $$;

-- Project details no longer take a price, currency or deadline: those come from the phases now.
create or replace function public.crm_project_update(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_handover date := nullif(p ->> 'handover_on', '')::date;
  v_care     text := nullif(p ->> 'care_period', '');
  v_old      text;
  v_client   uuid;
  v_new      text := p ->> 'status';
begin
  perform public.crm_require_owner();
  select status, client_id into v_old, v_client from public.crm_projects where id = p_id for update;
  if not found then return false; end if;
  update public.crm_projects set
    name         = btrim(p ->> 'name'),
    service      = nullif(p ->> 'service', ''),
    status       = v_new,
    starts_on    = nullif(p ->> 'starts_on', '')::date,
    handover_on  = v_handover,
    care_period  = v_care,
    care_ends_on = public.crm_care_end(v_handover, v_care)
  where id = p_id;
  if v_old is distinct from v_new then
    insert into public.crm_activities (client_id, project_id, kind, summary)
    values (v_client, p_id, 'system', 'Project status: ' || replace(v_old, '_', ' ') || ' → ' || replace(v_new, '_', ' '));
  end if;
  return true;
end $$;

-- Documents now say which project and phase they belong to.
create or replace function public.crm_document_json(d public.crm_documents)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'kind', d.kind, 'number', d.number, 'version', d.version, 'status', d.status, 'title', d.title,
    'currency', d.currency, 'total', d.total, 'client_id', d.client_id, 'due_on', d.due_on, 'created_at', d.created_at,
    'project_id', d.project_id, 'phase_id', d.phase_id,
    'client_name', (select c.name from public.crm_clients c where c.id = d.client_id))
$$;

-- ---------------------------------------------------------------------------
-- Invoices match the planned payment of their OWN phase (0016 function, one condition added).
-- ---------------------------------------------------------------------------
create or replace function public.crm_document_status(p_id uuid, p_status text)
returns boolean language plpgsql set search_path = '' as $$
declare
  d        public.crm_documents;
  v_paid   numeric;
  v_linked uuid;
  v_kind   text;
  v_due    date;
  v_label  text;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_id for update;
  if not found then return false; end if;
  v_label := initcap(d.kind) || ' ' || d.number || case when d.version > 1 then ' (version ' || d.version || ')' else '' end;
  if not (
    (d.status = 'draft' and p_status = 'sent')
    or (d.status = 'sent' and d.kind = 'proposal' and p_status in ('accepted', 'declined'))
    or (d.status = 'sent' and d.kind = 'contract' and p_status = 'signed')
    or (d.status in ('sent', 'accepted', 'declined', 'signed') and p_status = 'void')
  ) then
    raise exception 'That change is not possible for this document. Refresh the page.';
  end if;

  if p_status = 'sent' then
    if d.kind = 'invoice' and d.total <= 0 then raise exception 'Add at least one line with a price before marking the invoice as sent.'; end if;
    if not exists (select 1 from public.crm_document_lines l where l.document_id = p_id) and nullif(d.content ->> 'intro', '') is null and nullif(d.content ->> 'terms', '') is null then
      raise exception 'This document is empty. Add lines or text first.';
    end if;
    v_due := case when d.kind = 'invoice' then coalesce(d.due_on, public.crm_today() + public.crm_money_number_setting('invoice_due_days', 7)) end;
    update public.crm_documents set status = 'sent', sent_at = now(), due_on = coalesce(v_due, due_on) where id = p_id;

    -- Earlier versions of this document are replaced. Their payments move to this one.
    update public.crm_payments x set document_id = p_id
    from public.crm_documents o where x.document_id = o.id and o.kind = d.kind and o.number = d.number and o.version < d.version;
    update public.crm_documents set status = 'void' where kind = d.kind and number = d.number and version < d.version and status not in ('draft', 'void');

    if d.kind = 'invoice' then
      v_kind := coalesce(d.content ->> 'payment_kind', 'extra');
      if not exists (select 1 from public.crm_payments x where x.document_id = p_id) and d.project_id is not null then
        -- A payment already planned for this part of the project becomes this invoice's payment (never counted twice).
        select x.id into v_linked from public.crm_payments x
        where x.project_id = d.project_id and x.document_id is null and x.paid_on is null and x.kind = v_kind and x.kind in ('deposit', 'final') and x.currency = d.currency
          and x.phase_id is not distinct from d.phase_id
        order by x.created_at limit 1;
      end if;
      if v_linked is not null then
        update public.crm_payments set document_id = p_id, amount = d.total, due_on = v_due where id = v_linked;
      else
        select coalesce(sum(x.amount), 0) into v_paid from public.crm_payments x where x.document_id = p_id and x.paid_on is not null;
        delete from public.crm_payments where document_id = p_id and paid_on is null;
        if d.total > v_paid then
          insert into public.crm_payments (client_id, project_id, document_id, kind, amount, currency, due_on)
          values (d.client_id, d.project_id, p_id, v_kind, d.total - v_paid, d.currency, v_due);
        end if;
      end if;
      perform public.crm_invoice_refresh(p_id);
    end if;
    if d.kind = 'proposal' then perform public.crm_money_tick(d.project_id, 'proposal_sent'); end if;

  elsif p_status = 'void' then
    if d.kind = 'invoice' then
      if exists (select 1 from public.crm_payments x where x.document_id = p_id and x.paid_on is not null) then
        raise exception 'Money is recorded as paid on this invoice. Mark that payment unpaid first, or make a new version.';
      end if;
      delete from public.crm_payments where document_id = p_id and paid_on is null;
    end if;
    update public.crm_documents set status = 'void' where id = p_id;
  else
    update public.crm_documents set status = p_status,
      accepted_at = case when p_status = 'accepted' then now() else accepted_at end,
      signed_at = case when p_status = 'signed' then now() else signed_at end
    where id = p_id;
    if p_status = 'accepted' then
      perform public.crm_money_tick(d.project_id, 'proposal_sent');
      perform public.crm_money_tick(d.project_id, 'accepted');
    elsif p_status = 'signed' then
      perform public.crm_money_tick(d.project_id, 'contract');
    end if;
  end if;
  perform public.crm_money_note(d.client_id, d.project_id, v_label || ' marked ' || p_status || '.');
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Reminders: a proposal reminder looks at acceptance in the same phase; deadlines name the phase.
-- (The 0013 list, kept since 0016 under the name crm_due_items_work.)
-- ---------------------------------------------------------------------------
create or replace function public.crm_due_items_work()
returns table (key text, kind text, title text, detail text, due_on date, client_id uuid, lead_id uuid, project_id uuid)
language sql stable set search_path = '' as $$
  with d as (select public.crm_today() as today),
  items as (
    select 'lead_new:' || l.id as key, 'lead_new' as kind, 'New lead: ' || c.name as title, s.name as detail,
           (l.received_at at time zone 'Africa/Lagos')::date as due_on, c.id as client_id, l.id as lead_id, null::uuid as project_id
    from public.crm_leads l join public.crm_clients c on c.id = l.client_id join public.crm_lead_sources s on s.key = l.source_key
    where l.archived_at is null and l.stage_key = 'new'
    union all
    select 'followup:' || l.id || ':' || (l.follow_up_at at time zone 'Africa/Lagos')::date, 'followup', 'Follow up: ' || c.name, l.next_action,
           (l.follow_up_at at time zone 'Africa/Lagos')::date, c.id, l.id, null
    from public.crm_leads l join public.crm_clients c on c.id = l.client_id join public.crm_pipeline_stages s on s.key = l.stage_key, d
    where l.archived_at is null and s.outcome = 'open' and (l.follow_up_at at time zone 'Africa/Lagos')::date <= d.today
    union all
    select 'meeting:' || m.id || ':' || extract(epoch from m.starts_at)::bigint, 'meeting', 'Call: ' || coalesce(c.name, 'unknown'),
           to_char(m.starts_at at time zone 'Africa/Lagos', 'FMDD Mon, HH24:MI') || ' Lagos time',
           (m.starts_at at time zone 'Africa/Lagos')::date, m.client_id, m.lead_id, m.project_id
    from public.crm_meetings m left join public.crm_clients c on c.id = m.client_id, d
    where m.status in ('scheduled', 'rescheduled') and coalesce(m.ends_at, m.starts_at) >= now()
      and (m.starts_at at time zone 'Africa/Lagos')::date <= d.today + 1
    union all
    select 'task:' || t.id || ':' || (t.due_at at time zone 'Africa/Lagos')::date, 'deadline', 'Task: ' || t.title, p.name,
           (t.due_at at time zone 'Africa/Lagos')::date, p.client_id, null, p.id
    from public.crm_tasks t join public.crm_projects p on p.id = t.project_id, d
    where t.done_at is null and p.archived_at is null and p.status in ('active', 'on_hold') and (t.due_at at time zone 'Africa/Lagos')::date <= d.today + 3
    union all
    select 'step:' || s.id || ':' || s.due_on, 'deadline', 'Step due: ' || s.title, p.name || coalesce(' · ' || (select ph.name from public.crm_project_phases ph where ph.id = s.phase_id), ''), s.due_on, p.client_id, null, p.id
    from public.crm_project_steps s join public.crm_projects p on p.id = s.project_id, d
    where s.done_at is null and p.archived_at is null and p.status in ('active', 'on_hold') and s.due_on <= d.today + 3
    union all
    select 'project:' || p.id || ':' || p.due_on, 'deadline', 'Project deadline: ' || p.name, c.name, p.due_on, p.client_id, null, p.id
    from public.crm_projects p join public.crm_clients c on c.id = p.client_id, d
    where p.archived_at is null and p.status in ('active', 'on_hold') and p.due_on <= d.today + 3
    union all
    select 'care:' || p.id || ':' || p.care_ends_on, 'care', 'Care period ends: ' || p.name, 'Offer the care plan', p.care_ends_on, p.client_id, null, p.id
    from public.crm_projects p, d
    where p.archived_at is null and p.status <> 'cancelled' and p.care_ends_on between d.today - 14 and d.today + 3
    union all
    select 'proposal:' || s.id, 'followup', 'Proposal not answered: ' || p.name || coalesce(' · ' || (select ph.name from public.crm_project_phases ph where ph.id = s.phase_id), ''), 'Follow up', (s.done_at at time zone 'Africa/Lagos')::date + 3, p.client_id, null, p.id
    from public.crm_project_steps s join public.crm_projects p on p.id = s.project_id, d
    where s.step_key = 'proposal_sent' and s.done_at is not null and p.archived_at is null and p.status = 'active'
      and (s.done_at at time zone 'Africa/Lagos')::date + 3 <= d.today
      and exists (select 1 from public.crm_project_steps a where a.project_id = p.id and a.phase_id is not distinct from s.phase_id and a.step_key = 'accepted' and a.done_at is null)
    union all
    select 'review_ask:' || p.id, 'followup', 'Ask for a review: ' || p.name, null, p.handover_on + 3, p.client_id, null, p.id
    from public.crm_projects p, d
    where p.archived_at is null and p.status <> 'cancelled' and p.handover_on + 3 <= d.today
      and exists (select 1 from public.crm_project_steps a where a.project_id = p.id and a.step_key = 'ask_review' and a.done_at is null)
  )
  select i.key, i.kind, left(i.title, 300), i.detail, i.due_on, i.client_id, i.lead_id, i.project_id
  from items i
  where not exists (
    select 1 from public.crm_reminders r
    where r.dedupe_key = i.key and (r.status in ('done', 'cancelled') or r.snoozed_until > now()))
$$;

-- ---------------------------------------------------------------------------
-- Project list: the next step follows the order of the phases.
-- ---------------------------------------------------------------------------
-- p_show: 'active' (includes on hold), 'completed', 'cancelled', 'archived'
create or replace function public.crm_project_list(p_show text default 'active')
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (
    select coalesce(jsonb_agg(row_data order by next_on nulls last, created_at desc), '[]') from (
      select p.created_at, n.next_on, jsonb_build_object(
        'id', p.id, 'name', p.name, 'client_id', p.client_id, 'client_name', c.name, 'status', p.status, 'due_on', p.due_on,
        'care_ends_on', p.care_ends_on, 'next_on', n.next_on,
        'next_step', (select s.title from public.crm_project_steps s where s.project_id = p.id and s.done_at is null
          order by case when s.phase_id is not null then (select ph.number from public.crm_project_phases ph where ph.id = s.phase_id)
                        when s.position < 13 then 1 else 1000 end, s.position limit 1),
        'steps_done', (select count(*) from public.crm_project_steps s where s.project_id = p.id and s.done_at is not null),
        'steps_total', (select count(*) from public.crm_project_steps s where s.project_id = p.id),
        'open_tasks', (select count(*) from public.crm_tasks t where t.project_id = p.id and t.done_at is null)) as row_data
      from public.crm_projects p
      join public.crm_clients c on c.id = p.client_id
      -- The next deadline: the earliest of an open task, an open step or the project itself.
      cross join lateral (
        select least(
          (select min((t.due_at at time zone 'Africa/Lagos')::date) from public.crm_tasks t where t.project_id = p.id and t.done_at is null),
          (select min(s.due_on) from public.crm_project_steps s where s.project_id = p.id and s.done_at is null),
          case when p.status in ('active', 'on_hold') then p.due_on end) as next_on
      ) n
      where case p_show
              when 'archived' then p.archived_at is not null
              when 'completed' then p.archived_at is null and p.status = 'completed'
              when 'cancelled' then p.archived_at is null and p.status = 'cancelled'
              else p.archived_at is null and p.status in ('active', 'on_hold')
            end
      order by n.next_on nulls last, p.created_at desc
      limit 300
    ) x);
end $$;

-- ---------------------------------------------------------------------------
-- Who may run what. Nothing here is open to the website's public key.
-- ---------------------------------------------------------------------------
do $$
declare
  f regprocedure;
  owner_fns text[] := array['crm_phase_add', 'crm_phase_save', 'crm_phase_set', 'crm_phase_delete', 'crm_phase_plan', 'crm_phase_document_add',
    'crm_phase_payment_add', 'crm_record_phase', 'crm_project_phases', 'crm_project_update', 'crm_project_list', 'crm_document_status',
    'crm_document_json', 'crm_due_items_work', 'crm_money_tick',
    -- helpers that run inside the owner's own calls (row security still applies)
    'crm_phase_step_keys', 'crm_phase_refresh', 'crm_project_rollup', 'crm_phase_tick', 'crm_phase_currency', 'crm_phase_check', 'crm_phase_no_deposit'];
  trigger_fns text[] := array['crm_fill_step_phase', 'crm_step_after', 'crm_phase_after', 'crm_payment_phase_tick', 'crm_document_phase_tick', 'crm_fill_phase'];
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (owner_fns || trigger_fns)
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if split_part(f::text, '(', 1) <> all (trigger_fns) and split_part(f::text, '(', 1) <> all (array(select 'public.' || t from unnest(trigger_fns) t)) then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: phase_steps_without_phase 0, price_differences 0, open_to_public 0,
-- and phases_with_steps = phases.
select
  (select count(*) from public.crm_project_steps where phase_id is null and step_key = any (public.crm_phase_step_keys())) as phase_steps_without_phase,
  (select count(*) from public.crm_project_phases) as phases,
  (select count(distinct phase_id) from public.crm_project_steps where phase_id is not null) as phases_with_steps,
  (select count(*) from public.crm_projects p where p.price_amount is distinct from
     (select sum(ph.price_amount) filter (where ph.status <> 'cancelled') from public.crm_project_phases ph where ph.project_id = p.id)) as price_differences,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'crm\_%phase%' and (has_function_privilege('anon', p.oid, 'execute'))) as open_to_public;

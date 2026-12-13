-- WALKFLOW CRM: the simpler "Prepare offer" flow for a phase.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0033.
-- One transaction: if any part fails, nothing changes. Safe to run twice. No tables or columns are added or changed:
-- six new OWNER-ONLY functions that do, in one safe step, what used to take several clicks. They only call the
-- functions that already exist (phase save, document add/save/status, portal share), so every existing rule still applies.
--
--   crm_offer_prepare(phase, details)   save scope/price/deposit on the phase and create (or refresh) the draft proposal
--   crm_offer_send(phase)               send the proposal and share project, phase and proposal with the client, together
--   crm_offer_contract(phase)           create the contract from the phase and mark it sent (a record; the portal has no contract page)
--   crm_offer_invoice(phase, kind)      create the deposit or final invoice from the phase, mark it sent and share it
--   crm_offer_start(phase)              tick "Build": the work has started (needs the deposit in first)
--   crm_offer_people(phase)             who can sign in to the portal for this phase's client (used only to email them)
-- Nothing becomes visible to a client until you press Send. Nothing here sends an email: the website does that, after this succeeds.

begin;

do $$
begin
  if to_regprocedure('public.crm_portal_preview(uuid)') is null or to_regprocedure('public.portal_booking()') is null then
    raise exception 'Stop: run 0033 first.';
  end if;
end $$;

-- Who can sign in for this phase's client, and what to call the project. Owner only.
create or replace function public.crm_offer_people(p_phase uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  ph public.crm_project_phases;
  q  public.crm_projects;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase;
  if not found then return null; end if;
  select * into q from public.crm_projects where id = ph.project_id;
  return jsonb_build_object(
    'project_name', q.name, 'phase_name', ph.name,
    'people', (select coalesce(jsonb_agg(jsonb_build_object('email', a.email, 'name', a.name) order by a.created_at), '[]')
               from public.crm_portal_access a where a.client_id = q.client_id and a.active));
end $$;

-- Step 1 + 2: the phase's scope, price and deposit, and the draft proposal made from them.
-- p: scope, price_amount, currency (optional if the phase or project already has one), deposit_percent, valid_until (optional)
create or replace function public.crm_offer_prepare(p_phase uuid, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph      public.crm_project_phases;
  q       public.crm_projects;
  v_scope text := btrim(coalesce(p ->> 'scope', ''));
  v_price numeric;
  v_pct   integer;
  v_cur   text;
  v_valid date;
  v_doc   public.crm_documents;
  v_id    uuid;
  v_dep   numeric;
  v_terms text;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase for update;
  if not found then return null; end if;
  select * into q from public.crm_projects where id = ph.project_id;
  if ph.status in ('delivered', 'cancelled') then raise exception 'This phase is closed. Reopen it first.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status in ('sent', 'accepted')) then
    raise exception 'An offer was already sent for this phase. Use Advanced to make a new version.' using errcode = 'P0001';
  end if;
  if char_length(v_scope) = 0 or char_length(v_scope) > 5000 then raise exception 'Describe what the client gets (up to 5000 characters).' using errcode = 'P0001'; end if;
  begin v_price := (p ->> 'price_amount')::numeric; exception when others then v_price := null; end;
  if v_price is null or v_price <= 0 or v_price > 100000000 then raise exception 'Enter the price as a number above zero.' using errcode = 'P0001'; end if;
  begin v_pct := (p ->> 'deposit_percent')::integer; exception when others then v_pct := null; end;
  if v_pct is null or v_pct < 0 or v_pct > 100 then raise exception 'The deposit must be between 0 and 100 percent.' using errcode = 'P0001'; end if;
  v_cur := coalesce(nullif(p ->> 'currency', ''), ph.currency, public.crm_phase_currency(ph.project_id, ph.id), q.currency);
  if v_cur is null or not exists (select 1 from public.crm_currencies c where c.code = v_cur) then raise exception 'Choose a currency for the price.' using errcode = 'P0001'; end if;
  begin v_valid := coalesce(nullif(p ->> 'valid_until', '')::date, public.crm_today() + 30); exception when others then v_valid := null; end;
  if v_valid is null or v_valid < public.crm_today() then raise exception 'The offer must be valid until a date that is not in the past.' using errcode = 'P0001'; end if;

  perform public.crm_phase_check(ph.project_id, ph.id, jsonb_build_object('name', ph.name, 'price_amount', v_price::text, 'currency', v_cur));
  update public.crm_project_phases set scope = v_scope, price_amount = v_price, currency = v_cur, deposit_percent = v_pct where id = p_phase;
  perform public.crm_phase_no_deposit(p_phase);

  select * into v_doc from public.crm_documents d
  where d.phase_id = p_phase and d.kind = 'proposal' and d.status = 'draft' order by d.created_at desc limit 1;
  if found then
    v_id := v_doc.id;
  else
    v_id := ((public.crm_phase_document_add(p_phase, jsonb_build_object('kind', 'proposal', 'title', left(ph.name, 190), 'currency', v_cur))) ->> 'id')::uuid;
  end if;
  v_dep := round(v_price * v_pct / 100.0, 2);
  v_terms := case when v_pct = 0 then 'No deposit. The full price is due when the work is delivered.'
                  when v_pct = 100 then 'The full price is due after you approve this offer.'
                  else 'A deposit of ' || v_pct || '% (' || to_char(v_dep, 'FM999999990.00') || ' ' || v_cur || ') is due after you approve this offer. The balance is due when the work is delivered.' end;
  perform public.crm_document_save(v_id, jsonb_build_object('title', left(ph.name, 190), 'currency', v_cur, 'valid_until', v_valid::text, 'intro', v_scope, 'terms', v_terms));
  delete from public.crm_document_lines where document_id = v_id;
  perform public.crm_line_add(v_id, left(ph.name, 300), 1, v_price);
  return jsonb_build_object('id', v_id, 'number', (select d.number from public.crm_documents d where d.id = v_id));
end $$;

-- Step 4: send the proposal and share the project, the phase and the proposal, all together.
create or replace function public.crm_offer_send(p_phase uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph  public.crm_project_phases;
  v_d public.crm_documents;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase for update;
  if not found then return null; end if;
  if exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status in ('sent', 'accepted')) then
    raise exception 'This offer was already sent.' using errcode = 'P0001';
  end if;
  select * into v_d from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status = 'draft' order by d.created_at desc limit 1;
  if not found then raise exception 'Prepare the offer first (steps 1 and 2).' using errcode = 'P0001'; end if;
  perform public.crm_document_status(v_d.id, 'sent');
  perform public.crm_portal_share('project', ph.project_id, true);
  perform public.crm_portal_share('phase', p_phase, true);
  perform public.crm_portal_share('document', v_d.id, true);
  return jsonb_build_object('id', v_d.id, 'number', v_d.number) || public.crm_offer_people(p_phase);
end $$;

-- After approval: the contract, filled in from the phase, recorded as sent.
create or replace function public.crm_offer_contract(p_phase uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph      public.crm_project_phases;
  v_prop  public.crm_documents;
  v_id    uuid;
  v_dep   numeric;
  v_terms text;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase for update;
  if not found then return null; end if;
  if ph.price_amount is null or ph.price_amount <= 0 or ph.currency is null then raise exception 'Prepare the offer first: the phase needs a price.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status = 'accepted')
     and not exists (select 1 from public.crm_project_steps s where s.phase_id = p_phase and s.step_key = 'accepted' and s.done_at is not null) then
    raise exception 'The client has not approved this phase yet.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'contract' and d.status <> 'void') then
    raise exception 'A contract already exists for this phase.' using errcode = 'P0001';
  end if;
  select * into v_prop from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status in ('accepted', 'sent') order by d.created_at desc limit 1;
  v_dep := round(ph.price_amount * ph.deposit_percent / 100.0, 2);
  v_terms := coalesce(nullif(v_prop.content ->> 'terms', ''),
    case when ph.deposit_percent = 0 then 'No deposit. The full price is due when the work is delivered.'
         else 'A deposit of ' || ph.deposit_percent || '% (' || to_char(v_dep, 'FM999999990.00') || ' ' || ph.currency || ') is due before the work starts. The balance is due when the work is delivered.' end);
  v_id := ((public.crm_phase_document_add(p_phase, jsonb_build_object('kind', 'contract', 'title', left('Agreement: ' || ph.name, 190), 'currency', ph.currency))) ->> 'id')::uuid;
  perform public.crm_document_save(v_id, jsonb_build_object('title', left('Agreement: ' || ph.name, 190), 'currency', ph.currency,
    'intro', coalesce(ph.scope, ph.name), 'terms', v_terms));
  perform public.crm_line_add(v_id, left(ph.name, 300), 1, ph.price_amount);
  perform public.crm_document_status(v_id, 'sent');
  return jsonb_build_object('id', v_id, 'number', (select d.number from public.crm_documents d where d.id = v_id));
end $$;

-- The deposit or the final invoice, filled in from the phase. Final = price minus the deposit. Sent and shared at once.
create or replace function public.crm_offer_invoice(p_phase uuid, p_kind text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph       public.crm_project_phases;
  v_dep    numeric;
  v_amount numeric;
  v_id     uuid;
  v_title  text;
begin
  perform public.crm_require_owner();
  if p_kind not in ('deposit', 'final') then raise exception 'Choose deposit or final.' using errcode = 'P0001'; end if;
  select * into ph from public.crm_project_phases where id = p_phase for update;
  if not found then return null; end if;
  if ph.price_amount is null or ph.price_amount <= 0 or ph.currency is null then raise exception 'Set the phase price and currency first.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'invoice' and d.status <> 'void'
             and d.content ->> 'payment_kind' = p_kind) then
    raise exception 'The % invoice for this phase already exists.', p_kind using errcode = 'P0001';
  end if;
  -- the deposit is what is already listed for the phase, else the phase's deposit percent
  select sum(x.amount) into v_dep from public.crm_payments x where x.phase_id = p_phase and x.kind = 'deposit';
  v_dep := coalesce(v_dep, round(ph.price_amount * ph.deposit_percent / 100.0, 2));
  if p_kind = 'deposit' then
    if ph.deposit_percent = 0 then raise exception 'This phase has no deposit.' using errcode = 'P0001'; end if;
    v_amount := v_dep;
    v_title := 'Deposit: ' || ph.name;
  else
    v_amount := ph.price_amount - v_dep;
    v_title := 'Final payment: ' || ph.name;
    if v_amount <= 0 then raise exception 'Nothing is left to invoice for this phase.' using errcode = 'P0001'; end if;
  end if;
  -- list the planned payments of the phase so the invoice takes the place of its planned payment (never counted twice)
  begin perform public.crm_phase_plan(p_phase); exception when sqlstate 'P0001' then null; end;
  v_id := ((public.crm_phase_document_add(p_phase, jsonb_build_object('kind', 'invoice', 'title', left(v_title, 190), 'currency', ph.currency))) ->> 'id')::uuid;
  perform public.crm_document_save(v_id, jsonb_build_object('title', left(v_title, 190), 'currency', ph.currency, 'payment_kind', p_kind, 'due_on', ''));
  perform public.crm_line_add(v_id, left(v_title, 300), 1, v_amount);
  perform public.crm_document_status(v_id, 'sent');
  perform public.crm_portal_share('document', v_id, true);
  return jsonb_build_object('id', v_id, 'number', (select d.number from public.crm_documents d where d.id = v_id)) || public.crm_offer_people(p_phase);
end $$;

-- "Start work": ticks Build, once the deposit is in.
create or replace function public.crm_offer_start(p_phase uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  ph public.crm_project_phases;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase for update;
  if not found then return false; end if;
  if not exists (select 1 from public.crm_project_steps s where s.phase_id = p_phase and s.step_key = 'deposit' and s.done_at is not null) then
    raise exception 'Record the deposit payment first.' using errcode = 'P0001';
  end if;
  perform public.crm_phase_tick(p_phase, 'build');
  return true;
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_offer_people', 'crm_offer_prepare', 'crm_offer_send', 'crm_offer_contract', 'crm_offer_invoice', 'crm_offer_start')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: offer_functions 6, open_to_public 0, client_callable 6 (each refuses anyone who is not the owner).
select count(*) as offer_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')) as client_callable
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_offer_people', 'crm_offer_prepare', 'crm_offer_send', 'crm_offer_contract', 'crm_offer_invoice', 'crm_offer_start');

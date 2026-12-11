-- WALKFLOW CRM, step G: care plans.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0027.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
-- Adds one table (crm_care_plans), one column on payments (care_plan_id) and the payment type "care", and one column on
-- clients (care_free_month_on). No existing data is changed or deleted.
--
-- How it works:
--   * A care plan belongs to a client, and optionally to the project it looks after. One-off or monthly.
--   * Starting a plan adds its first payment ("care", due on the start date). Care payments belong to the client, not to a
--     project phase, so phase totals stay about the build work.
--   * Monthly: the next month's payment is created only when the previous one is recorded as paid (owner decision,
--     11 Dec 2026). Nothing is created past the end/renewal date, or while the plan is paused or ended.
--   * Starting a plan from a project ticks its "Offer care plan" step, and the "Care period ends" reminder stops.
--   * Today shows "Care plan ends" from 14 days before the end/renewal date. Care payments use the normal payment reminders.
--   * Ambassador (5+ successful referrals): one free month, once per client. It moves the waiting payment one month later.

begin;

do $$
begin
  if to_regprocedure('public.crm_meeting_add(jsonb)') is null then
    raise exception 'Stop: run 0027 first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.crm_care_plans (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references public.crm_clients (id) on delete restrict,
  project_id      uuid references public.crm_projects (id) on delete set null,
  covers          text not null check (char_length(btrim(covers)) between 1 and 300),
  price           numeric(12, 2) not null check (price > 0),
  currency        text not null references public.crm_currencies (code),
  billing         text not null check (billing in ('one_off', 'monthly')),
  starts_on       date not null,
  ends_on         date,
  status          text not null default 'active' check (status in ('active', 'paused', 'ended')),
  next_payment_on date,
  notes           text check (notes is null or char_length(notes) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint crm_care_plans_end_after_start check (ends_on is null or ends_on >= starts_on)
);
create index if not exists crm_care_plans_client_idx on public.crm_care_plans (client_id);
create index if not exists crm_care_plans_project_idx on public.crm_care_plans (project_id);

alter table public.crm_care_plans enable row level security;
revoke all on public.crm_care_plans from anon, authenticated;
grant select, insert, update, delete on public.crm_care_plans to authenticated;
drop policy if exists crm_owner_all on public.crm_care_plans;
create policy crm_owner_all on public.crm_care_plans for all to authenticated
  using ((select public.crm_is_owner())) with check ((select public.crm_is_owner()));
drop trigger if exists crm_touch on public.crm_care_plans;
create trigger crm_touch before update on public.crm_care_plans for each row execute function public.crm_touch_updated_at();

alter table public.crm_payments add column if not exists care_plan_id uuid references public.crm_care_plans (id) on delete restrict;
-- One care payment per plan per due date: what makes "create the next month" safe to repeat.
create unique index if not exists crm_payments_care_due_idx on public.crm_payments (care_plan_id, due_on) where care_plan_id is not null;

-- Payment types: the 0009 list plus "care".
do $$
declare
  c text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.crm_payments'::regclass and con.contype = 'c' and pg_get_constraintdef(con.oid) like '%deposit%'
  loop
    execute format('alter table public.crm_payments drop constraint %I', c);
  end loop;
end $$;
alter table public.crm_payments add constraint crm_payments_kind_check check (kind in ('deposit', 'final', 'extra', 'other', 'care'));
-- A payment that belongs to a care plan is always a care payment.
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.crm_payments'::regclass and conname = 'crm_payments_care_kind') then
    alter table public.crm_payments add constraint crm_payments_care_kind check (care_plan_id is null or kind = 'care');
  end if;
end $$;

alter table public.crm_clients add column if not exists care_free_month_on date;

-- ---------------------------------------------------------------------------
-- Care payments are never put into a project phase (replaces the 0023 version; only the first lines are new).
-- ---------------------------------------------------------------------------
create or replace function public.crm_fill_phase()
returns trigger language plpgsql set search_path = '' as $$
declare
  r jsonb := to_jsonb(new);  -- read by name, because the four tables have different columns
begin
  if tg_table_name = 'crm_payments' and r ->> 'care_plan_id' is not null then
    new.phase_id := null;
    return new;
  end if;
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
-- Helpers
-- ---------------------------------------------------------------------------
-- The first monthly date after p_after, counted from the plan's start (so 31 Jan, 28 Feb, 31 Mar... never drifts).
create or replace function public.crm_care_next_date(p_start date, p_after date)
returns date language plpgsql immutable set search_path = '' as $$
declare
  k integer := greatest((extract(year from age(p_after, p_start)) * 12 + extract(month from age(p_after, p_start)))::integer, 0);
begin
  while (p_start + make_interval(months => k))::date <= p_after loop
    k := k + 1;
  end loop;
  return (p_start + make_interval(months => k))::date;
end $$;

-- Adds the plan's care payment due on p_due (once). Returns false when it already existed.
create or replace function public.crm_care_payment_add(p_plan uuid, p_due date)
returns boolean language plpgsql set search_path = '' as $$
declare
  c public.crm_care_plans;
  v_id uuid;
begin
  perform public.crm_require_owner();
  select * into c from public.crm_care_plans where id = p_plan;
  if not found then return false; end if;
  insert into public.crm_payments (client_id, project_id, kind, amount, currency, due_on, care_plan_id)
  values (c.client_id, null, 'care', c.price, c.currency, p_due, c.id)
  on conflict (care_plan_id, due_on) where care_plan_id is not null do nothing
  returning id into v_id;
  return v_id is not null;
end $$;

-- After a monthly care payment is recorded as paid: add the next month (if the plan still runs then).
create or replace function public.crm_care_on_paid()
returns trigger language plpgsql set search_path = '' as $$
declare
  c      public.crm_care_plans;
  v_next date;
begin
  select * into c from public.crm_care_plans where id = new.care_plan_id;
  if not found or c.billing <> 'monthly' or c.status <> 'active' then return null; end if;
  v_next := public.crm_care_next_date(c.starts_on, coalesce(new.due_on, new.paid_on));
  if c.ends_on is not null and v_next > c.ends_on then
    update public.crm_care_plans set next_payment_on = null where id = c.id;
    return null;
  end if;
  -- Only one care payment waits at a time: if one is already waiting, nothing is added.
  if exists (select 1 from public.crm_payments x where x.care_plan_id = c.id and x.paid_on is null) then return null; end if;
  if public.crm_care_payment_add(c.id, v_next) then
    update public.crm_care_plans set next_payment_on = v_next where id = c.id;
    perform public.crm_money_note(c.client_id, c.project_id, 'Next care payment added: ' || c.currency || ' ' || c.price || ', due ' || to_char(v_next, 'FMDD Mon YYYY') || '.');
  end if;
  return null;
end $$;
drop trigger if exists crm_care_on_paid on public.crm_payments;
create trigger crm_care_on_paid after update of paid_on on public.crm_payments
  for each row when (new.care_plan_id is not null and new.paid_on is not null and old.paid_on is null)
  execute function public.crm_care_on_paid();

-- ---------------------------------------------------------------------------
-- Owner functions
-- ---------------------------------------------------------------------------
-- p: client_id or project_id, covers, price, currency, billing, starts_on, ends_on, notes.
create or replace function public.crm_care_plan_add(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_project uuid := nullif(p ->> 'project_id', '')::uuid;
  v_client  uuid := nullif(p ->> 'client_id', '')::uuid;
  v_billing text := p ->> 'billing';
  v_starts  date := coalesce(nullif(p ->> 'starts_on', '')::date, public.crm_today());
  v_ends    date := nullif(p ->> 'ends_on', '')::date;
  v_price   numeric := nullif(p ->> 'price', '')::numeric;
  v_id      uuid;
begin
  perform public.crm_require_owner();
  if v_project is not null then
    select client_id into v_client from public.crm_projects where id = v_project;
    if not found then return null; end if;
  elsif v_client is null or not exists (select 1 from public.crm_clients where id = v_client) then
    return null;
  end if;
  if v_billing is null or v_billing not in ('one_off', 'monthly') then raise exception 'Choose one-off or monthly.' using errcode = 'P0001'; end if;
  if v_price is null or v_price <= 0 then raise exception 'Enter a price above zero.' using errcode = 'P0001'; end if;
  if v_ends is not null and v_ends < v_starts then raise exception 'The end date is before the start date.' using errcode = 'P0001'; end if;

  -- The same plan sent twice (same client, start, billing, price) is kept once.
  select id into v_id from public.crm_care_plans
  where client_id = v_client and starts_on = v_starts and billing = v_billing and price = v_price and status <> 'ended' limit 1;
  if found then return jsonb_build_object('id', v_id, 'repeat', true); end if;

  insert into public.crm_care_plans (client_id, project_id, covers, price, currency, billing, starts_on, ends_on, status, next_payment_on, notes)
  values (v_client, v_project, btrim(coalesce(p ->> 'covers', '')), v_price, p ->> 'currency', v_billing, v_starts, v_ends, 'active',
          case when v_billing = 'monthly' then v_starts end, nullif(btrim(coalesce(p ->> 'notes', '')), ''))
  returning id into v_id;
  perform public.crm_care_payment_add(v_id, v_starts);
  if v_project is not null then perform public.crm_money_tick(v_project, 'care_plan'); end if;
  perform public.crm_money_note(v_client, v_project,
    'Care plan started: ' || btrim(p ->> 'covers') || ', ' || (p ->> 'currency') || ' ' || v_price
    || case when v_billing = 'monthly' then ' a month' else ' one-off' end || ', from ' || to_char(v_starts, 'FMDD Mon YYYY') || '.');
  return jsonb_build_object('id', v_id, 'repeat', false);
end $$;

-- Changes what it covers, the price, the end/renewal date and notes. A new price also applies to the care payment
-- still waiting (unless it is on an invoice). One-off/monthly cannot change: end the plan and start a new one.
create or replace function public.crm_care_plan_save(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  c      public.crm_care_plans;
  v_ends date := nullif(p ->> 'ends_on', '')::date;
  v_price numeric := nullif(p ->> 'price', '')::numeric;
begin
  perform public.crm_require_owner();
  select * into c from public.crm_care_plans where id = p_id for update;
  if not found then return false; end if;
  if v_price is null or v_price <= 0 then raise exception 'Enter a price above zero.' using errcode = 'P0001'; end if;
  if v_ends is not null and v_ends < c.starts_on then raise exception 'The end date is before the start date.' using errcode = 'P0001'; end if;
  update public.crm_care_plans set
    covers = btrim(coalesce(p ->> 'covers', '')), price = v_price, currency = p ->> 'currency', ends_on = v_ends,
    notes = nullif(btrim(coalesce(p ->> 'notes', '')), '')
  where id = p_id;
  update public.crm_payments set amount = v_price, currency = p ->> 'currency'
  where care_plan_id = p_id and paid_on is null and document_id is null and (amount <> v_price or currency <> p ->> 'currency');
  if c.price <> v_price or c.currency <> p ->> 'currency' then
    perform public.crm_money_note(c.client_id, c.project_id, 'Care plan price changed to ' || (p ->> 'currency') || ' ' || v_price || '.');
  end if;
  return true;
end $$;

-- p_action: 'pause', 'resume' or 'end'.
--   pause: no new monthly payment is added; the one waiting stays.
--   resume: a monthly plan with nothing waiting gets its next payment (from today on).
--   end: the end date becomes today (if later or empty), and waiting care payments due after today are removed
--        (never one on an invoice or with credit used on it).
create or replace function public.crm_care_plan_set(p_id uuid, p_action text)
returns boolean language plpgsql set search_path = '' as $$
declare
  c       public.crm_care_plans;
  v_today date := public.crm_today();
  v_next  date;
begin
  perform public.crm_require_owner();
  select * into c from public.crm_care_plans where id = p_id for update;
  if not found then return false; end if;
  if p_action = 'pause' and c.status = 'active' then
    update public.crm_care_plans set status = 'paused' where id = p_id;
    perform public.crm_money_note(c.client_id, c.project_id, 'Care plan paused: ' || c.covers || '.');
  elsif p_action = 'resume' and c.status = 'paused' then
    if c.ends_on is not null and c.ends_on < v_today then raise exception 'This plan''s end date has passed. Change the end date first.' using errcode = 'P0001'; end if;
    update public.crm_care_plans set status = 'active' where id = p_id;
    if c.billing = 'monthly' and not exists (select 1 from public.crm_payments x where x.care_plan_id = p_id and x.paid_on is null) then
      v_next := case when c.starts_on >= v_today then c.starts_on else public.crm_care_next_date(c.starts_on, v_today - 1) end;
      if c.ends_on is null or v_next <= c.ends_on then
        perform public.crm_care_payment_add(p_id, v_next);
        update public.crm_care_plans set next_payment_on = v_next where id = p_id;
      end if;
    end if;
    perform public.crm_money_note(c.client_id, c.project_id, 'Care plan restarted: ' || c.covers || '.');
  elsif p_action = 'end' and c.status <> 'ended' then
    update public.crm_care_plans set status = 'ended', next_payment_on = null,
      ends_on = case when c.ends_on is null or c.ends_on > v_today then greatest(v_today, c.starts_on) else c.ends_on end
    where id = p_id;
    delete from public.crm_payments x
    where x.care_plan_id = p_id and x.paid_on is null and x.document_id is null and x.due_on > v_today
      and not exists (select 1 from public.crm_credits k where k.payment_id = x.id);
    perform public.crm_money_note(c.client_id, c.project_id, 'Care plan ended: ' || c.covers || '.');
  else
    return false;
  end if;
  return true;
end $$;

-- Only a plan with no paid care payment can be deleted (end it instead). Its waiting payments go with it.
create or replace function public.crm_care_plan_delete(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  c public.crm_care_plans;
begin
  perform public.crm_require_owner();
  select * into c from public.crm_care_plans where id = p_id for update;
  if not found then return false; end if;
  if exists (select 1 from public.crm_payments x where x.care_plan_id = p_id and (x.paid_on is not null or x.document_id is not null)) then
    raise exception 'This plan has payments recorded or invoiced. End it instead.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.crm_credits k join public.crm_payments x on x.id = k.payment_id where x.care_plan_id = p_id) then
    raise exception 'Credit was used on this plan''s payment. Remove that credit entry first.' using errcode = 'P0001';
  end if;
  delete from public.crm_payments where care_plan_id = p_id;
  delete from public.crm_care_plans where id = p_id;
  perform public.crm_money_note(c.client_id, c.project_id, 'Care plan deleted: ' || c.covers || '.');
  return true;
end $$;

-- Ambassador reward: one free month per client. The waiting monthly payment moves one month later.
create or replace function public.crm_care_free_month(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  c      public.crm_care_plans;
  x      public.crm_payments;
  v_next date;
begin
  perform public.crm_require_owner();
  select * into c from public.crm_care_plans where id = p_id for update;
  if not found then return false; end if;
  if public.crm_referral_successful(c.client_id) < 5 then raise exception 'The free month is for Ambassadors (5 or more successful referrals).' using errcode = 'P0001'; end if;
  if (select k.care_free_month_on from public.crm_clients k where k.id = c.client_id) is not null then
    raise exception 'This client has already used their free month.' using errcode = 'P0001';
  end if;
  if c.billing <> 'monthly' or c.status <> 'active' then raise exception 'The free month needs an active monthly plan.' using errcode = 'P0001'; end if;
  select * into x from public.crm_payments where care_plan_id = p_id and paid_on is null and document_id is null order by due_on limit 1 for update;
  if not found then raise exception 'There is no waiting care payment to skip.' using errcode = 'P0001'; end if;
  v_next := public.crm_care_next_date(c.starts_on, x.due_on);
  if exists (select 1 from public.crm_payments y where y.care_plan_id = p_id and y.due_on = v_next) then
    raise exception 'A care payment already exists for the following month.' using errcode = 'P0001';
  end if;
  update public.crm_payments set due_on = v_next where id = x.id;
  update public.crm_care_plans set next_payment_on = v_next where id = p_id;
  update public.crm_clients set care_free_month_on = public.crm_today() where id = c.client_id;
  perform public.crm_money_note(c.client_id, c.project_id, 'Ambassador free month used: the care payment due ' || to_char(x.due_on, 'FMDD Mon YYYY')
    || ' is skipped; the next one is due ' || to_char(v_next, 'FMDD Mon YYYY') || '.');
  return true;
end $$;

-- One view for the Money tab (both null), a client page (p_client) or a project page (p_project).
create or replace function public.crm_care_view(p_client uuid default null, p_project uuid default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_today date := public.crm_today();
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'today', v_today,
    'plans', (
      select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object(
          'client_name', k.name,
          'project_name', (select q.name from public.crm_projects q where q.id = c.project_id),
          'waiting', (select jsonb_build_object('id', x.id, 'amount', x.amount, 'currency', x.currency, 'due_on', x.due_on)
                      from public.crm_payments x where x.care_plan_id = c.id and x.paid_on is null order by x.due_on limit 1),
          'paid_total', (select coalesce(sum(x.amount), 0) from public.crm_payments x where x.care_plan_id = c.id and x.paid_on is not null),
          'ambassador', public.crm_referral_successful(c.client_id) >= 5,
          'free_month_on', k.care_free_month_on)
        order by case c.status when 'active' then 0 when 'paused' then 1 else 2 end, c.ends_on nulls last, c.created_at desc), '[]')
      from public.crm_care_plans c join public.crm_clients k on k.id = c.client_id
      where (p_client is null or c.client_id = p_client) and (p_project is null or c.project_id = p_project)),
    -- Monthly income from active monthly plans, per currency (never converted or added across currencies).
    'monthly', (
      select coalesce(jsonb_agg(jsonb_build_object('currency', t.currency, 'amount', t.amount, 'plans', t.plans) order by t.currency), '[]')
      from (select c.currency, sum(c.price) as amount, count(*) as plans from public.crm_care_plans c
            where c.status = 'active' and c.billing = 'monthly'
              and (p_client is null or c.client_id = p_client) and (p_project is null or c.project_id = p_project)
            group by c.currency) t),
    'ending_soon', (
      select count(*) from public.crm_care_plans c
      where c.status in ('active', 'paused') and c.ends_on between v_today and v_today + 30
        and (p_client is null or c.client_id = p_client) and (p_project is null or c.project_id = p_project)));
end $$;

-- ---------------------------------------------------------------------------
-- Referrals screen: who has used their free month (replaces the 0017 version; only 'free_month_on' is new).
-- ---------------------------------------------------------------------------
create or replace function public.crm_referral_view()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'percent', public.crm_money_number_setting('referral_credit_percent', 15),
    'welcome', public.crm_money_number_setting('welcome_discount_percent', 0),
    'referrals', (select coalesce(jsonb_agg(public.crm_referral_json(r) order by r.created_at desc), '[]') from public.crm_referrals r),
    'referrers', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'client_id', k.id, 'name', k.name,
          'successful', public.crm_referral_successful(k.id),
          'tier', public.crm_referral_tier(public.crm_referral_successful(k.id)),
          'free_month_on', k.care_free_month_on,
          'balances', (select coalesce(jsonb_agg(jsonb_build_object('currency', b.currency, 'amount', public.crm_credit_balance(k.id, b.currency)) order by b.currency), '[]')
                       from (select distinct c.currency from public.crm_credits c where c.client_id = k.id) b)
        ) order by public.crm_referral_successful(k.id) desc, k.name), '[]')
      from public.crm_clients k where exists (select 1 from public.crm_referrals r where r.referrer_client_id = k.id)),
    'clients', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by lower(k.name)), '[]') from public.crm_clients k),
    'leads', (
      select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', k.name, 'received_at', l.received_at) order by l.received_at desc), '[]')
      from public.crm_leads l join public.crm_clients k on k.id = l.client_id
      where l.archived_at is null and not public.crm_referral_taken(l.client_id, null)
        and not exists (select 1 from public.crm_referrals r where r.referred_lead_id = l.id)));
end $$;

-- ---------------------------------------------------------------------------
-- Today: the 0023 work list with two changes:
--   * "Care period ends" stops once the "Offer care plan" step is ticked or the project has a care plan;
--   * new "Care plan ends" item from 14 days before a plan's end/renewal date.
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
      and not exists (select 1 from public.crm_project_steps a where a.project_id = p.id and a.step_key = 'care_plan' and a.done_at is not null)
      and not exists (select 1 from public.crm_care_plans cp where cp.project_id = p.id)
    union all
    select 'care_end:' || cp.id || ':' || cp.ends_on, 'care', 'Care plan ends: ' || k.name,
           cp.covers || ' · renew it, or end it on the client page', cp.ends_on, cp.client_id, null, cp.project_id
    from public.crm_care_plans cp join public.crm_clients k on k.id = cp.client_id, d
    where cp.status in ('active', 'paused') and cp.ends_on <= d.today + 14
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
-- Who may call what
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_care_next_date', 'crm_care_payment_add', 'crm_care_on_paid', 'crm_care_plan_add',
      'crm_care_plan_save', 'crm_care_plan_set', 'crm_care_plan_delete', 'crm_care_free_month', 'crm_care_view',
      'crm_referral_view', 'crm_due_items_work', 'crm_fill_phase')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    -- Trigger functions are never called directly.
    if f.proname not in ('crm_care_on_paid', 'crm_fill_phase') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: care_tables 1, care_functions 7, open_to_public 0, care_payments_allowed true.
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'crm_care_plans' and rowsecurity) as care_tables,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('crm_care_payment_add', 'crm_care_plan_add', 'crm_care_plan_save',
       'crm_care_plan_set', 'crm_care_plan_delete', 'crm_care_free_month', 'crm_care_view')) as care_functions,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'crm_care%' and has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
  (select pg_get_constraintdef(c.oid) like '%care%' from pg_constraint c where c.conrelid = 'public.crm_payments'::regclass and c.conname = 'crm_payments_kind_check') as care_payments_allowed;

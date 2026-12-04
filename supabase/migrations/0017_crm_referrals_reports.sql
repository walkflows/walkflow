-- WALKFLOW CRM, step 7: referrals and reports.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0016.
-- It adds functions whose names start with "crm_", three triggers and two settings. No table or data is changed or
-- deleted. Everything runs in one transaction. Safe to run twice.
--
-- Reward rules:
--   * Any client can refer a new business.
--   * When the referred client's deposit is recorded as paid, the referrer earns 15% of the referred client's first
--     project price, as a note of credit toward their next project. It is never paid out as cash.
--   * Levels by successful referrals: Member (1), Partner (3), Ambassador (5 or more).
--   * The welcome discount for the referred client is a setting; 0 means none has been decided.

begin;

do $$
begin
  if to_regprocedure('public.crm_payment_plan(uuid)') is null then
    raise exception 'Stop: run 0016_crm_money.sql first.';
  end if;
end $$;

insert into public.crm_settings (key, value, note) values
  ('referral_credit_percent', '15', 'Credit for the referrer, as a share of the referred client''s first project price'),
  ('welcome_discount_percent', '0', 'Discount for a referred client on their first project; 0 = none')
on conflict (key) do nothing;

create or replace function public.crm_referral_tier(p_count integer)
returns text language sql immutable set search_path = '' as $$
  select case when p_count >= 5 then 'Ambassador' when p_count >= 3 then 'Partner' when p_count >= 1 then 'Member' end
$$;

create or replace function public.crm_referral_successful(p_referrer uuid)
returns integer language sql stable set search_path = '' as $$
  select count(*)::integer from public.crm_referrals r where r.referrer_client_id = p_referrer and r.status in ('qualified', 'rewarded')
$$;

-- Brings one referral up to date with what is recorded: deposit paid or not, and the first project's price.
create or replace function public.crm_referral_check(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  r        public.crm_referrals;
  c        public.crm_credits;
  q        public.crm_projects;
  v_client uuid;
  v_name   text;
  v_paid   boolean;
  v_amount numeric;
begin
  select * into r from public.crm_referrals where id = p_id for update;
  if not found or r.status = 'void' then return; end if;
  select l.client_id, k.name into v_client, v_name from public.crm_leads l join public.crm_clients k on k.id = l.client_id where l.id = r.referred_lead_id;
  if v_client is null then return; end if;
  perform 1 from public.crm_clients where id = r.referrer_client_id for update;
  v_paid := exists (select 1 from public.crm_payments x where x.client_id = v_client and x.kind = 'deposit' and x.paid_on is not null);
  select * into c from public.crm_credits where referral_id = r.id and entry = 'earned' limit 1;

  if v_paid and c.id is null then
    update public.crm_referrals set status = 'qualified', tier = public.crm_referral_tier(public.crm_referral_successful(r.referrer_client_id) + case when r.status = 'pending' then 1 else 0 end) where id = r.id;
    select * into q from public.crm_projects p where p.client_id = v_client and p.status <> 'cancelled' order by p.created_at, p.id limit 1;
    if q.price_amount is null or q.currency is null then return; end if;
    v_amount := round(q.price_amount * public.crm_money_number_setting('referral_credit_percent', 15) / 100.0, 2);
    if v_amount <= 0 then return; end if;
    insert into public.crm_credits (client_id, referral_id, entry, amount, currency) values (r.referrer_client_id, r.id, 'earned', v_amount, q.currency);
    update public.crm_referrals set status = 'rewarded' where id = r.id;
    perform public.crm_money_note(r.referrer_client_id, null, 'Referral credit earned: ' || q.currency || ' ' || v_amount || ' for referring ' || v_name || '.');
  elsif not v_paid and c.id is not null then
    -- The deposit was marked unpaid or removed. Take the credit back only if none of it has been used.
    if public.crm_credit_balance(r.referrer_client_id, c.currency) >= c.amount then
      delete from public.crm_credits where id = c.id;
      update public.crm_referrals set status = 'pending', tier = null where id = r.id;
      perform public.crm_money_note(r.referrer_client_id, null, 'Referral credit taken back: ' || v_name || ' has no paid deposit any more.');
    else
      perform public.crm_money_note(r.referrer_client_id, null, 'Check the referral credit for ' || v_name || ': the deposit is no longer paid but the credit has been used.');
    end if;
  elsif not v_paid and r.status <> 'pending' then
    update public.crm_referrals set status = 'pending', tier = null where id = r.id;
  end if;
end $$;

create or replace function public.crm_referral_check_client(p_client uuid, p_only text)
returns void language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  for v_id in
    select r.id from public.crm_referrals r join public.crm_leads l on l.id = r.referred_lead_id
    where l.client_id = p_client and r.status <> 'void' and (p_only is null or r.status = p_only)
  loop
    perform public.crm_referral_check(v_id);
  end loop;
end $$;

-- Triggers: a deposit recorded (or undone) and a first price typed in both update the referral by themselves.
create or replace function public.crm_referral_on_payment()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.kind = 'deposit' and old.paid_on is not null then perform public.crm_referral_check_client(old.client_id, null); end if;
  elsif new.kind = 'deposit' or (tg_op = 'UPDATE' and old.kind = 'deposit') then
    perform public.crm_referral_check_client(new.client_id, null);
  end if;
  return null;
end $$;

create or replace function public.crm_referral_on_project()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform public.crm_referral_check_client(new.client_id, 'qualified');
  return null;
end $$;

-- Removing a referral's credit by hand cancels that referral, so the credit does not quietly come back.
create or replace function public.crm_referral_on_credit_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.crm_referrals set status = 'void', tier = null where id = old.referral_id;
  return null;
end $$;

drop trigger if exists crm_payments_referral on public.crm_payments;
create trigger crm_payments_referral after insert or update or delete on public.crm_payments
  for each row execute function public.crm_referral_on_payment();
drop trigger if exists crm_projects_referral on public.crm_projects;
create trigger crm_projects_referral after insert or update of price_amount, currency, status on public.crm_projects
  for each row execute function public.crm_referral_on_project();
drop trigger if exists crm_credits_referral on public.crm_credits;
create trigger crm_credits_referral after delete on public.crm_credits
  for each row when (old.referral_id is not null) execute function public.crm_referral_on_credit_delete();

-- ---------------------------------------------------------------------------
-- Recording referrals
-- ---------------------------------------------------------------------------
-- Is this client already counted as referred by someone (apart from the referral p_except)?
create or replace function public.crm_referral_taken(p_client uuid, p_except uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.crm_referrals r join public.crm_leads l on l.id = r.referred_lead_id
    where l.client_id = p_client and r.status <> 'void' and r.id is distinct from p_except)
$$;

create or replace function public.crm_referral_add(p_referrer uuid, p_lead uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_client   uuid;
  v_name     text;
  v_referrer text;
  v_id       uuid;
begin
  perform public.crm_require_owner();
  select name into v_referrer from public.crm_clients where id = p_referrer for update;
  select l.client_id, k.name into v_client, v_name from public.crm_leads l join public.crm_clients k on k.id = l.client_id where l.id = p_lead;
  if v_referrer is null or v_client is null then return false; end if;
  if v_client = p_referrer then raise exception 'A client cannot refer themselves.'; end if;
  if exists (select 1 from public.crm_referrals r where r.referred_lead_id = p_lead) or public.crm_referral_taken(v_client, null) then
    raise exception 'This business is already recorded as referred.';
  end if;
  insert into public.crm_referrals (referrer_client_id, referred_lead_id) values (p_referrer, p_lead) returning id into v_id;
  perform public.crm_money_note(p_referrer, null, 'Referred ' || v_name || ' to WALKFLOW.');
  perform public.crm_money_note(v_client, null, 'Referred by ' || v_referrer || '.');
  perform public.crm_referral_check(v_id);
  return true;
end $$;

-- p_on false cancels a referral (its unused credit is removed); true brings a cancelled one back.
create or replace function public.crm_referral_set(p_id uuid, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
declare
  r        public.crm_referrals;
  c        public.crm_credits;
  v_client uuid;
begin
  perform public.crm_require_owner();
  select * into r from public.crm_referrals where id = p_id for update;
  if not found then return false; end if;
  if p_on then
    if r.status <> 'void' then return true; end if;
    select l.client_id into v_client from public.crm_leads l where l.id = r.referred_lead_id;
    if v_client is null then raise exception 'The referred lead has been deleted. Delete this referral instead.'; end if;
    if public.crm_referral_taken(v_client, r.id) then raise exception 'This business is already recorded as referred.'; end if;
    update public.crm_referrals set status = 'pending' where id = r.id;
    perform public.crm_referral_check(r.id);
  else
    perform 1 from public.crm_clients where id = r.referrer_client_id for update;
    for c in select * from public.crm_credits where referral_id = r.id and entry = 'earned' loop
      if public.crm_credit_balance(r.referrer_client_id, c.currency) < c.amount then
        raise exception 'This credit has been used. Remove the "used" entry on the referrer''s Money page first.';
      end if;
      delete from public.crm_credits where id = c.id;
    end loop;
    update public.crm_referrals set status = 'void', tier = null where id = r.id;
  end if;
  return true;
end $$;

create or replace function public.crm_referral_delete(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  perform 1 from public.crm_referrals where id = p_id for update;
  if not found then return false; end if;
  if exists (select 1 from public.crm_credits c where c.referral_id = p_id) then raise exception 'Cancel the referral first, so its credit is removed.'; end if;
  delete from public.crm_referrals where id = p_id;
  return true;
end $$;

create or replace function public.crm_referral_welcome(p_percent integer)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if p_percent is null or p_percent < 0 or p_percent > 50 then raise exception 'Enter a whole number from 0 to 50.'; end if;
  update public.crm_settings set value = to_jsonb(p_percent) where key = 'welcome_discount_percent';
  return found;
end $$;

create or replace function public.crm_referral_json(r public.crm_referrals)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'status', r.status, 'created_at', r.created_at,
    'referrer_id', r.referrer_client_id,
    'referrer_name', (select k.name from public.crm_clients k where k.id = r.referrer_client_id),
    'lead_id', r.referred_lead_id,
    'referred_name', (select k.name from public.crm_leads l join public.crm_clients k on k.id = l.client_id where l.id = r.referred_lead_id),
    'credit', (select jsonb_build_object('amount', c.amount, 'currency', c.currency) from public.crm_credits c where c.referral_id = r.id and c.entry = 'earned' limit 1))
$$;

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

-- For one lead's page: its referral if any, and who could have referred it.
create or replace function public.crm_referral_lead(p_lead uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_client uuid;
begin
  perform public.crm_require_owner();
  select l.client_id into v_client from public.crm_leads l where l.id = p_lead;
  if v_client is null then return null; end if;
  return jsonb_build_object(
    'welcome', public.crm_money_number_setting('welcome_discount_percent', 0),
    'referral', (select public.crm_referral_json(r) from public.crm_referrals r where r.referred_lead_id = p_lead),
    'taken', public.crm_referral_taken(v_client, null),
    'clients', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by lower(k.name)), '[]') from public.crm_clients k where k.id <> v_client));
end $$;

-- ---------------------------------------------------------------------------
-- Reports. p_from null means everything. Currencies are never converted or added together.
-- ---------------------------------------------------------------------------
create or replace function public.crm_report(p_from date)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_today date := public.crm_today();
  v_from  date := coalesce(p_from, date '2000-01-01');
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'today', v_today,
    'sources', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.leads desc, t.name), '[]') from (
        select s.name,
          count(*) as leads,
          count(*) filter (where g.outcome = 'won') as won,
          count(*) filter (where g.outcome = 'lost') as lost,
          count(*) filter (where g.outcome = 'open') as open
        from public.crm_leads l
        join public.crm_lead_sources s on s.key = l.source_key
        join public.crm_pipeline_stages g on g.key = l.stage_key
        where (l.received_at at time zone 'Africa/Lagos')::date >= v_from
        group by s.name) t),
    'money', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.currency), '[]') from (
        select m.currency, sum(m.received) as received, sum(m.fees) as fees, sum(m.costs) as costs, sum(m.received) - sum(m.fees) - sum(m.costs) as left_over
        from (
          select x.currency, x.amount as received, coalesce(x.fee_amount, 0) as fees, 0::numeric as costs
          from public.crm_payments x where x.paid_on >= v_from
          union all
          select k.currency, 0, 0, k.amount from public.crm_project_costs k where coalesce(k.spent_on, (k.created_at at time zone 'Africa/Lagos')::date) >= v_from
        ) m group by m.currency) t),
    -- Money received in each of the last 12 months, whatever period is chosen above.
    'months', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.currency, t.month desc), '[]') from (
        select x.currency, to_char(date_trunc('month', x.paid_on), 'YYYY-MM-DD') as month, sum(x.amount) as received
        from public.crm_payments x
        where x.paid_on >= (date_trunc('month', v_today) - interval '11 months')::date
        group by x.currency, date_trunc('month', x.paid_on)) t),
    'referrals', jsonb_build_object(
      'recorded', (select count(*) from public.crm_referrals r where r.status <> 'void' and (r.created_at at time zone 'Africa/Lagos')::date >= v_from),
      'successful', (select count(*) from public.crm_referrals r where r.status in ('qualified', 'rewarded') and (r.created_at at time zone 'Africa/Lagos')::date >= v_from)),
    -- What is late right now: the same rules as the Today screen, so "Done" and "Snooze" are respected.
    'overdue', (select coalesce(jsonb_agg(to_jsonb(i) order by i.due_on, i.title), '[]') from public.crm_due_items() i where i.due_on < v_today));
end $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'crm_referral_tier', 'crm_referral_successful', 'crm_referral_check', 'crm_referral_check_client', 'crm_referral_on_payment',
      'crm_referral_on_project', 'crm_referral_on_credit_delete', 'crm_referral_taken', 'crm_referral_add', 'crm_referral_set',
      'crm_referral_delete', 'crm_referral_welcome', 'crm_referral_json', 'crm_referral_view', 'crm_referral_lead', 'crm_report')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown in the SQL editor after a successful run. Expected: 16 functions, 0 open to the public key.
select count(*) as crm_referral_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'crm_referral_tier', 'crm_referral_successful', 'crm_referral_check', 'crm_referral_check_client', 'crm_referral_on_payment',
  'crm_referral_on_project', 'crm_referral_on_credit_delete', 'crm_referral_taken', 'crm_referral_add', 'crm_referral_set',
  'crm_referral_delete', 'crm_referral_welcome', 'crm_referral_json', 'crm_referral_view', 'crm_referral_lead', 'crm_report');

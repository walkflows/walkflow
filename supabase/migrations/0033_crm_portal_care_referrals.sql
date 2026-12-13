-- WALKFLOW client portal, step P6: care plan, review request, referrals, and the booking page link.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0032.
-- Changes only functions (no table, no data). Everything runs in one transaction. Safe to run twice.
--
-- What it adds (all for the signed-in client's OWN records only):
--   * portal_care():      their active or paused care plans (what is covered, price, billing, renewal, next payment). Never your notes.
--   * portal_review():    projects you asked for a review on, and whether it came back (so a "Leave a review" card can show).
--   * portal_referrals(): how many businesses they referred, their level, their credit balance, and the rules from your settings.
--                         Never the names of the people they referred.
--   * portal_booking():   the booking page link you already keep in the CRM settings (empty if none or not https).
--   * "Preview as client" now includes care, review and referrals, built by the same rules.
-- Nothing is ever emailed by this file.

begin;

do $$
begin
  if to_regprocedure('public.portal_invoice(uuid)') is null then
    raise exception 'Stop: run 0029 to 0032 first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Internal "work" functions: given a client id, return what that client may see.
-- ---------------------------------------------------------------------------
create or replace function public.crm_portal_care_work(p_client uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'covers', c.covers, 'billing', c.billing, 'price', c.price, 'currency', c.currency,
      'starts_on', c.starts_on, 'ends_on', c.ends_on, 'status', c.status,
      'next_payment', (select jsonb_build_object('amount', x.amount, 'currency', x.currency, 'due_on', x.due_on)
                       from public.crm_payments x where x.care_plan_id = c.id and x.paid_on is null order by x.due_on limit 1),
      'project_name', (select q.name from public.crm_projects q where q.id = c.project_id and q.shared and q.archived_at is null))
    order by case c.status when 'active' then 0 else 1 end, c.created_at desc), '[]')
  from public.crm_care_plans c
  where c.client_id = p_client and c.status in ('active', 'paused');
$$;

create or replace function public.crm_portal_review_work(p_client uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('project_name', t.name, 'asked_on', t.review_asked_on, 'result', t.review_result, 'review_on', t.review_on)
                            order by t.review_asked_on desc), '[]')
  from (select p.name, p.review_asked_on, p.review_result, p.review_on
        from public.crm_projects p
        where p.client_id = p_client and p.shared and p.archived_at is null and p.status <> 'cancelled'
          and p.review_asked_on is not null and p.review_result is distinct from 'declined'
        order by p.review_asked_on desc limit 3) t;
$$;

create or replace function public.crm_portal_referrals_work(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_ok integer := public.crm_referral_successful(p_client);
begin
  return jsonb_build_object(
    'percent', public.crm_money_number_setting('referral_credit_percent', 15),
    'welcome_percent', public.crm_money_number_setting('welcome_discount_percent', 0),
    'successful', v_ok,
    'pending', (select count(*) from public.crm_referrals r where r.referrer_client_id = p_client and r.status = 'pending'),
    'tier', public.crm_referral_tier(v_ok),
    'next_tier', case when v_ok < 1 then jsonb_build_object('name', 'Member', 'at', 1)
                      when v_ok < 3 then jsonb_build_object('name', 'Partner', 'at', 3)
                      when v_ok < 5 then jsonb_build_object('name', 'Ambassador', 'at', 5) end,
    'balances', (select coalesce(jsonb_agg(jsonb_build_object('currency', b.currency, 'amount', b.amount) order by b.currency), '[]')
                 from (select d.currency, public.crm_credit_balance(p_client, d.currency) as amount
                       from (select distinct c.currency from public.crm_credits c where c.client_id = p_client) d) b
                 where b.amount <> 0));
end $$;

-- ---------------------------------------------------------------------------
-- What the signed-in client may call
-- ---------------------------------------------------------------------------
create or replace function public.portal_care()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_care_work(v.client_id);
end $$;

create or replace function public.portal_review()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_review_work(v.client_id);
end $$;

create or replace function public.portal_referrals()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_referrals_work(v.client_id);
end $$;

-- The booking page link you keep in the CRM settings (Automation). Only a real https link is returned; otherwise null.
create or replace function public.portal_booking()
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v public.crm_portal_access := public.crm_portal_who();
  l text := nullif(btrim(coalesce(public.crm_setting_text('booking_page_link'), '')), '');
begin
  return case when l ~ '^https://[^[:space:]]+$' then l end;
end $$;

-- "Preview as client" (owner only): the same rules, now with care, review and referrals.
create or replace function public.crm_portal_preview(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if not exists (select 1 from public.crm_clients c where c.id = p_client) then return null; end if;
  return jsonb_build_object(
    'home', public.crm_portal_home_work(p_client),
    'projects', (select coalesce(jsonb_agg(public.crm_portal_project_work(p_client, p.id) order by p.created_at desc), '[]')
                 from public.crm_projects p where p.client_id = p_client and p.shared and p.archived_at is null),
    'invoices', public.crm_portal_invoices_work(p_client),
    'files', public.crm_portal_files_work(p_client),
    'meetings', public.crm_portal_meetings_work(p_client),
    'care', public.crm_portal_care_work(p_client),
    'review', public.crm_portal_review_work(p_client),
    'referrals', public.crm_portal_referrals_work(p_client));
end $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_portal_care_work', 'crm_portal_review_work', 'crm_portal_referrals_work',
      'portal_care', 'portal_review', 'portal_referrals', 'portal_booking', 'crm_portal_preview')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'portal\_%' or f::text like 'crm\_portal\_preview%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: 8 functions, open_to_public 0, client_callable 5
-- (portal_care, portal_review, portal_referrals, portal_booking, and the owner-only crm_portal_preview, which refuses anyone who is not the owner).
select count(*) as p6_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')) as client_callable
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_portal_care_work', 'crm_portal_review_work', 'crm_portal_referrals_work',
  'portal_care', 'portal_review', 'portal_referrals', 'portal_booking', 'crm_portal_preview');

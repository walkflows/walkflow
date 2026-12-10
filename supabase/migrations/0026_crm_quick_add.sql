-- WALKFLOW CRM, step 11E: "Add client from off-site" in one form.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0025.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
-- No table changes and no data changes: it only adds one function.
--
-- crm_quick_add creates, in one all-or-nothing step, for work agreed outside the website (WhatsApp, referral, Upwork...):
--   the lead (moved to Won), the client and contact (or uses the client you started from), the project, and its Phase 1
--   with scope, price, deposit % and dates. The client is converted only if you choose "Client" in the form.
-- It reuses the existing functions (crm_lead_add, crm_project_add, crm_phase_save, crm_client_convert), so every rule
-- they already apply still applies. The same form sent twice creates one of everything.

begin;

do $$
begin
  if to_regprocedure('public.crm_client_convert(uuid)') is null then
    raise exception 'Stop: run 0025 first.';
  end if;
end $$;

create or replace function public.crm_quick_add(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_name    text := nullif(btrim(coalesce(p ->> 'project_name', '')), '');
  v_status  text := coalesce(nullif(p ->> 'status', ''), 'prospect');
  v_lead    jsonb;
  v_lead_id uuid;
  v_project uuid;
  v_phase   uuid;
  v_client  uuid;
begin
  perform public.crm_require_owner();
  if v_name is null then raise exception 'A project name is required.' using errcode = 'check_violation'; end if;
  if v_status not in ('prospect', 'client') then raise exception 'Choose prospect or client.' using errcode = 'check_violation'; end if;

  -- 1. The lead (and, when new, the client and contact). The price is its value; the scope is what they need.
  v_lead := public.crm_lead_add(p || jsonb_build_object('value_amount', coalesce(p ->> 'price_amount', ''), 'message', coalesce(p ->> 'scope', ''),
                                                       'follow_up_on', '', 'next_action', ''));
  v_lead_id := (v_lead ->> 'id')::uuid;
  if (v_lead ->> 'repeat')::boolean then
    -- The same form sent again: everything was already created the first time.
    select id into v_project from public.crm_projects where lead_id = v_lead_id order by created_at limit 1;
    if v_project is not null then return jsonb_build_object('id', v_project, 'repeat', true); end if;
  end if;

  -- 2. The project (the lead moves to Won, "Client accepts" is ticked, Phase 1 is created).
  v_project := (public.crm_project_add(jsonb_build_object('lead_id', v_lead_id, 'name', v_name, 'service', coalesce(p ->> 'service', ''),
                 'price_amount', coalesce(p ->> 'price_amount', ''), 'currency', coalesce(p ->> 'currency', ''),
                 'starts_on', coalesce(p ->> 'starts_on', ''), 'due_on', coalesce(p ->> 'due_on', ''))) ->> 'id')::uuid;
  if v_project is null then raise exception 'The project could not be created. Refresh the page.' using errcode = 'P0001'; end if;

  -- 3. Phase 1 gets the scope, price, deposit % and dates from the form.
  select id into v_phase from public.crm_project_phases where project_id = v_project and number = 1;
  perform public.crm_phase_save(v_phase, jsonb_build_object('name', 'Phase 1', 'scope', coalesce(p ->> 'scope', ''),
            'price_amount', coalesce(p ->> 'price_amount', ''), 'currency', coalesce(p ->> 'currency', ''),
            'deposit_percent', coalesce(nullif(p ->> 'deposit_percent', ''), '50'),
            'starts_on', coalesce(p ->> 'starts_on', ''), 'due_on', coalesce(p ->> 'due_on', '')));

  -- 4. Client or prospect, as chosen.
  select client_id into v_client from public.crm_projects where id = v_project;
  if v_status = 'client' then perform public.crm_client_convert(v_client); end if;

  return jsonb_build_object('id', v_project, 'repeat', false, 'matched', coalesce((v_lead ->> 'matched')::boolean, false));
end $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'crm_quick_add'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: quick_add 1, open_to_public 0.
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'crm_quick_add') as quick_add,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'crm_quick_add' and has_function_privilege('anon', p.oid, 'execute')) as open_to_public;

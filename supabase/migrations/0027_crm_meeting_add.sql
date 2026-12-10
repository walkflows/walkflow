-- WALKFLOW CRM, step 11F: add a meeting by hand (a call or chat agreed outside the booking page).
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0026.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
-- No table changes and no data changes: it only adds one function.
--
-- crm_meeting_add saves one meeting for a lead, a client or a project. The date and time are Lagos time.
-- A meeting in the future is "scheduled" (it then shows on Today the day before); one in the past is recorded as done.
-- The same meeting saved twice (same client, same start, same kind) is kept once.

begin;

do $$
begin
  if to_regprocedure('public.crm_quick_add(jsonb)') is null then
    raise exception 'Stop: run 0026 first.';
  end if;
end $$;

create or replace function public.crm_meeting_add(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_project uuid := nullif(p ->> 'project_id', '')::uuid;
  v_lead    uuid := nullif(p ->> 'lead_id', '')::uuid;
  v_client  uuid := nullif(p ->> 'client_id', '')::uuid;
  v_kind    text := coalesce(nullif(p ->> 'kind', ''), 'other');
  v_mode    text := coalesce(nullif(p ->> 'mode', ''), 'call');
  v_minutes integer := coalesce(nullif(p ->> 'minutes', '')::integer, 30);
  v_note    text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  v_link    text := nullif(btrim(coalesce(p ->> 'meet_link', '')), '');
  v_starts  timestamptz;
  v_id      uuid;
begin
  perform public.crm_require_owner();
  if v_project is not null then
    select client_id, coalesce(v_lead, lead_id) into v_client, v_lead from public.crm_projects where id = v_project;
    if not found then return null; end if;
  elsif v_lead is not null then
    select client_id into v_client from public.crm_leads where id = v_lead;
    if not found then return null; end if;
  elsif v_client is null or not exists (select 1 from public.crm_clients where id = v_client) then
    return null;
  end if;
  if v_kind not in ('discovery', 'review', 'handover', 'other') then raise exception 'Choose the kind of meeting from the list.' using errcode = 'check_violation'; end if;
  if v_mode not in ('call', 'chat') then raise exception 'Choose call or chat.' using errcode = 'check_violation'; end if;
  if v_minutes not between 5 and 480 then raise exception 'Choose a length from the list.' using errcode = 'check_violation'; end if;
  if coalesce(p ->> 'on', '') = '' or coalesce(p ->> 'at', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Enter the date and the time.' using errcode = 'check_violation';
  end if;
  v_starts := ((p ->> 'on')::date + (p ->> 'at')::time) at time zone 'Africa/Lagos';

  select id into v_id from public.crm_meetings
  where client_id = v_client and starts_at = v_starts and kind = v_kind and status <> 'cancelled' limit 1;
  if found then return jsonb_build_object('id', v_id, 'repeat', true); end if;

  insert into public.crm_meetings (client_id, lead_id, project_id, kind, mode, status, starts_at, ends_at, meet_link, note)
  values (v_client, v_lead, v_project, v_kind, v_mode, case when v_starts > now() then 'scheduled' else 'completed' end,
          v_starts, v_starts + make_interval(mins => v_minutes), v_link, v_note)
  returning id into v_id;

  insert into public.crm_activities (client_id, lead_id, project_id, kind, summary)
  values (v_client, v_lead, v_project, 'system',
          'Meeting added by hand: ' || initcap(v_kind) || ' ' || v_mode || ', '
          || to_char(v_starts at time zone 'Africa/Lagos', 'FMDD Mon YYYY, HH24:MI') || ' Lagos time'
          || case when v_starts > now() then '.' else ' (already happened).' end);
  return jsonb_build_object('id', v_id, 'repeat', false);
end $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'crm_meeting_add'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: meeting_add 1, open_to_public 0.
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'crm_meeting_add') as meeting_add,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'crm_meeting_add' and has_function_privilege('anon', p.oid, 'execute')) as open_to_public;

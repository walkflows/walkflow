-- WALKFLOW CRM: delete a project or a client for good.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0014.
-- Running it changes no data. It only adds two functions. Everything runs in one transaction. Safe to run twice.
--
-- Anything with money records (proposals, contracts, invoices, payments, credits, referrals) is never deleted here.

begin;

do $$
begin
  if to_regprocedure('public.crm_lead_delete(uuid)') is null then
    raise exception 'Stop: run 0014_crm_lead_delete.sql first.';
  end if;
end $$;

-- Removes a project with its steps, tasks, notes, history, saved links and reminders.
-- The client and the lead stay. Calls stay with the client.
create or replace function public.crm_project_delete(p_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v public.crm_projects;
begin
  perform public.crm_require_owner();
  select * into v from public.crm_projects where id = p_id for update;
  if not found then return null; end if;
  if exists (select 1 from public.crm_documents d where d.project_id = p_id)
     or exists (select 1 from public.crm_payments x where x.project_id = p_id) then
    raise exception 'This project has money records.' using errcode = 'restrict_violation';
  end if;
  delete from public.crm_activities where project_id = p_id;
  delete from public.crm_files where project_id = p_id;
  delete from public.crm_projects where id = p_id;
  return jsonb_build_object('deleted', true);
end $$;

-- Removes a client with everything attached: contacts, leads, projects, calls, notes, history and links.
create or replace function public.crm_client_delete(p_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_events jsonb;
begin
  perform public.crm_require_owner();
  -- Not while n8n is adding something.
  perform pg_advisory_xact_lock(hashtext('crm_intake'));
  perform 1 from public.crm_clients where id = p_id for update;
  if not found then return null; end if;
  if exists (select 1 from public.crm_documents x where x.client_id = p_id)
     or exists (select 1 from public.crm_payments x where x.client_id = p_id)
     or exists (select 1 from public.crm_credits x where x.client_id = p_id)
     or exists (select 1 from public.crm_referrals x where x.referrer_client_id = p_id) then
    raise exception 'This client has money or referral records.' using errcode = 'restrict_violation';
  end if;

  -- Their calendar bookings must not be imported again.
  select coalesce(jsonb_agg(e.id), '[]') into v_events from (
    select m.calendar_event_id as id from public.crm_meetings m
    where m.calendar_event_id is not null
      and (m.client_id = p_id or m.lead_id in (select l.id from public.crm_leads l where l.client_id = p_id))
    union
    select l.external_ref from public.crm_leads l where l.client_id = p_id and l.source_key = 'booking' and l.external_ref is not null
  ) e;

  delete from public.crm_meetings m where m.client_id = p_id or m.lead_id in (select l.id from public.crm_leads l where l.client_id = p_id);
  delete from public.crm_projects where client_id = p_id;
  delete from public.crm_clients where id = p_id;

  if jsonb_array_length(v_events) > 0 then
    insert into public.crm_settings (key, value) values ('ignored_calendar_events', v_events)
    on conflict (key) do update set value = public.crm_settings.value || excluded.value;
  end if;
  return jsonb_build_object('deleted', true);
end $$;

revoke all on function public.crm_project_delete(uuid) from public, anon;
revoke all on function public.crm_client_delete(uuid) from public, anon;
grant execute on function public.crm_project_delete(uuid) to authenticated;
grant execute on function public.crm_client_delete(uuid) to authenticated;

commit;

-- Shown in the SQL editor after a successful run. Expected: 2 functions, 0 open to the public key.
select count(*) as crm_delete_more_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_project_delete', 'crm_client_delete');

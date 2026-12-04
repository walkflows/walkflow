-- WALKFLOW CRM: delete a lead for good.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0012.
-- Running it changes no data. It adds one function and updates the n8n door (crm_intake) so that a calendar booking
-- belonging to a deleted lead is not imported again. Everything runs in one transaction. Safe to run twice.

begin;

do $$
begin
  if to_regprocedure('public.crm_intake(text, jsonb)') is null or to_regprocedure('public.crm_project_add(jsonb)') is null then
    raise exception 'Stop: run 0011_crm_intake.sql and 0012_crm_projects.sql first.';
  end if;
end $$;

-- Permanently removes a lead with its notes, timeline entries, tasks, reminders and calls.
--   * Anything that belongs to a project stays with the project.
--   * The client profile is removed too, but only when nothing else at all is attached to it.
create or replace function public.crm_lead_delete(p_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  l        public.crm_leads;
  v_events jsonb;
  v_gone   boolean := false;
begin
  perform public.crm_require_owner();
  -- Not while n8n is adding something.
  perform pg_advisory_xact_lock(hashtext('crm_intake'));
  select * into l from public.crm_leads where id = p_id for update;
  if not found then return null; end if;

  select coalesce(jsonb_agg(m.calendar_event_id), '[]') into v_events
  from public.crm_meetings m where m.lead_id = p_id and m.project_id is null and m.calendar_event_id is not null;
  if l.source_key = 'booking' and l.external_ref is not null then
    v_events := v_events || to_jsonb(l.external_ref);
  end if;

  delete from public.crm_meetings where lead_id = p_id and project_id is null;
  delete from public.crm_activities where lead_id = p_id and project_id is null;
  update public.crm_tasks set lead_id = null where lead_id = p_id and project_id is not null;
  update public.crm_internal_notes set lead_id = null where lead_id = p_id and project_id is not null;
  update public.crm_reminders set lead_id = null where lead_id = p_id and project_id is not null;
  delete from public.crm_leads where id = p_id;

  if not exists (select 1 from public.crm_leads x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_projects x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_documents x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_payments x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_credits x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_referrals x where x.referrer_client_id = l.client_id)
     and not exists (select 1 from public.crm_files x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_meetings x where x.client_id = l.client_id and x.lead_id is not null)
     and not exists (select 1 from public.crm_tasks x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_internal_notes x where x.client_id = l.client_id)
     and not exists (select 1 from public.crm_activities x where x.client_id = l.client_id and x.kind not in ('system', 'meeting')) then
    v_events := v_events || (select coalesce(jsonb_agg(m.calendar_event_id), '[]') from public.crm_meetings m
                             where m.client_id = l.client_id and m.calendar_event_id is not null);
    delete from public.crm_clients where id = l.client_id;
    v_gone := true;
  end if;

  if jsonb_array_length(v_events) > 0 then
    insert into public.crm_settings (key, value) values ('ignored_calendar_events', v_events)
    on conflict (key) do update set value = public.crm_settings.value || excluded.value;
  end if;

  return jsonb_build_object('deleted', true, 'client_removed', v_gone);
end $$;

revoke all on function public.crm_lead_delete(uuid) from public, anon;
grant execute on function public.crm_lead_delete(uuid) to authenticated;

-- The same door as in 0011, with one added line: calendar events of deleted leads are ignored.
create or replace function public.crm_intake(p_kind text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_given  text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-crm-key';
  v_source text := case p_kind when 'enquiry' then 'website_form' when 'free_check' then 'free_check' when 'booking' then 'booking' end;
begin
  if v_given is null or not exists (
    select 1 from public.crm_settings s
    where s.key = 'intake_key_hash' and s.value #>> '{}' = encode(sha256(convert_to(v_given, 'UTF8')), 'hex')
  ) then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;
  if v_source is null or p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 20000 then
    raise exception 'Unusable request.' using errcode = 'check_violation';
  end if;
  -- One arrival at a time, so two at once cannot create the same person twice.
  perform pg_advisory_xact_lock(hashtext('crm_intake'));
  if p_kind = 'booking' and exists (select 1 from public.crm_settings s where s.key = 'ignored_calendar_events' and s.value ? (p ->> 'event_id')) then
    return jsonb_build_object('result', 'ignored');
  end if;
  begin
    if p_kind = 'booking' then return public.crm_intake_booking(p); end if;
    return public.crm_intake_lead(v_source, p);
  exception when others then
    insert into public.crm_intake_log (source_key, external_ref, result, problem)
    values (v_source, left(coalesce(p ->> 'external_ref', p ->> 'event_id'), 120), 'failed', left(sqlstate || ' ' || sqlerrm, 500));
    return jsonb_build_object('result', 'failed');
  end;
end $$;

revoke all on function public.crm_intake(text, jsonb) from public, authenticated;
grant execute on function public.crm_intake(text, jsonb) to anon;

commit;

-- Shown in the SQL editor after a successful run. Expected: 2 functions, 1 open to the public key.
select count(*) as crm_delete_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_lead_delete', 'crm_intake');

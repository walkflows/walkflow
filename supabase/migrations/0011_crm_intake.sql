-- WALKFLOW CRM, step 3: automatic intake (website form, free check, calendar bookings).
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0010.
-- It adds only functions whose names start with "crm_". No table or data is changed or deleted.
-- Everything runs in one transaction. Safe to run twice.
--
-- n8n calls ONE function, crm_intake, with the public key plus a secret in the "x-crm-key" header.
-- That secret can only add leads and bookings. It cannot read the CRM. Only a fingerprint of it is stored.
-- The secret itself is created afterwards, in the SQL editor:   select public.crm_new_intake_key();

begin;

do $$
begin
  if to_regprocedure('public.crm_lead_add(jsonb)') is null then
    raise exception 'Stop: run 0010_crm_leads_clients.sql first.';
  end if;
end $$;

-- Makes a new secret and shows it once. Running it again replaces the old one. SQL editor only.
create or replace function public.crm_new_intake_key()
returns text language plpgsql set search_path = '' as $$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.crm_settings (key, value, note)
  values ('intake_key_hash', to_jsonb(encode(sha256(convert_to(v_key, 'UTF8')), 'hex')), 'Fingerprint of the n8n intake secret')
  on conflict (key) do update set value = excluded.value;
  return v_key;
end $$;

-- Finds the client for an arriving person, or creates one. A known email is attached to the existing contact;
-- nothing already saved is changed.
create or replace function public.crm_intake_person(p jsonb, out client_id uuid, out contact_id uuid, out matched boolean)
language plpgsql set search_path = '' as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_name  text := coalesce(nullif(btrim(coalesce(p ->> 'name', '')), ''), v_email, 'Unknown');
begin
  matched := false;
  if v_email is not null then
    select x.client_id, x.id into client_id, contact_id from public.crm_contacts x where x.email = v_email order by x.created_at limit 1;
    if found then matched := true; return; end if;
  end if;
  insert into public.crm_clients (name, website)
  values (left(coalesce(nullif(btrim(coalesce(p ->> 'company', '')), ''), v_name), 300), left(nullif(p ->> 'website', ''), 500))
  returning id into client_id;
  insert into public.crm_contacts (client_id, name, email, whatsapp, job_role, preferred_method, is_primary)
  values (client_id, left(v_name, 300), v_email, left(nullif(p ->> 'whatsapp', ''), 40), left(nullif(p ->> 'job_role', ''), 300),
          case when p ->> 'preferred_method' = 'whatsapp' then 'whatsapp' else 'email' end, true)
  returning id into contact_id;
end $$;

-- One new lead from a form. The same submission sent again creates nothing.
create or replace function public.crm_intake_lead(p_source text, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ref    text := left(nullif(p ->> 'external_ref', ''), 120);
  v_lead   uuid;
  v_person record;
begin
  if v_ref is null then raise exception 'A submission reference is required.' using errcode = 'check_violation'; end if;
  if nullif(btrim(coalesce(p ->> 'name', '')), '') is null or nullif(btrim(coalesce(p ->> 'email', '')), '') is null then
    raise exception 'A name and email are required.' using errcode = 'check_violation';
  end if;
  select id into v_lead from public.crm_leads where source_key = p_source and external_ref = v_ref;
  if found then
    insert into public.crm_intake_log (source_key, external_ref, result, lead_id) values (p_source, v_ref, 'duplicate', v_lead);
    return jsonb_build_object('result', 'duplicate');
  end if;

  select * into v_person from public.crm_intake_person(p);
  insert into public.crm_leads (client_id, contact_id, source_key, external_ref, service, industry, other_industry, start_timing,
                                message, source_page, marketing_consent, marketing_consent_at, next_action, follow_up_at, needs_review)
  values (v_person.client_id, v_person.contact_id, p_source, v_ref, left(nullif(p ->> 'service', ''), 80), left(nullif(p ->> 'industry', ''), 80),
          left(nullif(p ->> 'other_industry', ''), 300), left(nullif(p ->> 'start_timing', ''), 40), left(nullif(p ->> 'message', ''), 5000),
          left(nullif(p ->> 'source_page', ''), 300), (p ->> 'marketing_consent')::boolean,
          case when (p ->> 'marketing_consent')::boolean then now() end,
          case when p ->> 'preferred_method' = 'whatsapp' then 'Message on WhatsApp' else 'Reply by email' end,
          now() + interval '24 hours', v_person.matched)
  returning id into v_lead;

  insert into public.crm_activities (client_id, lead_id, kind, summary)
  select v_person.client_id, v_lead, 'system',
         'Arrived automatically. Source: ' || s.name
         || case when v_person.matched then '. This email was already on file (typed name: ' || left(p ->> 'name', 200) || '), so please check it.' else '' end
  from public.crm_lead_sources s where s.key = p_source;
  insert into public.crm_intake_log (source_key, external_ref, result, lead_id) values (p_source, v_ref, 'created', v_lead);
  return jsonb_build_object('result', 'created');
end $$;

-- One calendar event, sent again and again: new, moved, cancelled or unchanged.
create or replace function public.crm_intake_booking(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_event     text := nullif(p ->> 'event_id', '');
  v_cancelled boolean := coalesce(p ->> 'status', '') = 'cancelled';
  v_start     timestamptz := nullif(p ->> 'starts_at', '')::timestamptz;
  v_end       timestamptz := nullif(p ->> 'ends_at', '')::timestamptz;
  v_link      text := nullif(p ->> 'meet_link', '');
  v_email     text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_when      text;
  m           public.crm_meetings;
  v_person    record;
  v_client    uuid;
  v_lead      uuid;
  v_open      integer := 0;
  v_new_lead  boolean := false;
begin
  if v_event is null or char_length(v_event) > 1024 then raise exception 'An event reference is required.' using errcode = 'check_violation'; end if;
  if v_link is not null and (v_link not like 'https://%' or char_length(v_link) > 500) then v_link := null; end if;
  v_when := to_char(v_start at time zone 'Africa/Lagos', 'FMDD Mon YYYY, HH24:MI') || ' Lagos time';

  select * into m from public.crm_meetings where calendar_event_id = v_event;
  if found then
    if v_cancelled then
      if m.status in ('cancelled', 'completed') then return jsonb_build_object('result', 'unchanged'); end if;
      update public.crm_meetings set status = 'cancelled' where id = m.id;
      update public.crm_leads set next_action = 'Call cancelled: contact them to rebook', follow_up_at = now() where id = m.lead_id;
      insert into public.crm_activities (client_id, lead_id, kind, summary) values (m.client_id, m.lead_id, 'meeting', 'Call cancelled in Google Calendar');
      return jsonb_build_object('result', 'cancelled');
    end if;
    if m.status = 'completed' then return jsonb_build_object('result', 'unchanged'); end if;
    if m.status <> 'cancelled' and m.starts_at is not distinct from v_start and m.ends_at is not distinct from v_end then
      if v_link is null or v_link is not distinct from m.meet_link then return jsonb_build_object('result', 'unchanged'); end if;
      update public.crm_meetings set meet_link = v_link where id = m.id;
      return jsonb_build_object('result', 'updated');
    end if;
    update public.crm_meetings set status = 'rescheduled', starts_at = v_start, ends_at = v_end, meet_link = coalesce(v_link, meet_link) where id = m.id;
    update public.crm_leads set next_action = 'Discovery call booked', follow_up_at = v_start where id = m.lead_id;
    insert into public.crm_activities (client_id, lead_id, kind, summary) values (m.client_id, m.lead_id, 'meeting', 'Call moved to ' || coalesce(v_when, 'a new time'));
    return jsonb_build_object('result', 'moved');
  end if;

  -- Not seen before. Cancelled or already finished events are not worth a lead.
  if v_cancelled or v_start is null or v_end is null or v_end < now() - interval '1 day' then
    return jsonb_build_object('result', 'ignored');
  end if;

  if v_email is not null then
    select x.client_id into v_client from public.crm_contacts x where x.email = v_email order by x.created_at limit 1;
  end if;
  if v_client is not null then
    select count(*)::integer, (array_agg(l.id))[1] into v_open, v_lead
    from public.crm_leads l join public.crm_pipeline_stages s on s.key = l.stage_key
    where l.client_id = v_client and l.archived_at is null and s.outcome = 'open';
  end if;

  if v_open = 0 then
    select * into v_person from public.crm_intake_person(p);
    v_client := v_person.client_id;
    insert into public.crm_leads (client_id, contact_id, source_key, external_ref, stage_key, service, next_action, follow_up_at, needs_review)
    values (v_client, v_person.contact_id, 'booking', left(v_event, 120), 'call_booked', 'Discovery call', 'Discovery call booked', v_start,
            v_person.matched or v_email is null)
    returning id into v_lead;
    v_new_lead := true;
    insert into public.crm_intake_log (source_key, external_ref, result, lead_id) values ('booking', left(v_event, 120), 'created', v_lead);
  elsif v_open = 1 then
    update public.crm_leads set
      stage_key = case when stage_key in ('new', 'contacted') then 'call_booked' else stage_key end,
      next_action = 'Discovery call booked', follow_up_at = v_start, followups_stopped_reason = 'Call booked'
    where id = v_lead;
  else
    -- Several open leads: never guess. Flag them all for the owner.
    v_lead := null;
    update public.crm_leads l set needs_review = true from public.crm_pipeline_stages s
    where s.key = l.stage_key and s.outcome = 'open' and l.client_id = v_client and l.archived_at is null;
  end if;

  insert into public.crm_meetings (client_id, lead_id, kind, mode, status, starts_at, ends_at, calendar_event_id, meet_link)
  values (v_client, v_lead, 'discovery', 'call', 'scheduled', v_start, v_end, v_event, v_link);
  insert into public.crm_activities (client_id, lead_id, kind, summary)
  values (v_client, v_lead, 'meeting', 'Call booked for ' || v_when
          || case when v_open > 1 then '. This person has several open leads, so please check which one it belongs to.' else '' end);
  return jsonb_build_object('result', case when v_new_lead then 'created' else 'linked' end);
end $$;

-- The only door for n8n. It runs with the database owner's rights, so it checks the secret before anything else.
-- p_kind: 'enquiry', 'free_check' or 'booking'. A problem with the data is logged and answered with "failed".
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
  begin
    if p_kind = 'booking' then return public.crm_intake_booking(p); end if;
    return public.crm_intake_lead(v_source, p);
  exception when others then
    insert into public.crm_intake_log (source_key, external_ref, result, problem)
    values (v_source, left(coalesce(p ->> 'external_ref', p ->> 'event_id'), 120), 'failed', left(sqlstate || ' ' || sqlerrm, 500));
    return jsonb_build_object('result', 'failed');
  end;
end $$;

-- The public key may call crm_intake only (and gets nowhere without the secret). Nobody may call the helpers.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_new_intake_key', 'crm_intake_person', 'crm_intake_lead', 'crm_intake_booking', 'crm_intake')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.crm_intake(text, jsonb) to anon;

commit;

-- Shown in the SQL editor after a successful run. Expected: 5 functions, 1 open to the public key.
select count(*) as crm_step3_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_new_intake_key', 'crm_intake_person', 'crm_intake_lead', 'crm_intake_booking', 'crm_intake');

-- WALKFLOW CRM, step 8: automation. Customer emails, follow-ups, reply detection and bookings now live here,
-- instead of in the Google Sheet.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0017.
-- It adds one table (crm_emails), some settings and functions whose names start with "crm_". No data is deleted.
-- Everything runs in one transaction. Safe to run twice.
--
-- NOTHING IS SENT by running this file: the email switch (emails_enabled) stays as it is, which is OFF, and test
-- mode stays ON. You change both on the dashboard's Automation screen.
--
-- n8n uses two doors, both opened by the same secret as before: crm_intake (arrivals) and crm_mail (emails).

begin;

do $$
begin
  if to_regprocedure('public.crm_referral_view()') is null or to_regprocedure('public.crm_alerts(text, jsonb)') is null then
    raise exception 'Stop: run 0013_crm_reminders.sql and 0017_crm_referrals_reports.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The email queue
-- ---------------------------------------------------------------------------
create table if not exists public.crm_emails (
  id           uuid primary key default gen_random_uuid(),
  -- The same email can never be planned, and so never sent, twice.
  dedupe_key   text not null unique check (char_length(dedupe_key) between 1 and 200),
  purpose      text not null check (purpose in ('enquiry_confirmation', 'alert_enquiry', 'enquiry_followup', 'proposal_followup', 'alert_booking')),
  lead_id      uuid references public.crm_leads (id) on delete cascade,
  meeting_id   uuid references public.crm_meetings (id) on delete cascade,
  -- Empty for notes to yourself: their address is read from the settings when they are sent.
  to_email     text check (to_email is null or char_length(to_email) <= 254),
  data         jsonb not null default '{}',
  send_at      timestamptz not null,
  status       text not null default 'waiting' check (status in ('waiting', 'sending', 'sent', 'failed', 'needs_checking', 'cancelled')),
  attempts     integer not null default 0,
  problem      text check (problem is null or char_length(problem) <= 500),
  subject      text,
  body         text,
  sent_to      text,
  is_test      boolean not null default false,
  provider_ref text check (provider_ref is null or char_length(provider_ref) <= 200),
  claimed_at   timestamptz,
  sent_at      timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists crm_emails_due_idx  on public.crm_emails (send_at) where status = 'waiting';
create index if not exists crm_emails_lead_idx on public.crm_emails (lead_id);

alter table public.crm_emails enable row level security;
revoke all on public.crm_emails from public, anon, authenticated;
grant select, insert, update, delete on public.crm_emails to authenticated;
drop policy if exists crm_owner_all on public.crm_emails;
create policy crm_owner_all on public.crm_emails for all to authenticated using ((select public.crm_is_owner())) with check ((select public.crm_is_owner()));
drop trigger if exists crm_touch on public.crm_emails;
create trigger crm_touch before update on public.crm_emails for each row execute function public.crm_touch_updated_at();

-- Added once. Running the file again keeps whatever you have since changed.
insert into public.crm_settings (key, value, note) values
  ('business_name', '"WALKFLOW"', 'Signs the automatic emails'),
  ('booking_page_link', '""', 'Your Google booking page, put into emails. Empty: emails ask the person to reply'),
  ('notification_email', '""', 'Where notes to yourself go. Empty: your dashboard sign-in address'),
  ('test_email', '""', 'Where customer emails go while test mode is on. Empty: the same as above'),
  ('followup_hours_after_enquiry', '"48"', 'Hours after an enquiry, comma separated. Empty: no follow-up'),
  ('followup_hours_after_proposal', '"72"', 'Hours after Proposal sent, comma separated. Empty: no follow-up'),
  ('max_retry_attempts', '3', 'Tries before giving up on an email Gmail refused'),
  ('first_retry_delay_minutes', '5', 'Wait before the first retry; it doubles each time'),
  ('calendar_id', '"primary"', 'Google Calendar to read bookings from. primary = the connected account'),
  ('appointment_title', '"WALKFLOW Discovery Call"', 'Only events with this in the title are bookings')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
create or replace function public.crm_setting_text(p_key text)
returns text language sql stable set search_path = '' as $$
  select coalesce((select s.value #>> '{}' from public.crm_settings s where s.key = p_key), '')
$$;

create or replace function public.crm_setting_on(p_key text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select s.value = 'true'::jsonb from public.crm_settings s where s.key = p_key), false)
$$;

create or replace function public.crm_notify_address()
returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(public.crm_setting_text('notification_email'), ''),
                  (select s.email from public.crm_staff s where s.role = 'owner' and s.active order by s.created_at limit 1))
$$;

create or replace function public.crm_test_address()
returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(public.crm_setting_text('test_email'), ''), public.crm_notify_address())
$$;

-- "48, 120" becomes {48,120}. Anything that is not a number of hours up to 90 days is left out.
create or replace function public.crm_hours(p_key text)
returns integer[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(h order by h), '{}')
  from (select distinct btrim(x)::integer as h
        from unnest(string_to_array(public.crm_setting_text(p_key), ',')) x
        where btrim(x) ~ '^[0-9]{1,4}$' and btrim(x)::integer <= 2160
        order by h limit 5) y
$$;

-- ---------------------------------------------------------------------------
-- Planning
-- ---------------------------------------------------------------------------
-- A website enquiry gets: a confirmation, a note to you, and the follow-ups.
create or replace function public.crm_email_plan_enquiry(p_lead uuid, p jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
  v_data  jsonb;
  h       integer;
  n       integer := 0;
begin
  v_data := jsonb_build_object(
    'name', left(p ->> 'name', 120), 'email', left(v_email, 254), 'company', left(p ->> 'company', 150), 'job_role', left(p ->> 'job_role', 100),
    'website', left(p ->> 'website', 200), 'service', left(p ->> 'service', 80), 'industry', left(p ->> 'industry', 80),
    'other_industry', left(p ->> 'other_industry', 100), 'start_timing', left(p ->> 'start_timing', 40), 'message', left(p ->> 'message', 2000),
    'preferred_method', p ->> 'preferred_method', 'whatsapp', left(p ->> 'whatsapp', 40));
  insert into public.crm_emails (dedupe_key, purpose, lead_id, to_email, data, send_at) values
    ('confirm:' || p_lead, 'enquiry_confirmation', p_lead, v_email, v_data, now()),
    ('alert:' || p_lead, 'alert_enquiry', p_lead, null, v_data, now())
  on conflict (dedupe_key) do nothing;
  foreach h in array public.crm_hours('followup_hours_after_enquiry') loop
    n := n + 1;
    insert into public.crm_emails (dedupe_key, purpose, lead_id, to_email, data, send_at)
    values ('followup:' || p_lead || ':' || n, 'enquiry_followup', p_lead, v_email, v_data, now() + make_interval(hours => h))
    on conflict (dedupe_key) do nothing;
  end loop;
end $$;

-- Moving a lead to "Proposal sent" plans the proposal follow-up. Only for people who came to you through the
-- website, the free check or your booking page; leads you typed in (Upwork, referrals and so on) get nothing.
create or replace function public.crm_email_plan_proposal()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_name  text;
  v_email text;
  h       integer;
  n       integer := 0;
begin
  if new.stage_key <> 'proposal_sent' or old.stage_key = 'proposal_sent' or new.archived_at is not null
     or new.source_key not in ('website_form', 'free_check', 'booking') then
    return null;
  end if;
  select c.name, c.email into v_name, v_email from public.crm_contacts c where c.id = new.contact_id;
  if v_email is null then return null; end if;
  foreach h in array public.crm_hours('followup_hours_after_proposal') loop
    n := n + 1;
    insert into public.crm_emails (dedupe_key, purpose, lead_id, to_email, data, send_at)
    values ('proposal:' || new.id || ':' || n, 'proposal_followup', new.id, v_email, jsonb_build_object('name', v_name), now() + make_interval(hours => h))
    on conflict (dedupe_key) do update
      set status = 'waiting', send_at = excluded.send_at, to_email = excluded.to_email, data = excluded.data, attempts = 0, problem = null
      where public.crm_emails.status = 'cancelled';
  end loop;
  return null;
end $$;
drop trigger if exists crm_email_proposal on public.crm_leads;
create trigger crm_email_proposal after update of stage_key on public.crm_leads for each row execute function public.crm_email_plan_proposal();

-- A booking that could not be tied to one lead for certain gets a note to you.
create or replace function public.crm_email_plan_booking(p_event text)
returns void language plpgsql set search_path = '' as $$
declare
  m public.crm_meetings;
begin
  select * into m from public.crm_meetings where calendar_event_id = p_event;
  if not found or m.lead_id is not null then return; end if;
  insert into public.crm_emails (dedupe_key, purpose, meeting_id, data, send_at)
  values ('booking_check:' || m.id, 'alert_booking', m.id,
          jsonb_build_object('name', (select c.name from public.crm_clients c where c.id = m.client_id),
                             'when', to_char(m.starts_at at time zone 'Africa/Lagos', 'FMDD Mon YYYY, HH24:MI') || ' Lagos time'),
          now())
  on conflict (dedupe_key) do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- Stop rules and wording
-- ---------------------------------------------------------------------------
-- Why a waiting email must not be sent. Empty means: send it.
create or replace function public.crm_email_stop_reason(p_id uuid)
returns text language plpgsql stable set search_path = '' as $$
declare
  e public.crm_emails;
  l public.crm_leads;
  v_stage text;
begin
  select * into e from public.crm_emails where id = p_id;
  if e.purpose = 'alert_booking' then
    if exists (select 1 from public.crm_meetings m where m.id = e.meeting_id and m.status = 'cancelled') then return 'Booking cancelled'; end if;
    return null;
  end if;
  if e.purpose not in ('enquiry_followup', 'proposal_followup') then return null; end if;
  select * into l from public.crm_leads where id = e.lead_id;
  if not found then return 'Lead deleted'; end if;
  select s.name into v_stage from public.crm_pipeline_stages s where s.key = l.stage_key;
  if l.archived_at is not null then return 'Lead archived'; end if;
  if l.followups_paused then return 'Follow-ups paused'; end if;
  if e.purpose = 'enquiry_followup' then
    if l.customer_replied_at is not null then return 'Customer replied'; end if;
    if l.stage_key in ('call_booked', 'proposal_sent', 'won', 'lost') then return 'Lead is at ' || v_stage; end if;
    if l.followups_stopped_reason is not null then return l.followups_stopped_reason; end if;
    if exists (select 1 from public.crm_meetings m where m.client_id = l.client_id and m.status <> 'cancelled' and m.created_at >= l.received_at) then
      return 'Call booked';
    end if;
    return null;
  end if;
  if l.stage_key <> 'proposal_sent' then return 'Lead is at ' || v_stage; end if;
  if l.customer_replied_at > e.created_at then return 'Customer replied'; end if;
  return null;
end $$;

create or replace function public.crm_email_text(p_id uuid, out subject text, out body text)
language plpgsql stable set search_path = '' as $$
declare
  e      public.crm_emails;
  d      jsonb;
  v_nl   text := chr(10);
  v_biz  text := coalesce(nullif(public.crm_setting_text('business_name'), ''), 'WALKFLOW');
  v_book text := nullif(public.crm_setting_text('booking_page_link'), '');
  v_name text;
  v_hi   text;
  v_sign text;
  v_wa   boolean;
begin
  select * into e from public.crm_emails where id = p_id;
  d := e.data;
  v_name := coalesce(nullif(btrim(d ->> 'name'), ''), 'there');
  v_hi := 'Hi ' || split_part(v_name, ' ', 1) || ',' || v_nl || v_nl;
  v_sign := v_nl || v_nl || 'Best wishes,' || v_nl || v_biz;

  if e.purpose = 'enquiry_confirmation' then
    subject := 'We received your enquiry';
    body := v_hi || 'Thank you for contacting ' || v_biz || '. We have received your enquiry and will get back to you within 24 hours.' || v_nl || v_nl
      || coalesce('If you would like to talk it through, you can book a free discovery call at a time that suits you:' || v_nl || v_book || v_nl || v_nl, '')
      || 'Your reference: WF-' || upper(left(replace(e.lead_id::text, '-', ''), 8)) || v_nl || v_nl
      || 'If anything changes in the meantime, just reply to this email.' || v_sign;
  elsif e.purpose = 'enquiry_followup' then
    subject := 'Following up on your enquiry';
    body := v_hi || 'I wanted to follow up on your enquiry about '
      || case when coalesce(d ->> 'service', '') in ('', 'Not sure yet', 'All') then 'how we can help' else d ->> 'service' end
      || '. Would a short discovery call be useful? '
      || coalesce('You can pick a time that suits you here: ' || v_book, 'Just reply to this email and we will find a time that suits you.')
      || v_nl || v_nl || 'If your plans have changed, no problem - reply and let us know, and we will stop following up.' || v_sign;
  elsif e.purpose = 'proposal_followup' then
    subject := 'Checking in on our proposal';
    body := v_hi || 'I am checking in on the proposal we sent. Do you have any questions, or is there anything you would like us to adjust?'
      || v_nl || v_nl || 'Just reply to this email and we will pick it up from there.' || v_sign;
  elsif e.purpose = 'alert_enquiry' then
    v_wa := d ->> 'preferred_method' = 'whatsapp';
    subject := 'New enquiry: ' || v_name || coalesce(' (' || nullif(d ->> 'company', '') || ')', '') || case when v_wa then ' - prefers WhatsApp' else '' end;
    body := case when v_wa then 'PREFERS WHATSAPP: ' || coalesce(d ->> 'whatsapp', '(no number)') || ' - please message them yourself. WhatsApp is not automated.' else 'Prefers email.' end
      || v_nl || v_nl
      || array_to_string(array[
           'Name: ' || v_name,
           'Email: ' || coalesce(d ->> 'email', '-'),
           'Company: ' || coalesce(nullif(d ->> 'company', ''), '-'),
           'Job role: ' || coalesce(nullif(d ->> 'job_role', ''), '-'),
           'Website: ' || coalesce(nullif(d ->> 'website', ''), '-'),
           'Service needed: ' || coalesce(nullif(d ->> 'service', ''), '-'),
           'Industry: ' || coalesce(nullif(d ->> 'industry', ''), '-') || coalesce(' (' || nullif(d ->> 'other_industry', '') || ')', ''),
           'Preferred start: ' || coalesce(nullif(d ->> 'start_timing', ''), '-'),
           '', 'Business problem:', coalesce(d ->> 'message', '-'), '',
           'Open it in your dashboard: https://admin.walkflow.tech/admin/leads/' || e.lead_id], v_nl);
  else
    subject := 'Booking needs checking: ' || v_name;
    body := array_to_string(array[
      'A discovery call was booked through your Google booking page, but it could not be tied to one lead for certain.',
      '', 'Guest: ' || v_name, 'Time: ' || coalesce(d ->> 'when', '-'), '',
      'What to do: open your dashboard (https://admin.walkflow.tech/admin/meetings) and check which lead this call belongs to. Nothing else was changed.'], v_nl);
  end if;
  subject := left(regexp_replace(subject, '[[:cntrl:]]+', ' ', 'g'), 200);
end $$;

-- ---------------------------------------------------------------------------
-- Arrivals (same door as before, now also planning the emails)
-- ---------------------------------------------------------------------------
create or replace function public.crm_key_ok()
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.crm_settings s
    where s.key = 'intake_key_hash'
      and s.value #>> '{}' = encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-crm-key', ''), 'UTF8')), 'hex'))
$$;

create or replace function public.crm_intake(p_kind text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_source text := case p_kind when 'enquiry' then 'website_form' when 'free_check' then 'free_check' when 'booking' then 'booking' end;
  v_result jsonb;
  v_lead   uuid;
begin
  if not public.crm_key_ok() then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;
  if v_source is null or p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 20000 then
    raise exception 'Unusable request.' using errcode = 'check_violation';
  end if;
  -- One arrival at a time, so two at once cannot create the same person twice.
  perform pg_advisory_xact_lock(hashtext('crm_intake'));
  begin
    if p_kind = 'booking' then
      v_result := public.crm_intake_booking(p);
    else
      v_result := public.crm_intake_lead(v_source, p);
    end if;
  exception when others then
    insert into public.crm_intake_log (source_key, external_ref, result, problem)
    values (v_source, left(coalesce(p ->> 'external_ref', p ->> 'event_id'), 120), 'failed', left(sqlstate || ' ' || sqlerrm, 500));
    return jsonb_build_object('result', 'failed');
  end;
  -- Planning emails is separate: a problem here never loses the lead or booking that was just saved.
  begin
    if p_kind = 'enquiry' and v_result ->> 'result' = 'created' then
      select l.id into v_lead from public.crm_leads l where l.source_key = v_source and l.external_ref = left(p ->> 'external_ref', 120);
      perform public.crm_email_plan_enquiry(v_lead, p);
    elsif p_kind = 'booking' and v_result ->> 'result' in ('created', 'linked') then
      perform public.crm_email_plan_booking(p ->> 'event_id');
    end if;
  exception when others then
    insert into public.crm_intake_log (source_key, external_ref, result, problem)
    values (v_source, left(coalesce(p ->> 'external_ref', p ->> 'event_id'), 120), 'failed', left('Saved, but its emails were not planned: ' || sqlstate || ' ' || sqlerrm, 500));
  end;
  return v_result;
end $$;

-- ---------------------------------------------------------------------------
-- The email door for n8n
-- ---------------------------------------------------------------------------
-- Hands out up to 10 emails that are due, and marks them "sending" first, so none can be taken twice.
create or replace function public.crm_mail_pull()
returns jsonb language plpgsql set search_path = '' as $$
declare
  e       public.crm_emails;
  v_test  boolean := public.crm_setting_text('test_mode') <> 'false';
  v_why   text;
  v_to    text;
  v_text  record;
  v_subj  text;
  v_body  text;
  v_out   jsonb := '[]';
  v_count integer := 0;
begin
  insert into public.crm_settings (key, value, note) values ('seen_mail', to_jsonb(now()), 'When n8n last asked for emails')
  on conflict (key) do update set value = excluded.value;
  -- An email that was handed out and never reported back may or may not have gone. It is never sent again by itself.
  update public.crm_emails set status = 'needs_checking', problem = 'No answer came back after sending started. Look in Gmail Sent before sending again.'
  where status = 'sending' and claimed_at < now() - interval '15 minutes';
  if not public.crm_setting_on('emails_enabled') then return v_out; end if;
  update public.crm_emails set status = 'cancelled', problem = 'More than 48 hours late'
  where status = 'waiting' and send_at < now() - interval '48 hours';

  for e in select * from public.crm_emails where status = 'waiting' and send_at <= now() + interval '5 seconds' order by send_at, created_at, purpose for update skip locked loop
    exit when v_count >= 10;
    v_why := public.crm_email_stop_reason(e.id);
    if v_why is not null then
      update public.crm_emails set status = 'cancelled', problem = left(v_why, 500) where id = e.id;
      continue;
    end if;
    select * into v_text from public.crm_email_text(e.id);
    v_subj := v_text.subject;
    v_body := v_text.body;
    if e.purpose in ('alert_enquiry', 'alert_booking') then
      v_to := public.crm_notify_address();
    elsif v_test then
      v_to := public.crm_test_address();
      v_subj := '[TEST] ' || v_subj;
      v_body := 'TEST MODE - in real use this would go to: ' || coalesce(e.to_email, '(no address)') || chr(10) || chr(10) || v_body;
    else
      v_to := e.to_email;
    end if;
    if v_to is null or v_to !~ '^[^[:space:]@<>,;]+@[^[:space:]@<>,;]+\.[^[:space:]@<>,;]+$' then
      update public.crm_emails set status = 'failed', problem = 'There is no usable address to send this to.' where id = e.id;
      continue;
    end if;
    v_body := v_body || chr(10) || chr(10) || 'Email reference: E-' || upper(left(replace(e.id::text, '-', ''), 8));
    update public.crm_emails set status = 'sending', attempts = attempts + 1, claimed_at = now(), subject = v_subj, body = v_body, sent_to = v_to,
      is_test = v_test and e.purpose not in ('alert_enquiry', 'alert_booking'), problem = null
    where id = e.id;
    v_out := v_out || jsonb_build_object('id', e.id, 'to', v_to, 'subject', v_subj, 'body', v_body);
    v_count := v_count + 1;
  end loop;
  return v_out;
end $$;

-- p: {id, outcome: sent | refused | unclear, ref, problem}
create or replace function public.crm_mail_result(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  e       public.crm_emails;
  v_how   text := p ->> 'outcome';
  v_max   integer := coalesce(nullif(public.crm_setting_text('max_retry_attempts'), '')::integer, 3);
  v_delay integer := coalesce(nullif(public.crm_setting_text('first_retry_delay_minutes'), '')::integer, 5);
  v_why   text := left(coalesce(p ->> 'problem', ''), 200);
begin
  select * into e from public.crm_emails where id = (p ->> 'id')::uuid for update;
  if not found or not (e.status = 'sending' or (e.status = 'needs_checking' and v_how = 'sent')) then
    return jsonb_build_object('status', 'ignored');
  end if;
  if v_how = 'sent' then
    update public.crm_emails set status = 'sent', sent_at = now(), provider_ref = left(p ->> 'ref', 200), problem = null where id = e.id;
    if e.lead_id is not null and e.purpose <> 'alert_enquiry' then
      insert into public.crm_activities (client_id, lead_id, kind, summary)
      select l.client_id, l.id, 'email', case when e.is_test then 'TEST email sent to your test address: ' else 'Automatic email sent: ' end || e.subject
      from public.crm_leads l where l.id = e.lead_id;
      if not e.is_test and e.purpose <> 'enquiry_confirmation' then
        update public.crm_leads set last_contacted_at = now() where id = e.lead_id;
      end if;
    end if;
    return jsonb_build_object('status', 'sent');
  elsif v_how = 'refused' and e.attempts < v_max then
    update public.crm_emails set status = 'waiting', send_at = now() + make_interval(mins => v_delay * (2 ^ (e.attempts - 1))::integer),
      problem = left('Gmail refused it, will try again: ' || v_why, 500) where id = e.id;
    return jsonb_build_object('status', 'waiting');
  elsif v_how = 'refused' then
    update public.crm_emails set status = 'failed', problem = left('Gmail refused it ' || e.attempts || ' times: ' || v_why, 500) where id = e.id;
    return jsonb_build_object('status', 'failed');
  end if;
  update public.crm_emails set status = 'needs_checking', problem = left('Not sure it was sent. Look in Gmail Sent before sending again. ' || v_why, 500) where id = e.id;
  return jsonb_build_object('status', 'needs_checking');
end $$;

-- p: {from, subject, sent_at}. A message from a lead's own address stops that lead's follow-ups.
-- Nothing from the message itself is kept.
create or replace function public.crm_mail_reply(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_from  text := lower(btrim(coalesce(p ->> 'from', '')));
  v_at    timestamptz := least(coalesce(nullif(p ->> 'sent_at', '')::timestamptz, now()), now());
  l       record;
  v_count integer := 0;
begin
  if v_from = '' or v_from like '%@walkflow.tech'
     or v_from in (lower(coalesce(public.crm_notify_address(), '')), lower(coalesce(public.crm_test_address(), '')))
     or exists (select 1 from public.crm_staff s where s.email = v_from)
     -- Google Calendar sends booking and RSVP notices from the guest's address. Those are not replies.
     or btrim(coalesce(p ->> 'subject', '')) ~* '^(appointment (booked|cancelled|canceled|rescheduled|updated)|invitation:|updated invitation|accepted:|declined:|tentatively accepted:|cancell?ed event|event canceled|new event:)' then
    return jsonb_build_object('matched', 0);
  end if;
  for l in
    select x.id, x.client_id from public.crm_leads x
    join public.crm_contacts c on c.id = x.contact_id
    join public.crm_pipeline_stages s on s.key = x.stage_key
    where c.email = v_from and x.archived_at is null and s.outcome = 'open' and x.received_at <= v_at
      and (x.customer_replied_at is null or x.customer_replied_at < v_at)
    for update of x
  loop
    update public.crm_leads set customer_replied_at = v_at, followups_stopped_reason = coalesce(followups_stopped_reason, 'Customer replied'),
      next_action = 'Reply to their email', follow_up_at = now() where id = l.id;
    insert into public.crm_activities (client_id, lead_id, kind, summary, occurred_at)
    values (l.client_id, l.id, 'email', 'They sent you an email. Automatic follow-ups are stopped.', v_at);
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('matched', v_count);
end $$;

-- What n8n needs to read bookings: which calendar, which title, and the calls it should still be able to find.
create or replace function public.crm_mail_calendar()
returns jsonb language plpgsql set search_path = '' as $$
begin
  insert into public.crm_settings (key, value, note) values ('seen_bookings', to_jsonb(now()), 'When n8n last checked the calendar')
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object(
    'calendar_id', coalesce(nullif(public.crm_setting_text('calendar_id'), ''), 'primary'),
    'title', coalesce(nullif(public.crm_setting_text('appointment_title'), ''), 'WALKFLOW Discovery Call'),
    'upcoming', (select coalesce(jsonb_agg(x.calendar_event_id), '[]') from (
        select m.calendar_event_id from public.crm_meetings m
        where m.calendar_event_id is not null and m.status in ('scheduled', 'rescheduled') and m.ends_at > now() - interval '1 day'
        order by m.starts_at limit 25) x));
end $$;

create or replace function public.crm_mail(p_action text, p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.crm_key_ok() then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 4000 then
    raise exception 'Unusable request.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtext('crm_mail'));
  if p_action = 'pull' then return public.crm_mail_pull(); end if;
  if p_action = 'result' then return public.crm_mail_result(p); end if;
  if p_action = 'reply' then return public.crm_mail_reply(p); end if;
  if p_action = 'calendar' then return public.crm_mail_calendar(); end if;
  raise exception 'Unusable request.' using errcode = 'check_violation';
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard
-- ---------------------------------------------------------------------------
create or replace function public.crm_email_row(p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'purpose', e.purpose, 'status', e.status, 'send_at', e.send_at, 'sent_at', e.sent_at, 'problem', e.problem,
    'is_test', e.is_test, 'lead_id', e.lead_id, 'to', e.to_email,
    'name', coalesce(c.name, e.data ->> 'name'),
    'will_stop', case when e.status = 'waiting' then public.crm_email_stop_reason(e.id) end)
  from public.crm_emails e
  left join public.crm_leads l on l.id = e.lead_id
  left join public.crm_clients c on c.id = l.client_id
  where e.id = p_id
$$;

create or replace function public.crm_automation_view()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'emails_on', public.crm_setting_on('emails_enabled'),
    'test_mode', public.crm_setting_text('test_mode') <> 'false',
    'notify_address', public.crm_notify_address(),
    'test_address', public.crm_test_address(),
    'settings', (select jsonb_object_agg(k, public.crm_setting_text(k)) from unnest(array['business_name', 'booking_page_link', 'notification_email', 'test_email',
        'followup_hours_after_enquiry', 'followup_hours_after_proposal', 'calendar_id', 'appointment_title']) k),
    'seen_mail', nullif(public.crm_setting_text('seen_mail'), ''),
    'seen_bookings', nullif(public.crm_setting_text('seen_bookings'), ''),
    'problems', (select coalesce(jsonb_agg(public.crm_email_row(x.id) order by x.send_at desc), '[]')
                 from (select id, send_at from public.crm_emails where status in ('failed', 'needs_checking') order by send_at desc limit 50) x),
    'waiting', (select coalesce(jsonb_agg(public.crm_email_row(x.id) order by x.send_at), '[]')
                from (select id, send_at from public.crm_emails where status in ('waiting', 'sending') order by send_at limit 50) x),
    'recent', (select coalesce(jsonb_agg(public.crm_email_row(x.id) order by x.updated_at desc), '[]')
               from (select id, updated_at from public.crm_emails where status in ('sent', 'cancelled') order by updated_at desc limit 25) x),
    'arrivals', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'source', x.name, 'ref', x.external_ref, 'problem', x.problem, 'at', x.received_at, 'lead_id', x.lead_id) order by x.received_at desc), '[]')
                 from (select i.*, s.name from public.crm_intake_log i join public.crm_lead_sources s on s.key = i.source_key
                       where i.result = 'failed' and i.received_at > now() - interval '30 days' order by i.received_at desc limit 25) x));
end $$;

create or replace function public.crm_automation_save(p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  k text;
  v text;
begin
  perform public.crm_require_owner();
  foreach k in array array['business_name', 'booking_page_link', 'notification_email', 'test_email', 'followup_hours_after_enquiry', 'followup_hours_after_proposal', 'calendar_id', 'appointment_title'] loop
    v := btrim(coalesce(p ->> k, ''));
    if char_length(v) > 300 or v ~ '[[:cntrl:]]' then raise exception 'One of the settings is too long or has unusual characters.'; end if;
    if k in ('business_name', 'appointment_title') and v = '' then raise exception 'The business name and the booking title cannot be empty.'; end if;
    if k = 'booking_page_link' and v <> '' and v !~ '^https://[^[:space:]]+$' then raise exception 'The booking link must start with https:// and have no spaces.'; end if;
    if k in ('notification_email', 'test_email') and v <> '' and v !~ '^[^[:space:]@<>,;]+@[^[:space:]@<>,;]+\.[^[:space:]@<>,;]+$' then raise exception 'Enter one valid email address, or leave it empty.'; end if;
    if k like 'followup_hours%' and v <> '' and v !~ '^[0-9]{1,4}( *, *[0-9]{1,4}){0,4}$' then raise exception 'Follow-up times are hours, for example 48 or 48, 120.'; end if;
    if k = 'calendar_id' and v ~ '[[:space:]/]' then raise exception 'The calendar is "primary" or a calendar address, not a web link.'; end if;
    update public.crm_settings set value = to_jsonb(case when k in ('notification_email', 'test_email') then lower(v) else v end) where key = k;
  end loop;
  return true;
end $$;

-- p_what: 'emails' or 'test'
create or replace function public.crm_email_switch(p_what text, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_was boolean;
begin
  perform public.crm_require_owner();
  if p_on is null or p_what not in ('emails', 'test') then return false; end if;
  if p_what = 'emails' then
    v_was := public.crm_setting_on('emails_enabled');
    update public.crm_settings set value = to_jsonb(p_on) where key = 'emails_enabled';
    -- Switching on never releases a pile of old emails.
    if p_on and not v_was then
      update public.crm_emails set status = 'cancelled', problem = 'Planned while sending was off' where status = 'waiting' and send_at < now() - interval '1 hour';
    end if;
  else
    update public.crm_settings set value = to_jsonb(p_on) where key = 'test_mode';
  end if;
  return true;
end $$;

-- p_action: cancel (do not send), retry (send again now), sent (you found it in Gmail Sent)
create or replace function public.crm_email_set(p_id uuid, p_action text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if p_action = 'cancel' then
    update public.crm_emails set status = 'cancelled', problem = 'Cancelled by you' where id = p_id and status in ('waiting', 'failed', 'needs_checking');
  elsif p_action = 'retry' then
    update public.crm_emails set status = 'waiting', send_at = now(), attempts = 0, problem = null where id = p_id and status in ('failed', 'needs_checking');
  elsif p_action = 'sent' then
    update public.crm_emails set status = 'sent', sent_at = coalesce(claimed_at, now()), problem = null where id = p_id and status = 'needs_checking';
  else
    return false;
  end if;
  return found;
end $$;

create or replace function public.crm_lead_emails(p_lead uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (select jsonb_build_object(
    'paused', l.followups_paused, 'replied_at', l.customer_replied_at, 'emails_on', public.crm_setting_on('emails_enabled'),
    'emails', (select coalesce(jsonb_agg(public.crm_email_row(e.id) order by e.send_at), '[]') from public.crm_emails e where e.lead_id = l.id))
    from public.crm_leads l where l.id = p_lead);
end $$;

create or replace function public.crm_lead_flag(p_id uuid, p_flag text, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if p_flag = 'archived' then
    update public.crm_leads set archived_at = case when p_on then now() end where id = p_id;
  elsif p_flag = 'needs_review' then
    update public.crm_leads set needs_review = p_on where id = p_id;
  elsif p_flag = 'followups_paused' then
    update public.crm_leads set followups_paused = p_on where id = p_id;
  else
    return false;
  end if;
  return found;
end $$;

-- A spreadsheet copy of your leads, newest first. Your own backup, whenever you want one.
create or replace function public.crm_export_leads()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.received desc), '[]') from (
    select l.received_at as received, s.name as source, g.name as stage, c.name as business, p.name as contact, p.email, p.whatsapp,
           l.service, l.industry, l.start_timing, l.value_amount, l.currency, l.next_action, l.follow_up_at, l.lost_reason,
           l.marketing_consent, l.archived_at as archived, l.message
    from public.crm_leads l
    join public.crm_clients c on c.id = l.client_id
    join public.crm_lead_sources s on s.key = l.source_key
    join public.crm_pipeline_stages g on g.key = l.stage_key
    left join public.crm_contacts p on p.id = l.contact_id) x);
end $$;

-- Emails that need you also show on the Today screen (and so in the morning summary).
do $$
begin
  if to_regprocedure('public.crm_due_base()') is null then
    alter function public.crm_due_items() rename to crm_due_base;
  end if;
end $$;

create or replace function public.crm_due_items()
returns table (key text, kind text, title text, detail text, due_on date, client_id uuid, lead_id uuid, project_id uuid)
language sql stable set search_path = '' as $$
  select * from public.crm_due_base()
  union all
  select 'email:' || e.id, 'followup', left('Email problem: ' || coalesce(c.name, e.data ->> 'name', 'unknown'), 300),
         case when e.status = 'failed' then 'It could not be sent. Open Automation.' else 'Not sure it was sent. Open Automation.' end,
         (e.updated_at at time zone 'Africa/Lagos')::date, l.client_id, l.id, null::uuid
  from public.crm_emails e
  left join public.crm_leads l on l.id = e.lead_id
  left join public.crm_clients c on c.id = l.client_id
  where e.status in ('failed', 'needs_checking')
    and not exists (select 1 from public.crm_reminders r where r.dedupe_key = 'email:' || e.id and (r.status in ('done', 'cancelled') or r.snoozed_until > now()))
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
    where n.nspname = 'public' and p.proname in (
      'crm_setting_text', 'crm_setting_on', 'crm_notify_address', 'crm_test_address', 'crm_hours', 'crm_email_plan_enquiry', 'crm_email_plan_proposal',
      'crm_email_plan_booking', 'crm_email_stop_reason', 'crm_email_text', 'crm_key_ok', 'crm_intake', 'crm_mail_pull', 'crm_mail_result', 'crm_mail_reply',
      'crm_mail_calendar', 'crm_mail', 'crm_email_row', 'crm_automation_view', 'crm_automation_save', 'crm_email_switch', 'crm_email_set',
      'crm_lead_emails', 'crm_lead_flag', 'crm_export_leads', 'crm_due_base', 'crm_due_items')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('crm_setting_text', 'crm_setting_on', 'crm_notify_address', 'crm_test_address', 'crm_hours', 'crm_email_plan_proposal', 'crm_email_stop_reason',
                     'crm_email_row', 'crm_automation_view', 'crm_automation_save', 'crm_email_switch', 'crm_email_set', 'crm_lead_emails', 'crm_lead_flag',
                     'crm_export_leads', 'crm_due_base', 'crm_due_items') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
-- The public key may call the two doors only, and gets nowhere through them without the secret.
grant execute on function public.crm_intake(text, jsonb) to anon;
grant execute on function public.crm_mail(text, jsonb) to anon;

commit;

-- Shown in the SQL editor after a successful run. Expected: 24 tables, 27 functions, 2 open to the public key,
-- emails_on false, test_mode true.
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'crm_%' and rowsecurity) as crm_tables,
  count(*) as crm_step8_functions,
  count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key,
  public.crm_setting_on('emails_enabled') as emails_on,
  public.crm_setting_text('test_mode') <> 'false' as test_mode
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'crm_setting_text', 'crm_setting_on', 'crm_notify_address', 'crm_test_address', 'crm_hours', 'crm_email_plan_enquiry', 'crm_email_plan_proposal',
      'crm_email_plan_booking', 'crm_email_stop_reason', 'crm_email_text', 'crm_key_ok', 'crm_intake', 'crm_mail_pull', 'crm_mail_result', 'crm_mail_reply',
      'crm_mail_calendar', 'crm_mail', 'crm_email_row', 'crm_automation_view', 'crm_automation_save', 'crm_email_switch', 'crm_email_set',
      'crm_lead_emails', 'crm_lead_flag', 'crm_export_leads', 'crm_due_base', 'crm_due_items');

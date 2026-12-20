-- WALKFLOW CRM: the review request email. Run after 0040, in the Supabase SQL Editor.
-- Running it changes no existing records and sends nothing. It adds:
--   * one new kind of CRM email, "review_request", written in plain text and sent through the same Gmail path as the others;
--   * a function the project's Review card calls when you press "Email the review request";
--   * a stop rule: if you record a review result before it is sent, it is not sent.
-- It follows Settings > Automation: nothing goes out while automatic emails are off, and in test mode it goes to your test address.
begin;

do $$
begin
  if to_regprocedure('public.crm_email_text(uuid)') is null or to_regprocedure('public.crm_review_set(uuid, jsonb)') is null then
    raise exception 'Stop: run 0018 and 0019 first.';
  end if;
end $$;

do $$
declare
  c text;
begin
  for c in select con.conname from pg_constraint con
           where con.conrelid = 'public.crm_emails'::regclass and con.contype = 'c' and pg_get_constraintdef(con.oid) like '%enquiry_confirmation%'
  loop
    execute format('alter table public.crm_emails drop constraint %I', c);
  end loop;
  alter table public.crm_emails add constraint crm_emails_purpose_check
    check (purpose in ('enquiry_confirmation', 'alert_enquiry', 'enquiry_followup', 'proposal_followup', 'alert_booking', 'review_request'));
end $$;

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
  if e.purpose = 'review_request' then
    if exists (select 1 from public.crm_projects p where p.id = nullif(e.data ->> 'project_id', '')::uuid and p.review_result is not null) then return 'Review already recorded'; end if;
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
  elsif e.purpose = 'review_request' then
    subject := 'How did we do?';
    body := v_hi || 'Thank you for working with us on ' || coalesce(nullif(btrim(d ->> 'project'), ''), 'your project') || '. I hope it is doing what you wanted.' || v_nl || v_nl
      || 'Could you write two or three sentences about what it was like to work with us? Just reply to this email. Tell us what you asked us to do, what changed for you, and anything we could do better.' || v_nl || v_nl
      || 'If you are happy for us to quote you on our website, please say so, and say whether we may use your name. We will not quote you unless you tell us we can.' || v_nl || v_nl
      || 'If you would rather not, that is no problem at all.'
      || v_nl || v_nl || 'Best wishes,' || v_nl || 'Joshua' || v_nl || v_biz;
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

-- The "Email the review request" button. Queues the email once, and ticks "Ask for a review" so the 7-day reminder starts.
create or replace function public.crm_review_request_send(p_project uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  p       public.crm_projects;
  v_email text;
  v_name  text;
  v_n     integer;
begin
  perform public.crm_require_owner();
  select * into p from public.crm_projects where id = p_project for update;
  if not found then return false; end if;
  if p.review_result is not null then
    raise exception 'A review result is already recorded for this project.' using errcode = 'P0001';
  end if;
  if p.review_asked_on is not null or exists (select 1 from public.crm_emails x where x.dedupe_key = 'review:' || p_project) then
    raise exception 'The review was already asked for.' using errcode = 'P0001';
  end if;
  if public.crm_pays_via(p.client_id) = 'upwork' then
    raise exception 'This client works with you through Upwork. Ask for the review on Upwork, then press "I have sent the request".' using errcode = 'P0001';
  end if;
  select c.email, c.name into v_email, v_name from public.crm_contacts c
  where c.client_id = p.client_id and c.email is not null and btrim(c.email) <> ''
  order by c.is_primary desc, c.created_at limit 1;
  if v_email is null then
    raise exception 'This client has no email address. Send the request yourself, then press "I have sent the request".' using errcode = 'P0001';
  end if;
  insert into public.crm_emails (dedupe_key, purpose, lead_id, to_email, data, send_at)
  values ('review:' || p_project, 'review_request', p.lead_id, lower(btrim(v_email)),
          jsonb_build_object('name', coalesce(left(v_name, 120), 'there'), 'project', left(p.name, 200), 'project_id', p.id), now());
  update public.crm_project_steps set done_at = coalesce(done_at, now()) where project_id = p_project and step_key = 'ask_review';
  insert into public.crm_activities (client_id, project_id, kind, summary)
  values (p.client_id, p_project, 'system', 'Review request email queued. It is sent within a few minutes if automatic emails are on.');
  return true;
end $$;

revoke all on function public.crm_review_request_send(uuid) from public, anon;
grant execute on function public.crm_review_request_send(uuid) to authenticated;
-- crm_email_text and crm_email_stop_reason keep the access they already have (replacing a function does not change it).

commit;

-- Shown after a successful run. Expected: new_function 1, open_to_public 0, purposes 6.
select count(*) as new_function,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       (select pg_get_constraintdef(con.oid) like '%review_request%' from pg_constraint con where con.conname = 'crm_emails_purpose_check' and con.conrelid = 'public.crm_emails'::regclass) as purpose_added
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'crm_review_request_send';

-- WALKFLOW CRM: adds the video option to the review request email. Run AFTER 0041. Run in the Supabase SQL Editor.
-- Running it sends nothing and changes no records. Only the wording of the review request email changes:
--   * a new paragraph: a short video is welcome too (a file or a link in the reply);
--   * the permission line now covers the written words or the video, and still says nothing is used unless they say so.
-- Every other email keeps exactly the wording it has now.
begin;

do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'crm_review_request_send') then
    raise exception 'Stop: run 0041 first.';
  end if;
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
      || 'If you would rather record a short video, a minute or two on your phone is plenty. You can send the video or a link to it in your reply.' || v_nl || v_nl
      || 'If you are happy for us to use your words or your video on our website, please say so, and say whether we may use your name. We will not use them unless you tell us we can.' || v_nl || v_nl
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

commit;

-- Shown after a successful run. Expected: video_option true.
select pg_get_functiondef('public.crm_email_text(uuid)'::regprocedure) like '%short video%' as video_option;

-- WALKFLOW CRM: a confirmation email for the free website check (homepage pop-up and ads page). Run AFTER 0043.
-- Run in the Supabase SQL Editor. Running it sends nothing: only requests that arrive AFTER this get the email.
-- One email to the person who asked. No follow-ups and no extra note to you (you already get one).
-- It is sent like the website form confirmation: branded, with the private unsubscribe link, test mode respected.
begin;

do $$
begin
  if to_regprocedure('public.crm_unsubscribe(text)') is null then
    raise exception 'Stop: run 0043 first.';
  end if;
end $$;

create or replace function public.crm_email_plan_free_check(p_lead uuid, p jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
begin
  if p_lead is null or v_email = '' then return; end if;
  insert into public.crm_emails (dedupe_key, purpose, lead_id, to_email, data, send_at) values
    ('confirm:' || p_lead, 'enquiry_confirmation', p_lead, left(v_email, 254),
     jsonb_build_object('kind', 'free_check', 'name', left(p ->> 'name', 120), 'email', left(v_email, 254), 'website', left(p ->> 'website', 200)), now())
  on conflict (dedupe_key) do nothing;
end $$;
revoke all on function public.crm_email_plan_free_check(uuid, jsonb) from public, anon, authenticated;

-- The arrivals door (0038's version, plus the free check email).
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
  -- A form filled in after an advert or a Brevo email is labelled Ads or Brevo (worked out from the page address).
  if p_kind <> 'booking' then v_source := public.crm_lead_source_for(v_source, p ->> 'source_page'); end if;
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
  if p_kind <> 'booking' and v_result ->> 'result' = 'created' then
    update public.crm_leads set campaign = public.crm_lead_campaign(source_key, p ->> 'source_page')
    where source_key = v_source and external_ref = left(p ->> 'external_ref', 120);
  end if;
  -- Planning emails is separate: a problem here never loses the lead or booking that was just saved.
  begin
    if p_kind = 'enquiry' and v_result ->> 'result' = 'created' then
      select l.id into v_lead from public.crm_leads l where l.source_key = v_source and l.external_ref = left(p ->> 'external_ref', 120);
      perform public.crm_email_plan_enquiry(v_lead, p);
    elsif p_kind = 'free_check' and v_result ->> 'result' = 'created' then
      select l.id into v_lead from public.crm_leads l where l.source_key = v_source and l.external_ref = left(p ->> 'external_ref', 120);
      perform public.crm_email_plan_free_check(v_lead, p);
    elsif p_kind = 'booking' and v_result ->> 'result' in ('created', 'linked') then
      perform public.crm_email_plan_booking(p ->> 'event_id');
    end if;
  exception when others then
    insert into public.crm_intake_log (source_key, external_ref, result, problem)
    values (v_source, left(coalesce(p ->> 'external_ref', p ->> 'event_id'), 120), 'failed', left('Saved, but its emails were not planned: ' || sqlstate || ' ' || sqlerrm, 500));
  end;
  return v_result;
end $$;

-- The email door for n8n (0043's version, plus the free check wording).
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
  v_html  text;
  v_tok   text;
  v_book  text := nullif(public.crm_setting_text('booking_page_link'), '');
  v_check boolean;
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
    -- Someone who used the unsubscribe link gets no follow-up emails, whatever lead they are on.
    if e.purpose in ('enquiry_followup', 'proposal_followup') and exists (
         select 1 from public.crm_leads l join public.crm_clients c on c.id = l.client_id
         where l.id = e.lead_id and c.email_opt_out_at is not null) then
      update public.crm_emails set status = 'cancelled', problem = 'Unsubscribed' where id = e.id;
      continue;
    end if;
    v_why := public.crm_email_stop_reason(e.id);
    if v_why is not null then
      update public.crm_emails set status = 'cancelled', problem = left(v_why, 500) where id = e.id;
      continue;
    end if;
    select * into v_text from public.crm_email_text(e.id);
    v_subj := v_text.subject;
    v_body := v_text.body;
    -- A free website check (pop-up or ads page) has its own wording.
    v_check := e.purpose = 'enquiry_confirmation' and coalesce(e.data ->> 'kind', '') = 'free_check';
    if v_check then
      v_subj := 'We received your website check request';
      v_body := 'Hi ' || split_part(coalesce(nullif(btrim(e.data ->> 'name'), ''), 'there'), ' ', 1) || ',' || chr(10) || chr(10)
        || 'Thank you for asking for a free website check. We have your website address and will email you to arrange it.' || chr(10) || chr(10)
        || coalesce('If you would like to choose a time now, you can book a call here:' || chr(10) || v_book || chr(10) || chr(10), '')
        || 'If anything changes, just reply to this email.' || chr(10) || chr(10)
        || 'Best wishes,' || chr(10) || coalesce(nullif(public.crm_setting_text('business_name'), ''), 'WALKFLOW');
    end if;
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
    v_html := public.crm_email_html(e.purpose, v_body);
    if v_check then
      v_html := replace(v_html, 'because you sent an enquiry through walkflow.tech.', 'because you asked for a free website check on walkflow.tech.');
    end if;
    -- The footer link goes to this lead's own private unsubscribe page (no name or address in it).
    if v_html is not null then
      select l.unsubscribe_token into v_tok from public.crm_leads l where l.id = e.lead_id;
      if v_tok is not null then
        v_html := replace(v_html, 'mailto:hello@walkflow.tech?subject=Please%20stop%20follow-up%20emails', 'https://walkflow.tech/unsubscribe/' || v_tok);
      end if;
    end if;
    update public.crm_emails set status = 'sending', attempts = attempts + 1, claimed_at = now(), subject = v_subj, body = v_body, sent_to = v_to,
      is_test = v_test and e.purpose not in ('alert_enquiry', 'alert_booking'), problem = null
    where id = e.id;
    v_out := v_out || jsonb_build_object('id', e.id, 'to', v_to, 'subject', v_subj, 'body', v_body, 'html', v_html);
    v_count := v_count + 1;
  end loop;
  return v_out;
end $$;

commit;

-- Shown after a successful run. Expected: free_check_function 1, open_to_public 0.
select count(*) as free_check_function,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) as open_to_public
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'crm_email_plan_free_check';

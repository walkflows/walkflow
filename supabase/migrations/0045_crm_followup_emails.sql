-- WALKFLOW CRM: the three follow-up emails after an enquiry, branded and signed by Joshua. Run AFTER 0044.
-- Run in the Supabase SQL Editor. Running it sends nothing now. From then on:
--   * follow-up 1 (day 2) keeps its wording; follow-up 2 (day 5) and 3 (day 10) get their own wording instead of repeating the first;
--   * all three use the branded design with the orange button and the private unsubscribe link, and are signed "Joshua, WALKFLOW";
--   * the confirmation, the proposal follow-up and the free check email are unchanged.
-- Follow-ups already waiting in the queue are sent in the new form when they fall due.
begin;

do $$
begin
  if to_regprocedure('public.crm_email_plan_free_check(uuid,jsonb)') is null then
    raise exception 'Stop: run 0044 first.';
  end if;
end $$;

-- Plain text -> branded HTML (0042's builder, now also for the enquiry follow-ups).
create or replace function public.crm_email_html(p_purpose text, p_body text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  paras  text[] := regexp_split_to_array(replace(coalesce(p_body, ''), E'\r', ''), E'\n\n+');
  para   text;
  line   text;
  lines  text[];
  rows   text := '';
  note   text := '';
  ref    text := '';
  btn    text := '';
  stop   text;
  why    text;
  esc    text;
  first_row boolean := true;
  td     text;
begin
  if p_purpose not in ('enquiry_confirmation', 'enquiry_followup', 'proposal_followup') then return null; end if;
  why := case
    when p_purpose in ('enquiry_confirmation', 'enquiry_followup') then 'You are getting this because you sent an enquiry through walkflow.tech.'
    else 'You are getting this because we sent you a proposal.' end;
  stop := '<a href="mailto:hello@walkflow.tech?subject=Please%20stop%20follow-up%20emails" style="color:#FFFFFF;text-decoration:underline;">Stop follow-up emails</a>';

  foreach para in array paras loop
    para := btrim(para, E' \n');
    continue when para = '';
    if para like 'TEST MODE - %' then
      esc := replace(replace(replace(replace(para, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
      note := '              <tr><td style="padding:24px 32px 0 32px;"><div style="background:#F5F5F5;border-left:4px solid #FF991C;padding:12px 14px;font-size:14px;line-height:1.5;color:#141414;">' || esc || '</div></td></tr>' || chr(10);
      continue;
    end if;
    if para like 'Email reference: %' then
      ref := replace(replace(replace(para, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
      continue;
    end if;
    td := '';
    lines := string_to_array(para, E'\n');
    for i in 1 .. array_length(lines, 1) loop
      line := btrim(lines[i]);
      if line ~ '^https://[^[:space:]<>"]+$' then
        btn := '              <tr><td style="padding:8px 32px 16px 32px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#FF991C;border-radius:8px;"><a href="'
               || replace(line, '&', '&amp;') || '" style="display:inline-block;padding:14px 26px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#0A0A0A;text-decoration:none;">Book a discovery call</a></td></tr></table></td></tr>' || chr(10);
      else
        esc := replace(replace(replace(replace(line, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
        td := td || case when td = '' then '' else '<br>' end || esc;
      end if;
    end loop;
    if td <> '' then
      rows := rows || '              <tr><td style="padding:' || case when first_row then '32' else '0' end || 'px 32px '
              || case when para like 'Best wishes,%' then '32' else '16' end || 'px 32px;">' || td || '</td></tr>' || chr(10);
      first_row := false;
    end if;
    -- a button belongs directly under the sentence that introduces it
    if btn <> '' then rows := rows || btn; btn := ''; end if;
  end loop;

  return '<!DOCTYPE html>' || chr(10) || '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>WALKFLOW</title></head>' || chr(10)
    || '<body style="margin:0;padding:0;background:#F5F5F5;">' || chr(10)
    || '  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F5F5F5;"><tr><td align="center" style="padding:24px 12px;">' || chr(10)
    || '    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:0 auto;">' || chr(10)
    || '      <tr><td style="background:#0A0A0A;border-radius:12px 12px 0 0;padding:20px 32px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-right:12px;"><img src="https://walkflow.tech/brand/logo-mark.png" width="40" height="40" alt="" style="display:block;border:0;border-radius:8px;"></td><td style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:bold;letter-spacing:1px;color:#FFFFFF;">WALKFLOW</td></tr></table></td></tr>' || chr(10)
    || '      <tr><td style="background:#FF991C;height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>' || chr(10)
    || '      <tr><td style="background:#FFFFFF;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#141414;">' || chr(10)
    || note || rows
    || '          </table></td></tr>' || chr(10)
    || '      <tr><td style="background:#0A0A0A;border-radius:0 0 12px 12px;padding:20px 32px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#FFFFFF;">Take the steps. Build the flow.<br><br>' || why || ' ' || stop || '.'
    || case when ref <> '' then '<br><br>' || ref else '' end || '</td></tr>' || chr(10)
    || '    </table>' || chr(10) || '  </td></tr></table>' || chr(10) || '</body></html>' || chr(10);
end $$;
revoke all on function public.crm_email_html(text, text) from public, anon, authenticated;

-- The email door for n8n (0044's version, plus the three follow-up wordings).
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
  v_n     integer;
  v_first text;
  v_link  text;
  v_svc   text;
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
    -- The three follow-ups after an enquiry each have their own wording (day 2, day 5, day 10), signed by Joshua.
    if e.purpose = 'enquiry_followup' then
      v_n := coalesce(nullif(substring(e.dedupe_key from ':([0-9]+)$'), '')::integer, 1);
      v_first := split_part(coalesce(nullif(btrim(e.data ->> 'name'), ''), 'there'), ' ', 1);
      v_svc := case when coalesce(e.data ->> 'service', '') in ('', 'Not sure yet', 'All') then 'how we can help' else e.data ->> 'service' end;
      v_link := v_book;
      if v_n <= 1 then
        v_subj := 'Following up on your enquiry';
        v_body := 'Hi ' || v_first || ',' || chr(10) || chr(10)
          || 'I wanted to follow up on your enquiry about ' || v_svc || '. Would a short discovery call be useful? '
          || coalesce('You can pick a time that suits you here:' || chr(10) || v_link, 'Just reply to this email and we will find a time that suits you.')
          || chr(10) || chr(10) || 'If your plans have changed, no problem - reply and let us know, and we will stop following up.';
      elsif v_n = 2 then
        v_subj := 'Still interested in a discovery call?';
        v_body := 'Hi ' || v_first || ',' || chr(10) || chr(10)
          || 'I am following up in case my last email was missed. A short discovery call lets us understand what you need and tell you honestly whether we can help.' || chr(10) || chr(10)
          || coalesce(v_link || chr(10) || chr(10), 'Just reply to this email and we will find a time that suits you.' || chr(10) || chr(10))
          || 'If now is not the right time, just reply and we will stop following up.';
      else
        v_subj := 'Closing your enquiry';
        v_body := 'Hi ' || v_first || ',' || chr(10) || chr(10)
          || 'This is my last email about your enquiry, so I do not fill your inbox.' || chr(10) || chr(10)
          || 'If you would still like to talk, '
          || coalesce('you can pick a time here:' || chr(10) || v_link, 'just reply to this email.')
          || chr(10) || chr(10) || 'Otherwise, no problem at all. You are welcome to get in touch whenever you are ready.';
      end if;
      v_body := v_body || chr(10) || chr(10) || 'Best wishes,' || chr(10) || 'Joshua' || chr(10) || coalesce(nullif(public.crm_setting_text('business_name'), ''), 'WALKFLOW');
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

-- Shown after a successful run. Expected: html_function 1, open_to_public 0.
select count(*) as html_function,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) as open_to_public
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'crm_email_html';

-- WALKFLOW CRM: branded HTML for two customer emails. Run after 0018 (0041 is not needed first). Run in the Supabase SQL Editor.
-- Running it changes no existing records and sends nothing. It adds:
--   * crm_email_html(): turns the SAME plain wording into a branded HTML email (black header with logo and orange line,
--     white card, orange button with black text, black footer) for the enquiry confirmation and the proposal follow-up only;
--   * the email door (crm_mail_pull) now also hands n8n an "html" version for those two emails.
-- The wording is not copied or changed. The plain text is still stored and shown on the lead's timeline.
-- n8n must also be updated to send the HTML (docs/crm-emails/README.md). Until then n8n ignores "html" and sends plain text as before.
begin;

do $$
begin
  if to_regprocedure('public.crm_mail_pull()') is null then
    raise exception 'Stop: run 0018 first.';
  end if;
end $$;

-- Plain text -> branded HTML. Paragraphs are separated by a blank line.
--  * "TEST MODE - ..." becomes a note at the top;  * "Email reference: ..." goes to the footer;
--  * a line that is only a https link becomes the orange button;  * "Best wishes," keeps its line breaks.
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
  if p_purpose not in ('enquiry_confirmation', 'proposal_followup') then return null; end if;
  why := case p_purpose
    when 'enquiry_confirmation' then 'You are getting this because you sent an enquiry through walkflow.tech.'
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

-- The email door for n8n (0018's version, plus the html field).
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
    v_html := public.crm_email_html(e.purpose, v_body);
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

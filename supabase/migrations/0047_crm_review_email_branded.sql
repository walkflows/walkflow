-- WALKFLOW CRM: the review request email now uses the branded design, with an orange "Reply with your review" button. Run AFTER 0046.
-- Run in the Supabase SQL Editor. Running it sends nothing and changes no records. Only how the review request email looks changes:
--   * same header, orange line and dark footer as the other emails;
--   * an orange "Reply with your review" button under the paragraph asking for the review (it opens a reply to hello@walkflow.tech);
--   * the footer says why they are getting it, and has NO unsubscribe link (this goes to an existing client, once);
--   * the wording is exactly as it is now. Every other email is unchanged.
begin;

do $$
begin
  if to_regprocedure('public.crm_email_html(text,text)') is null
     or not exists (select 1 from pg_proc p where p.proname = 'crm_email_text' and pg_get_functiondef(p.oid) like '%short video%') then
    raise exception 'Stop: run 0045 and 0046 first.';
  end if;
end $$;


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
  if p_purpose not in ('enquiry_confirmation', 'enquiry_followup', 'proposal_followup', 'review_request') then return null; end if;
  why := case
    when p_purpose in ('enquiry_confirmation', 'enquiry_followup') then 'You are getting this because you sent an enquiry through walkflow.tech.'
    when p_purpose = 'review_request' then 'You are getting this because we recently finished a project for you.'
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
    -- the review request: an orange "reply" button directly under the paragraph that asks for the review
    if p_purpose = 'review_request' and para like 'Could you write%' then
      rows := rows || '              <tr><td style="padding:8px 32px 16px 32px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#FF991C;border-radius:8px;"><a href="mailto:hello@walkflow.tech?subject=My%20review" style="display:inline-block;padding:14px 26px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#0A0A0A;text-decoration:none;">Reply with your review</a></td></tr></table></td></tr>' || chr(10);
    end if;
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
    || '      <tr><td style="background:#0A0A0A;border-radius:0 0 12px 12px;padding:20px 32px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#FFFFFF;">Take the steps. Build the flow.<br><br>' || why || case when p_purpose = 'review_request' then ' Just reply to this email if you have any questions.' else ' ' || stop || '.' end
    || case when ref <> '' then '<br><br>' || ref else '' end || '</td></tr>' || chr(10)
    || '    </table>' || chr(10) || '  </td></tr></table>' || chr(10) || '</body></html>' || chr(10);
end $$;
revoke all on function public.crm_email_html(text, text) from public, anon, authenticated;

commit;

-- Shown after a successful run. Expected: review_html true, open_to_public 0.
select public.crm_email_html('review_request', E'Hi Sam,\n\nCould you write two or three sentences?\n\nBest wishes,\nJoshua\nWALKFLOW') like '%Reply with your review%' as review_html,
       (select count(*) from pg_proc p where p.proname = 'crm_email_html' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as open_to_public;

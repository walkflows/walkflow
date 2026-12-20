-- WALKFLOW CRM: a real unsubscribe page for the follow-up emails. Run AFTER 0042. Run in the Supabase SQL Editor.
-- Running it sends nothing and changes no existing person's emails. It adds:
--   * a private random link code for every lead (crm_leads.unsubscribe_token; 64 random characters, no name or address in it);
--   * crm_clients.email_opt_out_at: when the person used the link (empty for everyone today);
--   * crm_unsubscribe(code): what the public page calls. It records the opt-out, stops that person's waiting follow-ups,
--     and adds a line to the lead's timeline. Opening the link twice is harmless. A wrong code does nothing;
--   * the email door (crm_mail_pull) skips follow-ups for anyone who opted out and puts their own link in the email footer.
-- The enquiry confirmation is a reply to something they sent, so it is still sent. Only follow-ups stop.
begin;

do $$
begin
  if to_regprocedure('public.crm_email_html(text,text)') is null then
    raise exception 'Stop: run 0042 first.';
  end if;
end $$;

alter table public.crm_leads add column if not exists unsubscribe_token text;
update public.crm_leads set unsubscribe_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') where unsubscribe_token is null;
alter table public.crm_leads alter column unsubscribe_token set default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
alter table public.crm_leads alter column unsubscribe_token set not null;
create unique index if not exists crm_leads_unsubscribe_token_key on public.crm_leads (unsubscribe_token);

alter table public.crm_clients add column if not exists email_opt_out_at timestamptz;

-- The public page calls this with the code from the email. It returns only ok true or false, never any personal detail.
create or replace function public.crm_unsubscribe(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l       public.crm_leads;
  v_first boolean;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false); end if;
  select * into l from public.crm_leads where unsubscribe_token = p_token;
  if not found then return jsonb_build_object('ok', false); end if;
  update public.crm_clients set email_opt_out_at = now() where id = l.client_id and email_opt_out_at is null;
  v_first := found;
  if v_first then
    update public.crm_leads set followups_stopped_reason = coalesce(followups_stopped_reason, 'Unsubscribed')
    where client_id = l.client_id and archived_at is null;
    update public.crm_emails set status = 'cancelled', problem = 'Unsubscribed'
    where status = 'waiting' and purpose in ('enquiry_followup', 'proposal_followup')
      and lead_id in (select id from public.crm_leads where client_id = l.client_id);
    insert into public.crm_activities (client_id, lead_id, kind, summary, occurred_at)
    values (l.client_id, l.id, 'email', 'They used the unsubscribe link. No more follow-up emails will be sent.', now());
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.crm_unsubscribe(text) from public;
grant execute on function public.crm_unsubscribe(text) to anon, authenticated;

-- The email door for n8n (0042's version, plus the opt-out check and the personal link).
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

-- Shown after a successful run. Expected: leads_without_code 0, opted_out_people 0, unsubscribe_function 1.
select (select count(*) from public.crm_leads where unsubscribe_token is null) as leads_without_code,
       (select count(*) from public.crm_clients where email_opt_out_at is not null) as opted_out_people,
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'crm_unsubscribe') as unsubscribe_function;

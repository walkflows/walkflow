-- WALKFLOW CRM: lead sources, "How to pay" and standard terms.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0037.
-- One transaction: if any part fails, nothing changes. Safe to run twice. No lead, client or document is deleted.
--
--   * Lead sources: Website form, Pop-up (was "Free check"), Brevo, Ads (with the campaign name).
--   * "How to pay" text (one for direct clients, one for Upwork clients), shown on invoices.
--   * Standard terms, kept with every offer and invoice from the moment it is sent.
--   * A client can be marked Direct or Upwork (left alone, a client with an Upwork lead counts as Upwork).

begin;

do $$
begin
  if to_regprocedure('public.crm_search(text)') is null then
    raise exception 'Stop: run 0037 first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Lead sources
-- ---------------------------------------------------------------------------
insert into public.crm_lead_sources (key, name, sort_order) values ('brevo', 'Brevo', 3), ('ads', 'Ads', 4)
on conflict (key) do nothing;

update public.crm_lead_sources set name = 'Pop-up' where key = 'free_check' and name = 'Free check';
update public.crm_lead_sources s set sort_order = v.n
from (values ('website_form', 1), ('free_check', 2), ('brevo', 3), ('ads', 4), ('booking', 5), ('referral', 6),
             ('whatsapp', 7), ('upwork', 8), ('fiverr', 9), ('other', 12), ('meta_ads', 10), ('google_ads', 11)) as v(key, n)
where s.key = v.key;
-- "Ads" replaces these two; they stay if any lead already uses them.
update public.crm_lead_sources s set active = false
where s.key in ('meta_ads', 'google_ads') and not exists (select 1 from public.crm_leads l where l.source_key = s.key);

-- Where a website or pop-up form really came from, judged by the address of the page it was sent from.
create or replace function public.crm_lead_source_for(p_source text, p_page text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_source not in ('website_form', 'free_check') then p_source
    when coalesce(substring(lower(p_page) from '[?&]utm_source=([^&]*)'), '') ~ '^(brevo|sendinblue)' then 'brevo'
    when coalesce(substring(lower(p_page) from '[?&]utm_medium=([^&]*)'), '') in ('cpc', 'ppc', 'paid', 'paid_social', 'paidsocial', 'paid-social', 'ads', 'ad', 'display')
      or lower(p_page) like '/free-check/%' then 'ads'
    else p_source
  end
$$;

create or replace function public.crm_lead_campaign(p_source text, p_page text)
returns text language sql immutable set search_path = '' as $$
  select left(coalesce(
    nullif(substring(p_page from '[?&]utm_campaign=([^&]*)'), ''),
    case when p_source = 'ads' then nullif(substring(p_page from '^/free-check/([A-Za-z0-9_-]+)'), '') end), 300)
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
    elsif p_kind = 'booking' and v_result ->> 'result' in ('created', 'linked') then
      perform public.crm_email_plan_booking(p ->> 'event_id');
    end if;
  exception when others then
    insert into public.crm_intake_log (source_key, external_ref, result, problem)
    values (v_source, left(coalesce(p ->> 'external_ref', p ->> 'event_id'), 120), 'failed', left('Saved, but its emails were not planned: ' || sqlstate || ' ' || sqlerrm, 500));
  end;
  return v_result;
end $$;

create or replace function public.crm_lead_list(p_show text default 'active', p_source text default null, p_stage text default null, p_search text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  q text := lower(btrim(coalesce(p_search, '')));
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'leads', (
      select coalesce(jsonb_agg(row_data order by received_at desc), '[]') from (
        select l.received_at, jsonb_build_object(
          'id', l.id, 'client_id', l.client_id, 'client_name', c.name, 'contact_name', p.name, 'email', p.email,
          'source_key', l.source_key, 'campaign', l.campaign, 'stage_key', l.stage_key, 'service', l.service, 'value_amount', l.value_amount,
          'currency', l.currency, 'next_action', l.next_action, 'follow_up_at', l.follow_up_at,
          'needs_review', l.needs_review, 'received_at', l.received_at, 'archived_at', l.archived_at) as row_data
        from public.crm_leads l
        join public.crm_clients c on c.id = l.client_id
        left join public.crm_contacts p on p.id = l.contact_id
        left join public.crm_pipeline_stages s on s.key = l.stage_key
        where case p_show
                when 'archived' then l.archived_at is not null
                when 'review' then l.archived_at is null and l.needs_review
                when 'overdue' then l.archived_at is null and s.outcome = 'open' and l.follow_up_at < now()
                else l.archived_at is null
              end
          and (coalesce(p_source, '') = '' or l.source_key = p_source)
          and (coalesce(p_stage, '') = '' or l.stage_key = p_stage)
          and (q = '' or strpos(lower(concat_ws(' ', c.name, p.name, p.email, p.whatsapp, l.service, l.message, l.next_action, l.campaign)), q) > 0)
        order by l.received_at desc
        limit 300
      ) x),
    'counts', (
      select jsonb_build_object(
        'active', count(*) filter (where l.archived_at is null),
        'review', count(*) filter (where l.archived_at is null and l.needs_review),
        'overdue', count(*) filter (where l.archived_at is null and s.outcome = 'open' and l.follow_up_at < now()),
        'archived', count(*) filter (where l.archived_at is not null))
      from public.crm_leads l left join public.crm_pipeline_stages s on s.key = l.stage_key));
end $$;

create or replace function public.crm_email_plan_proposal()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_name  text;
  v_email text;
  h       integer;
  n       integer := 0;
begin
  if new.stage_key <> 'proposal_sent' or old.stage_key = 'proposal_sent' or new.archived_at is not null
     or new.source_key not in ('website_form', 'free_check', 'booking', 'ads', 'brevo') then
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

create or replace function public.crm_alerts(p_action text, p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_given text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-crm-key';
  v_today date := public.crm_today();
  v_at    time;
  v_text  text;
  v_count integer;
begin
  if v_given is null or not exists (
    select 1 from public.crm_settings s
    where s.key = 'intake_key_hash' and s.value #>> '{}' = encode(sha256(convert_to(v_given, 'UTF8')), 'hex')
  ) then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;

  if p_action = 'sent' then
    update public.crm_reminders set status = 'sent', sent_at = now()
    where id = (p ->> 'id')::uuid and status = 'pending' and kind in ('alert_lead', 'alert_approval', 'daily_summary');
    return jsonb_build_object('ok', found);
  elsif p_action <> 'pull' then
    raise exception 'Unusable request.' using errcode = 'check_violation';
  end if;

  if not coalesce((select s.value = 'true'::jsonb from public.crm_settings s where s.key = 'telegram_enabled'), false) then
    return '[]'::jsonb;
  end if;
  perform pg_advisory_xact_lock(hashtext('crm_alerts'));

  -- Instant alert for each lead that arrived by itself in the last day (the ones you add by hand need no alert).
  insert into public.crm_reminders (kind, title, due_at, client_id, lead_id, dedupe_key)
  select 'alert_lead',
         left('New lead: ' || c.name || E'\nSource: ' || s.name || coalesce(E'\nCampaign: ' || l.campaign, '') || coalesce(E'\nService: ' || l.service, '')
              || case when l.needs_review then E'\nPlease check: this person may already be on file.' else '' end, 300),
         l.received_at, l.client_id, l.id, 'alert_lead:' || l.id
  from public.crm_leads l join public.crm_clients c on c.id = l.client_id join public.crm_lead_sources s on s.key = l.source_key
  where l.source_key in ('website_form', 'free_check', 'booking', 'ads', 'brevo') and l.archived_at is null and l.received_at > now() - interval '1 day'
  on conflict (dedupe_key) do nothing;

  -- The nightly backup on the server notes each good run. Silence for a day and a half is worth a warning.
  if nullif(public.crm_setting_text('last_backup_at'), '') is not null and public.crm_setting_text('last_backup_at')::timestamptz < now() - interval '36 hours' then
    insert into public.crm_reminders (kind, title, due_at, dedupe_key)
    values ('alert_approval', 'The nightly database backup has not run since ' || to_char(public.crm_setting_text('last_backup_at')::timestamptz at time zone 'Africa/Lagos', 'DD Mon, HH24:MI') || '. Check the server.', now(), 'backup:' || v_today)
    on conflict (dedupe_key) do nothing;
  end if;

  -- One summary a day, from the set time (Lagos).
  v_at := coalesce((select (s.value #>> '{}')::time from public.crm_settings s where s.key = 'daily_summary_time'), time '08:00');
  if (now() at time zone 'Africa/Lagos')::time >= v_at
     and not exists (select 1 from public.crm_reminders r where r.dedupe_key = 'daily:' || v_today) then
    select count(*), string_agg('• ' || x.title || case when x.due_on < v_today and x.kind <> 'lead_new' then ' (overdue)' else '' end, E'\n' order by x.due_on, x.title)
      filter (where x.n <= 6)
    into v_count, v_text
    from (select i.*, row_number() over (order by i.due_on, i.title) as n from public.crm_due_items() i) x;
    insert into public.crm_reminders (kind, title, due_at, dedupe_key)
    values ('daily_summary',
            left('WALKFLOW today: ' || case when v_count = 0 then 'nothing due.' else v_count || ' to look at' || E'\n' || v_text end, 300),
            now(), 'daily:' || v_today)
    on conflict (dedupe_key) do nothing;
  end if;

  -- An old summary that never got through is dropped, not sent late.
  update public.crm_reminders set status = 'cancelled' where kind = 'daily_summary' and status = 'pending' and dedupe_key <> 'daily:' || v_today;

  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'text', r.title) order by r.due_at), '[]')
    from (select * from public.crm_reminders x
          where x.status = 'pending' and x.kind in ('alert_lead', 'alert_approval', 'daily_summary') and x.created_at > now() - interval '2 days'
          order by x.due_at limit 20) r);
end $$;

-- ---------------------------------------------------------------------------
-- How to pay, standard terms, and who pays through Upwork
-- ---------------------------------------------------------------------------
alter table public.crm_clients
  add column if not exists pays_via text check (pays_via is null or pays_via in ('direct', 'upwork'));

insert into public.crm_settings (key, value, note) values
  ('how_to_pay', '""', 'Payment instructions shown on invoices to direct clients'),
  ('how_to_pay_upwork', to_jsonb('Please pay through Upwork. We will set up the payment on your Upwork contract, so please do not send money any other way.'::text), 'Shown on invoices to Upwork clients'),
  ('standard_terms', to_jsonb(concat_ws(E'\n',
     '1. What is included: the work described in your offer. Anything extra is priced and agreed before we start it.',
     '2. Changes: each order includes two rounds of changes. More changes are priced first.',
     '3. Payments: you pay by the payment plan in your offer. Work on each stage starts once its payment is received.',
     '4. Delays: dates depend on getting your content, access and feedback on time. If they are late, dates move by the same amount. If we are running late, we tell you early and agree a new date.',
     '5. Cancelling and refunds: you can cancel at any time in writing. Payment for work already done is not refunded. Money paid for work not yet started is refunded.',
     '6. Ownership: once paid in full, the finished work made for you is yours. Other companies'' tools, software and licences stay under their own terms. We may show the work in our portfolio unless you ask us not to.',
     '7. Your accounts: your accounts, data and domain stay yours.',
     '8. Upwork: if you hired us through Upwork, Upwork''s terms also apply and come first.')), 'Kept with every offer and invoice when it is sent'),
  ('last_backup_at', '""', 'When the nightly database backup on the server last succeeded')
on conflict (key) do nothing;

create or replace function public.crm_setting_text(p_key text)
returns text language sql stable set search_path = '' as $$
  select coalesce((select s.value #>> '{}' from public.crm_settings s where s.key = p_key), '')
$$;

create or replace function public.crm_pays_via(p_client uuid)
returns text language sql stable set search_path = '' as $$
  select coalesce(c.pays_via,
    case when exists (select 1 from public.crm_leads l where l.client_id = c.id and l.source_key = 'upwork') then 'upwork' else 'direct' end)
  from public.crm_clients c where c.id = p_client
$$;

create or replace function public.crm_payment_settings()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object('how_to_pay', public.crm_setting_text('how_to_pay'),
    'how_to_pay_upwork', public.crm_setting_text('how_to_pay_upwork'), 'standard_terms', public.crm_setting_text('standard_terms'),
    'last_backup_at', public.crm_setting_text('last_backup_at'));
end $$;

create or replace function public.crm_payment_settings_save(p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  k text;
  v text;
begin
  perform public.crm_require_owner();
  foreach k in array array['how_to_pay', 'how_to_pay_upwork', 'standard_terms'] loop
    v := btrim(replace(coalesce(p ->> k, ''), E'\r', ''), E' \n\t');
    if char_length(v) > (case when k = 'standard_terms' then 4000 else 2000 end) then
      raise exception 'One of the texts is too long.' using errcode = 'P0001';
    end if;
    update public.crm_settings set value = to_jsonb(v) where key = k;
  end loop;
  return true;
end $$;

create or replace function public.crm_client_pays(p_client uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (select jsonb_build_object('chosen', coalesce(c.pays_via, ''), 'effective', public.crm_pays_via(c.id))
          from public.crm_clients c where c.id = p_client);
end $$;

create or replace function public.crm_client_pays_save(p_client uuid, p_via text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if coalesce(p_via, '') not in ('', 'direct', 'upwork') then return false; end if;
  update public.crm_clients set pays_via = nullif(p_via, '') where id = p_client;
  return found;
end $$;

-- The terms are copied onto an offer or invoice at the moment it is sent, so later edits never change what a client agreed to.
create or replace function public.crm_document_terms()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.content := coalesce(new.content, '{}'::jsonb) - 'standard_terms';
  if public.crm_setting_text('standard_terms') <> '' then
    new.content := new.content || jsonb_build_object('standard_terms', public.crm_setting_text('standard_terms'));
  end if;
  return new;
end $$;
drop trigger if exists crm_document_terms on public.crm_documents;
create trigger crm_document_terms before update of status on public.crm_documents
  for each row when (old.status = 'draft' and new.status = 'sent' and new.kind in ('proposal', 'invoice'))
  execute function public.crm_document_terms();

-- The terms and, for an invoice, how to pay. A note typed on the invoice itself wins over the Settings text.
create or replace function public.crm_document_text_work(p_doc uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'standard_terms', nullif(d.content ->> 'standard_terms', ''),
    'how_to_pay', case when d.kind = 'invoice' then coalesce(
        nullif(d.content ->> 'payment_note', ''),
        nullif(public.crm_setting_text(case public.crm_pays_via(d.client_id) when 'upwork' then 'how_to_pay_upwork' else 'how_to_pay' end), '')) end)
  from public.crm_documents d where d.id = p_doc
$$;

create or replace function public.crm_document_text(p_doc uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return public.crm_document_text_work(p_doc);
end $$;

-- For a signed-in client: only for an offer or invoice the portal already shows them.
create or replace function public.portal_document_text(p_doc uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v public.crm_portal_access := public.crm_portal_who();
  d public.crm_documents;
begin
  select * into d from public.crm_documents x where x.id = p_doc and x.client_id = v.client_id and x.kind in ('proposal', 'invoice');
  if not found then raise exception 'Not found.' using errcode = 'no_data_found'; end if;
  if d.kind = 'invoice' then
    perform public.crm_portal_invoice_work(v.client_id, d.id);
  elsif not exists (select 1 from jsonb_array_elements(public.crm_portal_project_work(v.client_id, d.project_id) -> 'phases') e
                    where e -> 'proposal' ->> 'id' = d.id::text) then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  return public.crm_document_text_work(d.id);
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_lead_source_for', 'crm_lead_campaign', 'crm_setting_text', 'crm_pays_via',
      'crm_payment_settings', 'crm_payment_settings_save', 'crm_client_pays', 'crm_client_pays_save', 'crm_document_terms',
      'crm_document_text_work', 'crm_document_text', 'portal_document_text')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    -- The owner-only ones refuse everyone else themselves. The small helpers are needed because the owner's own calls run them.
    if f.name <> 'crm_document_terms' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: new_functions 12, open_to_public 0, new_sources 2.
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('crm_lead_source_for', 'crm_lead_campaign', 'crm_setting_text', 'crm_pays_via',
            'crm_payment_settings', 'crm_payment_settings_save', 'crm_client_pays', 'crm_client_pays_save', 'crm_document_terms',
            'crm_document_text_work', 'crm_document_text', 'portal_document_text')) as new_functions,
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('crm_lead_source_for', 'crm_lead_campaign', 'crm_setting_text', 'crm_pays_via',
            'crm_payment_settings', 'crm_payment_settings_save', 'crm_client_pays', 'crm_client_pays_save', 'crm_document_terms',
            'crm_document_text_work', 'crm_document_text', 'portal_document_text')
            and has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       (select count(*) from public.crm_lead_sources where key in ('ads', 'brevo')) as new_sources;

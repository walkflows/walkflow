-- WALKFLOW client portal, step P4: the client approves a phase online.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0029 and 0030.
-- Changes only functions (no table, no data). Everything runs in one transaction. Safe to run twice.
--
-- What approving now does (all in one step, so a half-finished approval cannot exist):
--   1. records the approval (name, time, exactly what the client saw) - frozen, as since 0029;
--   2. marks that proposal "accepted" - the existing rules then tick "Client accepts" and move the phase to "approved";
--   3. adds a line to the project timeline (private, not shared with the client);
--   4. queues a Telegram alert for Joshua (names only, no money) - sent by the same n8n flow as lead alerts, when Telegram is on;
--   5. puts "Client approved ... share the deposit invoice" on the Today screen until a deposit invoice has been sent.
-- Nothing is ever emailed to the client by this file.

begin;

do $$
begin
  if to_regprocedure('public.portal_approve_phase(uuid, uuid, text)') is null or to_regprocedure('public.crm_alerts(text, jsonb)') is null then
    raise exception 'Stop: run 0029 and 0030 first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The client approves one phase against the proposal they were shown.
-- ---------------------------------------------------------------------------
create or replace function public.portal_approve_phase(p_phase uuid, p_document uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.crm_portal_access := public.crm_portal_who();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  ph record;
  d record;
  v_id uuid;
  v_client text;
  v_project text;
  v_status text;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 300 or v_name ~ '[[:cntrl:]]' then
    raise exception 'Please type your full name to approve.' using errcode = 'invalid_parameter_value';
  end if;
  select x.id, x.project_id, x.number, x.name, x.scope, x.status, x.price_amount, x.currency, x.deposit_percent into ph
  from public.crm_project_phases x
  join public.crm_projects p on p.id = x.project_id and p.client_id = v.client_id and p.shared and p.archived_at is null
  where x.id = p_phase and x.shared;
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  -- Lock the proposal so two quick clicks (or two people) cannot both pass the checks below.
  select y.id, y.number, y.version, y.title, y.total, y.currency, y.status, y.valid_until into d
  from public.crm_documents y
  where y.id = p_document and y.client_id = v.client_id and y.phase_id = ph.id and y.shared and y.kind = 'proposal'
  for update of y;
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.crm_portal_approvals a where a.phase_id = ph.id and a.document_id = d.id) then
    return jsonb_build_object('approved', true, 'already', true, 'phase_status', ph.status);
  end if;
  if ph.status <> 'proposal' or d.status <> 'sent' then
    raise exception 'This phase is not waiting for approval.' using errcode = 'invalid_parameter_value';
  end if;
  if d.valid_until is not null and d.valid_until < public.crm_today() then
    raise exception 'This proposal has expired. Please contact Joshua for an updated one.' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.crm_portal_approvals (client_id, access_id, project_id, phase_id, document_id, approved_by, snapshot)
  values (v.client_id, v.id, ph.project_id, ph.id, d.id, v_name,
    jsonb_build_object('phase_number', ph.number, 'phase_name', ph.name, 'scope', ph.scope, 'price_amount', ph.price_amount,
      'currency', ph.currency, 'deposit_percent', ph.deposit_percent, 'document_number', d.number, 'document_version', d.version,
      'document_title', d.title, 'document_total', d.total, 'document_currency', d.currency,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity,
                  'unit_price', l.unit_price) order by l.position), '[]')
                from public.crm_document_lines l where l.document_id = d.id)))
  on conflict (phase_id, document_id) do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('approved', true, 'already', true, 'phase_status', ph.status);
  end if;
  insert into public.crm_portal_events (access_id, kind) values (v.id, 'approval');

  -- The same thing the owner's "Mark accepted" does. The existing rules tick "Client accepts" and set the phase to "approved".
  update public.crm_documents set status = 'accepted', accepted_at = now() where id = d.id and status = 'sent';
  perform public.crm_money_tick(ph.project_id, 'proposal_sent');
  perform public.crm_money_tick(ph.project_id, 'accepted');

  select c.name into v_client from public.crm_clients c where c.id = v.client_id;
  select p.name into v_project from public.crm_projects p where p.id = ph.project_id;
  perform public.crm_money_note(v.client_id, ph.project_id,
    'Phase ' || ph.number || ' (' || ph.name || ') approved online in the client portal by ' || v_name || '.');
  -- The Telegram text names people and phases only: no prices, no email addresses.
  insert into public.crm_reminders (kind, title, due_at, client_id, project_id, dedupe_key)
  values ('alert_approval',
          left('Approved online: ' || coalesce(v_client, 'a client') || E'\nPhase ' || ph.number || ': ' || ph.name
               || E'\nProject: ' || coalesce(v_project, '') || E'\nApproved by: ' || v_name
               || case when ph.deposit_percent > 0 then E'\nNext: share the deposit invoice.' else '' end, 300),
          now(), v.client_id, ph.project_id, 'alert_approval:' || v_id)
  on conflict (dedupe_key) do nothing;

  select x.status into v_status from public.crm_project_phases x where x.id = ph.id;
  return jsonb_build_object('approved', true, 'already', false, 'phase_status', v_status);
end $$;

-- ---------------------------------------------------------------------------
-- Today screen: an approved phase waits for its deposit invoice (only when there is a deposit).
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.crm_due_portal_base()') is null then
    alter function public.crm_due_items() rename to crm_due_portal_base;
  end if;
end $$;

create or replace function public.crm_due_items()
returns table (key text, kind text, title text, detail text, due_on date, client_id uuid, lead_id uuid, project_id uuid)
language sql stable set search_path = '' as $$
  select * from public.crm_due_portal_base()
  union all
  select 'approved:' || a.id, 'followup', left('Client approved: ' || coalesce(c.name, 'client') || ', phase ' || ph.number, 300),
         'Share the deposit invoice', (a.approved_at at time zone 'Africa/Lagos')::date, a.client_id, null::uuid, a.project_id
  from public.crm_portal_approvals a
  join public.crm_project_phases ph on ph.id = a.phase_id
  join public.crm_projects p on p.id = a.project_id
  join public.crm_clients c on c.id = a.client_id
  where p.archived_at is null and p.status in ('active', 'on_hold') and ph.status not in ('delivered', 'cancelled')
    and ph.deposit_percent > 0 and a.approved_at > now() - interval '30 days'
    and not exists (select 1 from public.crm_documents i where i.phase_id = ph.id and i.kind = 'invoice' and i.status in ('sent', 'paid'))
    and not exists (select 1 from public.crm_payments x where x.phase_id = ph.id and x.kind = 'deposit' and x.paid_on is not null)
    and not exists (
      select 1 from public.crm_reminders r
      where r.dedupe_key = 'approved:' || a.id and (r.status in ('done', 'cancelled') or r.snoozed_until > now()))
$$;

-- ---------------------------------------------------------------------------
-- The n8n door for Telegram: the same function as 0013, now also handing out the approval alert.
-- (Opened by the same secret as before; still shows only the message text.)
-- ---------------------------------------------------------------------------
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
         left('New lead: ' || c.name || E'\nSource: ' || s.name || coalesce(E'\nService: ' || l.service, '')
              || case when l.needs_review then E'\nPlease check: this person may already be on file.' else '' end, 300),
         l.received_at, l.client_id, l.id, 'alert_lead:' || l.id
  from public.crm_leads l join public.crm_clients c on c.id = l.client_id join public.crm_lead_sources s on s.key = l.source_key
  where l.source_key in ('website_form', 'free_check', 'booking') and l.archived_at is null and l.received_at > now() - interval '1 day'
  on conflict (dedupe_key) do nothing;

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

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('portal_approve_phase', 'crm_due_portal_base', 'crm_due_items', 'crm_alerts')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    -- like the earlier Today wrappers (0019, 0020): the base function must be callable too, because crm_due_items runs as the caller
    if f::text like 'portal\_approve\_phase%' or f::text like 'crm\_due\_%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
grant execute on function public.crm_alerts(text, jsonb) to anon;

commit;

-- Shown after a successful run. Expected: 4 functions, open_to_public 1 (crm_alerts, which needs the secret key), client_callable 3 (portal_approve_phase, crm_due_items and its base; the base, like every Today function, returns nothing to a client because the CRM tables are owner-only).
select count(*) as p4_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')) as client_callable
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('portal_approve_phase', 'crm_due_portal_base', 'crm_due_items', 'crm_alerts');

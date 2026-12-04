-- WALKFLOW CRM, step 5: reminders (Today screen, instant lead alert and 8am Telegram summary).
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0011 and 0012.
-- It adds only functions whose names start with "crm_". No table or data is changed or deleted.
-- Everything runs in one transaction. Safe to run twice.
--
-- Nothing is sent until you switch Telegram messages on (Today screen). No email or customer message is ever sent.

begin;

do $$
begin
  if to_regprocedure('public.crm_intake(text, jsonb)') is null or to_regprocedure('public.crm_project_add(jsonb)') is null then
    raise exception 'Stop: run 0011_crm_intake.sql and 0012_crm_projects.sql first.';
  end if;
end $$;

-- Everything that wants your attention now, worked out from the records themselves (so nothing can be forgotten).
-- "key" includes the date, so a new date brings an item back even after you marked the old one done.
create or replace function public.crm_due_items()
returns table (key text, kind text, title text, detail text, due_on date, client_id uuid, lead_id uuid, project_id uuid)
language sql stable set search_path = '' as $$
  with d as (select public.crm_today() as today),
  items as (
    select 'lead_new:' || l.id as key, 'lead_new' as kind, 'New lead: ' || c.name as title, s.name as detail,
           (l.received_at at time zone 'Africa/Lagos')::date as due_on, c.id as client_id, l.id as lead_id, null::uuid as project_id
    from public.crm_leads l join public.crm_clients c on c.id = l.client_id join public.crm_lead_sources s on s.key = l.source_key
    where l.archived_at is null and l.stage_key = 'new'
    union all
    select 'followup:' || l.id || ':' || (l.follow_up_at at time zone 'Africa/Lagos')::date, 'followup', 'Follow up: ' || c.name, l.next_action,
           (l.follow_up_at at time zone 'Africa/Lagos')::date, c.id, l.id, null
    from public.crm_leads l join public.crm_clients c on c.id = l.client_id join public.crm_pipeline_stages s on s.key = l.stage_key, d
    where l.archived_at is null and s.outcome = 'open' and (l.follow_up_at at time zone 'Africa/Lagos')::date <= d.today
    union all
    select 'meeting:' || m.id || ':' || extract(epoch from m.starts_at)::bigint, 'meeting', 'Call: ' || coalesce(c.name, 'unknown'),
           to_char(m.starts_at at time zone 'Africa/Lagos', 'FMDD Mon, HH24:MI') || ' Lagos time',
           (m.starts_at at time zone 'Africa/Lagos')::date, m.client_id, m.lead_id, m.project_id
    from public.crm_meetings m left join public.crm_clients c on c.id = m.client_id, d
    where m.status in ('scheduled', 'rescheduled') and coalesce(m.ends_at, m.starts_at) >= now()
      and (m.starts_at at time zone 'Africa/Lagos')::date <= d.today + 1
    union all
    select 'task:' || t.id || ':' || (t.due_at at time zone 'Africa/Lagos')::date, 'deadline', 'Task: ' || t.title, p.name,
           (t.due_at at time zone 'Africa/Lagos')::date, p.client_id, null, p.id
    from public.crm_tasks t join public.crm_projects p on p.id = t.project_id, d
    where t.done_at is null and p.archived_at is null and p.status in ('active', 'on_hold') and (t.due_at at time zone 'Africa/Lagos')::date <= d.today + 3
    union all
    select 'step:' || s.id || ':' || s.due_on, 'deadline', 'Step due: ' || s.title, p.name, s.due_on, p.client_id, null, p.id
    from public.crm_project_steps s join public.crm_projects p on p.id = s.project_id, d
    where s.done_at is null and p.archived_at is null and p.status in ('active', 'on_hold') and s.due_on <= d.today + 3
    union all
    select 'project:' || p.id || ':' || p.due_on, 'deadline', 'Project deadline: ' || p.name, c.name, p.due_on, p.client_id, null, p.id
    from public.crm_projects p join public.crm_clients c on c.id = p.client_id, d
    where p.archived_at is null and p.status in ('active', 'on_hold') and p.due_on <= d.today + 3
    union all
    select 'care:' || p.id || ':' || p.care_ends_on, 'care', 'Care period ends: ' || p.name, 'Offer the care plan', p.care_ends_on, p.client_id, null, p.id
    from public.crm_projects p, d
    where p.archived_at is null and p.status <> 'cancelled' and p.care_ends_on between d.today - 14 and d.today + 3
    union all
    select 'proposal:' || s.id, 'followup', 'Proposal not answered: ' || p.name, 'Follow up', (s.done_at at time zone 'Africa/Lagos')::date + 3, p.client_id, null, p.id
    from public.crm_project_steps s join public.crm_projects p on p.id = s.project_id, d
    where s.step_key = 'proposal_sent' and s.done_at is not null and p.archived_at is null and p.status = 'active'
      and (s.done_at at time zone 'Africa/Lagos')::date + 3 <= d.today
      and exists (select 1 from public.crm_project_steps a where a.project_id = p.id and a.step_key = 'accepted' and a.done_at is null)
    union all
    select 'review_ask:' || p.id, 'followup', 'Ask for a review: ' || p.name, null, p.handover_on + 3, p.client_id, null, p.id
    from public.crm_projects p, d
    where p.archived_at is null and p.status <> 'cancelled' and p.handover_on + 3 <= d.today
      and exists (select 1 from public.crm_project_steps a where a.project_id = p.id and a.step_key = 'ask_review' and a.done_at is null)
  )
  select i.key, i.kind, left(i.title, 300), i.detail, i.due_on, i.client_id, i.lead_id, i.project_id
  from items i
  where not exists (
    select 1 from public.crm_reminders r
    where r.dedupe_key = i.key and (r.status in ('done', 'cancelled') or r.snoozed_until > now()))
$$;

create or replace function public.crm_today_view()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'today', public.crm_today(),
    'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.due_on, i.title), '[]') from public.crm_due_items() i),
    'telegram_on', coalesce((select s.value = 'true'::jsonb from public.crm_settings s where s.key = 'telegram_enabled'), false),
    'last_sent_at', (select max(r.sent_at) from public.crm_reminders r),
    'failed_arrivals', (select count(*) from public.crm_intake_log l where l.result = 'failed' and l.received_at > now() - interval '7 days'));
end $$;

-- "Done" hides an item for good (for that date). "Snooze" hides it until 08:00 Lagos, p_days days from today.
create or replace function public.crm_reminder_set(p_key text, p_days integer default null)
returns boolean language plpgsql set search_path = '' as $$
declare
  i record;
  v_until timestamptz;
begin
  perform public.crm_require_owner();
  select * into i from public.crm_due_items() x where x.key = p_key;
  if not found then return false; end if;
  if p_days is not null then
    v_until := (public.crm_today() + greatest(1, least(p_days, 60)) + time '08:00') at time zone 'Africa/Lagos';
  end if;
  insert into public.crm_reminders (kind, title, due_at, status, snoozed_until, client_id, lead_id, project_id, dedupe_key)
  values (i.kind, i.title, (i.due_on + time '08:00') at time zone 'Africa/Lagos', case when p_days is null then 'done' else 'pending' end,
          v_until, i.client_id, i.lead_id, i.project_id, i.key)
  on conflict (dedupe_key) do update set status = excluded.status, snoozed_until = excluded.snoozed_until;
  return true;
end $$;

create or replace function public.crm_telegram_set(p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_settings set value = to_jsonb(p_on) where key = 'telegram_enabled';
  return found;
end $$;

-- The door for n8n, opened by the same secret as crm_intake.
--   'pull' answers the Telegram messages that are due: [{"id": ..., "text": ...}]
--   'sent' with {"id": ...} marks one as delivered. Until then it is offered again, so a failed send is retried.
-- It reveals only these messages (names, task titles, dates). No email addresses, notes or money.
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
    where id = (p ->> 'id')::uuid and status = 'pending' and kind in ('alert_lead', 'daily_summary');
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
          where x.status = 'pending' and x.kind in ('alert_lead', 'daily_summary') and x.created_at > now() - interval '2 days'
          order by x.due_at limit 20) r);
end $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_due_items', 'crm_today_view', 'crm_reminder_set', 'crm_telegram_set', 'crm_alerts')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text not like 'crm_alerts%' and f::text not like 'public.crm_alerts%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
grant execute on function public.crm_alerts(text, jsonb) to anon;

commit;

-- Shown in the SQL editor after a successful run. Expected: 5 functions, 1 open to the public key.
select count(*) as crm_step5_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_due_items', 'crm_today_view', 'crm_reminder_set', 'crm_telegram_set', 'crm_alerts');

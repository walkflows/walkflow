-- WALKFLOW CRM, step 4: projects and meetings.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0010.
-- It adds only functions whose names start with "crm_". No table or data is changed or deleted.
-- Everything runs in one transaction. Safe to run twice.
--
-- Every function runs with the rights of the signed-in login ("security invoker"), refuses anyone who is not
-- the owner, and cannot be called with the public key.

begin;

do $$
begin
  if to_regprocedure('public.crm_lead_add(jsonb)') is null then
    raise exception 'Stop: run 0010_crm_leads_clients.sql first.';
  end if;
end $$;

create or replace function public.crm_today()
returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Africa/Lagos')::date $$;

-- The care period runs from the handover date.
create or replace function public.crm_care_end(p_from date, p_period text)
returns date language sql immutable set search_path = '' as $$
  select case p_period when '1_week' then p_from + 7 when '2_weeks' then p_from + 14 when '1_month' then (p_from + interval '1 month')::date end
$$;

-- Creates a project with its journey checklist (the lead arriving is the lead itself, so the list starts at step 2).
-- From a lead: the lead moves to Won and "Client accepts" is ticked. One lead cannot create two live projects.
create or replace function public.crm_project_add(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_lead   uuid := nullif(p ->> 'lead_id', '')::uuid;
  v_client uuid := nullif(p ->> 'client_id', '')::uuid;
  v_id     uuid;
  l        public.crm_leads;
begin
  perform public.crm_require_owner();
  if v_lead is not null then
    select * into l from public.crm_leads where id = v_lead for update;
    if not found then return null; end if;
    v_client := l.client_id;
    select id into v_id from public.crm_projects where lead_id = v_lead and status <> 'cancelled' order by created_at limit 1;
    if found then return jsonb_build_object('id', v_id, 'repeat', true); end if;
  end if;
  if v_client is null or not exists (select 1 from public.crm_clients where id = v_client) then return null; end if;

  insert into public.crm_projects (client_id, lead_id, name, service, price_amount, currency, starts_on, due_on)
  values (v_client, v_lead, btrim(p ->> 'name'), nullif(p ->> 'service', ''), nullif(p ->> 'price_amount', '')::numeric,
          nullif(p ->> 'currency', ''), coalesce(nullif(p ->> 'starts_on', '')::date, public.crm_today()), nullif(p ->> 'due_on', '')::date)
  returning id into v_id;

  insert into public.crm_project_steps (project_id, step_key, position, title, meeting_mode, done_at)
  select v_id, s.key, s.pos, s.title, s.mode, case when v_lead is not null and s.key = 'accepted' then now() end
  from (values
    ('discovery', 2, 'Discovery call or chat', 'call'), ('proposal_sent', 3, 'Proposal sent', null), ('accepted', 4, 'Client accepts', null),
    ('contract', 5, 'Contract sent and signed', null), ('deposit', 6, 'Deposit paid', null), ('access_files', 7, 'Collect access and files (never passwords)', null),
    ('build', 8, 'Build', null), ('review', 9, 'Review', 'call'), ('changes', 10, 'Changes', null), ('final_approval', 11, 'Final approval', null),
    ('final_payment', 12, 'Final payment', null), ('handover', 13, 'Handover', 'call'), ('ask_review', 14, 'Ask for a review', null),
    ('care_plan', 15, 'Offer care plan', null), ('referral', 16, 'Referral programme and repeat work', null)
  ) as s(key, pos, title, mode);

  update public.crm_clients set status = 'client', archived_at = null where id = v_client;
  if v_lead is not null then
    update public.crm_leads set stage_key = coalesce((select key from public.crm_pipeline_stages where outcome = 'won' order by sort_order limit 1), stage_key)
    where id = v_lead;
  end if;
  insert into public.crm_activities (client_id, lead_id, project_id, kind, summary)
  values (v_client, v_lead, v_id, 'system', 'Project created: ' || btrim(p ->> 'name'));
  return jsonb_build_object('id', v_id, 'repeat', false);
end $$;

-- p_show: 'active' (includes on hold), 'completed', 'cancelled', 'archived'
create or replace function public.crm_project_list(p_show text default 'active')
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (
    select coalesce(jsonb_agg(row_data order by next_on nulls last, created_at desc), '[]') from (
      select p.created_at, n.next_on, jsonb_build_object(
        'id', p.id, 'name', p.name, 'client_id', p.client_id, 'client_name', c.name, 'status', p.status, 'due_on', p.due_on,
        'care_ends_on', p.care_ends_on, 'next_on', n.next_on,
        'next_step', (select s.title from public.crm_project_steps s where s.project_id = p.id and s.done_at is null order by s.position limit 1),
        'steps_done', (select count(*) from public.crm_project_steps s where s.project_id = p.id and s.done_at is not null),
        'steps_total', (select count(*) from public.crm_project_steps s where s.project_id = p.id),
        'open_tasks', (select count(*) from public.crm_tasks t where t.project_id = p.id and t.done_at is null)) as row_data
      from public.crm_projects p
      join public.crm_clients c on c.id = p.client_id
      -- The next deadline: the earliest of an open task, an open step or the project itself.
      cross join lateral (
        select least(
          (select min((t.due_at at time zone 'Africa/Lagos')::date) from public.crm_tasks t where t.project_id = p.id and t.done_at is null),
          (select min(s.due_on) from public.crm_project_steps s where s.project_id = p.id and s.done_at is null),
          case when p.status in ('active', 'on_hold') then p.due_on end) as next_on
      ) n
      where case p_show
              when 'archived' then p.archived_at is not null
              when 'completed' then p.archived_at is null and p.status = 'completed'
              when 'cancelled' then p.archived_at is null and p.status = 'cancelled'
              else p.archived_at is null and p.status in ('active', 'on_hold')
            end
      order by n.next_on nulls last, p.created_at desc
      limit 300
    ) x);
end $$;

create or replace function public.crm_project_get(p_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  p public.crm_projects;
begin
  perform public.crm_require_owner();
  select * into p from public.crm_projects where id = p_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'project', to_jsonb(p),
    'client', (select to_jsonb(c) from public.crm_clients c where c.id = p.client_id),
    'steps', (select coalesce(jsonb_agg(to_jsonb(s) order by s.position), '[]') from public.crm_project_steps s where s.project_id = p.id),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t) order by (t.done_at is not null), t.due_at nulls last, t.created_at), '[]') from public.crm_tasks t where t.project_id = p.id),
    'files', (select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc), '[]') from public.crm_files f where f.project_id = p.id),
    'meetings', (select coalesce(jsonb_agg(to_jsonb(m) order by m.starts_at desc), '[]') from public.crm_meetings m
                 where m.project_id = p.id or (p.lead_id is not null and m.lead_id = p.lead_id)),
    'notes', (select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at desc), '[]') from public.crm_internal_notes n where n.project_id = p.id),
    'activities', (select coalesce(jsonb_agg(to_jsonb(a) order by a.occurred_at desc, a.created_at desc), '[]') from public.crm_activities a where a.project_id = p.id));
end $$;

create or replace function public.crm_project_update(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_handover date := nullif(p ->> 'handover_on', '')::date;
  v_care     text := nullif(p ->> 'care_period', '');
  v_old      text;
  v_client   uuid;
  v_new      text := p ->> 'status';
begin
  perform public.crm_require_owner();
  select status, client_id into v_old, v_client from public.crm_projects where id = p_id for update;
  if not found then return false; end if;
  update public.crm_projects set
    name         = btrim(p ->> 'name'),
    service      = nullif(p ->> 'service', ''),
    status       = v_new,
    price_amount = nullif(p ->> 'price_amount', '')::numeric,
    currency     = nullif(p ->> 'currency', ''),
    starts_on    = nullif(p ->> 'starts_on', '')::date,
    due_on       = nullif(p ->> 'due_on', '')::date,
    handover_on  = v_handover,
    care_period  = v_care,
    care_ends_on = public.crm_care_end(v_handover, v_care)
  where id = p_id;
  if v_old is distinct from v_new then
    insert into public.crm_activities (client_id, project_id, kind, summary)
    values (v_client, p_id, 'system', 'Project status: ' || replace(v_old, '_', ' ') || ' → ' || replace(v_new, '_', ' '));
  end if;
  return true;
end $$;

create or replace function public.crm_project_archive(p_id uuid, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_projects set archived_at = case when p_on then now() end where id = p_id;
  return found;
end $$;

-- Saves one checklist step. A chat instead of a call needs a short note before it can be ticked off.
-- Ticking "Handover" sets the handover date (if empty) and so the end of the care period.
create or replace function public.crm_step_save(p_project uuid, p_step uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  s         public.crm_project_steps;
  v_client  uuid;
  v_done    boolean := coalesce((p ->> 'done')::boolean, false);
  v_on      date := nullif(p ->> 'done_on', '')::date;
  v_mode    text;
  v_note    text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  v_done_at timestamptz;
begin
  perform public.crm_require_owner();
  select * into s from public.crm_project_steps where id = p_step and project_id = p_project for update;
  if not found then return false; end if;
  select client_id into v_client from public.crm_projects where id = p_project;
  v_mode := case when s.meeting_mode is not null then coalesce(nullif(p ->> 'meeting_mode', ''), s.meeting_mode) end;
  v_done_at := case
                 when not v_done then null
                 when s.done_at is not null and (v_on is null or v_on = (s.done_at at time zone 'Africa/Lagos')::date) then s.done_at
                 when v_on is null or v_on = public.crm_today() then now()
                 else (v_on + time '12:00') at time zone 'Africa/Lagos'
               end;
  update public.crm_project_steps set done_at = v_done_at, due_on = nullif(p ->> 'due_on', '')::date, meeting_mode = v_mode, note = v_note
  where id = p_step;
  if v_done and s.done_at is null then
    insert into public.crm_activities (client_id, project_id, kind, summary, occurred_at)
    values (v_client, p_project, coalesce(v_mode, 'other'), 'Done: ' || s.title || coalesce('. ' || left(v_note, 1500), ''), v_done_at);
    if s.step_key = 'handover' then
      update public.crm_projects set
        handover_on = coalesce(handover_on, (v_done_at at time zone 'Africa/Lagos')::date),
        care_ends_on = public.crm_care_end(coalesce(handover_on, (v_done_at at time zone 'Africa/Lagos')::date), care_period)
      where id = p_project;
    end if;
  end if;
  return true;
end $$;

-- Tasks. A deadline means 17:00 Lagos time on that day.
create or replace function public.crm_task_add(p_project uuid, p_title text, p_due date)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_client uuid;
begin
  perform public.crm_require_owner();
  select client_id into v_client from public.crm_projects where id = p_project;
  if not found then return false; end if;
  insert into public.crm_tasks (client_id, project_id, title, due_at)
  values (v_client, p_project, btrim(p_title), (p_due + time '17:00') at time zone 'Africa/Lagos');
  return true;
end $$;

create or replace function public.crm_task_done(p_project uuid, p_task uuid, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_tasks set done_at = case when p_on then coalesce(done_at, now()) end where id = p_task and project_id = p_project;
  return found;
end $$;

create or replace function public.crm_task_remove(p_project uuid, p_task uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  delete from public.crm_tasks where id = p_task and project_id = p_project;
  return found;
end $$;

create or replace function public.crm_project_note_add(p_project uuid, p_body text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_client uuid;
begin
  perform public.crm_require_owner();
  select client_id into v_client from public.crm_projects where id = p_project;
  if not found then return false; end if;
  insert into public.crm_internal_notes (client_id, project_id, body) values (v_client, p_project, btrim(p_body));
  return true;
end $$;

create or replace function public.crm_project_file_add(p_project uuid, p_label text, p_url text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_client uuid;
begin
  perform public.crm_require_owner();
  select client_id into v_client from public.crm_projects where id = p_project;
  if not found then return false; end if;
  insert into public.crm_files (client_id, project_id, label, url) values (v_client, p_project, btrim(p_label), btrim(p_url));
  return true;
end $$;

-- A client's projects and meetings, for the client profile.
create or replace function public.crm_client_work(p_client uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'projects', (select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at desc), '[]') from public.crm_projects p where p.client_id = p_client),
    'meetings', (select coalesce(jsonb_agg(to_jsonb(m) order by m.starts_at desc), '[]') from public.crm_meetings m where m.client_id = p_client));
end $$;

-- p_show: 'upcoming' (not finished yet, not cancelled) or 'past' (everything else)
create or replace function public.crm_meeting_list(p_show text default 'upcoming')
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (
    select coalesce(jsonb_agg(row_data order by (case when p_show = 'past' then -extract(epoch from coalesce(starts_at, created_at)) else extract(epoch from coalesce(starts_at, created_at)) end)), '[]') from (
      select m.starts_at, m.created_at, to_jsonb(m) || jsonb_build_object('client_name', c.name) as row_data
      from public.crm_meetings m
      left join public.crm_clients c on c.id = m.client_id
      where (m.status in ('scheduled', 'rescheduled') and coalesce(m.ends_at, m.starts_at, now()) >= now()) = (p_show <> 'past')
      order by case when p_show = 'past' then -extract(epoch from coalesce(m.starts_at, m.created_at)) else extract(epoch from coalesce(m.starts_at, m.created_at)) end
      limit 200
    ) x);
end $$;

-- Marks a meeting as held (or not). The calendar check never overwrites a completed meeting.
create or replace function public.crm_meeting_complete(p_id uuid, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_meetings set status = case when p_on then 'completed' else 'scheduled' end
  where id = p_id and status <> 'cancelled';
  return found;
end $$;

-- Only a signed-in login may call these (and each then checks for the owner). The public key may not.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'crm_today', 'crm_care_end', 'crm_project_add', 'crm_project_list', 'crm_project_get', 'crm_project_update', 'crm_project_archive',
      'crm_step_save', 'crm_task_add', 'crm_task_done', 'crm_task_remove', 'crm_project_note_add', 'crm_project_file_add',
      'crm_client_work', 'crm_meeting_list', 'crm_meeting_complete')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown in the SQL editor after a successful run. Expected: 16 functions, 0 open to the public key.
select count(*) as crm_step4_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'crm_today', 'crm_care_end', 'crm_project_add', 'crm_project_list', 'crm_project_get', 'crm_project_update', 'crm_project_archive',
  'crm_step_save', 'crm_task_add', 'crm_task_done', 'crm_task_remove', 'crm_project_note_add', 'crm_project_file_add',
  'crm_client_work', 'crm_meeting_list', 'crm_meeting_complete');

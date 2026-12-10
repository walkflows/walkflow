-- WALKFLOW CRM, step 11D: the "Next step" button, progress, and "Convert to client" by button only.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0024.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
-- No table changes and no data changes: it only replaces and adds functions.
--
-- What changes:
--   * A lead moved to Won no longer turns a prospect into a client, and creating a project no longer does either.
--     You do it yourself with the "Convert to client" button (crm_client_convert). Existing clients stay clients.
--   * crm_step_tick ticks off one checklist step with one click (the "Next step" button), keeping its date and note.
--   * The project list skips the steps of cancelled phases, and its "next step" skips delivered phases.

begin;

do $$
begin
  if to_regprocedure('public.crm_project_merge(uuid, uuid, text)') is null then
    raise exception 'Stop: run 0024 first.';
  end if;
end $$;

-- A stage change is written to the timeline whoever makes it. (Until now a won lead also turned a prospect into a
-- client; that is now done by the "Convert to client" button only.)
create or replace function public.crm_log_stage_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.crm_activities (client_id, lead_id, kind, summary)
  select new.client_id, new.id, 'stage_change',
         'Stage: ' || o.name || ' → ' || n.name || coalesce(' (' || nullif(case when n.outcome = 'lost' then new.lost_reason end, '') || ')', '')
  from public.crm_pipeline_stages o, public.crm_pipeline_stages n
  where o.key = old.stage_key and n.key = new.stage_key;
  return new;
end $$;

-- Creates a project with its journey checklist (0012, unchanged except: the client's status is no longer changed).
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

  -- An archived client comes back into the lists. Its status (prospect or client) is left as it is.
  update public.crm_clients set archived_at = null where id = v_client and archived_at is not null;
  if v_lead is not null then
    update public.crm_leads set stage_key = coalesce((select key from public.crm_pipeline_stages where outcome = 'won' order by sort_order limit 1), stage_key)
    where id = v_lead;
  end if;
  insert into public.crm_activities (client_id, lead_id, project_id, kind, summary)
  values (v_client, v_lead, v_id, 'system', 'Project created: ' || btrim(p ->> 'name'));
  return jsonb_build_object('id', v_id, 'repeat', false);
end $$;

-- The "Convert to client" button. A prospect (or past client) becomes a client; written to the timeline.
create or replace function public.crm_client_convert(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_old text;
begin
  perform public.crm_require_owner();
  select status into v_old from public.crm_clients where id = p_id for update;
  if not found then return false; end if;
  if v_old = 'client' then return true; end if;
  update public.crm_clients set status = 'client', archived_at = null where id = p_id;
  insert into public.crm_activities (client_id, kind, summary)
  values (p_id, 'system', case when v_old = 'past' then 'Marked as a client again.' else 'Converted from prospect to client.' end);
  return true;
end $$;

-- The "Next step" button: ticks one step off with today's date, keeping its due date and note.
-- A step done as a chat (instead of a call) still needs its short note first, as on the step itself.
create or replace function public.crm_step_tick(p_project uuid, p_step uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  s public.crm_project_steps;
begin
  perform public.crm_require_owner();
  select * into s from public.crm_project_steps where id = p_step and project_id = p_project;
  if not found then return false; end if;
  if s.done_at is not null then return true; end if;
  if s.meeting_mode = 'chat' and s.note is null then
    raise exception 'This step was a chat update: open it and add a short note first.' using errcode = 'P0001';
  end if;
  return public.crm_step_save(p_project, p_step, jsonb_build_object('done', true, 'due_on', s.due_on, 'note', s.note));
end $$;

-- Project list (0023): steps of a cancelled phase no longer count, and the next step skips closed phases.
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
        'next_step', (select s.title || coalesce(' · ' || ph.name, '')
          from public.crm_project_steps s left join public.crm_project_phases ph on ph.id = s.phase_id
          where s.project_id = p.id and s.done_at is null and (ph.id is null or ph.status not in ('delivered', 'cancelled'))
          order by case when ph.id is not null then ph.number when s.position < 13 then 1 else 1000 end, s.position limit 1),
        'steps_done', (select count(*) from public.crm_project_steps s left join public.crm_project_phases ph on ph.id = s.phase_id
          where s.project_id = p.id and s.done_at is not null and (ph.id is null or ph.status <> 'cancelled')),
        'steps_total', (select count(*) from public.crm_project_steps s left join public.crm_project_phases ph on ph.id = s.phase_id
          where s.project_id = p.id and (ph.id is null or ph.status <> 'cancelled')),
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

-- Who may run what. Nothing here is open to the website's public key.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_project_add', 'crm_client_convert', 'crm_step_tick', 'crm_project_list', 'crm_log_stage_change')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text not like '%crm_log_stage_change%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: automatic_conversions 0, new_buttons 2, open_to_public 0.
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('crm_log_stage_change', 'crm_project_add')
       and pg_get_functiondef(p.oid) ilike '%status = ''client''%') as automatic_conversions,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('crm_client_convert', 'crm_step_tick')) as new_buttons,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('crm_client_convert', 'crm_step_tick', 'crm_project_add', 'crm_project_list')
       and has_function_privilege('anon', p.oid, 'execute')) as open_to_public;

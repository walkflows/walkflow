-- WALKFLOW CRM, step 11C: merge two projects of the same client into one project with phases.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0023.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
-- Running this file merges NOTHING. It only adds the tool; you merge from the project page.
--
-- How a merge works (crm_project_merge):
--   * Both projects must belong to the same client, use the same currency, and neither may already be merged.
--   * Before anything moves, a full copy of both projects' records is saved in crm_project_merges (a backup
--     inside the database, so a merge can always be traced and, if ever needed, reversed by hand).
--   * The other project's phases become the next phases of the kept project (its Phase 1 becomes Phase 2, and so on),
--     with their own steps, documents, payments, costs and tasks. Invoice numbers, amounts, dates and ticks never change.
--   * Its files, notes, timeline, meetings and reminders move to the kept project. Its once-per-job ticks are copied
--     onto the kept project's matching steps when those are not ticked yet (notes are joined, nothing is lost).
--   * The other project is NOT deleted: it is archived and marked "merged into" the kept one.
--   * All of it happens in one step: if any part fails, nothing changes.

begin;

do $$
begin
  if to_regprocedure('public.crm_project_phases(uuid)') is null then
    raise exception 'Stop: run 0022 and 0023 first.';
  end if;
end $$;

alter table public.crm_projects
  add column if not exists merged_into uuid references public.crm_projects (id) on delete set null,
  add column if not exists merged_at   timestamptz;

-- The merge record and backup. Owner-only, like every CRM table.
create table if not exists public.crm_project_merges (
  id          uuid primary key default gen_random_uuid(),
  kept_id     uuid not null references public.crm_projects (id) on delete cascade,
  merged_id   uuid not null references public.crm_projects (id) on delete cascade,
  phase_ids   uuid[] not null default '{}',
  moved       jsonb not null default '{}'::jsonb,
  backup      jsonb not null,
  created_at  timestamptz not null default now()
);
alter table public.crm_project_merges enable row level security;
revoke all on public.crm_project_merges from public, anon, authenticated;
grant select on public.crm_project_merges to authenticated;
drop policy if exists crm_owner_read on public.crm_project_merges;
create policy crm_owner_read on public.crm_project_merges for select to authenticated using ((select public.crm_is_owner()));
-- Written only by crm_project_merge (below), which checks the owner first.
drop policy if exists crm_owner_insert on public.crm_project_merges;
create policy crm_owner_insert on public.crm_project_merges for insert to authenticated with check ((select public.crm_is_owner()));
grant insert on public.crm_project_merges to authenticated;
drop policy if exists crm_owner_update on public.crm_project_merges;
create policy crm_owner_update on public.crm_project_merges for update to authenticated using ((select public.crm_is_owner())) with check ((select public.crm_is_owner()));
grant update (moved, phase_ids) on public.crm_project_merges to authenticated;

-- When a phase moves to another project, its records move with it (the phase link carries the project).
do $$
declare
  t text;
  fk text;
begin
  foreach t in array array['crm_documents', 'crm_payments', 'crm_tasks', 'crm_project_costs', 'crm_project_steps'] loop
    fk := t || '_phase_fk';
    if exists (select 1 from pg_constraint where conname = fk and confupdtype <> 'c') then
      execute format('alter table public.%I drop constraint %I', t, fk);
    end if;
    if not exists (select 1 from pg_constraint where conname = fk) then
      execute format('alter table public.%I add constraint %I foreign key (phase_id, project_id) references public.crm_project_phases (id, project_id) on update cascade', t, fk);
    end if;
  end loop;
end $$;

-- A sent document stays locked, with one exception: during a merge (and only then) it may move to the kept project.
-- Its number, amounts, lines, dates and status still cannot change.
create or replace function public.crm_lock_sent_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'draft' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'A sent document cannot be deleted. Mark it void instead.' using errcode = 'check_violation';
  end if;
  if new.status = 'draft'
     or row(new.client_id, case when current_setting('crm.merging', true) = 'on' then old.project_id else new.project_id end,
            new.kind, new.number, new.version, new.title, new.currency, new.total, new.content, new.valid_until, new.due_on)
        is distinct from
        row(old.client_id, old.project_id, old.kind, old.number, old.version, old.title, old.currency, old.total, old.content, old.valid_until, old.due_on)
     or (old.pdf_path is not null and new.pdf_path is distinct from old.pdf_path)
     or (old.sent_at is not null and new.sent_at is distinct from old.sent_at) then
    raise exception 'A sent document is locked. Create a new version.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- A merged project is closed: no new phases can be added to it.
create or replace function public.crm_phase_not_merged()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_setting('crm.merging', true) is distinct from 'on'
     and exists (select 1 from public.crm_projects p where p.id = new.project_id and p.merged_into is not null) then
    raise exception 'This project was merged into another one. Add the phase there.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists crm_phase_not_merged on public.crm_project_phases;
create trigger crm_phase_not_merged before insert or update of project_id on public.crm_project_phases
  for each row execute function public.crm_phase_not_merged();

-- Why two projects cannot be merged, or null when they can.
create or replace function public.crm_merge_problem(p_keep uuid, p_other uuid)
returns text language plpgsql stable set search_path = '' as $$
declare
  k public.crm_projects;
  o public.crm_projects;
  v_k text;
  v_o text;
begin
  if p_keep is null or p_other is null or p_keep = p_other then return 'Choose another project to merge.'; end if;
  select * into k from public.crm_projects where id = p_keep;
  select * into o from public.crm_projects where id = p_other;
  if k.id is null or o.id is null then return 'That project could not be found. Refresh the page.'; end if;
  if k.client_id <> o.client_id then return 'Only projects of the same client can be merged.'; end if;
  if k.merged_into is not null then return 'This project was itself merged into another one.'; end if;
  if o.merged_into is not null then return 'That project has already been merged.'; end if;
  v_k := public.crm_phase_currency(p_keep, null);
  v_o := public.crm_phase_currency(p_other, null);
  if v_k is not null and v_o is not null and v_k <> v_o then
    return 'The two projects use different currencies (' || v_k || ' and ' || v_o || ').';
  end if;
  return null;
end $$;

-- What a merge would move, without changing anything.
create or replace function public.crm_project_merge_preview(p_keep uuid, p_other uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_base integer;
begin
  perform public.crm_require_owner();
  if not exists (select 1 from public.crm_projects where id = p_keep) then return null; end if;
  select coalesce(max(number), 0) into v_base from public.crm_project_phases where project_id = p_keep;
  return jsonb_build_object(
    'problem', public.crm_merge_problem(p_keep, p_other),
    'keep', (select jsonb_build_object('id', p.id, 'name', p.name, 'phases', v_base) from public.crm_projects p where p.id = p_keep),
    'other', (select jsonb_build_object('id', p.id, 'name', p.name, 'status', p.status, 'price_amount', p.price_amount, 'currency', p.currency)
              from public.crm_projects p where p.id = p_other),
    'phases', (select coalesce(jsonb_agg(jsonb_build_object('name', ph.name, 'becomes', 'Phase ' || (v_base + ph.number), 'status', ph.status,
                 'price_amount', ph.price_amount, 'currency', ph.currency) order by ph.number), '[]')
               from public.crm_project_phases ph where ph.project_id = p_other),
    'counts', jsonb_build_object(
      'documents', (select count(*) from public.crm_documents where project_id = p_other),
      'payments', (select count(*) from public.crm_payments where project_id = p_other),
      'paid', (select coalesce(sum(amount), 0) from public.crm_payments where project_id = p_other and paid_on is not null),
      'costs', (select count(*) from public.crm_project_costs where project_id = p_other),
      'ticked_steps', (select count(*) from public.crm_project_steps where project_id = p_other and done_at is not null),
      'tasks', (select count(*) from public.crm_tasks where project_id = p_other),
      'files', (select count(*) from public.crm_files where project_id = p_other),
      'notes', (select count(*) from public.crm_internal_notes where project_id = p_other),
      'timeline', (select count(*) from public.crm_activities where project_id = p_other),
      'meetings', (select count(*) from public.crm_meetings where project_id = p_other),
      'reminders', (select count(*) from public.crm_reminders where project_id = p_other)));
end $$;

-- The merge itself. p_name: name for the moved phase when the other project has one phase (empty = its project name).
create or replace function public.crm_project_merge(p_keep uuid, p_other uuid, p_name text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  k        public.crm_projects;
  o        public.crm_projects;
  v_problem text;
  v_base   integer;
  v_count  integer;
  v_first  uuid;
  v_merge  uuid;
  v_ids    uuid[];
  v_moved  jsonb := '{}'::jsonb;
  v_n      integer;
  s        record;
begin
  perform public.crm_require_owner();
  -- Lock both projects (in a fixed order, so two merges can never block each other).
  perform 1 from public.crm_projects where id in (p_keep, p_other) order by id for update;
  v_problem := public.crm_merge_problem(p_keep, p_other);
  if v_problem is not null then raise exception '%', v_problem using errcode = 'P0001'; end if;
  select * into k from public.crm_projects where id = p_keep;
  select * into o from public.crm_projects where id = p_other;

  -- 1. Backup of everything both projects hold, before anything moves.
  insert into public.crm_project_merges (kept_id, merged_id, backup)
  select p_keep, p_other, jsonb_build_object(
    'projects', (select jsonb_agg(to_jsonb(p)) from public.crm_projects p where p.id in (p_keep, p_other)),
    'phases', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_project_phases x where x.project_id in (p_keep, p_other)),
    'steps', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_project_steps x where x.project_id in (p_keep, p_other)),
    'documents', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_documents x where x.project_id in (p_keep, p_other)),
    'payments', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_payments x where x.project_id in (p_keep, p_other)),
    'costs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_project_costs x where x.project_id in (p_keep, p_other)),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_tasks x where x.project_id in (p_keep, p_other)),
    'files', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_files x where x.project_id in (p_keep, p_other)),
    'notes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_internal_notes x where x.project_id in (p_keep, p_other)),
    'activities', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_activities x where x.project_id in (p_keep, p_other)),
    'meetings', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_meetings x
                 where x.project_id in (p_keep, p_other) or (o.lead_id is not null and x.lead_id = o.lead_id)),
    'reminders', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.crm_reminders x where x.project_id in (p_keep, p_other)))
  returning id into v_merge;

  -- Allows sent documents to change project during this transaction only (see crm_lock_sent_document).
  perform set_config('crm.merging', 'on', true);

  -- 2. The other project's phases become the next phases here. Their steps, documents, payments, costs and
  --    tasks follow automatically (the phase link carries the project).
  select coalesce(max(number), 0) into v_base from public.crm_project_phases where project_id = p_keep;
  select count(*), array_agg(id order by number) into v_count, v_ids from public.crm_project_phases where project_id = p_other;
  update public.crm_project_phases set
    project_id = p_keep,
    number     = v_base + number,
    name       = case
                   when v_count = 1 then coalesce(nullif(btrim(coalesce(p_name, '')), ''), o.name)
                   when name ~ '^Phase [0-9]+$' then 'Phase ' || (v_base + number)
                   else name end
  where project_id = p_other;
  v_first := v_ids[1];

  -- 3. Once-per-job steps: a tick (with its date and note) is copied where the kept project has none; notes are joined.
  for s in select * from public.crm_project_steps where project_id = p_other and phase_id is null loop
    update public.crm_project_steps t set
      done_at = coalesce(t.done_at, s.done_at),
      due_on  = coalesce(t.due_on, s.due_on),
      note    = case when s.note is null then t.note when t.note is null then s.note
                     else left(t.note || E'\n' || o.name || ': ' || s.note, 2000) end
    where t.project_id = p_keep and t.phase_id is null and t.step_key = s.step_key;
  end loop;
  delete from public.crm_project_steps where project_id = p_other and phase_id is null;

  -- 4. Everything else that belongs to the other project moves here.
  update public.crm_documents set project_id = p_keep, phase_id = coalesce(phase_id, v_first) where project_id = p_other;
  get diagnostics v_n = row_count; v_moved := v_moved || jsonb_build_object('documents_without_phase', v_n);
  update public.crm_payments set project_id = p_keep, phase_id = coalesce(phase_id, v_first) where project_id = p_other;
  update public.crm_project_costs set project_id = p_keep, phase_id = coalesce(phase_id, v_first) where project_id = p_other;
  update public.crm_tasks set project_id = p_keep where project_id = p_other;
  update public.crm_files set project_id = p_keep where project_id = p_other;
  get diagnostics v_n = row_count; v_moved := v_moved || jsonb_build_object('files', v_n);
  update public.crm_internal_notes set project_id = p_keep where project_id = p_other;
  get diagnostics v_n = row_count; v_moved := v_moved || jsonb_build_object('notes', v_n);
  update public.crm_activities set project_id = p_keep where project_id = p_other;
  get diagnostics v_n = row_count; v_moved := v_moved || jsonb_build_object('timeline', v_n);
  update public.crm_meetings set project_id = p_keep
  where project_id = p_other or (project_id is null and o.lead_id is not null and lead_id = o.lead_id);
  get diagnostics v_n = row_count; v_moved := v_moved || jsonb_build_object('meetings', v_n);
  update public.crm_reminders set project_id = p_keep where project_id = p_other;

  -- 5. The kept project takes over what it did not have (lead, handover, care period, review).
  update public.crm_projects set
    lead_id         = coalesce(lead_id, o.lead_id),
    service         = coalesce(service, o.service),
    starts_on       = least(starts_on, o.starts_on),
    handover_on     = coalesce(handover_on, o.handover_on),
    care_period     = coalesce(care_period, o.care_period),
    care_ends_on    = coalesce(care_ends_on, o.care_ends_on),
    review_asked_on = coalesce(review_asked_on, o.review_asked_on),
    review_result   = coalesce(review_result, o.review_result),
    review_on       = coalesce(review_on, o.review_on),
    review_link     = coalesce(review_link, o.review_link),
    status          = case when status in ('completed', 'cancelled') and o.status in ('active', 'on_hold') then 'active' else status end
  where id = p_keep;

  -- 6. The other project stays, archived and marked as merged (its lead now belongs to the kept project).
  update public.crm_projects set merged_into = p_keep, merged_at = now(), archived_at = coalesce(archived_at, now()),
    lead_id = null, price_amount = null, due_on = null
  where id = p_other;

  perform public.crm_project_rollup(p_keep);
  perform set_config('crm.merging', 'off', true);

  v_moved := v_moved || jsonb_build_object('phases', v_count);
  update public.crm_project_merges set phase_ids = coalesce(v_ids, '{}'), moved = v_moved where id = v_merge;

  insert into public.crm_activities (client_id, project_id, kind, summary) values
    (k.client_id, p_keep, 'system', 'Merged “' || o.name || '” into this project: ' || coalesce(v_count, 0) || ' phase(s) added from Phase ' || (v_base + 1) || '.'),
    (k.client_id, p_other, 'system', 'Merged into “' || k.name || '”.');
  return jsonb_build_object('id', p_keep, 'merge', v_merge, 'phases', coalesce(v_count, 0));
end $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_merge_problem', 'crm_project_merge_preview', 'crm_project_merge', 'crm_lock_sent_document', 'crm_phase_not_merged')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text not like '%crm_lock_sent_document%' and f::text not like '%crm_phase_not_merged%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: 2 new columns, 0 merges yet, 5 phase links that follow a moving phase, 0 open.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crm_projects'
     and column_name in ('merged_into', 'merged_at')) as new_columns,
  (select count(*) from public.crm_project_merges) as merges_so_far,
  (select count(*) from pg_constraint where conname like 'crm\_%\_phase\_fk' and confupdtype = 'c') as phase_links_follow,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'crm\_%merge%' and has_function_privilege('anon', p.oid, 'execute'))
  + (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'crm_project_merges'
     and grantee in ('anon', 'public')) as open_to_public;

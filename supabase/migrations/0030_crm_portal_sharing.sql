-- WALKFLOW CRM, client portal step P2 (database part): the owner chooses what each client sees.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0029.
-- One transaction: if any part fails, nothing changes. Safe to run twice. No tables or columns are added or changed;
-- four new OWNER-ONLY functions. Nothing becomes visible to any client by running this: every switch stays off until
-- Joshua turns it on.
--
--   crm_portal_items(project)      one list of everything on a project that can be shared, with each switch's state
--   crm_portal_share(kind, id, on) turn one item on or off (project, phase, step, document, file, meeting, update)
--   crm_portal_post_update(...)    write a short update for the client; it is shared at once
--   crm_portal_preview(client)     exactly what that client's portal would show (same rules the client's own login uses)

begin;

do $$
begin
  if to_regprocedure('public.crm_portal_home_work(uuid)') is null then
    raise exception 'Stop: run 0029 first.';
  end if;
end $$;

create or replace function public.crm_portal_items(p_project uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_client uuid;
begin
  perform public.crm_require_owner();
  select p.client_id into v_client from public.crm_projects p where p.id = p_project;
  if not found then return null; end if;
  return jsonb_build_object(
    'client_id', v_client,
    'project', (select jsonb_build_object('id', p.id, 'name', p.name, 'shared', p.shared) from public.crm_projects p where p.id = p_project),
    'phases', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'number', x.number, 'name', x.name, 'status', x.status, 'shared', x.shared) order by x.number), '[]')
               from public.crm_project_phases x where x.project_id = p_project),
    'steps', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'done', s.done_at is not null, 'shared', s.shared) order by s.position), '[]')
              from public.crm_project_steps s where s.project_id = p_project),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'number', d.number, 'title', d.title, 'status', d.status, 'shared', d.shared) order by d.created_at), '[]')
                  from public.crm_documents d where d.project_id = p_project and d.status <> 'void'),
    -- Files belong to the client; show this project's and the client-wide ones (no project).
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'label', f.label, 'shared', f.shared) order by f.created_at), '[]')
              from public.crm_files f where f.client_id = v_client and (f.project_id = p_project or f.project_id is null)),
    'meetings', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'status', m.status, 'starts_at', m.starts_at, 'shared', m.shared) order by m.starts_at desc nulls last), '[]')
                 from public.crm_meetings m where m.client_id = v_client and (m.project_id = p_project or m.project_id is null) and m.status <> 'cancelled'),
    -- Timeline entries of this project (not automatic system notes). The owner sees the words before sharing.
    'updates', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'summary', left(u.summary, 300), 'occurred_at', u.occurred_at, 'shared', u.shared) order by u.occurred_at desc), '[]')
                from (select a.id, a.summary, a.occurred_at, a.shared from public.crm_activities a
                      where a.client_id = v_client and a.project_id = p_project and a.kind <> 'system'
                      order by a.occurred_at desc limit 20) u),
    'access', (select coalesce(jsonb_agg(jsonb_build_object('email', a.email, 'active', a.active) order by a.invited_at), '[]')
               from public.crm_portal_access a where a.client_id = v_client));
end $$;

create or replace function public.crm_portal_share(p_kind text, p_id uuid, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  perform public.crm_require_owner();
  if p_on is null then return false; end if;
  case p_kind
    when 'project'  then update public.crm_projects       set shared = p_on where id = p_id;
    when 'phase'    then update public.crm_project_phases set shared = p_on where id = p_id;
    when 'step'     then update public.crm_project_steps  set shared = p_on where id = p_id;
    when 'document' then update public.crm_documents      set shared = p_on where id = p_id and status <> 'void';
    when 'file'     then update public.crm_files          set shared = p_on where id = p_id;
    when 'meeting'  then update public.crm_meetings       set shared = p_on where id = p_id;
    when 'update'   then update public.crm_activities     set shared = p_on where id = p_id and kind <> 'system';
    else raise exception 'Unknown item.' using errcode = 'invalid_parameter_value';
  end case;
  get diagnostics n = row_count;
  return n > 0;
end $$;

create or replace function public.crm_portal_post_update(p_project uuid, p_text text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
  v_client uuid;
  v_id uuid;
begin
  perform public.crm_require_owner();
  if char_length(v_text) < 1 or char_length(v_text) > 1000 then
    raise exception 'Write an update of 1 to 1000 characters.' using errcode = 'P0001';
  end if;
  select p.client_id into v_client from public.crm_projects p where p.id = p_project;
  if not found then return null; end if;
  insert into public.crm_activities (client_id, project_id, kind, summary, shared)
  values (v_client, p_project, 'other', v_text, true) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- What the client would see, built by the same functions the client's own login uses.
create or replace function public.crm_portal_preview(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if not exists (select 1 from public.crm_clients c where c.id = p_client) then return null; end if;
  return jsonb_build_object(
    'home', public.crm_portal_home_work(p_client),
    'projects', (select coalesce(jsonb_agg(public.crm_portal_project_work(p_client, p.id) order by p.created_at desc), '[]')
                 from public.crm_projects p where p.client_id = p_client and p.shared and p.archived_at is null),
    'invoices', public.crm_portal_invoices_work(p_client),
    'files', public.crm_portal_files_work(p_client),
    'meetings', public.crm_portal_meetings_work(p_client));
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_portal_items', 'crm_portal_share', 'crm_portal_post_update', 'crm_portal_preview')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: sharing_functions 4, open_to_public 0.
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('crm_portal_items', 'crm_portal_share', 'crm_portal_post_update', 'crm_portal_preview')) as sharing_functions,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('crm_portal_items', 'crm_portal_share', 'crm_portal_post_update', 'crm_portal_preview')
       and has_function_privilege('anon', p.oid, 'execute')) as open_to_public;

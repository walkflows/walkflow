-- WALKFLOW CRM, client portal step P1: the database only (no screens yet).
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0028.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
-- Nothing about today's CRM or website changes: new tables, new "shared" switches (all OFF), new functions.
--
-- The rule this file enforces: a client NEVER reads a crm_ table. Tables stay owner-only (exactly as before). A client who
-- signs in by email link can only call the portal_* functions below. Each one first looks up the caller's own row in
-- crm_portal_access (matched on their signed-in email, active only), then returns ONLY that client's items that the owner
-- switched to "shared", and ONLY the columns listed. No internal notes, costs, fees, payment methods, lead source, pipeline
-- stage, reminders, alerts, emails log or other clients are ever read by these functions.
--
-- Left for later steps: care plan and referral cards (P6), alert on approval (P4). Referral codes are not added here.

begin;

do $$
begin
  if to_regprocedure('public.crm_care_view(uuid, uuid)') is null then
    raise exception 'Stop: run 0028 first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- "Shared with the client" switches. Default OFF; every existing row stays private.
-- (Steps, meetings, tasks, files and activities already have one from 0009.)
-- ---------------------------------------------------------------------------
alter table public.crm_projects       add column if not exists shared boolean not null default false;
alter table public.crm_project_phases add column if not exists shared boolean not null default false;
alter table public.crm_documents      add column if not exists shared boolean not null default false;

-- ---------------------------------------------------------------------------
-- Tables (owner-only, like every other CRM table)
-- ---------------------------------------------------------------------------
create table if not exists public.crm_portal_access (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.crm_clients (id) on delete cascade,
  contact_id   uuid references public.crm_contacts (id) on delete set null,
  email        text not null check (email = lower(email) and char_length(email) between 3 and 254),
  name         text check (name is null or char_length(name) <= 300),
  active       boolean not null default true,
  invited_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- One login address belongs to exactly one client: that is what keeps two clients apart.
create unique index if not exists crm_portal_access_email_key on public.crm_portal_access (email);
create index if not exists crm_portal_access_client_idx on public.crm_portal_access (client_id);

-- What a client approved, with a frozen copy of what they saw. No foreign keys on purpose: the record must survive
-- deleting the phase or document, and must never block a delete. Never edited, never deleted (triggers below).
create table if not exists public.crm_portal_approvals (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null,
  access_id   uuid,
  project_id  uuid not null,
  phase_id    uuid not null,
  document_id uuid not null,
  approved_by text not null check (char_length(btrim(approved_by)) between 1 and 300),
  approved_at timestamptz not null default now(),
  snapshot    jsonb not null,
  unique (phase_id, document_id)
);
create index if not exists crm_portal_approvals_client_idx on public.crm_portal_approvals (client_id);

-- Sign-ins and approvals, for "last seen". No IP address, no browser details, no text typed by the client.
create table if not exists public.crm_portal_events (
  id         uuid primary key default gen_random_uuid(),
  access_id  uuid not null references public.crm_portal_access (id) on delete cascade,
  kind       text not null check (kind in ('signin', 'approval', 'invoice_open')),
  created_at timestamptz not null default now()
);
create index if not exists crm_portal_events_access_idx on public.crm_portal_events (access_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['crm_portal_access', 'crm_portal_approvals', 'crm_portal_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists crm_owner_all on public.%I', t);
  end loop;
end $$;
-- Access: the owner may read and change it. Approvals and events: the owner may only READ them (the functions write them).
grant select, insert, update, delete on public.crm_portal_access to authenticated;
grant select on public.crm_portal_approvals to authenticated;
grant select on public.crm_portal_events to authenticated;
create policy crm_owner_all on public.crm_portal_access for all to authenticated
  using ((select public.crm_is_owner())) with check ((select public.crm_is_owner()));
create policy crm_owner_all on public.crm_portal_approvals for select to authenticated using ((select public.crm_is_owner()));
create policy crm_owner_all on public.crm_portal_events for select to authenticated using ((select public.crm_is_owner()));
drop trigger if exists crm_touch on public.crm_portal_access;
create trigger crm_touch before update on public.crm_portal_access for each row execute function public.crm_touch_updated_at();

create or replace function public.crm_portal_approval_frozen()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'An approval record cannot be changed or deleted.' using errcode = 'restrict_violation';
end $$;
drop trigger if exists crm_portal_frozen on public.crm_portal_approvals;
create trigger crm_portal_frozen before update or delete on public.crm_portal_approvals
  for each row execute function public.crm_portal_approval_frozen();

-- ---------------------------------------------------------------------------
-- Who is calling? Internal helper: not callable from outside (granted to nobody).
-- ---------------------------------------------------------------------------
create or replace function public.crm_portal_who()
returns public.crm_portal_access language plpgsql stable security definer set search_path = '' as $$
declare
  v_row public.crm_portal_access;
  v_email text := lower(coalesce((select auth.jwt() ->> 'email'), ''));
begin
  if v_email = '' then
    raise exception 'No portal access.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.crm_portal_access a where a.email = v_email and a.active;
  if not found then
    raise exception 'No portal access.' using errcode = 'insufficient_privilege';
  end if;
  return v_row;
end $$;

-- ---------------------------------------------------------------------------
-- The "work" functions: given a client id, return what that client may see. Internal, granted to nobody.
-- The portal_* wrappers pass the CALLER's client id; the owner's later "Preview as client" passes the chosen client's.
-- ---------------------------------------------------------------------------
create or replace function public.crm_portal_home_work(p_client uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'client_name', (select c.name from public.crm_clients c where c.id = p_client),
    'projects', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'status', p.status, 'due_on', p.due_on)
                                order by p.created_at desc), '[]')
      from public.crm_projects p where p.client_id = p_client and p.shared and p.archived_at is null),
    -- "What's next": a shared phase waiting for approval, with its shared, sent proposal.
    'next_action', (
      select jsonb_build_object('kind', 'approve', 'project_id', p.id, 'project_name', p.name,
                                'phase_id', ph.id, 'phase_name', ph.name, 'document_id', d.id)
      from public.crm_project_phases ph
      join public.crm_projects p on p.id = ph.project_id and p.client_id = p_client and p.shared and p.archived_at is null
      join public.crm_documents d on d.phase_id = ph.id and d.client_id = p_client and d.shared and d.kind = 'proposal' and d.status = 'sent'
      where ph.shared and ph.status = 'proposal'
        and not exists (select 1 from public.crm_portal_approvals a where a.phase_id = ph.id and a.document_id = d.id)
      order by ph.number limit 1),
    'next_meeting', (
      select jsonb_build_object('kind', m.kind, 'mode', m.mode, 'starts_at', m.starts_at, 'ends_at', m.ends_at, 'meet_link', m.meet_link)
      from public.crm_meetings m
      where m.client_id = p_client and m.shared and m.status in ('scheduled', 'rescheduled') and m.starts_at >= now()
      order by m.starts_at limit 1),
    'invoices_due', (
      select count(*) from public.crm_documents d
      where d.client_id = p_client and d.shared and d.kind = 'invoice' and d.status = 'sent'),
    'updates', (
      select coalesce(jsonb_agg(jsonb_build_object('summary', u.summary, 'occurred_at', u.occurred_at) order by u.occurred_at desc), '[]')
      from (select a.summary, a.occurred_at from public.crm_activities a
            where a.client_id = p_client and a.shared order by a.occurred_at desc limit 5) u));
$$;

create or replace function public.crm_portal_project_work(p_client uuid, p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_proj record;
begin
  select p.id, p.name, p.service, p.status, p.starts_on, p.due_on, p.handover_on into v_proj
  from public.crm_projects p
  where p.id = p_project and p.client_id = p_client and p.shared and p.archived_at is null;
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  return jsonb_build_object(
    'project', to_jsonb(v_proj),
    'phases', (
      select coalesce(jsonb_agg(jsonb_build_object('id', ph.id, 'number', ph.number, 'name', ph.name, 'scope', ph.scope,
          'status', ph.status, 'price_amount', ph.price_amount, 'currency', ph.currency, 'deposit_percent', ph.deposit_percent,
          'starts_on', ph.starts_on, 'due_on', ph.due_on, 'approved_on', ph.approved_on, 'delivered_on', ph.delivered_on,
          'approval', (select jsonb_build_object('approved_by', a.approved_by, 'approved_at', a.approved_at)
                       from public.crm_portal_approvals a where a.phase_id = ph.id order by a.approved_at desc limit 1),
          'proposal', (select jsonb_build_object('id', d.id, 'number', d.number, 'version', d.version, 'title', d.title,
                         'status', d.status, 'total', d.total, 'currency', d.currency, 'valid_until', d.valid_until,
                         'lines', (select coalesce(jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity,
                                     'unit_price', l.unit_price) order by l.position), '[]')
                                   from public.crm_document_lines l where l.document_id = d.id))
                       from public.crm_documents d
                       where d.phase_id = ph.id and d.client_id = p_client and d.shared and d.kind = 'proposal' and d.status in ('sent', 'accepted')
                       order by d.version desc limit 1)
        ) order by ph.number), '[]')
      from public.crm_project_phases ph where ph.project_id = p_project and ph.shared),
    'steps', (
      select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'due_on', s.due_on, 'done', s.done_at is not null)
                               order by s.position), '[]')
      from public.crm_project_steps s where s.project_id = p_project and s.shared));
end $$;

create or replace function public.crm_portal_invoices_work(p_client uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'number', d.number, 'title', d.title, 'status', d.status,
      'total', d.total, 'currency', d.currency, 'due_on', d.due_on, 'sent_at', d.sent_at,
      'paid_on', (select max(x.paid_on) from public.crm_payments x where x.document_id = d.id and x.paid_on is not null),
      'has_pdf', d.pdf_path is not null) order by d.sent_at desc nulls last), '[]')
  from public.crm_documents d
  where d.client_id = p_client and d.shared and d.kind = 'invoice' and d.status in ('sent', 'paid');
$$;

create or replace function public.crm_portal_files_work(p_client uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', f.label, 'url', f.url, 'added_at', f.created_at) order by f.created_at desc), '[]')
  from public.crm_files f where f.client_id = p_client and f.shared;
$$;

create or replace function public.crm_portal_meetings_work(p_client uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', m.kind, 'mode', m.mode, 'status', m.status, 'starts_at', m.starts_at,
      'ends_at', m.ends_at,
      -- the join link only while the call is still ahead
      'meet_link', case when m.status in ('scheduled', 'rescheduled') and m.starts_at >= now() then m.meet_link end)
      order by m.starts_at desc nulls last), '[]')
  from public.crm_meetings m
  where m.client_id = p_client and m.shared and m.status in ('scheduled', 'rescheduled', 'completed');
$$;

-- ---------------------------------------------------------------------------
-- What the signed-in client may call
-- ---------------------------------------------------------------------------
create or replace function public.portal_me()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return jsonb_build_object('name', v.name, 'email', v.email,
    'client_name', (select c.name from public.crm_clients c where c.id = v.client_id));
end $$;

create or replace function public.portal_home()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_home_work(v.client_id);
end $$;

create or replace function public.portal_project(p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_project_work(v.client_id, p_project);
end $$;

create or replace function public.portal_invoices()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_invoices_work(v.client_id);
end $$;

create or replace function public.portal_files()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_files_work(v.client_id);
end $$;

create or replace function public.portal_meetings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  return public.crm_portal_meetings_work(v.client_id);
end $$;

-- Records "last seen" and a sign-in event (at most one per hour, so a refresh does not fill the table).
create or replace function public.portal_touch()
returns void language plpgsql security definer set search_path = '' as $$
declare v public.crm_portal_access := public.crm_portal_who();
begin
  update public.crm_portal_access set last_seen_at = now() where id = v.id;
  if not exists (select 1 from public.crm_portal_events e
                 where e.access_id = v.id and e.kind = 'signin' and e.created_at > now() - interval '1 hour') then
    insert into public.crm_portal_events (access_id, kind) values (v.id, 'signin');
  end if;
end $$;

-- The client approves one phase against the proposal they were shown. Records who, when and exactly what they saw.
-- Nothing else changes yet (the phase status, the alert to Joshua and the Today item come in step P4).
create or replace function public.portal_approve_phase(p_phase uuid, p_document uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.crm_portal_access := public.crm_portal_who();
  v_name text := btrim(coalesce(p_name, ''));
  ph record;
  d record;
  v_id uuid;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 300 then
    raise exception 'Please type your name to approve.' using errcode = 'invalid_parameter_value';
  end if;
  select x.id, x.project_id, x.number, x.name, x.scope, x.status, x.price_amount, x.currency, x.deposit_percent into ph
  from public.crm_project_phases x
  join public.crm_projects p on p.id = x.project_id and p.client_id = v.client_id and p.shared and p.archived_at is null
  where x.id = p_phase and x.shared;
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  select y.id, y.number, y.version, y.title, y.total, y.currency into d
  from public.crm_documents y
  where y.id = p_document and y.client_id = v.client_id and y.phase_id = ph.id and y.shared and y.kind = 'proposal';
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  if ph.status <> 'proposal' or (select y.status from public.crm_documents y where y.id = d.id) <> 'sent' then
    raise exception 'This phase is not waiting for approval.' using errcode = 'invalid_parameter_value';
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
    -- Already approved (a second click): same answer, nothing added.
    return jsonb_build_object('approved', true, 'already', true);
  end if;
  insert into public.crm_portal_events (access_id, kind) values (v.id, 'approval');
  return jsonb_build_object('approved', true, 'already', false);
end $$;

-- ---------------------------------------------------------------------------
-- Owner only: invite, switch off or back on, and see who has access.
-- ---------------------------------------------------------------------------
create or replace function public.crm_portal_access_set(p_contact uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c record;
  a public.crm_portal_access;
begin
  perform public.crm_require_owner();
  if p_action not in ('invite', 'off') then
    raise exception 'Unknown action.' using errcode = 'invalid_parameter_value';
  end if;
  select k.id, k.client_id, k.name, k.email into c from public.crm_contacts k where k.id = p_contact;
  if not found then
    raise exception 'Contact not found.' using errcode = 'no_data_found';
  end if;
  if p_action = 'off' then
    update public.crm_portal_access set active = false where contact_id = p_contact returning * into a;
    return case when a.id is null then null else jsonb_build_object('id', a.id, 'active', a.active) end;
  end if;
  if c.email is null then
    raise exception 'This contact has no email address.' using errcode = 'invalid_parameter_value';
  end if;
  if exists (select 1 from public.crm_portal_access x where x.email = c.email and x.client_id <> c.client_id) then
    raise exception 'This email already has portal access for another client.' using errcode = 'unique_violation';
  end if;
  insert into public.crm_portal_access (client_id, contact_id, email, name)
  values (c.client_id, c.id, c.email, c.name)
  on conflict (email) do update set active = true, contact_id = excluded.contact_id, name = excluded.name
  returning * into a;
  return jsonb_build_object('id', a.id, 'email', a.email, 'active', a.active, 'invited_at', a.invited_at);
end $$;

create or replace function public.crm_portal_access_list(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'contact_id', a.contact_id, 'email', a.email, 'name', a.name,
      'active', a.active, 'invited_at', a.invited_at, 'last_seen_at', a.last_seen_at,
      'approvals', (select count(*) from public.crm_portal_approvals x where x.access_id = a.id)) order by a.invited_at), '[]')
    from public.crm_portal_access a where a.client_id = p_client);
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_portal_approval_frozen', 'crm_portal_who', 'crm_portal_home_work',
      'crm_portal_project_work', 'crm_portal_invoices_work', 'crm_portal_files_work', 'crm_portal_meetings_work', 'portal_me',
      'portal_home', 'portal_project', 'portal_invoices', 'portal_files', 'portal_meetings', 'portal_touch',
      'portal_approve_phase', 'crm_portal_access_set', 'crm_portal_access_list')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'portal\_%' or f.proname in ('crm_portal_access_set', 'crm_portal_access_list') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: portal_tables 3, shared_columns 3, portal_functions 17, open_to_public 0,
-- client_callable 10 (the 8 portal_* functions + the 2 owner functions; the others are internal only).
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('crm_portal_access', 'crm_portal_approvals', 'crm_portal_events') and rowsecurity) as portal_tables,
  (select count(*) from information_schema.columns where table_schema = 'public' and column_name = 'shared'
     and table_name in ('crm_projects', 'crm_project_phases', 'crm_documents')) as shared_columns,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.proname like 'portal\_%' or p.proname like 'crm\_portal\_%')) as portal_functions,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.proname like 'portal\_%' or p.proname like 'crm\_portal\_%') and has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.proname like 'portal\_%' or p.proname like 'crm\_portal\_%') and has_function_privilege('authenticated', p.oid, 'execute')) as client_callable;

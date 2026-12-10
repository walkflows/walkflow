-- WALKFLOW CRM, step 11A: phases inside a project.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0021.
-- Everything runs in one transaction: if any part fails, nothing changes. Safe to run twice.
--
-- What it does:
--   * a new table crm_project_phases (Phase 1, 2, 3 ... of one job), owner-only like every CRM table;
--   * every existing project gets Phase 1, holding the project's current price, currency and dates;
--   * proposals/contracts/invoices, payments, tasks and costs get an optional phase link, and every
--     existing one that belongs to a project is linked to that project's Phase 1;
--   * a new project automatically gets Phase 1; a new money record or task is linked to the project's
--     current phase automatically.
-- No row is deleted. No invoice number, amount, date or status changes. The screens do not change yet
-- (that is step 11B); until then a project with one phase keeps that phase's price and dates in step
-- with the project's own fields.
--
-- Per-phase deposit: deposit_percent is 50 by default (from the deposit_percent setting) and can be
-- any whole number from 0 (no deposit) to 100 (all upfront).

begin;

do $$
begin
  if to_regclass('public.crm_subscribers') is null or to_regprocedure('public.crm_review_set(uuid, jsonb)') is null then
    raise exception 'Stop: run 0009 to 0021 first.';
  end if;
end $$;

create table if not exists public.crm_project_phases (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.crm_projects (id) on delete cascade,
  number          integer not null check (number between 1 and 999),
  name            text not null check (char_length(btrim(name)) between 1 and 200),
  scope           text check (scope is null or char_length(scope) <= 5000),
  status          text not null default 'planned'
                  check (status in ('planned', 'proposal', 'approved', 'building', 'review', 'delivered', 'cancelled')),
  price_amount    numeric(12, 2) check (price_amount is null or price_amount >= 0),
  currency        text references public.crm_currencies (code),
  deposit_percent integer not null default 50 check (deposit_percent between 0 and 100),
  starts_on       date,
  due_on          date,
  approved_on     date,
  delivered_on    date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint crm_project_phases_price_has_currency check (price_amount is null or currency is not null),
  unique (project_id, number),
  -- lets the money tables check that a phase really belongs to their project (see below)
  unique (id, project_id)
);
create index if not exists crm_project_phases_project_idx on public.crm_project_phases (project_id);

-- Owner-only, exactly like the other CRM tables (0009): nobody else can read or change a phase.
alter table public.crm_project_phases enable row level security;
revoke all on public.crm_project_phases from public, anon, authenticated;
grant select, insert, update, delete on public.crm_project_phases to authenticated;
drop policy if exists crm_owner_all on public.crm_project_phases;
create policy crm_owner_all on public.crm_project_phases for all to authenticated
  using ((select public.crm_is_owner())) with check ((select public.crm_is_owner()));
drop trigger if exists crm_touch on public.crm_project_phases;
create trigger crm_touch before update on public.crm_project_phases
  for each row execute function public.crm_touch_updated_at();

-- Optional phase link. The pair (phase_id, project_id) must match a real phase of THAT project,
-- so a payment can never point at another project's phase. Empty phase_id = not linked.
do $$
declare
  t text;
begin
  foreach t in array array['crm_documents', 'crm_payments', 'crm_tasks', 'crm_project_costs'] loop
    execute format('alter table public.%I add column if not exists phase_id uuid', t);
    if not exists (select 1 from pg_constraint where conname = t || '_phase_fk') then
      execute format('alter table public.%I add constraint %I foreign key (phase_id, project_id) references public.crm_project_phases (id, project_id)', t, t || '_phase_fk');
    end if;
    execute format('create index if not exists %I on public.%I (phase_id)', t || '_phase_idx', t);
  end loop;
end $$;

-- The phase a new record belongs to when none is given: the newest phase that is not delivered or
-- cancelled, otherwise the newest phase.
create or replace function public.crm_current_phase(p_project uuid)
returns uuid language sql stable set search_path = '' as $$
  select ph.id from public.crm_project_phases ph
  where ph.project_id = p_project
  order by (ph.status in ('delivered', 'cancelled')), ph.number desc
  limit 1
$$;

create or replace function public.crm_fill_phase()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.project_id is null then
    new.phase_id := null;
  elsif new.phase_id is null and (tg_op = 'INSERT' or old.project_id is distinct from new.project_id) then
    new.phase_id := public.crm_current_phase(new.project_id);
  end if;
  return new;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['crm_documents', 'crm_payments', 'crm_tasks', 'crm_project_costs'] loop
    execute format('drop trigger if exists crm_fill_phase on public.%I', t);
    execute format('create trigger crm_fill_phase before insert or update of project_id, phase_id on public.%I for each row execute function public.crm_fill_phase()', t);
  end loop;
end $$;

-- What stage a phase is at, read from the project's existing checklist (used once, for existing projects).
create or replace function public.crm_phase_status_from_project(p_project uuid)
returns text language sql stable set search_path = '' as $$
  select case
    when p.status = 'completed' then 'delivered'
    when p.status = 'cancelled' then 'cancelled'
    when exists (select 1 from public.crm_project_steps s where s.project_id = p.id and s.step_key in ('final_approval', 'final_payment', 'handover') and s.done_at is not null) then 'review'
    when exists (select 1 from public.crm_project_steps s where s.project_id = p.id and s.step_key in ('deposit', 'build') and s.done_at is not null) then 'building'
    when exists (select 1 from public.crm_project_steps s where s.project_id = p.id and s.step_key in ('accepted', 'contract') and s.done_at is not null) then 'approved'
    when exists (select 1 from public.crm_project_steps s where s.project_id = p.id and s.step_key = 'proposal_sent' and s.done_at is not null) then 'proposal'
    else 'planned' end
  from public.crm_projects p where p.id = p_project
$$;

-- Phase 1 for a project, copied from the project's own fields.
create or replace function public.crm_add_first_phase(p_project uuid)
returns void language sql set search_path = '' as $$
  insert into public.crm_project_phases (project_id, number, name, status, price_amount, currency, deposit_percent, starts_on, due_on, delivered_on)
  select p.id, 1, 'Phase 1', public.crm_phase_status_from_project(p.id), p.price_amount, p.currency,
         least(greatest(public.crm_money_number_setting('deposit_percent', 50), 0), 100),
         p.starts_on, p.due_on, case when p.status = 'completed' then p.handover_on end
  from public.crm_projects p
  where p.id = p_project and not exists (select 1 from public.crm_project_phases x where x.project_id = p.id)
$$;

create or replace function public.crm_project_first_phase()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform public.crm_add_first_phase(new.id);
  return null;
end $$;

drop trigger if exists crm_first_phase on public.crm_projects;
create trigger crm_first_phase after insert on public.crm_projects
  for each row execute function public.crm_project_first_phase();

-- Until step 11B moves price and dates onto the phases: editing a ONE-phase project's price, currency,
-- start or deadline on today's screen updates its Phase 1 too. Projects with 2+ phases are left alone.
create or replace function public.crm_project_sync_single_phase()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.crm_project_phases ph where ph.project_id = new.id) = 1 then
    update public.crm_project_phases set
      price_amount = new.price_amount, currency = new.currency, starts_on = new.starts_on, due_on = new.due_on
    where project_id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists crm_sync_single_phase on public.crm_projects;
create trigger crm_sync_single_phase after update of price_amount, currency, starts_on, due_on on public.crm_projects
  for each row
  when (old.price_amount is distinct from new.price_amount or old.currency is distinct from new.currency
        or old.starts_on is distinct from new.starts_on or old.due_on is distinct from new.due_on)
  execute function public.crm_project_sync_single_phase();

-- Existing data: Phase 1 for every project, then link its records to it.
select public.crm_add_first_phase(p.id) from public.crm_projects p;

do $$
declare
  t text;
begin
  foreach t in array array['crm_documents', 'crm_payments', 'crm_tasks', 'crm_project_costs'] loop
    execute format(
      'update public.%I r set phase_id = ph.id from public.crm_project_phases ph
       where r.project_id = ph.project_id and ph.number = 1 and r.phase_id is null', t);
  end loop;
end $$;

-- Helpers: never callable with the website's public key. The three helpers run as the signed-in owner
-- (inside the triggers), so the owner keeps EXECUTE on them; row security still decides what they see.
-- Trigger functions need no EXECUTE grant at all.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_current_phase', 'crm_fill_phase', 'crm_phase_status_from_project',
      'crm_add_first_phase', 'crm_project_first_phase', 'crm_project_sync_single_phase')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like any (array['crm_current_phase%', 'crm_phase_status_from_project%', 'crm_add_first_phase%']) then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: projects = projects_with_phase_1, the next two are 0, and 0 open.
select
  (select count(*) from public.crm_projects) as projects,
  (select count(*) from public.crm_project_phases where number = 1) as projects_with_phase_1,
  (select count(*) from public.crm_documents where project_id is not null and phase_id is null)
  + (select count(*) from public.crm_payments where project_id is not null and phase_id is null) as money_not_linked,
  (select count(*) from public.crm_project_phases ph join public.crm_projects p on p.id = ph.project_id
     where ph.number = 1 and ph.price_amount is distinct from p.price_amount) as price_mismatches,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'crm_project_phases'
     and grantee in ('anon', 'public')) as open_to_public;

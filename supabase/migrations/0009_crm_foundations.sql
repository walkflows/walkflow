-- WALKFLOW CRM, step 1: foundations (tables and access rules).
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0005 to 0008.
-- No editing needed: your admin email is copied from public.blog_admin (set by 0005). No email is written in this file.
-- It only ADDS things whose names start with "crm_". It does not change or delete any blog table or any data.
-- Everything runs in one transaction: if any line fails, nothing is created. Safe to run twice.
-- Afterwards run supabase/checks/0009_crm_access_checks.sql.
--
-- Access rules in this step
--   * Website visitors (anon key): no access at all to any crm_ table.
--   * A signed-in login that is NOT on the staff list: sees nothing, changes nothing.
--   * The owner (on crm_staff with role 'owner'): reads and writes the CRM. The staff list and the currency list are
--     read-only through the website; they can only be changed here in the SQL editor.
--   * Team members, clients and n8n: NO access yet. Each gets its own narrow rules in a later step.

begin;

do $$
begin
  if to_regclass('public.blog_admin') is null
     or not exists (select 1 from public.blog_admin a where a.email <> lower('PUT-YOUR-ADMIN-EMAIL-HERE')) then
    raise exception 'Stop: public.blog_admin has no admin email. Run 0005 (with your email) first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Who may use the CRM
-- ---------------------------------------------------------------------------
create table if not exists public.crm_staff (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  role       text not null default 'member' check (role in ('owner', 'member')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.crm_staff (email, role)
select a.email, 'owner' from public.blog_admin a
on conflict (email) do nothing;

-- True only when the signed-in login is an active owner. Fails closed: no login or no row = false.
create or replace function public.crm_is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.crm_staff s
    where s.email = lower((select auth.jwt() ->> 'email')) and s.role = 'owner' and s.active
  );
$$;
revoke all on function public.crm_is_owner() from public, anon;
grant execute on function public.crm_is_owner() to authenticated;

-- ---------------------------------------------------------------------------
-- Fixed lists
-- ---------------------------------------------------------------------------
-- No NGN on purpose.
create table if not exists public.crm_currencies (
  code text primary key check (code ~ '^[A-Z]{3}$' and code <> 'NGN'),
  name text not null
);
insert into public.crm_currencies (code, name) values
  ('USD', 'US dollar'), ('GBP', 'British pound'), ('EUR', 'Euro'), ('CAD', 'Canadian dollar'),
  ('AUD', 'Australian dollar'), ('NZD', 'New Zealand dollar'), ('CHF', 'Swiss franc')
on conflict (code) do nothing;

create table if not exists public.crm_lead_sources (
  key        text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name       text not null check (char_length(name) between 1 and 60),
  sort_order integer not null default 0,
  active     boolean not null default true
);
insert into public.crm_lead_sources (key, name, sort_order) values
  ('website_form', 'Website form', 1), ('free_check', 'Free check', 2), ('booking', 'Booking page', 3),
  ('referral', 'Referral', 4), ('whatsapp', 'WhatsApp Business', 5), ('upwork', 'Upwork', 6),
  ('fiverr', 'Fiverr', 7), ('meta_ads', 'Meta ads', 8), ('google_ads', 'Google ads', 9), ('other', 'Other', 10)
on conflict (key) do nothing;

-- "key" never changes (automations use it); the name and order can be changed from the Pipeline screen.
create table if not exists public.crm_pipeline_stages (
  key        text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  name       text not null check (char_length(name) between 1 and 40),
  sort_order integer not null default 0,
  outcome    text not null default 'open' check (outcome in ('open', 'won', 'lost'))
);
insert into public.crm_pipeline_stages (key, name, sort_order, outcome) values
  ('new', 'New', 1, 'open'), ('contacted', 'Contacted', 2, 'open'), ('call_booked', 'Call booked', 3, 'open'),
  ('proposal_sent', 'Proposal sent', 4, 'open'), ('won', 'Won', 5, 'won'), ('lost', 'Lost', 6, 'lost')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Clients, contacts, leads
-- ---------------------------------------------------------------------------
create table if not exists public.crm_clients (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 300),
  status      text not null default 'prospect' check (status in ('prospect', 'client', 'past')),
  country     text check (country is null or char_length(country) <= 80),
  time_zone   text check (time_zone is null or char_length(time_zone) <= 60),
  currency    text references public.crm_currencies (code),
  website     text check (website is null or char_length(website) <= 500),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.crm_contacts (
  id               uuid primary key default gen_random_uuid(),
  client_id        uuid not null references public.crm_clients (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 300),
  -- Not unique on purpose: a repeated address is attached to the existing contact and flagged, never rejected.
  email            text check (email is null or (email = lower(email) and char_length(email) between 3 and 254)),
  whatsapp         text check (whatsapp is null or char_length(whatsapp) <= 40),
  job_role         text check (job_role is null or char_length(job_role) <= 300),
  preferred_method text not null default 'email' check (preferred_method in ('email', 'whatsapp')),
  is_primary       boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists crm_contacts_email_idx  on public.crm_contacts (email);
create index if not exists crm_contacts_client_idx on public.crm_contacts (client_id);

create table if not exists public.crm_leads (
  id                       uuid primary key default gen_random_uuid(),
  client_id                uuid not null references public.crm_clients (id) on delete cascade,
  contact_id               uuid references public.crm_contacts (id) on delete set null,
  source_key               text not null references public.crm_lead_sources (key),
  stage_key                text not null default 'new' references public.crm_pipeline_stages (key),
  -- The same submission (or booking) from one source can only ever create one lead.
  external_ref             text check (external_ref is null or char_length(external_ref) between 1 and 120),
  service                  text check (service is null or char_length(service) <= 80),
  industry                 text check (industry is null or char_length(industry) <= 80),
  other_industry           text check (other_industry is null or char_length(other_industry) <= 300),
  start_timing             text check (start_timing is null or char_length(start_timing) <= 40),
  message                  text check (message is null or char_length(message) <= 5000),
  source_page              text check (source_page is null or char_length(source_page) <= 300),
  campaign                 text check (campaign is null or char_length(campaign) <= 300),
  marketing_consent        boolean,
  marketing_consent_at     timestamptz,
  value_amount             numeric(12, 2) check (value_amount is null or value_amount >= 0),
  currency                 text references public.crm_currencies (code),
  next_action              text check (next_action is null or char_length(next_action) <= 300),
  follow_up_at             timestamptz,
  last_contacted_at        timestamptz,
  customer_replied_at      timestamptz,
  followups_paused         boolean not null default false,
  followups_stopped_reason text check (followups_stopped_reason is null or char_length(followups_stopped_reason) <= 120),
  proposal_sent_on         date,
  lost_reason              text check (lost_reason is null or char_length(lost_reason) <= 300),
  needs_review             boolean not null default false,
  received_at              timestamptz not null default now(),
  archived_at              timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint crm_leads_value_has_currency check (value_amount is null or currency is not null),
  constraint crm_leads_source_ref_key unique (source_key, external_ref)
);
create index if not exists crm_leads_stage_idx     on public.crm_leads (stage_key, received_at desc);
create index if not exists crm_leads_client_idx    on public.crm_leads (client_id);
create index if not exists crm_leads_follow_up_idx on public.crm_leads (follow_up_at) where follow_up_at is not null;

-- ---------------------------------------------------------------------------
-- Projects and the work around them
-- ---------------------------------------------------------------------------
create table if not exists public.crm_projects (
  id           uuid primary key default gen_random_uuid(),
  -- "restrict": a client with projects cannot be deleted by accident.
  client_id    uuid not null references public.crm_clients (id) on delete restrict,
  lead_id      uuid references public.crm_leads (id) on delete set null,
  name         text not null check (char_length(name) between 1 and 200),
  service      text check (service is null or char_length(service) <= 80),
  status       text not null default 'active' check (status in ('active', 'on_hold', 'completed', 'cancelled')),
  price_amount numeric(12, 2) check (price_amount is null or price_amount >= 0),
  currency     text references public.crm_currencies (code),
  starts_on    date,
  due_on       date,
  handover_on  date,
  care_period  text check (care_period is null or care_period in ('1_week', '2_weeks', '1_month')),
  care_ends_on date,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint crm_projects_price_has_currency check (price_amount is null or currency is not null)
);
create index if not exists crm_projects_client_idx on public.crm_projects (client_id);

create table if not exists public.crm_project_steps (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.crm_projects (id) on delete cascade,
  step_key     text not null check (step_key ~ '^[a-z0-9_]{2,40}$'),
  position     integer not null check (position between 1 and 100),
  title        text not null check (char_length(title) between 1 and 200),
  meeting_mode text check (meeting_mode is null or meeting_mode in ('call', 'chat')),
  note         text check (note is null or char_length(note) <= 2000),
  due_on       date,
  done_at      timestamptz,
  shared       boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (project_id, step_key),
  -- A chat update instead of a call needs a short note before it can be ticked off.
  constraint crm_project_steps_chat_needs_note check (meeting_mode is distinct from 'chat' or done_at is null or char_length(btrim(coalesce(note, ''))) > 0)
);

create table if not exists public.crm_meetings (
  id                uuid primary key default gen_random_uuid(),
  client_id         uuid references public.crm_clients (id) on delete cascade,
  lead_id           uuid references public.crm_leads (id) on delete set null,
  project_id        uuid references public.crm_projects (id) on delete set null,
  kind              text not null default 'discovery' check (kind in ('discovery', 'review', 'handover', 'other')),
  mode              text not null default 'call' check (mode in ('call', 'chat')),
  status            text not null default 'scheduled' check (status in ('scheduled', 'rescheduled', 'cancelled', 'completed')),
  starts_at         timestamptz,
  ends_at           timestamptz,
  calendar_event_id text unique check (calendar_event_id is null or char_length(calendar_event_id) <= 1024),
  meet_link         text check (meet_link is null or (meet_link like 'https://%' and char_length(meet_link) <= 500)),
  note              text check (note is null or char_length(note) <= 4000),
  shared            boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint crm_meetings_end_after_start check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists crm_meetings_starts_idx on public.crm_meetings (starts_at);

create table if not exists public.crm_tasks (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid references public.crm_clients (id) on delete cascade,
  lead_id    uuid references public.crm_leads (id) on delete cascade,
  project_id uuid references public.crm_projects (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 300),
  due_at     timestamptz,
  done_at    timestamptz,
  shared     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_tasks_due_idx on public.crm_tasks (due_at) where done_at is null;

-- Links only. Passwords are never stored in the CRM.
create table if not exists public.crm_files (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.crm_clients (id) on delete cascade,
  project_id uuid references public.crm_projects (id) on delete set null,
  label      text not null check (char_length(label) between 1 and 200),
  url        text not null check (url like 'https://%' and char_length(url) <= 1000),
  shared     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Money
-- ---------------------------------------------------------------------------
create table if not exists public.crm_documents (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.crm_clients (id) on delete restrict,
  project_id  uuid references public.crm_projects (id) on delete restrict,
  kind        text not null check (kind in ('proposal', 'contract', 'invoice')),
  number      text not null check (char_length(number) between 1 and 40),
  version     integer not null default 1 check (version >= 1),
  status      text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined', 'signed', 'paid', 'void')),
  title       text not null check (char_length(title) between 1 and 200),
  currency    text not null references public.crm_currencies (code),
  total       numeric(12, 2) not null default 0 check (total >= 0),
  content     jsonb not null default '{}'::jsonb,
  pdf_path    text check (pdf_path is null or char_length(pdf_path) <= 500),
  valid_until date,
  due_on      date,
  sent_at     timestamptz,
  accepted_at timestamptz,
  signed_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (kind, number, version),
  constraint crm_documents_sent_has_date check (status in ('draft', 'void') or sent_at is not null)
);
create index if not exists crm_documents_client_idx on public.crm_documents (client_id);

create table if not exists public.crm_document_lines (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.crm_documents (id) on delete cascade,
  position    integer not null default 1,
  description text not null check (char_length(description) between 1 and 1000),
  quantity    numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price  numeric(12, 2) not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists crm_document_lines_doc_idx on public.crm_document_lines (document_id, position);

create table if not exists public.crm_payments (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.crm_clients (id) on delete restrict,
  project_id  uuid references public.crm_projects (id) on delete restrict,
  document_id uuid references public.crm_documents (id) on delete restrict,
  kind        text not null check (kind in ('deposit', 'final', 'extra', 'other')),
  amount      numeric(12, 2) not null check (amount > 0),
  currency    text not null references public.crm_currencies (code),
  method      text check (method is null or method in ('upwork', 'bank_transfer', 'payoneer', 'wise', 'other')),
  fee_amount  numeric(12, 2) check (fee_amount is null or fee_amount >= 0),
  due_on      date,
  paid_on     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint crm_payments_paid_has_method check (paid_on is null or method is not null)
);
create index if not exists crm_payments_due_idx on public.crm_payments (due_on) where paid_on is null;

create table if not exists public.crm_project_costs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.crm_projects (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 300),
  amount      numeric(12, 2) not null check (amount >= 0),
  currency    text not null references public.crm_currencies (code),
  spent_on    date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- A sent document is locked: its content cannot change or go back to draft, and it cannot be deleted.
-- A correction is a new version. Status, the sent/accepted/signed dates and the first PDF path can still be recorded.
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
     or row(new.client_id, new.project_id, new.kind, new.number, new.version, new.title, new.currency, new.total, new.content, new.valid_until, new.due_on)
        is distinct from
        row(old.client_id, old.project_id, old.kind, old.number, old.version, old.title, old.currency, old.total, old.content, old.valid_until, old.due_on)
     or (old.pdf_path is not null and new.pdf_path is distinct from old.pdf_path)
     or (old.sent_at is not null and new.sent_at is distinct from old.sent_at) then
    raise exception 'A sent document is locked. Create a new version.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create or replace function public.crm_lock_sent_document_lines()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op in ('UPDATE', 'DELETE') and exists (select 1 from public.crm_documents d where d.id = old.document_id and d.status <> 'draft'))
     or (tg_op in ('INSERT', 'UPDATE') and exists (select 1 from public.crm_documents d where d.id = new.document_id and d.status <> 'draft')) then
    raise exception 'The lines of a sent document are locked. Create a new version.' using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists crm_documents_lock on public.crm_documents;
create trigger crm_documents_lock before update or delete on public.crm_documents
  for each row execute function public.crm_lock_sent_document();
drop trigger if exists crm_document_lines_lock on public.crm_document_lines;
create trigger crm_document_lines_lock before insert or update or delete on public.crm_document_lines
  for each row execute function public.crm_lock_sent_document_lines();

-- ---------------------------------------------------------------------------
-- Private notes, timeline, referrals, reminders, intake log, settings
-- ---------------------------------------------------------------------------
-- Private to you. No client view will ever be built on this table.
create table if not exists public.crm_internal_notes (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid references public.crm_clients (id) on delete cascade,
  lead_id    uuid references public.crm_leads (id) on delete cascade,
  project_id uuid references public.crm_projects (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crm_internal_notes_has_subject check (num_nonnulls(client_id, lead_id, project_id) >= 1)
);

create table if not exists public.crm_activities (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.crm_clients (id) on delete cascade,
  lead_id     uuid references public.crm_leads (id) on delete set null,
  project_id  uuid references public.crm_projects (id) on delete set null,
  kind        text not null check (kind in ('call', 'chat', 'email', 'stage_change', 'meeting', 'system', 'other')),
  summary     text not null check (char_length(summary) between 1 and 2000),
  occurred_at timestamptz not null default now(),
  shared      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists crm_activities_client_idx on public.crm_activities (client_id, occurred_at desc);

-- Reward rules and tiers are decided at step 7; these tables only record who referred whom and the credit.
create table if not exists public.crm_referrals (
  id                 uuid primary key default gen_random_uuid(),
  referrer_client_id uuid not null references public.crm_clients (id) on delete restrict,
  referred_lead_id   uuid unique references public.crm_leads (id) on delete set null,
  status             text not null default 'pending' check (status in ('pending', 'qualified', 'rewarded', 'void')),
  tier               text check (tier is null or char_length(tier) <= 40),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.crm_credits (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.crm_clients (id) on delete restrict,
  referral_id uuid references public.crm_referrals (id) on delete restrict,
  payment_id  uuid references public.crm_payments (id) on delete restrict,
  entry       text not null check (entry in ('earned', 'used')),
  amount      numeric(12, 2) not null check (amount > 0),
  currency    text not null references public.crm_currencies (code),
  created_at  timestamptz not null default now()
);

create table if not exists public.crm_reminders (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind ~ '^[a-z0-9_]{2,60}$'),
  title         text not null check (char_length(title) between 1 and 300),
  due_at        timestamptz not null,
  status        text not null default 'pending' check (status in ('pending', 'sent', 'done', 'cancelled')),
  snoozed_until timestamptz,
  sent_at       timestamptz,
  client_id     uuid references public.crm_clients (id) on delete cascade,
  lead_id       uuid references public.crm_leads (id) on delete cascade,
  project_id    uuid references public.crm_projects (id) on delete cascade,
  payment_id    uuid references public.crm_payments (id) on delete cascade,
  -- The same reminder can never be created, and so never sent, twice.
  dedupe_key    text not null unique check (char_length(dedupe_key) between 1 and 200),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists crm_reminders_due_idx on public.crm_reminders (due_at) where status = 'pending';

-- Every incoming lead or booking, including duplicates and failures. No message text is kept here.
create table if not exists public.crm_intake_log (
  id           uuid primary key default gen_random_uuid(),
  source_key   text not null references public.crm_lead_sources (key),
  external_ref text check (external_ref is null or char_length(external_ref) <= 120),
  result       text not null check (result in ('created', 'duplicate', 'failed')),
  problem      text check (problem is null or char_length(problem) <= 500),
  lead_id      uuid references public.crm_leads (id) on delete set null,
  received_at  timestamptz not null default now()
);
create index if not exists crm_intake_log_received_idx on public.crm_intake_log (received_at desc);

-- No secrets in here (bot tokens and passwords stay in n8n). Everything that sends starts switched OFF.
create table if not exists public.crm_settings (
  key        text primary key check (key ~ '^[a-z0-9_]{2,60}$'),
  value      jsonb not null,
  note       text check (note is null or char_length(note) <= 300),
  updated_at timestamptz not null default now()
);
insert into public.crm_settings (key, value, note) values
  ('time_zone', '"Africa/Lagos"', 'Used for the daily summary and all reminder times'),
  ('emails_enabled', 'false', 'Master switch for automatic emails'),
  ('telegram_enabled', 'false', 'Master switch for CRM Telegram messages'),
  ('test_mode', 'true', 'While true, emails may go only to the test address'),
  ('daily_summary_time', '"08:00"', 'Time of the daily summary'),
  ('deposit_percent', '50', 'Default deposit; the rest is due before handover'),
  ('invoice_due_days', '7', 'Days after the invoice date'),
  ('payment_reminder_days_before', '3', 'First payment reminder, days before the due date'),
  ('overdue_repeat_days', '3', 'Repeat overdue payment reminders every this many days')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Row Level Security, table access and "last updated"
-- ---------------------------------------------------------------------------
create or replace function public.crm_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
  full_access text[] := array[
    'crm_lead_sources', 'crm_pipeline_stages', 'crm_clients', 'crm_contacts', 'crm_leads', 'crm_projects',
    'crm_project_steps', 'crm_meetings', 'crm_tasks', 'crm_files', 'crm_documents', 'crm_document_lines',
    'crm_payments', 'crm_project_costs', 'crm_internal_notes', 'crm_activities', 'crm_referrals', 'crm_credits',
    'crm_reminders', 'crm_intake_log', 'crm_settings'];
  read_only text[] := array['crm_staff', 'crm_currencies'];
begin
  foreach t in array full_access || read_only loop
    execute format('alter table public.%I enable row level security', t);
    -- Start from nothing, whatever this project grants to new tables by default.
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists crm_owner_all on public.%I', t);
    execute format('drop policy if exists crm_owner_read on public.%I', t);
    if exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = t and c.column_name = 'updated_at') then
      execute format('drop trigger if exists crm_touch on public.%I', t);
      execute format('create trigger crm_touch before update on public.%I for each row execute function public.crm_touch_updated_at()', t);
    end if;
  end loop;

  foreach t in array full_access loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy crm_owner_all on public.%I for all to authenticated using ((select public.crm_is_owner())) with check ((select public.crm_is_owner()))', t);
  end loop;

  foreach t in array read_only loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy crm_owner_read on public.%I for select to authenticated using ((select public.crm_is_owner()))', t);
  end loop;
end $$;

grant usage on schema public to anon, authenticated;

commit;

-- Shown in the SQL editor after a successful run. Expected: 23 tables, 23 with row level security, 1 owner.
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'crm\_%') as crm_tables,
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'crm\_%' and rowsecurity) as with_row_security,
  (select count(*) from public.crm_staff where role = 'owner' and active) as owners;

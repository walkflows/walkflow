-- WALKFLOW CRM, step 10: Brevo email-list sync.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0019.
-- It adds one table (crm_subscribers), two settings, and functions whose names start with "crm_".
-- No data is changed or deleted. Everything runs in one transaction. Safe to run twice.
--
-- Direction of travel: Brevo -> n8n -> CRM only. Nothing here ever sends a contact to Brevo or emails anyone.
-- n8n uses one door, crm_brevo, opened by the same secret as crm_intake and crm_mail.

begin;

do $$
begin
  if to_regprocedure('public.crm_mail(text, jsonb)') is null or to_regprocedure('public.crm_due_items()') is null then
    raise exception 'Stop: run 0018_crm_automation.sql (and 0019) first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Everyone on the Brevo list, with their current status
-- ---------------------------------------------------------------------------
create table if not exists public.crm_subscribers (
  id                uuid primary key default gen_random_uuid(),
  email             text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  name              text check (name is null or char_length(name) <= 300),
  status            text not null check (status in ('subscribed', 'unsubscribed', 'blocked')),
  brevo_created_at  timestamptz,
  brevo_modified_at timestamptz,
  contact_id        uuid references public.crm_contacts (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists crm_subscribers_contact_idx on public.crm_subscribers (contact_id);
create index if not exists crm_subscribers_status_idx on public.crm_subscribers (status);

alter table public.crm_subscribers enable row level security;
revoke all on public.crm_subscribers from public, anon, authenticated;
grant select on public.crm_subscribers to authenticated;
drop policy if exists crm_owner_read on public.crm_subscribers;
create policy crm_owner_read on public.crm_subscribers for select to authenticated using ((select public.crm_is_owner()));
drop trigger if exists crm_touch on public.crm_subscribers;
create trigger crm_touch before update on public.crm_subscribers for each row execute function public.crm_touch_updated_at();

insert into public.crm_settings (key, value, note) values
  ('brevo_cursor', '""', 'Brevo contacts changed after this time are fetched next. Empty: everything'),
  ('brevo_synced', '""', 'When the Brevo sync last finished successfully')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- The door for n8n
-- ---------------------------------------------------------------------------
-- 'push' takes up to 500 contacts: [{email, name, created, modified, blocked, unsubscribed}]. Repeating a push changes nothing new.
-- A contact whose email matches a CRM contact also updates that person's leads (consent) and adds a line to their timeline.
create or replace function public.crm_brevo_push(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  r         record;
  v_status  text;
  v_prev    text;
  v_contact uuid;
  v_client  uuid;
  v_seen    integer := 0;
  v_changed integer := 0;
  v_skipped integer := 0;
begin
  if jsonb_typeof(p -> 'contacts') <> 'array' or jsonb_array_length(p -> 'contacts') > 500 then
    raise exception 'Unusable request.' using errcode = 'check_violation';
  end if;

  for r in
    select distinct on (e.email) e.email, e.name, e.created, e.modified, e.blocked, e.unsub
    from (
      select lower(btrim(coalesce(x ->> 'email', ''))) as email,
             left(nullif(btrim(coalesce(x ->> 'name', '')), ''), 300) as name,
             case when x ->> 'created'  ~ '^\d{4}-\d{2}-\d{2}T[0-9:.]+(Z|[+-]\d{2}:?\d{2})$' then (x ->> 'created')::timestamptz end as created,
             case when x ->> 'modified' ~ '^\d{4}-\d{2}-\d{2}T[0-9:.]+(Z|[+-]\d{2}:?\d{2})$' then (x ->> 'modified')::timestamptz end as modified,
             coalesce(x ->> 'blocked', 'false') = 'true' as blocked,
             coalesce(x ->> 'unsubscribed', 'false') = 'true' as unsub
      from jsonb_array_elements(p -> 'contacts') x
    ) e
    order by e.email, e.modified desc nulls last
  loop
    if r.email !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' or char_length(r.email) > 254 then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_seen := v_seen + 1;
    v_status := case when r.blocked then 'blocked' when r.unsub then 'unsubscribed' else 'subscribed' end;
    select s.status into v_prev from public.crm_subscribers s where s.email = r.email;
    select c.id, c.client_id into v_contact, v_client from public.crm_contacts c where lower(c.email) = r.email order by c.created_at limit 1;

    insert into public.crm_subscribers (email, name, status, brevo_created_at, brevo_modified_at, contact_id)
    values (r.email, r.name, v_status, r.created, r.modified, v_contact)
    on conflict (email) do update set
      name = coalesce(excluded.name, public.crm_subscribers.name),
      status = excluded.status,
      brevo_created_at = coalesce(excluded.brevo_created_at, public.crm_subscribers.brevo_created_at),
      brevo_modified_at = excluded.brevo_modified_at,
      contact_id = excluded.contact_id;

    if v_prev is distinct from v_status then
      v_changed := v_changed + 1;
      if v_contact is not null then
        update public.crm_leads l set
          marketing_consent = (v_status = 'subscribed'),
          marketing_consent_at = case when v_status = 'subscribed' and l.marketing_consent is not true then coalesce(r.created, now()) else l.marketing_consent_at end
        where l.contact_id = v_contact and l.marketing_consent is distinct from (v_status = 'subscribed');
        insert into public.crm_activities (client_id, lead_id, kind, summary)
        values (v_client, (select l.id from public.crm_leads l where l.contact_id = v_contact order by l.received_at desc limit 1), 'system',
                case v_status when 'subscribed' then 'Email tips: confirmed and on the email list'
                              when 'unsubscribed' then 'Email tips: unsubscribed or no longer on the email list'
                              else 'Email tips: this address is blocked by Brevo' end);
      end if;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'seen', v_seen, 'changed', v_changed, 'skipped', v_skipped);
end $$;

-- 'finish' is called once, after every page was pushed. Only then does the "since" time move on (10 minutes of overlap is kept).
create or replace function public.crm_brevo_finish(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_since timestamptz;
begin
  if coalesce(p ->> 'since', '') !~ '^\d{4}-\d{2}-\d{2}T[0-9:.]+(Z|[+-]\d{2}:?\d{2})$' then
    raise exception 'Unusable request.' using errcode = 'check_violation';
  end if;
  v_since := least((p ->> 'since')::timestamptz, now()) - interval '10 minutes';
  insert into public.crm_settings (key, value, note) values ('brevo_cursor', to_jsonb(v_since), 'Brevo contacts changed after this time are fetched next. Empty: everything')
    on conflict (key) do update set value = excluded.value;
  insert into public.crm_settings (key, value, note) values ('brevo_synced', to_jsonb(now()), 'When the Brevo sync last finished successfully')
    on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.crm_brevo(p_action text, p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.crm_key_ok() then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 800000 then
    raise exception 'Unusable request.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtext('crm_brevo'));
  if p_action = 'cursor' then
    insert into public.crm_settings (key, value, note) values ('brevo_seen', to_jsonb(now()), 'When n8n last asked where to start')
      on conflict (key) do update set value = excluded.value;
    return jsonb_build_object('since', nullif(public.crm_setting_text('brevo_cursor'), ''));
  end if;
  if p_action = 'push' then return public.crm_brevo_push(p); end if;
  if p_action = 'finish' then return public.crm_brevo_finish(p); end if;
  raise exception 'Unusable request.' using errcode = 'check_violation';
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard reads (owner only)
-- ---------------------------------------------------------------------------
create or replace function public.crm_brevo_seen()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object('seen', nullif(public.crm_setting_text('brevo_seen'), ''), 'synced', nullif(public.crm_setting_text('brevo_synced'), ''));
end $$;

-- p_show: all | subscribed | unsubscribed | blocked | leads (also a lead in the CRM) | others (not a lead)
create or replace function public.crm_subscriber_list(p_show text default 'all', p_search text default '', p_limit integer default 500)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_q text := lower(btrim(coalesce(p_search, '')));
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'seen', nullif(public.crm_setting_text('brevo_seen'), ''),
    'synced', nullif(public.crm_setting_text('brevo_synced'), ''),
    'counts', (select jsonb_build_object(
                 'subscribed', count(*) filter (where status = 'subscribed'),
                 'unsubscribed', count(*) filter (where status = 'unsubscribed'),
                 'blocked', count(*) filter (where status = 'blocked'),
                 'leads', count(*) filter (where contact_id is not null),
                 'all', count(*)) from public.crm_subscribers),
    'rows', (select coalesce(jsonb_agg(x order by x.joined desc nulls last), '[]') from (
      select s.email, s.name, s.status, coalesce(s.brevo_created_at, s.created_at) as joined, c.client_id,
             (select l.id from public.crm_leads l where l.contact_id = s.contact_id order by l.received_at desc limit 1) as lead_id
      from public.crm_subscribers s
      left join public.crm_contacts c on c.id = s.contact_id
      where (p_show = 'all' or p_show = s.status or (p_show = 'leads' and s.contact_id is not null) or (p_show = 'others' and s.contact_id is null))
        and (v_q = '' or position(v_q in lower(s.email || ' ' || coalesce(s.name, ''))) > 0)
      order by coalesce(s.brevo_created_at, s.created_at) desc
      limit greatest(1, least(coalesce(p_limit, 500), 5000))) x));
end $$;

-- What the lead page shows: this person's list status, and whether the sync has ever finished.
create or replace function public.crm_lead_subscription(p_lead uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  l public.crm_leads;
  s public.crm_subscribers;
begin
  perform public.crm_require_owner();
  select * into l from public.crm_leads where id = p_lead;
  if not found then return null; end if;
  select x.* into s from public.crm_subscribers x
  where x.contact_id = l.contact_id or x.email = (select lower(c.email) from public.crm_contacts c where c.id = l.contact_id)
  order by (x.contact_id = l.contact_id) desc limit 1;
  return jsonb_build_object(
    'asked', l.marketing_consent,
    'status', s.status,
    'since', coalesce(s.brevo_created_at, s.created_at),
    'synced', nullif(public.crm_setting_text('brevo_synced'), '') is not null);
end $$;

-- ---------------------------------------------------------------------------
-- Today: a warning if the sync has not finished for a day (only once it has worked at least once)
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.crm_due_brevo_base()') is null then
    alter function public.crm_due_items() rename to crm_due_brevo_base;
  end if;
end $$;

create or replace function public.crm_due_items()
returns table (key text, kind text, title text, detail text, due_on date, client_id uuid, lead_id uuid, project_id uuid)
language sql stable set search_path = '' as $$
  select * from public.crm_due_brevo_base()
  union all
  select 'brevo_stale:' || (nullif(public.crm_setting_text('brevo_synced'), '')::timestamptz at time zone 'Africa/Lagos')::date, 'followup',
         'Email list sync has stopped', 'It last finished on ' || to_char(nullif(public.crm_setting_text('brevo_synced'), '')::timestamptz at time zone 'Africa/Lagos', 'FMDD Mon, HH24:MI')
         || ' Lagos time. Open the "Brevo Sync" workflow in n8n.', public.crm_today(), null::uuid, null::uuid, null::uuid
  where public.crm_setting_text('brevo_synced') <> ''
    and nullif(public.crm_setting_text('brevo_synced'), '')::timestamptz < now() - interval '24 hours'
    and not exists (
      select 1 from public.crm_reminders r
      where r.dedupe_key = 'brevo_stale:' || (nullif(public.crm_setting_text('brevo_synced'), '')::timestamptz at time zone 'Africa/Lagos')::date
        and (r.status in ('done', 'cancelled') or r.snoozed_until > now()))
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_brevo', 'crm_brevo_push', 'crm_brevo_finish', 'crm_brevo_seen', 'crm_subscriber_list',
                                                 'crm_lead_subscription', 'crm_due_brevo_base', 'crm_due_items')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('crm_brevo_seen', 'crm_subscriber_list', 'crm_lead_subscription', 'crm_due_brevo_base', 'crm_due_items') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
-- The public key may call the one door, and gets nowhere through it without the secret.
grant execute on function public.crm_brevo(text, jsonb) to anon;

commit;

-- Shown after a successful run. Expected: 1 table, 8 functions, 1 open to the public key.
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'crm_subscribers' and rowsecurity) as subscriber_tables,
  count(*) as crm_step10_functions,
  count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_brevo', 'crm_brevo_push', 'crm_brevo_finish', 'crm_brevo_seen', 'crm_subscriber_list',
                                             'crm_lead_subscription', 'crm_due_brevo_base', 'crm_due_items');

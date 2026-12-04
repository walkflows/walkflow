-- WALKFLOW CRM, step 2: leads and clients.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0009.
-- It adds only functions and one trigger whose names start with "crm_". No table or data is changed or deleted.
-- Everything runs in one transaction. Safe to run twice.
--
-- Every function runs with the rights of the signed-in login ("security invoker"), so the access rules from 0009
-- still apply, and each one also refuses anyone who is not the owner. The public key cannot call any of them.

begin;

do $$
begin
  if to_regclass('public.crm_leads') is null then
    raise exception 'Stop: run 0009_crm_foundations.sql first.';
  end if;
end $$;

create or replace function public.crm_require_owner()
returns void language plpgsql set search_path = '' as $$
begin
  if not coalesce(public.crm_is_owner(), false) then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;
end $$;

-- A stage change is written to the timeline whoever makes it. A won lead turns a prospect into a client.
create or replace function public.crm_log_stage_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.crm_activities (client_id, lead_id, kind, summary)
  select new.client_id, new.id, 'stage_change',
         'Stage: ' || o.name || ' → ' || n.name || coalesce(' (' || nullif(case when n.outcome = 'lost' then new.lost_reason end, '') || ')', '')
  from public.crm_pipeline_stages o, public.crm_pipeline_stages n
  where o.key = old.stage_key and n.key = new.stage_key;
  update public.crm_clients c set status = 'client'
  where c.id = new.client_id and c.status <> 'client'
    and exists (select 1 from public.crm_pipeline_stages s where s.key = new.stage_key and s.outcome = 'won');
  return new;
end $$;

drop trigger if exists crm_leads_stage_log on public.crm_leads;
create trigger crm_leads_stage_log after update of stage_key on public.crm_leads
  for each row when (old.stage_key is distinct from new.stage_key) execute function public.crm_log_stage_change();

-- The fixed lists every screen needs.
create or replace function public.crm_lists()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'name', s.name) order by s.sort_order), '[]') from public.crm_lead_sources s where s.active),
    'stages', (select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'name', s.name, 'outcome', s.outcome) order by s.sort_order, s.key), '[]') from public.crm_pipeline_stages s),
    'currencies', (select coalesce(jsonb_agg(c.code order by c.code), '[]') from public.crm_currencies c));
end $$;

-- ---------------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------------
-- p_show: 'active' (default), 'review' (flagged for you), 'overdue' (follow-up date passed), 'archived'
create or replace function public.crm_lead_list(p_show text default 'active', p_source text default null, p_stage text default null, p_search text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  q text := lower(btrim(coalesce(p_search, '')));
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'leads', (
      select coalesce(jsonb_agg(row_data order by received_at desc), '[]') from (
        select l.received_at, jsonb_build_object(
          'id', l.id, 'client_id', l.client_id, 'client_name', c.name, 'contact_name', p.name, 'email', p.email,
          'source_key', l.source_key, 'stage_key', l.stage_key, 'service', l.service, 'value_amount', l.value_amount,
          'currency', l.currency, 'next_action', l.next_action, 'follow_up_at', l.follow_up_at,
          'needs_review', l.needs_review, 'received_at', l.received_at, 'archived_at', l.archived_at) as row_data
        from public.crm_leads l
        join public.crm_clients c on c.id = l.client_id
        left join public.crm_contacts p on p.id = l.contact_id
        left join public.crm_pipeline_stages s on s.key = l.stage_key
        where case p_show
                when 'archived' then l.archived_at is not null
                when 'review' then l.archived_at is null and l.needs_review
                when 'overdue' then l.archived_at is null and s.outcome = 'open' and l.follow_up_at < now()
                else l.archived_at is null
              end
          and (coalesce(p_source, '') = '' or l.source_key = p_source)
          and (coalesce(p_stage, '') = '' or l.stage_key = p_stage)
          and (q = '' or strpos(lower(concat_ws(' ', c.name, p.name, p.email, p.whatsapp, l.service, l.message, l.next_action)), q) > 0)
        order by l.received_at desc
        limit 300
      ) x),
    'counts', (
      select jsonb_build_object(
        'active', count(*) filter (where l.archived_at is null),
        'review', count(*) filter (where l.archived_at is null and l.needs_review),
        'overdue', count(*) filter (where l.archived_at is null and s.outcome = 'open' and l.follow_up_at < now()),
        'archived', count(*) filter (where l.archived_at is not null))
      from public.crm_leads l left join public.crm_pipeline_stages s on s.key = l.stage_key));
end $$;

create or replace function public.crm_lead_get(p_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  l public.crm_leads;
begin
  perform public.crm_require_owner();
  select * into l from public.crm_leads where id = p_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'lead', to_jsonb(l),
    'client', (select to_jsonb(c) from public.crm_clients c where c.id = l.client_id),
    'contact', (select to_jsonb(p) from public.crm_contacts p where p.id = l.contact_id),
    'notes', (select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at desc), '[]') from public.crm_internal_notes n where n.lead_id = l.id),
    'activities', (select coalesce(jsonb_agg(to_jsonb(a) order by a.occurred_at desc, a.created_at desc), '[]') from public.crm_activities a where a.lead_id = l.id));
end $$;

-- Adds a lead by hand, in one all-or-nothing step.
--   * The same form sent twice ("external_ref") creates one lead.
--   * A known email address is attached to the existing contact and flagged for you; nothing is merged or overwritten.
create or replace function public.crm_lead_add(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_source   text := p ->> 'source_key';
  v_ref      text := nullif(p ->> 'external_ref', '');
  v_email    text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_name     text := nullif(btrim(coalesce(p ->> 'name', '')), '');
  v_company  text := nullif(btrim(coalesce(p ->> 'company', '')), '');
  v_currency text := nullif(p ->> 'currency', '');
  v_client   uuid := nullif(p ->> 'client_id', '')::uuid;
  v_contact  uuid;
  v_lead     uuid;
  v_matched  boolean := false;
begin
  perform public.crm_require_owner();
  if v_ref is not null then
    select id into v_lead from public.crm_leads where source_key = v_source and external_ref = v_ref;
    if found then return jsonb_build_object('id', v_lead, 'repeat', true, 'matched', false); end if;
  end if;

  if v_client is not null then
    if not exists (select 1 from public.crm_clients where id = v_client) then
      raise exception 'That client no longer exists.' using errcode = 'foreign_key_violation';
    end if;
    select id into v_contact from public.crm_contacts where client_id = v_client order by is_primary desc, created_at limit 1;
  else
    if v_name is null then raise exception 'A name is required.' using errcode = 'check_violation'; end if;
    if v_email is not null then
      select client_id, id into v_client, v_contact from public.crm_contacts where email = v_email order by created_at limit 1;
      v_matched := found;
    end if;
    if not v_matched then
      insert into public.crm_clients (name, country, website, currency)
      values (coalesce(v_company, v_name), nullif(p ->> 'country', ''), nullif(p ->> 'website', ''), v_currency)
      returning id into v_client;
      insert into public.crm_contacts (client_id, name, email, whatsapp, job_role, preferred_method, is_primary)
      values (v_client, v_name, v_email, nullif(p ->> 'whatsapp', ''), nullif(p ->> 'job_role', ''), coalesce(nullif(p ->> 'preferred_method', ''), 'email'), true)
      returning id into v_contact;
    end if;
  end if;

  insert into public.crm_leads (client_id, contact_id, source_key, external_ref, service, message, value_amount, currency, next_action, follow_up_at, needs_review)
  values (v_client, v_contact, v_source, v_ref, nullif(p ->> 'service', ''), nullif(p ->> 'message', ''),
          nullif(p ->> 'value_amount', '')::numeric, v_currency, nullif(p ->> 'next_action', ''),
          (nullif(p ->> 'follow_up_on', '')::date + time '09:00') at time zone 'Africa/Lagos', v_matched)
  returning id into v_lead;

  insert into public.crm_activities (client_id, lead_id, kind, summary)
  select v_client, v_lead, 'system',
         'Lead added by hand. Source: ' || s.name
         || case when v_matched then '. This email was already on file' || coalesce(' (typed name: ' || v_name || ')', '') || ', so please check it.' else '' end
  from public.crm_lead_sources s where s.key = v_source;

  return jsonb_build_object('id', v_lead, 'repeat', false, 'matched', v_matched);
end $$;

-- Saves the lead's working fields. The follow-up date means 09:00 Lagos time; an unchanged date keeps its exact time.
create or replace function public.crm_lead_update(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_on date := nullif(p ->> 'follow_up_on', '')::date;
begin
  perform public.crm_require_owner();
  update public.crm_leads l set
    stage_key    = coalesce(nullif(p ->> 'stage_key', ''), l.stage_key),
    lost_reason  = nullif(p ->> 'lost_reason', ''),
    service      = nullif(p ->> 'service', ''),
    value_amount = nullif(p ->> 'value_amount', '')::numeric,
    currency     = nullif(p ->> 'currency', ''),
    next_action  = nullif(p ->> 'next_action', ''),
    follow_up_at = case
                     when v_on is null then null
                     when v_on = (l.follow_up_at at time zone 'Africa/Lagos')::date then l.follow_up_at
                     else (v_on + time '09:00') at time zone 'Africa/Lagos'
                   end
  where l.id = p_id;
  return found;
end $$;

create or replace function public.crm_lead_move(p_id uuid, p_stage text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_leads set stage_key = p_stage where id = p_id;
  return found;
end $$;

create or replace function public.crm_lead_flag(p_id uuid, p_flag text, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  if p_flag = 'archived' then
    update public.crm_leads set archived_at = case when p_on then now() end where id = p_id;
  elsif p_flag = 'needs_review' then
    update public.crm_leads set needs_review = p_on where id = p_id;
  else
    return false;
  end if;
  return found;
end $$;

-- ---------------------------------------------------------------------------
-- Pipeline
-- ---------------------------------------------------------------------------
create or replace function public.crm_stage_rename(p_key text, p_name text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_pipeline_stages set name = btrim(p_name) where key = p_key;
  return found;
end $$;

-- Moves a stage one place left (-1) or right (1).
create or replace function public.crm_stage_shift(p_key text, p_by integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  keys text[];
  i    integer;
  j    integer;
begin
  perform public.crm_require_owner();
  select array_agg(key order by sort_order, key) into keys from public.crm_pipeline_stages;
  i := array_position(keys, p_key);
  j := i + sign(p_by)::integer;
  if i is null or j < 1 or j > array_length(keys, 1) or j = i then return false; end if;
  keys[i] := keys[j];
  keys[j] := p_key;
  update public.crm_pipeline_stages s set sort_order = array_position(keys, s.key) where s.key = any (keys);
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create or replace function public.crm_client_list(p_show text default 'active', p_search text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  q text := lower(btrim(coalesce(p_search, '')));
begin
  perform public.crm_require_owner();
  return (
    select coalesce(jsonb_agg(row_data order by lower(name)), '[]') from (
      select c.name, jsonb_build_object(
        'id', c.id, 'name', c.name, 'status', c.status, 'country', c.country, 'archived_at', c.archived_at,
        'contact_name', p.name, 'email', p.email,
        'lead_count', (select count(*) from public.crm_leads l where l.client_id = c.id and l.archived_at is null)) as row_data
      from public.crm_clients c
      left join lateral (select name, email from public.crm_contacts x where x.client_id = c.id order by x.is_primary desc, x.created_at limit 1) p on true
      where (case when p_show = 'archived' then c.archived_at is not null else c.archived_at is null end)
        and (p_show not in ('prospect', 'client', 'past') or c.status = p_show)
        and (q = '' or strpos(lower(concat_ws(' ', c.name, c.country, c.website,
              (select string_agg(concat_ws(' ', x.name, x.email, x.whatsapp), ' ') from public.crm_contacts x where x.client_id = c.id))), q) > 0)
      order by lower(c.name)
      limit 300
    ) x);
end $$;

create or replace function public.crm_client_get(p_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  c public.crm_clients;
begin
  perform public.crm_require_owner();
  select * into c from public.crm_clients where id = p_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'client', to_jsonb(c),
    'contacts', (select coalesce(jsonb_agg(to_jsonb(x) order by x.is_primary desc, x.created_at), '[]') from public.crm_contacts x where x.client_id = c.id),
    'leads', (select coalesce(jsonb_agg(to_jsonb(l) order by l.received_at desc), '[]') from public.crm_leads l where l.client_id = c.id),
    'files', (select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc), '[]') from public.crm_files f where f.client_id = c.id),
    'notes', (select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at desc), '[]') from public.crm_internal_notes n
              where n.client_id = c.id or n.lead_id in (select id from public.crm_leads where client_id = c.id)),
    'activities', (select coalesce(jsonb_agg(to_jsonb(a) order by a.occurred_at desc, a.created_at desc), '[]') from public.crm_activities a where a.client_id = c.id));
end $$;

create or replace function public.crm_client_update(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_clients set
    name      = btrim(p ->> 'name'),
    status    = p ->> 'status',
    country   = nullif(p ->> 'country', ''),
    time_zone = nullif(p ->> 'time_zone', ''),
    currency  = nullif(p ->> 'currency', ''),
    website   = nullif(p ->> 'website', '')
  where id = p_id;
  return found;
end $$;

create or replace function public.crm_client_archive(p_id uuid, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_clients set archived_at = case when p_on then now() end where id = p_id;
  return found;
end $$;

-- Adds a contact (p_contact null) or changes one. Ticking "main contact" unticks the others.
create or replace function public.crm_contact_save(p_client uuid, p_contact uuid, p jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_id      uuid := p_contact;
  v_primary boolean := coalesce((p ->> 'is_primary')::boolean, false);
  v_email   text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
begin
  perform public.crm_require_owner();
  if v_id is null then
    insert into public.crm_contacts (client_id, name, email, whatsapp, job_role, preferred_method, is_primary)
    values (p_client, btrim(p ->> 'name'), v_email, nullif(p ->> 'whatsapp', ''), nullif(p ->> 'job_role', ''), coalesce(nullif(p ->> 'preferred_method', ''), 'email'), v_primary)
    returning id into v_id;
  else
    update public.crm_contacts set name = btrim(p ->> 'name'), email = v_email, whatsapp = nullif(p ->> 'whatsapp', ''),
      job_role = nullif(p ->> 'job_role', ''), preferred_method = coalesce(nullif(p ->> 'preferred_method', ''), 'email'), is_primary = v_primary
    where id = v_id and client_id = p_client;
    if not found then return null; end if;
  end if;
  if v_primary then
    update public.crm_contacts set is_primary = false where client_id = p_client and id <> v_id and is_primary;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Notes, timeline, file links
-- ---------------------------------------------------------------------------
-- Give a lead or a client. With a lead, the client is always taken from the lead itself.
create or replace function public.crm_note_add(p_client uuid, p_lead uuid, p_body text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_client uuid := p_client;
begin
  perform public.crm_require_owner();
  if p_lead is not null then
    select client_id into v_client from public.crm_leads where id = p_lead;
    if not found then return false; end if;
  end if;
  insert into public.crm_internal_notes (client_id, lead_id, body) values (v_client, p_lead, btrim(p_body));
  return true;
end $$;

-- Records a call, chat, email or other event. Calls, chats and emails also update "last contacted" on the lead.
create or replace function public.crm_activity_add(p_client uuid, p_lead uuid, p_kind text, p_summary text, p_on date)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_client uuid := p_client;
  v_at     timestamptz := now();
begin
  perform public.crm_require_owner();
  if p_kind not in ('call', 'chat', 'email', 'other') then
    raise exception 'Unknown kind.' using errcode = 'check_violation';
  end if;
  if p_on is not null and p_on <> (now() at time zone 'Africa/Lagos')::date then
    v_at := (p_on + time '12:00') at time zone 'Africa/Lagos';
  end if;
  if p_lead is not null then
    select client_id into v_client from public.crm_leads where id = p_lead;
    if not found then return false; end if;
  end if;
  insert into public.crm_activities (client_id, lead_id, kind, summary, occurred_at) values (v_client, p_lead, p_kind, btrim(p_summary), v_at);
  if p_lead is not null and p_kind <> 'other' then
    update public.crm_leads set last_contacted_at = greatest(coalesce(last_contacted_at, v_at), v_at) where id = p_lead;
  end if;
  return true;
end $$;

create or replace function public.crm_file_add(p_client uuid, p_label text, p_url text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  insert into public.crm_files (client_id, label, url) values (p_client, btrim(p_label), btrim(p_url));
  return true;
end $$;

-- Removes the saved link only. The file itself stays in Google Drive.
create or replace function public.crm_file_remove(p_client uuid, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  delete from public.crm_files where id = p_id and client_id = p_client;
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
      'crm_require_owner', 'crm_log_stage_change', 'crm_lists', 'crm_lead_list', 'crm_lead_get', 'crm_lead_add', 'crm_lead_update',
      'crm_lead_move', 'crm_lead_flag', 'crm_stage_rename', 'crm_stage_shift', 'crm_client_list', 'crm_client_get',
      'crm_client_update', 'crm_client_archive', 'crm_contact_save', 'crm_note_add', 'crm_activity_add', 'crm_file_add', 'crm_file_remove')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown in the SQL editor after a successful run. Expected: 20 functions, 0 open to the public key.
select count(*) as crm_step2_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'crm_require_owner', 'crm_log_stage_change', 'crm_lists', 'crm_lead_list', 'crm_lead_get', 'crm_lead_add', 'crm_lead_update',
  'crm_lead_move', 'crm_lead_flag', 'crm_stage_rename', 'crm_stage_shift', 'crm_client_list', 'crm_client_get',
  'crm_client_update', 'crm_client_archive', 'crm_contact_save', 'crm_note_add', 'crm_activity_add', 'crm_file_add', 'crm_file_remove');

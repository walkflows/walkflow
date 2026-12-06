-- WALKFLOW CRM, step 9: review requests.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0018.
-- It adds four columns to crm_projects, one trigger and one function, and one more layer on the Today list.
-- No data is changed or deleted. Everything runs in one transaction. Safe to run twice.
--
-- The CRM sends NOTHING to a client here. It only remembers when you asked for a review, what came of it,
-- and reminds you once if there is no answer.

begin;

do $$
begin
  if to_regprocedure('public.crm_due_items()') is null or to_regprocedure('public.crm_due_base()') is null then
    raise exception 'Stop: run 0013 to 0018 first.';
  end if;
end $$;

alter table public.crm_projects
  add column if not exists review_asked_on date,
  add column if not exists review_result   text check (review_result in ('received', 'declined')),
  add column if not exists review_on       date,
  add column if not exists review_link     text check (review_link is null or (char_length(review_link) <= 1000 and review_link ~ '^https://[^[:space:]]+$'));

-- Ticking "Ask for a review" on the checklist records the day you asked (the first time only).
create or replace function public.crm_review_asked_from_step()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.step_key = 'ask_review' and new.done_at is not null and (tg_op = 'INSERT' or old.done_at is null) then
    update public.crm_projects set review_asked_on = coalesce(review_asked_on, (new.done_at at time zone 'Africa/Lagos')::date)
    where id = new.project_id;
  end if;
  return new;
end $$;

drop trigger if exists crm_review_asked on public.crm_project_steps;
create trigger crm_review_asked after insert or update of done_at on public.crm_project_steps
  for each row execute function public.crm_review_asked_from_step();

-- Records the outcome. p = {"result": "received" | "declined" | "" , "on": "YYYY-MM-DD", "link": "https://..."}
-- An empty result reopens it. Recording an outcome also ticks "Ask for a review" if you had not, so its reminder stops.
create or replace function public.crm_review_set(p_project uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_result text := nullif(p ->> 'result', '');
  v_on     date := nullif(p ->> 'on', '')::date;
  v_link   text := nullif(btrim(coalesce(p ->> 'link', '')), '');
  v_client uuid;
  v_old    text;
begin
  perform public.crm_require_owner();
  if v_result is not null and v_result not in ('received', 'declined') then
    raise exception 'Choose received or declined.' using errcode = 'P0001';
  end if;
  if v_link is not null and v_link !~ '^https://[^[:space:]]+$' then
    raise exception 'The review link must start with https://' using errcode = 'P0001';
  end if;
  select client_id, review_result into v_client, v_old from public.crm_projects where id = p_project for update;
  if not found then return false; end if;

  update public.crm_projects set
    review_result = v_result,
    review_on     = case when v_result is null then null else coalesce(v_on, public.crm_today()) end,
    review_link   = case when v_result = 'received' then v_link end
  where id = p_project;

  if v_result is not null then
    update public.crm_project_steps set done_at = coalesce(done_at, now()) where project_id = p_project and step_key = 'ask_review';
  end if;
  if v_old is distinct from v_result then
    insert into public.crm_activities (client_id, project_id, kind, summary)
    values (v_client, p_project, 'system',
            case v_result when 'received' then 'Review received' when 'declined' then 'Review declined or not given' else 'Review reopened' end);
  end if;
  return true;
end $$;

-- One reminder when a review was asked for and nothing has come back after 7 days.
do $$
begin
  if to_regprocedure('public.crm_due_review_base()') is null then
    alter function public.crm_due_items() rename to crm_due_review_base;
  end if;
end $$;

create or replace function public.crm_due_items()
returns table (key text, kind text, title text, detail text, due_on date, client_id uuid, lead_id uuid, project_id uuid)
language sql stable set search_path = '' as $$
  select * from public.crm_due_review_base()
  union all
  select 'review_wait:' || p.id || ':' || (p.review_asked_on + 7), 'followup', left('Review not answered: ' || p.name, 300),
         'Send one gentle reminder, or record it as declined.', p.review_asked_on + 7, p.client_id, null::uuid, p.id
  from public.crm_projects p
  where p.archived_at is null and p.status <> 'cancelled' and p.review_asked_on is not null and p.review_result is null
    and p.review_asked_on + 7 <= public.crm_today()
    and not exists (
      select 1 from public.crm_reminders r
      where r.dedupe_key = 'review_wait:' || p.id || ':' || (p.review_asked_on + 7) and (r.status in ('done', 'cancelled') or r.snoozed_until > now()))
$$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_review_set', 'crm_review_asked_from_step', 'crm_due_review_base', 'crm_due_items')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text not like 'crm_review_asked_from_step%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: 4 columns, 4 functions, 0 open to the public key.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crm_projects'
     and column_name in ('review_asked_on', 'review_result', 'review_on', 'review_link')) as review_columns,
  count(*) as crm_step9_functions,
  count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_review_set', 'crm_review_asked_from_step', 'crm_due_review_base', 'crm_due_items');

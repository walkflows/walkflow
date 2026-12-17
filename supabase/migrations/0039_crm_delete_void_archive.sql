-- WALKFLOW CRM: delete, archive and void across the CRM. Run after 0038, in the Supabase SQL Editor.
-- Running it changes no existing records. It adds:
--   * "Archive" for finished invoices and paid payments (hidden from lists, still counted in totals);
--   * "Void" for mistakes (kept in crm_voided, left out of every total, can be restored);
--   * one delete function for drafts, unpaid items and everything that is not money;
--   * the TEST data clean-up, which lists what it will remove before removing it.
-- A recorded (paid) payment is never deleted here, unless its client, project or invoice name starts with TEST.

begin;

do $$
begin
  if to_regprocedure('public.crm_document_text_work(uuid)') is null then
    raise exception 'Stop: run 0038 first.';
  end if;
end $$;

alter table public.crm_documents   add column if not exists archived_at timestamptz;
alter table public.crm_payments    add column if not exists archived_at timestamptz;
alter table public.crm_subscribers add column if not exists hidden_at timestamptz;

-- Voided money records. The payments leave crm_payments, so no total anywhere counts them.
create table if not exists public.crm_voided (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('payment', 'document')),
  ref_id     uuid not null,
  client_id  uuid not null references public.crm_clients (id) on delete restrict,
  project_id uuid,
  label      text not null,
  amount     numeric(12, 2),
  currency   text,
  data       jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists crm_voided_client_idx on public.crm_voided (client_id);
alter table public.crm_voided enable row level security;
revoke all on public.crm_voided from public, anon, authenticated;
grant select, insert, update, delete on public.crm_voided to authenticated;  -- update is needed to lock a row while restoring
drop policy if exists crm_owner_all on public.crm_voided;
create policy crm_owner_all on public.crm_voided for all to authenticated
  using ((select public.crm_is_owner())) with check ((select public.crm_is_owner()));

-- Sent documents stay locked, except while a permanent delete (client clean-up or TEST data) is running.
create or replace function public.crm_lock_sent_document()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('crm.purge', true) = 'on' then return old; end if;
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
end $$;

create or replace function public.crm_lock_sent_document_lines()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('crm.purge', true) = 'on' then return old; end if;
  if (tg_op in ('UPDATE', 'DELETE') and exists (select 1 from public.crm_documents d where d.id = old.document_id and d.status <> 'draft'))
     or (tg_op in ('INSERT', 'UPDATE') and exists (select 1 from public.crm_documents d where d.id = new.document_id and d.status <> 'draft')) then
    raise exception 'The lines of a sent document are locked. Create a new version.' using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace function public.crm_document_json(d public.crm_documents)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'kind', d.kind, 'number', d.number, 'version', d.version, 'status', d.status, 'title', d.title,
    'currency', d.currency, 'total', d.total, 'client_id', d.client_id, 'due_on', d.due_on, 'created_at', d.created_at,
    'project_id', d.project_id, 'phase_id', d.phase_id, 'archived_at', d.archived_at,
    'client_name', (select c.name from public.crm_clients c where c.id = d.client_id))
$$;

-- ---------------------------------------------------------------------------
-- One item at a time. Each refusal is a plain sentence that the screen shows as it is.
-- ---------------------------------------------------------------------------
create or replace function public.crm_refuse(p_why text)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_why using errcode = 'P0001';
end $$;

create or replace function public.crm_payment_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  x public.crm_payments;
begin
  select * into x from public.crm_payments where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if x.paid_on is not null then perform public.crm_refuse('It is recorded as paid. Use Archive or Void.'); end if;
  if x.care_plan_id is not null then perform public.crm_refuse('It belongs to a care plan. Change or end the plan instead.'); end if;
  if exists (select 1 from public.crm_credits c where c.payment_id = p_id) then perform public.crm_refuse('Credit was used on it. Remove that credit entry first.'); end if;
  delete from public.crm_payments where id = p_id;
  if x.document_id is not null then perform public.crm_invoice_refresh(x.document_id); end if;
end $$;

create or replace function public.crm_document_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  d public.crm_documents;
begin
  select * into d from public.crm_documents where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if d.status <> 'draft' then perform public.crm_refuse('It is not a draft. Use Archive or Void.'); end if;
  if exists (select 1 from public.crm_payments x where x.document_id = p_id and x.paid_on is not null) then
    perform public.crm_refuse('A paid payment is recorded on it. Void that payment first.');
  end if;
  delete from public.crm_payments where document_id = p_id;
  delete from public.crm_documents where id = p_id;
end $$;

-- An order (a project phase) with nothing real in it: its drafts, unpaid payments, tasks and steps go with it.
create or replace function public.crm_order_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  ph       public.crm_project_phases;
  v_client uuid;
begin
  select * into ph from public.crm_project_phases where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if ph.number = 1 then perform public.crm_refuse('Every project keeps its first order. Delete the project instead.'); end if;
  if exists (select 1 from public.crm_payments x where x.phase_id = p_id and x.paid_on is not null)
     or exists (select 1 from public.crm_documents d where d.phase_id = p_id and d.status <> 'draft')
     or exists (select 1 from public.crm_voided v, jsonb_array_elements(v.data -> 'payments') e where e ->> 'phase_id' = p_id::text) then
    perform public.crm_refuse('It has sent or paid money records. Cancel the order instead.');
  end if;
  if exists (select 1 from public.crm_project_costs k where k.phase_id = p_id) then perform public.crm_refuse('It has costs recorded. Remove them first.'); end if;
  select client_id into v_client from public.crm_projects where id = ph.project_id;
  delete from public.crm_payments where phase_id = p_id;
  delete from public.crm_documents where phase_id = p_id;
  delete from public.crm_tasks where phase_id = p_id;
  delete from public.crm_project_steps where phase_id = p_id;
  delete from public.crm_project_phases where id = p_id;
  insert into public.crm_activities (client_id, project_id, kind, summary) values (v_client, ph.project_id, 'system', ph.name || ' removed.');
end $$;

create or replace function public.crm_project_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.crm_projects where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if exists (select 1 from public.crm_payments x where x.project_id = p_id and x.paid_on is not null)
     or exists (select 1 from public.crm_documents d where d.project_id = p_id and d.status <> 'draft')
     or exists (select 1 from public.crm_voided v where v.project_id = p_id) then
    perform public.crm_refuse('It has sent or paid money records. Archive the project instead.');
  end if;
  if exists (select 1 from public.crm_payments x where x.project_id = p_id and x.care_plan_id is not null) then
    perform public.crm_refuse('It has a care plan payment. End the care plan first, or archive the project.');
  end if;
  if exists (select 1 from public.crm_credits c join public.crm_payments x on x.id = c.payment_id where x.project_id = p_id) then
    perform public.crm_refuse('Credit was used on one of its payments. Remove that credit entry first.');
  end if;
  delete from public.crm_payments where project_id = p_id;
  delete from public.crm_documents where project_id = p_id;
  perform public.crm_project_delete(p_id);
end $$;

create or replace function public.crm_meeting_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v_event text;
begin
  select calendar_event_id into v_event from public.crm_meetings where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  delete from public.crm_meetings where id = p_id;
  -- So the calendar check does not bring it back.
  if v_event is not null then
    insert into public.crm_settings (key, value) values ('ignored_calendar_events', jsonb_build_array(v_event))
    on conflict (key) do update set value = public.crm_settings.value || excluded.value;
  end if;
end $$;

-- The list is a copy of Brevo, so the entry is hidden for good here. Brevo itself is not changed.
create or replace function public.crm_subscriber_hide(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  update public.crm_subscribers set hidden_at = now() where id = p_id and hidden_at is null;
  return found;
end $$;

-- ---------------------------------------------------------------------------
-- Archive and Void
-- ---------------------------------------------------------------------------
create or replace function public.crm_archive_one(p_kind text, p_id uuid, p_on boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if p_kind = 'payment' then
    update public.crm_payments set archived_at = case when p_on then now() end where id = p_id and (not p_on or paid_on is not null);
    if not found then perform public.crm_refuse('Only a paid payment can be archived. Delete an unpaid one instead.'); end if;
  elsif p_kind = 'document' then
    update public.crm_documents set archived_at = case when p_on then now() end where id = p_id and (not p_on or status <> 'draft');
    if not found then perform public.crm_refuse('A draft cannot be archived. Delete it instead.'); end if;
  else
    perform public.crm_refuse('That cannot be archived here.');
  end if;
end $$;

create or replace function public.crm_void_one(p_kind text, p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  x public.crm_payments;
  d public.crm_documents;
begin
  if p_kind = 'payment' then
    select * into x from public.crm_payments where id = p_id for update;
    if not found then perform public.crm_refuse('Already gone.'); end if;
    if exists (select 1 from public.crm_credits c where c.payment_id = p_id) then perform public.crm_refuse('Credit was used on it. Remove that credit entry first.'); end if;
    insert into public.crm_voided (kind, ref_id, client_id, project_id, label, amount, currency, data)
    values ('payment', x.id, x.client_id, x.project_id, case when x.paid_on is not null then 'Paid payment' else 'Payment' end, x.amount, x.currency,
            jsonb_build_object('payments', jsonb_build_array(to_jsonb(x))));
    delete from public.crm_payments where id = p_id;
    if x.document_id is not null then perform public.crm_invoice_refresh(x.document_id); end if;
    perform public.crm_money_note(x.client_id, x.project_id, 'Payment voided: ' || x.currency || ' ' || x.amount || '.');
  elsif p_kind = 'document' then
    select * into d from public.crm_documents where id = p_id for update;
    if not found then perform public.crm_refuse('Already gone.'); end if;
    if d.status = 'draft' then perform public.crm_refuse('A draft can simply be deleted.'); end if;
    if d.status = 'void' then perform public.crm_refuse('It is already void.'); end if;
    if exists (select 1 from public.crm_credits c join public.crm_payments p on p.id = c.payment_id where p.document_id = p_id) then
      perform public.crm_refuse('Credit was used on its payment. Remove that credit entry first.');
    end if;
    insert into public.crm_voided (kind, ref_id, client_id, project_id, label, amount, currency, data)
    values ('document', d.id, d.client_id, d.project_id, initcap(d.kind) || ' ' || d.number, d.total, d.currency,
            jsonb_build_object('status', d.status,
              'payments', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.crm_payments p where p.document_id = p_id)));
    delete from public.crm_payments where document_id = p_id;
    update public.crm_documents set status = 'void', archived_at = null where id = p_id;
    perform public.crm_money_note(d.client_id, d.project_id, initcap(d.kind) || ' ' || d.number || ' voided.');
  else
    perform public.crm_refuse('That cannot be voided.');
  end if;
end $$;

create or replace function public.crm_restore_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v public.crm_voided;
  e jsonb;
  x public.crm_payments;
begin
  select * into v from public.crm_voided where id = p_id for update;
  if not found then perform public.crm_refuse('Already restored.'); end if;
  for e in select * from jsonb_array_elements(v.data -> 'payments') loop
    x := jsonb_populate_record(null::public.crm_payments, e);
    -- Anything it pointed at that has since been deleted is simply no longer linked.
    if not exists (select 1 from public.crm_projects q where q.id = x.project_id) then x.project_id := null; x.phase_id := null; end if;
    if not exists (select 1 from public.crm_project_phases h where h.id = x.phase_id) then x.phase_id := null; end if;
    if not exists (select 1 from public.crm_documents o where o.id = x.document_id) then x.document_id := null; end if;
    if not exists (select 1 from public.crm_care_plans c where c.id = x.care_plan_id) then x.care_plan_id := null; end if;
    if x.care_plan_id is not null and exists (select 1 from public.crm_payments y where y.care_plan_id = x.care_plan_id and y.due_on = x.due_on) then
      perform public.crm_refuse('The care plan already has a payment for that date. Delete it first.');
    end if;
    insert into public.crm_payments select (x).*;
    if x.document_id is not null then perform public.crm_invoice_refresh(x.document_id); end if;
  end loop;
  if v.kind = 'document' then
    update public.crm_documents set status = v.data ->> 'status', archived_at = null where id = v.ref_id and status = 'void';
    perform public.crm_invoice_refresh(v.ref_id);
  end if;
  delete from public.crm_voided where id = p_id;
  perform public.crm_money_note(v.client_id, (select q.id from public.crm_projects q where q.id = v.project_id), v.label || ' restored.');
end $$;

-- ---------------------------------------------------------------------------
-- Clients. Paid records are never removed: such a client can only be archived.
-- ---------------------------------------------------------------------------
create or replace function public.crm_client_holds(p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name,
    'paid', (select count(*) from public.crm_payments x where x.client_id = c.id and x.paid_on is not null),
    'signed', (select count(*) from public.crm_documents d where d.client_id = c.id and d.status in ('paid', 'signed', 'accepted')),
    'voided', (select count(*) from public.crm_voided v where v.client_id = c.id),
    'referrals', (select count(*) from public.crm_referrals r where r.referrer_client_id = c.id)
               + (select count(*) from public.crm_credits k where k.client_id = c.id),
    'unpaid', (select count(*) from public.crm_payments x where x.client_id = c.id and x.paid_on is null),
    'documents', (select count(*) from public.crm_documents d where d.client_id = c.id and d.status not in ('paid', 'signed', 'accepted')),
    'projects', (select count(*) from public.crm_projects q where q.client_id = c.id),
    'leads', (select count(*) from public.crm_leads l where l.client_id = c.id))
  from public.crm_clients c where c.id = p_id
$$;

create or replace function public.crm_client_holds_list(p_ids uuid[])
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (select coalesce(jsonb_agg(h), '[]') from (select public.crm_client_holds(i) as h from unnest(p_ids) i) t where h is not null);
end $$;

-- The portal approval records are read-only to every login, so removing a deleted client's needs this small helper.
create or replace function public.crm_approvals_remove(p_client uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  delete from public.crm_portal_approvals where client_id = p_client;
end $$;

-- Removes a client and everything of theirs. Callers must have decided that this is allowed.
create or replace function public.crm_client_purge(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v_events jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('crm_intake'));
  perform set_config('crm.purge', 'on', true);
  select coalesce(jsonb_agg(e.id), '[]') into v_events from (
    select m.calendar_event_id as id from public.crm_meetings m
    where m.calendar_event_id is not null and (m.client_id = p_id or m.lead_id in (select l.id from public.crm_leads l where l.client_id = p_id))
    union
    select l.external_ref from public.crm_leads l where l.client_id = p_id and l.source_key = 'booking' and l.external_ref is not null) e;

  delete from public.crm_voided where client_id = p_id;
  delete from public.crm_credits where client_id = p_id
     or payment_id in (select x.id from public.crm_payments x where x.client_id = p_id)
     or referral_id in (select r.id from public.crm_referrals r
                        where r.referrer_client_id = p_id or r.referred_lead_id in (select l.id from public.crm_leads l where l.client_id = p_id));
  delete from public.crm_referrals where referrer_client_id = p_id or referred_lead_id in (select l.id from public.crm_leads l where l.client_id = p_id);
  delete from public.crm_payments where client_id = p_id;
  delete from public.crm_documents where client_id = p_id;
  delete from public.crm_care_plans where client_id = p_id;
  perform public.crm_approvals_remove(p_id);
  delete from public.crm_meetings m where m.client_id = p_id or m.lead_id in (select l.id from public.crm_leads l where l.client_id = p_id);
  delete from public.crm_projects where client_id = p_id;
  delete from public.crm_clients where id = p_id;
  perform set_config('crm.purge', 'off', true);

  if jsonb_array_length(v_events) > 0 then
    insert into public.crm_settings (key, value) values ('ignored_calendar_events', v_events)
    on conflict (key) do update set value = public.crm_settings.value || excluded.value;
  end if;
end $$;

-- p_mode 'archive' keeps everything. p_mode 'delete' also removes drafts and unpaid items, and refuses if anything was paid or agreed.
create or replace function public.crm_client_remove_one(p_id uuid, p_mode text)
returns void language plpgsql set search_path = '' as $$
declare
  h jsonb;
begin
  perform 1 from public.crm_clients where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if p_mode = 'archive' then
    update public.crm_clients set archived_at = coalesce(archived_at, now()) where id = p_id;
    return;
  end if;
  h := public.crm_client_holds(p_id);
  if (h ->> 'paid')::int > 0 or (h ->> 'signed')::int > 0 or (h ->> 'voided')::int > 0 or (h ->> 'referrals')::int > 0 then
    perform public.crm_refuse('They have paid, agreed, voided or referral records. Archive them instead.');
  end if;
  perform public.crm_client_purge(p_id);
end $$;

-- ---------------------------------------------------------------------------
-- One door for the screens: one action on many items. A refused item is reported and the others still happen.
-- ---------------------------------------------------------------------------
create or replace function public.crm_remove(p_action text, p_kind text, p_ids uuid[])
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id   uuid;
  v_done integer := 0;
  v_kept jsonb := '[]';
  v_name text;
  v_why  text;
begin
  perform public.crm_require_owner();
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 500 then perform public.crm_refuse('Choose between 1 and 500 items.'); end if;
  foreach v_id in array p_ids loop
    v_name := case p_kind
      when 'client' then (select name from public.crm_clients where id = v_id)
      when 'lead' then (select c.name from public.crm_leads l join public.crm_clients c on c.id = l.client_id where l.id = v_id)
      when 'project' then (select name from public.crm_projects where id = v_id)
      when 'order' then (select name from public.crm_project_phases where id = v_id)
      when 'document' then (select number from public.crm_documents where id = v_id)
      when 'payment' then (select currency || ' ' || amount from public.crm_payments where id = v_id)
      when 'voided' then (select label from public.crm_voided where id = v_id)
      when 'subscriber' then (select email from public.crm_subscribers where id = v_id)
    end;
    begin
      if p_action = 'delete' then
        case p_kind
          when 'payment' then perform public.crm_payment_remove_one(v_id);
          when 'document' then perform public.crm_document_remove_one(v_id);
          when 'order' then perform public.crm_order_remove_one(v_id);
          when 'project' then perform public.crm_project_remove_one(v_id);
          when 'client' then perform public.crm_client_remove_one(v_id, 'delete');
          when 'lead' then if public.crm_lead_delete(v_id) is null then perform public.crm_refuse('Already gone.'); end if;
          when 'meeting' then perform public.crm_meeting_remove_one(v_id);
          when 'subscriber' then if not public.crm_subscriber_hide(v_id) then perform public.crm_refuse('Already gone.'); end if;
          when 'file' then delete from public.crm_files where id = v_id;
          when 'note' then delete from public.crm_internal_notes where id = v_id;
          when 'update' then
            delete from public.crm_activities where id = v_id and (shared or kind in ('call', 'chat', 'email', 'other'));
            if not found then perform public.crm_refuse('This history line is written by the system and is kept.'); end if;
          else perform public.crm_refuse('That cannot be deleted.');
        end case;
      elsif p_action = 'archive' and p_kind = 'client' then perform public.crm_client_remove_one(v_id, 'archive');
      elsif p_action = 'archive' then perform public.crm_archive_one(p_kind, v_id, true);
      elsif p_action = 'unarchive' then perform public.crm_archive_one(p_kind, v_id, false);
      elsif p_action = 'void' then perform public.crm_void_one(p_kind, v_id);
      elsif p_action = 'restore' and p_kind = 'voided' then perform public.crm_restore_one(v_id);
      else perform public.crm_refuse('Unknown action.');
      end if;
      v_done := v_done + 1;
    exception
      when sqlstate 'P0001' then
        get stacked diagnostics v_why = message_text;
        v_kept := v_kept || jsonb_build_object('name', coalesce(v_name, 'Item'), 'why', v_why);
      when foreign_key_violation or restrict_violation or check_violation or unique_violation then
        v_kept := v_kept || jsonb_build_object('name', coalesce(v_name, 'Item'), 'why', 'Other records depend on it. Archive it instead.');
    end;
  end loop;
  return jsonb_build_object('done', v_done, 'kept', v_kept);
end $$;

-- What the Money "Archived" tab shows.
create or replace function public.crm_archived_view()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'documents', (select coalesce(jsonb_agg(public.crm_document_json(d) order by d.archived_at desc), '[]') from public.crm_documents d where d.archived_at is not null),
    'payments', (select coalesce(jsonb_agg(public.crm_payment_json(x) order by x.archived_at desc), '[]') from public.crm_payments x where x.archived_at is not null),
    'voided', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'label', v.label, 'amount', v.amount, 'currency', v.currency,
                 'created_at', v.created_at, 'client_id', v.client_id, 'client_name', c.name) order by v.created_at desc), '[]')
               from public.crm_voided v join public.crm_clients c on c.id = v.client_id));
end $$;

-- ---------------------------------------------------------------------------
-- TEST data: names that START with TEST (capital letters).
-- ---------------------------------------------------------------------------
create or replace function public.crm_test_items()
returns table (kind text, id uuid, name text, detail text)
language sql stable set search_path = '' as $$
  with c as (select k.id, k.name from public.crm_clients k where k.name like 'TEST%'),
  paid as (select x.client_id, x.project_id, x.document_id, x.amount, x.currency from public.crm_payments x where x.paid_on is not null)
  select 'client', c.id, c.name,
    (select count(*) from public.crm_leads l where l.client_id = c.id) || ' leads, '
    || (select count(*) from public.crm_projects q where q.client_id = c.id) || ' projects, '
    || (select count(*) from public.crm_documents d where d.client_id = c.id) || ' documents, '
    || (select count(*) from public.crm_payments x where x.client_id = c.id) || ' payments'
    || coalesce(' (paid: ' || (select string_agg(t.currency || ' ' || t.total, ', ') from
         (select p.currency, sum(p.amount) as total from paid p where p.client_id = c.id group by p.currency) t) || ')', '')
  from c
  union all
  select 'lead', l.id, k.name, 'Contact: ' || t.name
  from public.crm_leads l join public.crm_contacts t on t.id = l.contact_id join public.crm_clients k on k.id = l.client_id
  where t.name like 'TEST%' and k.name not like 'TEST%'
  union all
  select 'project', q.id, q.name, k.name || coalesce(' (paid: ' || (select string_agg(t.currency || ' ' || t.total, ', ') from
      (select p.currency, sum(p.amount) as total from paid p where p.project_id = q.id group by p.currency) t) || ')', '')
  from public.crm_projects q join public.crm_clients k on k.id = q.client_id
  where q.name like 'TEST%' and k.name not like 'TEST%'
  union all
  select 'document', d.id, d.title, k.name || ', ' || d.number || coalesce(' (paid: ' || (select string_agg(t.currency || ' ' || t.total, ', ') from
      (select p.currency, sum(p.amount) as total from paid p where p.document_id = d.id group by p.currency) t) || ')', '')
  from public.crm_documents d join public.crm_clients k on k.id = d.client_id
  where d.title like 'TEST%' and k.name not like 'TEST%'
    and not exists (select 1 from public.crm_projects q where q.id = d.project_id and q.name like 'TEST%')
  union all
  select 'file', f.id, f.label, k.name from public.crm_files f join public.crm_clients k on k.id = f.client_id
  where f.label like 'TEST%' and k.name not like 'TEST%'
  union all
  select 'subscriber', s.id, coalesce(s.name, s.email), s.email from public.crm_subscribers s where s.name like 'TEST%' and s.hidden_at is null
$$;

create or replace function public.crm_test_list()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.kind, t.name), '[]') from public.crm_test_items() t);
end $$;

-- Removes exactly the items shown on screen (p_ids), and only while each still counts as TEST.
create or replace function public.crm_test_delete(p_ids uuid[])
returns jsonb language plpgsql set search_path = '' as $$
declare
  r      record;
  v_done integer := 0;
  v_kept jsonb := '[]';
begin
  perform public.crm_require_owner();
  for r in
    select * from public.crm_test_items() t where t.id = any (p_ids)
    order by array_position(array['document', 'file', 'subscriber', 'lead', 'project', 'client'], t.kind)
  loop
    begin
      if r.kind = 'client' then
        perform public.crm_client_purge(r.id);
      elsif r.kind = 'lead' then
        perform public.crm_lead_delete(r.id);
      elsif r.kind in ('project', 'document') then
        perform set_config('crm.purge', 'on', true);
        delete from public.crm_voided v where (r.kind = 'project' and v.project_id = r.id) or v.ref_id = r.id;
        delete from public.crm_credits k where k.payment_id in (select x.id from public.crm_payments x where x.project_id = r.id or x.document_id = r.id);
        delete from public.crm_payments x where x.project_id = r.id or x.document_id = r.id;
        if r.kind = 'project' then
          delete from public.crm_documents d where d.project_id = r.id;
          perform public.crm_project_delete(r.id);
        else
          delete from public.crm_documents d where d.id = r.id;
        end if;
        perform set_config('crm.purge', 'off', true);
      elsif r.kind = 'file' then
        delete from public.crm_files where id = r.id;
      else
        perform public.crm_subscriber_hide(r.id);
      end if;
      v_done := v_done + 1;
    exception when others then
      v_kept := v_kept || jsonb_build_object('name', r.name, 'why', 'It could not be removed. Other records depend on it.');
    end;
  end loop;
  return jsonb_build_object('done', v_done, 'kept', v_kept);
end $$;

-- ---------------------------------------------------------------------------
-- Email list: hidden entries are left out, and each row now carries its id.
-- ---------------------------------------------------------------------------
do $$
declare
  v_def text;
begin
  v_def := pg_get_functiondef('public.crm_subscriber_list(text,text,integer)'::regprocedure);
  if position('hidden_at' in v_def) = 0 then
    v_def := replace(v_def, 'from public.crm_subscribers),', 'from public.crm_subscribers where hidden_at is null),');
    v_def := replace(v_def, 'select s.email, s.name, s.status,', 'select s.id, s.email, s.name, s.status,');
    v_def := replace(v_def, 'where (p_show = ''all''', 'where s.hidden_at is null and (p_show = ''all''');
    if position('s.hidden_at is null' in v_def) = 0 or position('select s.id,' in v_def) = 0 or position('where hidden_at is null' in v_def) = 0 then
      raise exception 'Stop: the email list function is not the expected version.';
    end if;
    execute v_def;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'crm_refuse', 'crm_payment_remove_one', 'crm_document_remove_one', 'crm_order_remove_one', 'crm_project_remove_one', 'crm_meeting_remove_one',
      'crm_subscriber_hide', 'crm_archive_one', 'crm_void_one', 'crm_restore_one', 'crm_client_holds', 'crm_client_holds_list', 'crm_client_purge',
      'crm_client_remove_one', 'crm_approvals_remove', 'crm_remove', 'crm_archived_view', 'crm_test_items', 'crm_test_list', 'crm_test_delete')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: 20 functions, 0 open to the public key.
select count(*) as new_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'crm_refuse', 'crm_payment_remove_one', 'crm_document_remove_one', 'crm_order_remove_one', 'crm_project_remove_one', 'crm_meeting_remove_one',
  'crm_subscriber_hide', 'crm_archive_one', 'crm_void_one', 'crm_restore_one', 'crm_client_holds', 'crm_client_holds_list', 'crm_client_purge',
  'crm_client_remove_one', 'crm_approvals_remove', 'crm_remove', 'crm_archived_view', 'crm_test_items', 'crm_test_list', 'crm_test_delete');

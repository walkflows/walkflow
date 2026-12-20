-- WALKFLOW CRM: delete money records and care plans while only TEST data exists. Run after 0039, in the Supabase SQL Editor.
-- Running it changes no existing records. It adds:
--   * a setting "Real clients are in the CRM" (starts OFF);
--   * while it is OFF: sent offers/invoices, paid payments and care plans can be deleted for good, one at a time;
--   * "Clear all money and care plan records" in one go (refused while the setting is ON);
--   * while it is ON: every rule from 0039 applies again (paid and sent records can only be archived or voided).
begin;

do $$
begin
  if to_regprocedure('public.crm_remove(text, text, uuid[])') is null then
    raise exception 'Stop: run 0039 first.';
  end if;
end $$;

insert into public.crm_settings (key, value, note) values
  ('real_clients_in', 'false'::jsonb, 'ON once real clients are in the CRM. While OFF, money records and care plans can be deleted for good.')
on conflict (key) do nothing;

-- Safe default: if the setting is ever missing, treat real clients as being in.
create or replace function public.crm_real_clients_in()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select s.value = 'true'::jsonb from public.crm_settings s where s.key = 'real_clients_in'), true)
$$;

create or replace function public.crm_real_clients_set(p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  insert into public.crm_settings (key, value, note) values ('real_clients_in', to_jsonb(p_on), 'ON once real clients are in the CRM.')
  on conflict (key) do update set value = to_jsonb(p_on);
  return p_on;
end $$;

-- Approval records stay frozen, except while a permanent delete is running.
create or replace function public.crm_portal_approval_frozen()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('crm.purge', true) = 'on' then return old; end if;
  raise exception 'An approval record cannot be changed or deleted.' using errcode = 'restrict_violation';
end $$;

-- Approvals for documents that no longer exist (so the portal does not keep showing an old "Accepted").
create or replace function public.crm_approvals_clean()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  perform set_config('crm.purge', 'on', true);
  delete from public.crm_portal_approvals a where not exists (select 1 from public.crm_documents d where d.id = a.document_id);
  perform set_config('crm.purge', 'off', true);
end $$;

create or replace function public.crm_approvals_remove(p_client uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  perform set_config('crm.purge', 'on', true);
  delete from public.crm_portal_approvals where client_id = p_client;
  perform set_config('crm.purge', 'off', true);
end $$;

-- A payment. While real clients are not in, a recorded payment goes too.
create or replace function public.crm_payment_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  x public.crm_payments;
begin
  select * into x from public.crm_payments where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if public.crm_real_clients_in() then
    if x.paid_on is not null then perform public.crm_refuse('It is recorded as paid. Use Archive or Void.'); end if;
    if x.care_plan_id is not null then perform public.crm_refuse('It belongs to a care plan. Change or end the plan instead.'); end if;
    if exists (select 1 from public.crm_credits c where c.payment_id = p_id) then perform public.crm_refuse('Credit was used on it. Remove that credit entry first.'); end if;
  else
    delete from public.crm_credits where payment_id = p_id;
  end if;
  delete from public.crm_payments where id = p_id;
  if x.document_id is not null then perform public.crm_invoice_refresh(x.document_id); end if;
end $$;

-- An offer, contract or invoice. While real clients are not in, a sent one goes too, with its payments.
create or replace function public.crm_document_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  d public.crm_documents;
begin
  select * into d from public.crm_documents where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if public.crm_real_clients_in() then
    if d.status <> 'draft' then perform public.crm_refuse('It is not a draft. Use Archive or Void.'); end if;
    if exists (select 1 from public.crm_payments x where x.document_id = p_id and x.paid_on is not null) then
      perform public.crm_refuse('A paid payment is recorded on it. Void that payment first.');
    end if;
    delete from public.crm_payments where document_id = p_id;
    delete from public.crm_documents where id = p_id;
  else
    perform set_config('crm.purge', 'on', true);
    delete from public.crm_voided v where v.ref_id = p_id;
    delete from public.crm_credits k where k.payment_id in (select x.id from public.crm_payments x where x.document_id = p_id);
    delete from public.crm_payments where document_id = p_id;
    delete from public.crm_documents where id = p_id;
    perform set_config('crm.purge', 'off', true);
    perform public.crm_approvals_clean();
    if d.phase_id is not null then perform public.crm_phase_refresh(d.phase_id); end if;
  end if;
end $$;

-- A care plan. While real clients are not in, a plan with paid or invoiced payments goes too.
create or replace function public.crm_care_plan_remove_one(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  c public.crm_care_plans;
begin
  select * into c from public.crm_care_plans where id = p_id for update;
  if not found then perform public.crm_refuse('Already gone.'); end if;
  if public.crm_real_clients_in() then
    if exists (select 1 from public.crm_payments x where x.care_plan_id = p_id and (x.paid_on is not null or x.document_id is not null)) then
      perform public.crm_refuse('This plan has payments recorded or invoiced. End it instead.');
    end if;
    if exists (select 1 from public.crm_credits k join public.crm_payments x on x.id = k.payment_id where x.care_plan_id = p_id) then
      perform public.crm_refuse('Credit was used on this plan''s payment. Remove that credit entry first.');
    end if;
  else
    delete from public.crm_credits k where k.payment_id in (select x.id from public.crm_payments x where x.care_plan_id = p_id);
  end if;
  delete from public.crm_payments where care_plan_id = p_id;
  delete from public.crm_care_plans where id = p_id;
  perform public.crm_money_note(c.client_id, c.project_id, 'Care plan deleted: ' || c.covers || '.');
end $$;

-- ---------------------------------------------------------------------------
-- One door for the screens (0039's version plus care plans)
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
      when 'care_plan' then (select covers from public.crm_care_plans where id = v_id)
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
          when 'care_plan' then perform public.crm_care_plan_remove_one(v_id);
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

-- ---------------------------------------------------------------------------
-- Clear all money and care plan records, in one go. Refused once real clients are in.
-- ---------------------------------------------------------------------------
create or replace function public.crm_money_care_summary()
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'real_clients_in', public.crm_real_clients_in(),
    'documents', (select count(*) from public.crm_documents),
    'payments', (select count(*) from public.crm_payments),
    'paid_payments', (select count(*) from public.crm_payments where paid_on is not null),
    'care_plans', (select count(*) from public.crm_care_plans),
    'voided', (select count(*) from public.crm_voided),
    'clients', (select count(distinct x.client_id) from (
        select client_id from public.crm_documents union select client_id from public.crm_payments
        union select client_id from public.crm_care_plans) x));
end $$;

create or replace function public.crm_money_care_clear()
returns jsonb language plpgsql set search_path = '' as $$
declare
  v jsonb;
begin
  perform public.crm_require_owner();
  if public.crm_real_clients_in() then
    perform public.crm_refuse('Real clients are in the CRM, so nothing is deleted in bulk. Delete records one at a time, or archive or void them.');
  end if;
  v := public.crm_money_care_summary();
  perform pg_advisory_xact_lock(hashtext('crm_intake'));
  perform set_config('crm.purge', 'on', true);
  delete from public.crm_voided;
  delete from public.crm_credits;
  delete from public.crm_payments;
  delete from public.crm_care_plans;
  delete from public.crm_documents;
  perform set_config('crm.purge', 'off', true);
  perform public.crm_approvals_clean();
  perform public.crm_phase_refresh(ph.id) from public.crm_project_phases ph;
  return v;
end $$;

-- ---------------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'crm_real_clients_in', 'crm_real_clients_set', 'crm_approvals_clean', 'crm_approvals_remove', 'crm_payment_remove_one', 'crm_document_remove_one',
      'crm_care_plan_remove_one', 'crm_remove', 'crm_money_care_summary', 'crm_money_care_clear')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: new_functions 10, open_to_public 0, real_clients_in false.
select count(*) as new_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       public.crm_real_clients_in() as real_clients_in
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'crm_real_clients_in', 'crm_real_clients_set', 'crm_approvals_clean', 'crm_approvals_remove', 'crm_payment_remove_one', 'crm_document_remove_one',
  'crm_care_plan_remove_one', 'crm_remove', 'crm_money_care_summary', 'crm_money_care_clear');

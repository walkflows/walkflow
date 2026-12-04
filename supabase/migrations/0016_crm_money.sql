-- WALKFLOW CRM, step 6: money records (proposals, contracts, invoices, payments, costs, referral credit).
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0015.
-- It adds functions whose names start with "crm_" and adds payment reminders to the Today list. No table or data is
-- changed or deleted. Everything runs in one transaction. Safe to run twice.
--
-- These are RECORDS ONLY. Nothing here takes, holds or moves money, and nothing is sent to a client.

begin;

do $$
begin
  if to_regprocedure('public.crm_client_delete(uuid)') is null or to_regprocedure('public.crm_due_items()') is null then
    raise exception 'Stop: run 0013_crm_reminders.sql to 0015_crm_delete_project_client.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
create or replace function public.crm_money_number_setting(p_key text, p_default integer)
returns integer language sql stable set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::integer from public.crm_settings s where s.key = p_key), p_default)
$$;

create or replace function public.crm_money_note(p_client uuid, p_project uuid, p_text text)
returns void language sql set search_path = '' as $$
  insert into public.crm_activities (client_id, project_id, kind, summary) values (p_client, p_project, 'system', left(p_text, 2000))
$$;

-- Ticks a journey step when the record proves it happened. Never un-ticks, never overrides a chat step.
create or replace function public.crm_money_tick(p_project uuid, p_step text)
returns void language sql set search_path = '' as $$
  update public.crm_project_steps set done_at = now()
  where project_id = p_project and step_key = p_step and done_at is null and meeting_mode is distinct from 'chat'
$$;

-- An invoice is "paid" exactly while the payments recorded against it cover its total.
create or replace function public.crm_invoice_refresh(p_doc uuid)
returns void language plpgsql set search_path = '' as $$
declare
  d      public.crm_documents;
  v_paid numeric;
begin
  select * into d from public.crm_documents where id = p_doc;
  if not found or d.kind <> 'invoice' or d.status not in ('sent', 'paid') then return; end if;
  select coalesce(sum(x.amount), 0) into v_paid from public.crm_payments x where x.document_id = p_doc and x.paid_on is not null;
  if d.status = 'sent' and v_paid >= d.total then
    update public.crm_documents set status = 'paid' where id = p_doc;
    perform public.crm_money_note(d.client_id, d.project_id, 'Invoice ' || d.number || ' is paid in full.');
  elsif d.status = 'paid' and v_paid < d.total then
    update public.crm_documents set status = 'sent' where id = p_doc;
    perform public.crm_money_note(d.client_id, d.project_id, 'Invoice ' || d.number || ' is no longer fully paid.');
  end if;
end $$;

create or replace function public.crm_document_total(p_doc uuid)
returns void language sql set search_path = '' as $$
  update public.crm_documents d
  set total = (select coalesce(sum(round(l.quantity * l.unit_price, 2)), 0) from public.crm_document_lines l where l.document_id = d.id)
  where d.id = p_doc and d.status = 'draft'
$$;

-- ---------------------------------------------------------------------------
-- Proposals, contracts, invoices
-- ---------------------------------------------------------------------------
create or replace function public.crm_document_add(p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_kind    text := p ->> 'kind';
  v_project public.crm_projects;
  v_client  uuid := nullif(p ->> 'client_id', '')::uuid;
  v_prefix  text;
  v_number  text;
  v_id      uuid;
begin
  perform public.crm_require_owner();
  if nullif(p ->> 'project_id', '') is not null then
    select * into v_project from public.crm_projects where id = (p ->> 'project_id')::uuid;
    if not found then return null; end if;
    v_client := v_project.client_id;
  end if;
  perform 1 from public.crm_clients where id = v_client;
  if not found then return null; end if;
  v_prefix := case v_kind when 'proposal' then 'PRO' when 'contract' then 'CON' when 'invoice' then 'INV' end;
  if v_prefix is null then raise exception 'Choose proposal, contract or invoice.'; end if;
  perform pg_advisory_xact_lock(hashtext('crm_document_number'));
  v_prefix := v_prefix || '-' || to_char(public.crm_today(), 'YYYY') || '-';
  select v_prefix || lpad((coalesce(max(substr(x.number, length(v_prefix) + 1)::integer), 0) + 1)::text, 3, '0')
    into v_number from public.crm_documents x where x.number ~ ('^' || v_prefix || '[0-9]+$');
  insert into public.crm_documents (client_id, project_id, kind, number, title, currency, due_on, content)
  values (v_client, v_project.id, v_kind, v_number, p ->> 'title', p ->> 'currency',
          case when v_kind = 'invoice' then public.crm_today() + public.crm_money_number_setting('invoice_due_days', 7) end,
          case when v_kind = 'invoice' then jsonb_build_object('payment_kind', 'extra') else '{}'::jsonb end)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.crm_document_save(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  d public.crm_documents;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_id for update;
  if not found then return false; end if;
  if d.status <> 'draft' then raise exception 'This document has been sent, so it is locked. Make a new version.'; end if;
  if exists (select 1 from public.crm_payments x where x.document_id = p_id and x.currency <> p ->> 'currency') then
    raise exception 'Payments are recorded against this document in another currency.';
  end if;
  update public.crm_documents set
    title = p ->> 'title',
    currency = p ->> 'currency',
    valid_until = case when kind = 'proposal' then nullif(p ->> 'valid_until', '')::date end,
    due_on = case when kind = 'invoice' then nullif(p ->> 'due_on', '')::date end,
    content = jsonb_strip_nulls(jsonb_build_object(
      'intro', nullif(p ->> 'intro', ''),
      'terms', nullif(p ->> 'terms', ''),
      'payment_note', nullif(p ->> 'payment_note', ''),
      'payment_kind', case when kind = 'invoice' then coalesce(nullif(p ->> 'payment_kind', ''), 'extra') end))
  where id = p_id;
  return true;
end $$;

create or replace function public.crm_line_add(p_doc uuid, p_description text, p_quantity numeric, p_unit_price numeric)
returns boolean language plpgsql set search_path = '' as $$
declare
  d public.crm_documents;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_doc for update;
  if not found then return false; end if;
  if d.status <> 'draft' then raise exception 'This document has been sent, so it is locked. Make a new version.'; end if;
  if (select count(*) from public.crm_document_lines l where l.document_id = p_doc) >= 60 then raise exception 'A document can have up to 60 lines.'; end if;
  if d.total + round(p_quantity * p_unit_price, 2) < 0 then raise exception 'The total cannot go below zero.'; end if;
  insert into public.crm_document_lines (document_id, position, description, quantity, unit_price)
  values (p_doc, (select coalesce(max(l.position), 0) + 1 from public.crm_document_lines l where l.document_id = p_doc), p_description, p_quantity, p_unit_price);
  perform public.crm_document_total(p_doc);
  return true;
end $$;

create or replace function public.crm_line_remove(p_doc uuid, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  d public.crm_documents;
  l public.crm_document_lines;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_doc for update;
  if not found then return false; end if;
  if d.status <> 'draft' then raise exception 'This document has been sent, so it is locked. Make a new version.'; end if;
  select * into l from public.crm_document_lines where id = p_id and document_id = p_doc;
  if not found then return false; end if;
  if d.total - round(l.quantity * l.unit_price, 2) < 0 then raise exception 'Remove the discount line first: the total cannot go below zero.'; end if;
  delete from public.crm_document_lines where id = p_id;
  perform public.crm_document_total(p_doc);
  return true;
end $$;

-- Records what happened to a document. It does not send anything to anyone.
create or replace function public.crm_document_status(p_id uuid, p_status text)
returns boolean language plpgsql set search_path = '' as $$
declare
  d        public.crm_documents;
  v_paid   numeric;
  v_linked uuid;
  v_kind   text;
  v_due    date;
  v_label  text;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_id for update;
  if not found then return false; end if;
  v_label := initcap(d.kind) || ' ' || d.number || case when d.version > 1 then ' (version ' || d.version || ')' else '' end;
  if not (
    (d.status = 'draft' and p_status = 'sent')
    or (d.status = 'sent' and d.kind = 'proposal' and p_status in ('accepted', 'declined'))
    or (d.status = 'sent' and d.kind = 'contract' and p_status = 'signed')
    or (d.status in ('sent', 'accepted', 'declined', 'signed') and p_status = 'void')
  ) then
    raise exception 'That change is not possible for this document. Refresh the page.';
  end if;

  if p_status = 'sent' then
    if d.kind = 'invoice' and d.total <= 0 then raise exception 'Add at least one line with a price before marking the invoice as sent.'; end if;
    if not exists (select 1 from public.crm_document_lines l where l.document_id = p_id) and nullif(d.content ->> 'intro', '') is null and nullif(d.content ->> 'terms', '') is null then
      raise exception 'This document is empty. Add lines or text first.';
    end if;
    v_due := case when d.kind = 'invoice' then coalesce(d.due_on, public.crm_today() + public.crm_money_number_setting('invoice_due_days', 7)) end;
    update public.crm_documents set status = 'sent', sent_at = now(), due_on = coalesce(v_due, due_on) where id = p_id;

    -- Earlier versions of this document are replaced. Their payments move to this one.
    update public.crm_payments x set document_id = p_id
    from public.crm_documents o where x.document_id = o.id and o.kind = d.kind and o.number = d.number and o.version < d.version;
    update public.crm_documents set status = 'void' where kind = d.kind and number = d.number and version < d.version and status not in ('draft', 'void');

    if d.kind = 'invoice' then
      v_kind := coalesce(d.content ->> 'payment_kind', 'extra');
      if not exists (select 1 from public.crm_payments x where x.document_id = p_id) and d.project_id is not null then
        -- A payment already planned for this part of the project becomes this invoice's payment (never counted twice).
        select x.id into v_linked from public.crm_payments x
        where x.project_id = d.project_id and x.document_id is null and x.paid_on is null and x.kind = v_kind and x.kind in ('deposit', 'final') and x.currency = d.currency
        order by x.created_at limit 1;
      end if;
      if v_linked is not null then
        update public.crm_payments set document_id = p_id, amount = d.total, due_on = v_due where id = v_linked;
      else
        select coalesce(sum(x.amount), 0) into v_paid from public.crm_payments x where x.document_id = p_id and x.paid_on is not null;
        delete from public.crm_payments where document_id = p_id and paid_on is null;
        if d.total > v_paid then
          insert into public.crm_payments (client_id, project_id, document_id, kind, amount, currency, due_on)
          values (d.client_id, d.project_id, p_id, v_kind, d.total - v_paid, d.currency, v_due);
        end if;
      end if;
      perform public.crm_invoice_refresh(p_id);
    end if;
    if d.kind = 'proposal' then perform public.crm_money_tick(d.project_id, 'proposal_sent'); end if;

  elsif p_status = 'void' then
    if d.kind = 'invoice' then
      if exists (select 1 from public.crm_payments x where x.document_id = p_id and x.paid_on is not null) then
        raise exception 'Money is recorded as paid on this invoice. Mark that payment unpaid first, or make a new version.';
      end if;
      delete from public.crm_payments where document_id = p_id and paid_on is null;
    end if;
    update public.crm_documents set status = 'void' where id = p_id;
  else
    update public.crm_documents set status = p_status,
      accepted_at = case when p_status = 'accepted' then now() else accepted_at end,
      signed_at = case when p_status = 'signed' then now() else signed_at end
    where id = p_id;
    if p_status = 'accepted' then
      perform public.crm_money_tick(d.project_id, 'proposal_sent');
      perform public.crm_money_tick(d.project_id, 'accepted');
    elsif p_status = 'signed' then
      perform public.crm_money_tick(d.project_id, 'contract');
    end if;
  end if;
  perform public.crm_money_note(d.client_id, d.project_id, v_label || ' marked ' || p_status || '.');
  return true;
end $$;

create or replace function public.crm_document_new_version(p_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  d     public.crm_documents;
  v_id  uuid;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_id for update;
  if not found then return null; end if;
  if d.status = 'draft' then return jsonb_build_object('id', d.id); end if;
  select x.id into v_id from public.crm_documents x where x.kind = d.kind and x.number = d.number and x.status = 'draft';
  if v_id is not null then return jsonb_build_object('id', v_id); end if;
  insert into public.crm_documents (client_id, project_id, kind, number, version, title, currency, content, valid_until, due_on)
  values (d.client_id, d.project_id, d.kind, d.number,
          (select max(x.version) + 1 from public.crm_documents x where x.kind = d.kind and x.number = d.number),
          d.title, d.currency, d.content, d.valid_until,
          case when d.kind = 'invoice' then greatest(d.due_on, public.crm_today()) end)
  returning id into v_id;
  insert into public.crm_document_lines (document_id, position, description, quantity, unit_price)
  select v_id, l.position, l.description, l.quantity, l.unit_price from public.crm_document_lines l where l.document_id = d.id;
  perform public.crm_document_total(v_id);
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.crm_document_delete(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  d public.crm_documents;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_id for update;
  if not found then return false; end if;
  if d.status <> 'draft' then raise exception 'A sent document cannot be deleted. Mark it void instead.'; end if;
  if exists (select 1 from public.crm_payments x where x.document_id = p_id) then raise exception 'Delete the payments recorded against this draft first.'; end if;
  delete from public.crm_documents where id = p_id;
  return true;
end $$;

create or replace function public.crm_document_get(p_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  d public.crm_documents;
begin
  perform public.crm_require_owner();
  select * into d from public.crm_documents where id = p_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'document', to_jsonb(d),
    'client', (select jsonb_build_object('id', c.id, 'name', c.name, 'country', c.country) from public.crm_clients c where c.id = d.client_id),
    'contact', (select jsonb_build_object('name', c.name, 'email', c.email) from public.crm_contacts c where c.client_id = d.client_id order by c.is_primary desc, c.created_at limit 1),
    'project', (select jsonb_build_object('id', p.id, 'name', p.name) from public.crm_projects p where p.id = d.project_id),
    'lines', (select coalesce(jsonb_agg(to_jsonb(l) order by l.position), '[]') from public.crm_document_lines l where l.document_id = d.id),
    'payments', (select coalesce(jsonb_agg(to_jsonb(x) order by x.due_on nulls last, x.created_at), '[]') from public.crm_payments x where x.document_id = d.id),
    'versions', (select jsonb_agg(jsonb_build_object('id', v.id, 'version', v.version, 'status', v.status) order by v.version) from public.crm_documents v where v.kind = d.kind and v.number = d.number));
end $$;

-- ---------------------------------------------------------------------------
-- Payments (money due and money you received elsewhere)
-- ---------------------------------------------------------------------------
create or replace function public.crm_payment_after(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  x public.crm_payments;
begin
  select * into x from public.crm_payments where id = p_id;
  if x.paid_on is not null and x.kind = 'deposit' then perform public.crm_money_tick(x.project_id, 'deposit'); end if;
  if x.paid_on is not null and x.kind = 'final' then perform public.crm_money_tick(x.project_id, 'final_payment'); end if;
  if x.document_id is not null then perform public.crm_invoice_refresh(x.document_id); end if;
end $$;

-- p_id null adds a payment. For a new one give client_id, project_id or document_id.
create or replace function public.crm_payment_save(p_id uuid, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_client  uuid := nullif(p ->> 'client_id', '')::uuid;
  v_project uuid := nullif(p ->> 'project_id', '')::uuid;
  v_doc     public.crm_documents;
  v_id      uuid := p_id;
  x         public.crm_payments;
begin
  perform public.crm_require_owner();
  if p_id is null then
    if nullif(p ->> 'document_id', '') is not null then
      select * into v_doc from public.crm_documents where id = (p ->> 'document_id')::uuid;
      if not found or v_doc.kind <> 'invoice' or v_doc.status = 'void' then return null; end if;
      v_client := v_doc.client_id;
      v_project := v_doc.project_id;
    elsif v_project is not null then
      select q.client_id into v_client from public.crm_projects q where q.id = v_project;
    end if;
    perform 1 from public.crm_clients where id = v_client;
    if not found then return null; end if;
  else
    select * into x from public.crm_payments where id = p_id for update;
    if not found then return null; end if;
    if x.document_id is not null then select * into v_doc from public.crm_documents where id = x.document_id; end if;
  end if;
  if v_doc.id is not null and v_doc.currency <> p ->> 'currency' then raise exception 'Use the invoice currency (%).', v_doc.currency; end if;
  if p_id is null then
    insert into public.crm_payments (client_id, project_id, document_id, kind, amount, currency, due_on)
    values (v_client, v_project, v_doc.id, p ->> 'kind', (p ->> 'amount')::numeric, p ->> 'currency', nullif(p ->> 'due_on', '')::date)
    returning id into v_id;
  else
    update public.crm_payments set kind = p ->> 'kind', amount = (p ->> 'amount')::numeric, currency = p ->> 'currency', due_on = nullif(p ->> 'due_on', '')::date
    where id = p_id;
  end if;
  perform public.crm_payment_after(v_id);
  return jsonb_build_object('id', v_id);
end $$;

-- Records that money arrived (paid_on, method, fee). With no paid_on the payment goes back to "due".
create or replace function public.crm_payment_paid(p_id uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  x      public.crm_payments;
  v_paid date := nullif(p ->> 'paid_on', '')::date;
begin
  perform public.crm_require_owner();
  select * into x from public.crm_payments where id = p_id for update;
  if not found then return false; end if;
  if v_paid > public.crm_today() then raise exception 'The paid date is in the future.'; end if;
  if v_paid is not null and nullif(p ->> 'method', '') is null then raise exception 'Choose how you were paid.'; end if;
  if v_paid is not null and coalesce(nullif(p ->> 'fee_amount', '')::numeric, 0) > x.amount then raise exception 'The fee is larger than the payment.'; end if;
  update public.crm_payments set
    paid_on = v_paid,
    method = case when v_paid is not null then p ->> 'method' end,
    fee_amount = case when v_paid is not null then nullif(p ->> 'fee_amount', '')::numeric end
  where id = p_id;
  if v_paid is not null and x.paid_on is null then
    perform public.crm_money_note(x.client_id, x.project_id, 'Payment recorded: ' || x.currency || ' ' || x.amount || ' (' || x.kind || ').');
  elsif v_paid is null and x.paid_on is not null then
    perform public.crm_money_note(x.client_id, x.project_id, 'Payment marked unpaid again: ' || x.currency || ' ' || x.amount || '.');
  end if;
  perform public.crm_payment_after(p_id);
  return true;
end $$;

create or replace function public.crm_payment_delete(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  x public.crm_payments;
begin
  perform public.crm_require_owner();
  select * into x from public.crm_payments where id = p_id for update;
  if not found then return false; end if;
  if exists (select 1 from public.crm_credits c where c.payment_id = p_id) then raise exception 'Credit was used on this payment. Remove that credit entry first.'; end if;
  delete from public.crm_payments where id = p_id;
  if x.document_id is not null then perform public.crm_invoice_refresh(x.document_id); end if;
  return true;
end $$;

-- Deposit (from the deposit_percent setting, 50) and the rest, worked out from the project price. Adds only what is missing.
create or replace function public.crm_payment_plan(p_project uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  q         public.crm_projects;
  v_deposit numeric;
  v_has_dep numeric;
  v_has_fin boolean;
  v_added   boolean := false;
begin
  perform public.crm_require_owner();
  select * into q from public.crm_projects where id = p_project for update;
  if not found then return false; end if;
  if q.price_amount is null or q.price_amount <= 0 or q.currency is null then raise exception 'Set the project price and currency first.'; end if;
  select sum(x.amount) into v_has_dep from public.crm_payments x where x.project_id = p_project and x.kind = 'deposit';
  v_has_fin := exists (select 1 from public.crm_payments x where x.project_id = p_project and x.kind = 'final');
  v_deposit := round(q.price_amount * public.crm_money_number_setting('deposit_percent', 50) / 100.0, 2);
  if v_has_dep is null and v_deposit > 0 then
    insert into public.crm_payments (client_id, project_id, kind, amount, currency, due_on)
    values (q.client_id, q.id, 'deposit', v_deposit, q.currency, public.crm_today() + public.crm_money_number_setting('invoice_due_days', 7));
    v_has_dep := v_deposit;
    v_added := true;
  end if;
  if not v_has_fin and q.price_amount - coalesce(v_has_dep, 0) > 0 then
    insert into public.crm_payments (client_id, project_id, kind, amount, currency, due_on)
    values (q.client_id, q.id, 'final', q.price_amount - coalesce(v_has_dep, 0), q.currency, q.due_on);
    v_added := true;
  end if;
  if not v_added then raise exception 'The deposit and final payment are already listed.'; end if;
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Your costs, and referral credit (a note of discount a client has earned or used; not money)
-- ---------------------------------------------------------------------------
create or replace function public.crm_cost_add(p_project uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  perform 1 from public.crm_projects where id = p_project;
  if not found then return false; end if;
  insert into public.crm_project_costs (project_id, description, amount, currency, spent_on)
  values (p_project, p ->> 'description', (p ->> 'amount')::numeric, p ->> 'currency', nullif(p ->> 'spent_on', '')::date);
  return true;
end $$;

create or replace function public.crm_cost_remove(p_project uuid, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  delete from public.crm_project_costs where id = p_id and project_id = p_project;
  return found;
end $$;

create or replace function public.crm_credit_balance(p_client uuid, p_currency text)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(case when c.entry = 'earned' then c.amount else -c.amount end), 0)
  from public.crm_credits c where c.client_id = p_client and c.currency = p_currency
$$;

create or replace function public.crm_credit_add(p_client uuid, p jsonb)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  perform 1 from public.crm_clients where id = p_client for update;
  if not found then return false; end if;
  if p ->> 'entry' = 'used' and (p ->> 'amount')::numeric > public.crm_credit_balance(p_client, p ->> 'currency') then
    raise exception 'The client does not have that much credit in this currency.';
  end if;
  insert into public.crm_credits (client_id, entry, amount, currency) values (p_client, p ->> 'entry', (p ->> 'amount')::numeric, p ->> 'currency');
  return true;
end $$;

create or replace function public.crm_credit_remove(p_client uuid, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  c public.crm_credits;
begin
  perform public.crm_require_owner();
  perform 1 from public.crm_clients where id = p_client for update;
  select * into c from public.crm_credits where id = p_id and client_id = p_client;
  if not found then return false; end if;
  if c.entry = 'earned' and public.crm_credit_balance(p_client, c.currency) < c.amount then
    raise exception 'Some of this credit has been used. Remove the "used" entry first.';
  end if;
  delete from public.crm_credits where id = p_id;
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Money screens
-- ---------------------------------------------------------------------------
create or replace function public.crm_payment_json(x public.crm_payments)
returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(x) || jsonb_build_object(
    'client_name', (select c.name from public.crm_clients c where c.id = x.client_id),
    'project_name', (select q.name from public.crm_projects q where q.id = x.project_id),
    'document_number', (select d.number from public.crm_documents d where d.id = x.document_id))
$$;

create or replace function public.crm_document_json(d public.crm_documents)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'kind', d.kind, 'number', d.number, 'version', d.version, 'status', d.status, 'title', d.title,
    'currency', d.currency, 'total', d.total, 'client_id', d.client_id, 'due_on', d.due_on, 'created_at', d.created_at,
    'client_name', (select c.name from public.crm_clients c where c.id = d.client_id))
$$;

create or replace function public.crm_money_view()
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_today date := public.crm_today();
begin
  perform public.crm_require_owner();
  return jsonb_build_object(
    'today', v_today,
    'totals', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.currency), '[]') from (
        select x.currency,
          coalesce(sum(x.amount) filter (where x.paid_on is null), 0) as due,
          coalesce(sum(x.amount) filter (where x.paid_on is null and x.due_on < v_today), 0) as overdue,
          coalesce(sum(x.amount) filter (where x.paid_on >= date_trunc('month', v_today)::date), 0) as paid_month,
          coalesce(sum(x.amount) filter (where x.paid_on >= date_trunc('year', v_today)::date), 0) as paid_year,
          coalesce(sum(x.fee_amount) filter (where x.paid_on >= date_trunc('year', v_today)::date), 0) as fees_year
        from public.crm_payments x group by x.currency) t),
    'due', (select coalesce(jsonb_agg(public.crm_payment_json(x) order by x.due_on nulls last, x.created_at), '[]') from public.crm_payments x where x.paid_on is null),
    'paid', (select coalesce(jsonb_agg(public.crm_payment_json(x) order by x.paid_on desc, x.created_at desc), '[]')
             from public.crm_payments x where x.id in (select y.id from public.crm_payments y where y.paid_on is not null order by y.paid_on desc, y.created_at desc limit 100)),
    'documents', (select coalesce(jsonb_agg(public.crm_document_json(d) order by d.created_at desc), '[]')
                  from public.crm_documents d where d.id in (select y.id from public.crm_documents y order by y.created_at desc limit 200)));
end $$;

create or replace function public.crm_money_project(p_project uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  q public.crm_projects;
begin
  perform public.crm_require_owner();
  select * into q from public.crm_projects where id = p_project;
  if not found then return null; end if;
  return jsonb_build_object(
    'today', public.crm_today(),
    'project', jsonb_build_object('id', q.id, 'name', q.name, 'client_id', q.client_id, 'price_amount', q.price_amount, 'currency', q.currency,
      'client_name', (select c.name from public.crm_clients c where c.id = q.client_id)),
    'payments', (select coalesce(jsonb_agg(public.crm_payment_json(x) order by x.due_on nulls last, x.created_at), '[]') from public.crm_payments x where x.project_id = q.id),
    'documents', (select coalesce(jsonb_agg(public.crm_document_json(d) order by d.created_at desc), '[]') from public.crm_documents d where d.project_id = q.id),
    'costs', (select coalesce(jsonb_agg(to_jsonb(k) order by k.spent_on nulls last, k.created_at), '[]') from public.crm_project_costs k where k.project_id = q.id),
    'summary', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.currency), '[]') from (
        select m.currency, sum(m.due) as due, sum(m.received) as received, sum(m.fees) as fees, sum(m.costs) as costs,
               sum(m.received) - sum(m.fees) - sum(m.costs) as left_over
        from (
          select x.currency, case when x.paid_on is null then x.amount else 0 end as due, case when x.paid_on is null then 0 else x.amount end as received,
                 coalesce(x.fee_amount, 0) as fees, 0::numeric as costs
          from public.crm_payments x where x.project_id = q.id
          union all
          select k.currency, 0, 0, 0, k.amount from public.crm_project_costs k where k.project_id = q.id
        ) m group by m.currency) t));
end $$;

create or replace function public.crm_money_client(p_client uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  c public.crm_clients;
begin
  perform public.crm_require_owner();
  select * into c from public.crm_clients where id = p_client;
  if not found then return null; end if;
  return jsonb_build_object(
    'today', public.crm_today(),
    'client', jsonb_build_object('id', c.id, 'name', c.name, 'currency', c.currency),
    'payments', (select coalesce(jsonb_agg(public.crm_payment_json(x) order by x.due_on nulls last, x.created_at), '[]') from public.crm_payments x where x.client_id = c.id),
    'documents', (select coalesce(jsonb_agg(public.crm_document_json(d) order by d.created_at desc), '[]') from public.crm_documents d where d.client_id = c.id),
    'credits', (select coalesce(jsonb_agg(to_jsonb(k) order by k.created_at desc), '[]') from public.crm_credits k where k.client_id = c.id),
    'balances', (select coalesce(jsonb_agg(jsonb_build_object('currency', b.currency, 'amount', public.crm_credit_balance(c.id, b.currency)) order by b.currency), '[]')
                 from (select distinct k.currency from public.crm_credits k where k.client_id = c.id) b));
end $$;

-- ---------------------------------------------------------------------------
-- Today list: the 0013 list plus payments. A reminder starts payment_reminder_days_before the due date; once overdue
-- it returns every overdue_repeat_days, even after "Done". Amounts appear on the Today screen only: the Telegram
-- summary uses the title, which names the client and no amount.
-- ---------------------------------------------------------------------------
do $$
begin
  -- Keep the 0013 list under a new name, once, then build the full list on top of it.
  if to_regprocedure('public.crm_due_items_work()') is null then
    alter function public.crm_due_items() rename to crm_due_items_work;
  end if;
end $$;

create or replace function public.crm_due_items()
returns table (key text, kind text, title text, detail text, due_on date, client_id uuid, lead_id uuid, project_id uuid)
language sql stable set search_path = '' as $$
  with money_due as (
  select 'payment:' || x.id || ':' || x.due_on || ':'
           || case when x.due_on < d.today then (d.today - x.due_on - 1) / greatest(public.crm_money_number_setting('overdue_repeat_days', 3), 1) + 1 else 0 end
           as key,
         'payment' as kind, left('Payment due: ' || c.name, 300) as title, x.currency || ' ' || x.amount || ' (' || x.kind || ')' as detail,
         x.due_on as due_on, x.client_id as client_id, null::uuid as lead_id, x.project_id as project_id
  from public.crm_payments x join public.crm_clients c on c.id = x.client_id, (select public.crm_today() as today) d
  where x.paid_on is null and x.due_on <= d.today + public.crm_money_number_setting('payment_reminder_days_before', 3)
  )
  select w.key, w.kind, w.title, w.detail, w.due_on, w.client_id, w.lead_id, w.project_id from public.crm_due_items_work() w
  union all
  select m.key, m.kind, m.title, m.detail, m.due_on, m.client_id, m.lead_id, m.project_id from money_due m
  where not exists (
    select 1 from public.crm_reminders r
    where r.dedupe_key = m.key and (r.status in ('done', 'cancelled') or r.snoozed_until > now()))
$$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'crm_money_number_setting', 'crm_money_note', 'crm_money_tick', 'crm_invoice_refresh', 'crm_document_total',
      'crm_document_add', 'crm_document_save', 'crm_line_add', 'crm_line_remove', 'crm_document_status', 'crm_document_new_version',
      'crm_document_delete', 'crm_document_get', 'crm_payment_after', 'crm_payment_save', 'crm_payment_paid', 'crm_payment_delete',
      'crm_payment_plan', 'crm_cost_add', 'crm_cost_remove', 'crm_credit_balance', 'crm_credit_add', 'crm_credit_remove',
      'crm_payment_json', 'crm_document_json', 'crm_money_view', 'crm_money_project', 'crm_money_client', 'crm_due_items', 'crm_due_items_work')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Shown in the SQL editor after a successful run. Expected: 30 functions, 0 open to the public key.
select count(*) as crm_money_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in (
  'crm_money_number_setting', 'crm_money_note', 'crm_money_tick', 'crm_invoice_refresh', 'crm_document_total',
  'crm_document_add', 'crm_document_save', 'crm_line_add', 'crm_line_remove', 'crm_document_status', 'crm_document_new_version',
  'crm_document_delete', 'crm_document_get', 'crm_payment_after', 'crm_payment_save', 'crm_payment_paid', 'crm_payment_delete',
  'crm_payment_plan', 'crm_cost_add', 'crm_cost_remove', 'crm_credit_balance', 'crm_credit_add', 'crm_credit_remove',
  'crm_payment_json', 'crm_document_json', 'crm_money_view', 'crm_money_project', 'crm_money_client', 'crm_due_items', 'crm_due_items_work');

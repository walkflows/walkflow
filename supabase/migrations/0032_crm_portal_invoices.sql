-- WALKFLOW client portal, step P5: invoices, files and calls.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0031.
-- Changes only functions (no table, no data). Everything runs in one transaction. Safe to run twice.
--
-- What it adds:
--   * portal_invoice(id): one invoice with its lines, what has been paid and what is left - only for the signed-in client's own,
--     SHARED, sent or paid invoice. It never shows how the money was paid (method) or any fee. Opening it records an
--     "invoice opened" event (at most one per hour), so the client page can show "opened an invoice".
--   * the client page "Client portal" card also learns when each person last opened an invoice (owner only).
-- Files and calls need nothing new: portal_files() and portal_meetings() already exist (0029).
-- Nothing is ever emailed by this file.

begin;

do $$
begin
  if to_regprocedure('public.portal_approve_phase(uuid, uuid, text)') is null or to_regprocedure('public.crm_due_portal_base()') is null then
    raise exception 'Stop: run 0029, 0030 and 0031 first.';
  end if;
end $$;

-- What a client may see of one invoice (internal: the client's id is passed in, never taken from the caller).
create or replace function public.crm_portal_invoice_work(p_client uuid, p_doc uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d record;
  v_paid numeric;
begin
  select x.id, x.project_id, x.number, x.title, x.status, x.total, x.currency, x.due_on, x.sent_at, x.content into d
  from public.crm_documents x
  where x.id = p_doc and x.client_id = p_client and x.shared and x.kind = 'invoice' and x.status in ('sent', 'paid');
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  select coalesce(sum(y.amount), 0) into v_paid from public.crm_payments y where y.document_id = d.id and y.paid_on is not null;
  return jsonb_build_object(
    'id', d.id, 'number', d.number, 'title', d.title, 'status', d.status, 'total', d.total, 'currency', d.currency,
    'due_on', d.due_on, 'sent_at', d.sent_at,
    'paid_amount', v_paid, 'balance', greatest(d.total - v_paid, 0),
    'paid_on', (select max(y.paid_on) from public.crm_payments y where y.document_id = d.id and y.paid_on is not null),
    'intro', left(nullif(d.content ->> 'intro', ''), 4000), 'terms', left(nullif(d.content ->> 'terms', ''), 4000),
    'project_name', (select p.name from public.crm_projects p where p.id = d.project_id and p.shared and p.archived_at is null),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity, 'unit_price', l.unit_price)
                                        order by l.position), '[]')
              from public.crm_document_lines l where l.document_id = d.id));
end $$;

-- The client opens one of their invoices. Not "stable": it records that it was opened (one event per hour at most).
create or replace function public.portal_invoice(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.crm_portal_access := public.crm_portal_who();
  r jsonb := public.crm_portal_invoice_work(v.client_id, p_id);
begin
  if not exists (select 1 from public.crm_portal_events e
                 where e.access_id = v.id and e.kind = 'invoice_open' and e.created_at > now() - interval '1 hour') then
    insert into public.crm_portal_events (access_id, kind) values (v.id, 'invoice_open');
  end if;
  return r;
end $$;

-- Owner only: who has portal access, now also when each person last opened an invoice.
create or replace function public.crm_portal_access_list(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.crm_require_owner();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'contact_id', a.contact_id, 'email', a.email, 'name', a.name,
      'active', a.active, 'invited_at', a.invited_at, 'last_seen_at', a.last_seen_at,
      'last_invoice_open_at', (select max(e.created_at) from public.crm_portal_events e where e.access_id = a.id and e.kind = 'invoice_open'),
      'approvals', (select count(*) from public.crm_portal_approvals x where x.access_id = a.id)) order by a.invited_at), '[]')
    from public.crm_portal_access a where a.client_id = p_client);
end $$;

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_portal_invoice_work', 'portal_invoice', 'crm_portal_access_list')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'portal\_invoice%' or f::text like 'crm\_portal\_access\_list%' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: 3 functions, open_to_public 0, client_callable 2
-- (portal_invoice, and the owner-only crm_portal_access_list which refuses anyone who is not the owner).
select count(*) as p5_functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')) as client_callable
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_portal_invoice_work', 'portal_invoice', 'crm_portal_access_list');

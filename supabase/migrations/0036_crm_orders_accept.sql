-- WALKFLOW orders, steps 2 to 4: Accept = agreement, the portal shows orders and milestones, and sharing is automatic.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0035.
-- Changes only functions (no table, no data). One transaction. Safe to run twice.
--
--   portal_approve_phase       the client's Accept now records "I agree to the terms", and makes the invoice(s) due on acceptance by itself
--   crm_portal_project_work    the portal also gets each order's payment plan (milestones and where each one stands)
--   crm_offer_send             sending an offer now also shares the project's progress list
--   crm_file_add, crm_project_file_add   a new file link can be shared with the client in the same step
--   crm_require_owner          unchanged for everyone, except: code that runs as the database owner inside one of the functions above
--                              may switch on "walkflow.auto_order" for the length of one transaction, so the accepted order's invoice can be made
--                              (a signed-in client or stranger is never the database owner, so this opens nothing to them)

begin;

do $$
begin
  if to_regprocedure('public.crm_order_invoice(uuid)') is null then
    raise exception 'Stop: run 0035 first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The owner check, with one narrow exception for the accepted order's automatic invoice.
-- ---------------------------------------------------------------------------
create or replace function public.crm_require_owner()
returns void language plpgsql set search_path = '' as $$
begin
  if not coalesce(public.crm_is_owner(), false)
     and not (current_user not in ('authenticated', 'anon', 'authenticator', 'service_role')
              and coalesce(current_setting('walkflow.auto_order', true), '') = 'on') then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The client accepts one order. Same checks as 0031, plus the agreement tick, plus the automatic invoice.
-- ---------------------------------------------------------------------------
drop function if exists public.portal_approve_phase(uuid, uuid, text);

create or replace function public.portal_approve_phase(p_phase uuid, p_document uuid, p_name text, p_agreed boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.crm_portal_access := public.crm_portal_who();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  ph record;
  d record;
  mrow record;
  v_id uuid;
  v_client text;
  v_project text;
  v_status text;
  v_invoices integer := 0;
  v_plan jsonb;
begin
  if p_agreed is distinct from true then
    raise exception 'Please tick the box to agree to the terms.' using errcode = 'invalid_parameter_value';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 300 or v_name ~ '[[:cntrl:]]' then
    raise exception 'Please type your full name to accept.' using errcode = 'invalid_parameter_value';
  end if;
  select x.id, x.project_id, x.number, x.name, x.scope, x.status, x.price_amount, x.currency, x.deposit_percent into ph
  from public.crm_project_phases x
  join public.crm_projects p on p.id = x.project_id and p.client_id = v.client_id and p.shared and p.archived_at is null
  where x.id = p_phase and x.shared;
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  select y.id, y.number, y.version, y.title, y.total, y.currency, y.status, y.valid_until, y.content into d
  from public.crm_documents y
  where y.id = p_document and y.client_id = v.client_id and y.phase_id = ph.id and y.shared and y.kind = 'proposal'
  for update of y;
  if not found then
    raise exception 'Not found.' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.crm_portal_approvals a where a.phase_id = ph.id and a.document_id = d.id) then
    return jsonb_build_object('approved', true, 'already', true, 'phase_status', ph.status, 'invoiced', 0);
  end if;
  if ph.status <> 'proposal' or d.status <> 'sent' then
    raise exception 'This order is not waiting for your acceptance.' using errcode = 'invalid_parameter_value';
  end if;
  if d.valid_until is not null and d.valid_until < public.crm_today() then
    raise exception 'This offer has expired. Please contact Joshua for an updated one.' using errcode = 'invalid_parameter_value';
  end if;

  -- the payment plan the client agreed to, frozen with the approval
  select coalesce(jsonb_agg(jsonb_build_object('name', m.milestone_name, 'amount', m.amount, 'currency', m.currency, 'due', m.milestone_due, 'due_on', m.due_on)
                            order by m.milestone_pos nulls last, m.created_at), '[]') into v_plan
  from public.crm_payments m where m.phase_id = ph.id and m.kind <> 'care' and m.milestone_name is not null;

  insert into public.crm_portal_approvals (client_id, access_id, project_id, phase_id, document_id, approved_by, snapshot)
  values (v.client_id, v.id, ph.project_id, ph.id, d.id, v_name,
    jsonb_build_object('phase_number', ph.number, 'phase_name', ph.name, 'scope', ph.scope, 'price_amount', ph.price_amount,
      'currency', ph.currency, 'deposit_percent', ph.deposit_percent, 'document_number', d.number, 'document_version', d.version,
      'document_title', d.title, 'document_total', d.total, 'document_currency', d.currency,
      'agreed_to_terms', true, 'terms', d.content ->> 'terms', 'payment_plan', v_plan,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity,
                  'unit_price', l.unit_price) order by l.position), '[]')
                from public.crm_document_lines l where l.document_id = d.id)))
  on conflict (phase_id, document_id) do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('approved', true, 'already', true, 'phase_status', ph.status, 'invoiced', 0);
  end if;
  insert into public.crm_portal_events (access_id, kind) values (v.id, 'approval');

  update public.crm_documents set status = 'accepted', accepted_at = now() where id = d.id and status = 'sent';
  perform public.crm_money_tick(ph.project_id, 'proposal_sent');
  perform public.crm_money_tick(ph.project_id, 'accepted');

  -- The invoice(s) due on acceptance are made, sent and shared now. If anything about that fails, the acceptance still stands
  -- and Joshua simply uses the invoice button on the order.
  begin
    perform set_config('walkflow.auto_order', 'on', true);
    for mrow in
      select m.id from public.crm_payments m
      where m.phase_id = ph.id and m.kind <> 'care' and m.milestone_due = 'acceptance' and m.document_id is null and m.paid_on is null
      order by m.milestone_pos nulls last, m.created_at
    loop
      perform public.crm_order_invoice(mrow.id);
      v_invoices := v_invoices + 1;
    end loop;
  exception when others then
    v_invoices := 0;
  end;
  perform set_config('walkflow.auto_order', '', true);

  select c.name into v_client from public.crm_clients c where c.id = v.client_id;
  select p.name into v_project from public.crm_projects p where p.id = ph.project_id;
  perform public.crm_money_note(v.client_id, ph.project_id,
    'Order ' || ph.number || ' (' || ph.name || ') accepted online in the client portal by ' || v_name || ', who agreed to the terms.'
    || case when v_invoices > 0 then ' ' || v_invoices || ' invoice(s) sent automatically.' else '' end);
  insert into public.crm_reminders (kind, title, due_at, client_id, project_id, dedupe_key)
  values ('alert_approval',
          left('Accepted online: ' || coalesce(v_client, 'a client') || E'\nOrder ' || ph.number || ': ' || ph.name
               || E'\nProject: ' || coalesce(v_project, '') || E'\nAccepted by: ' || v_name
               || case when v_invoices > 0 then E'\nInvoice sent automatically.'
                       when ph.deposit_percent > 0 then E'\nNext: share the deposit invoice.' else '' end, 300),
          now(), v.client_id, ph.project_id, 'alert_approval:' || v_id)
  on conflict (dedupe_key) do nothing;

  select x2.status into v_status from public.crm_project_phases x2 where x2.id = ph.id;
  return jsonb_build_object('approved', true, 'already', false, 'phase_status', v_status, 'invoiced', v_invoices);
end $$;

-- ---------------------------------------------------------------------------
-- What the portal returns for one project: the same as 0029, plus each order's payment plan.
-- ---------------------------------------------------------------------------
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
                         'terms', d.content ->> 'terms',
                         'lines', (select coalesce(jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity,
                                     'unit_price', l.unit_price) order by l.position), '[]')
                                   from public.crm_document_lines l where l.document_id = d.id))
                       from public.crm_documents d
                       where d.phase_id = ph.id and d.client_id = p_client and d.shared and d.kind = 'proposal' and d.status in ('sent', 'accepted')
                       order by d.version desc limit 1),
          -- the payment plan: only the payments the owner set up as milestones; the invoice link only when that invoice is shared
          'milestones', (select coalesce(jsonb_agg(jsonb_build_object('name', m.milestone_name, 'amount', m.amount, 'currency', m.currency,
                           'due', m.milestone_due, 'due_on', m.due_on,
                           'state', case when m.paid_on is not null then 'paid'
                                         when inv.id is not null and inv.shared and inv.status in ('sent', 'paid') then 'invoiced'
                                         else 'planned' end,
                           'invoice_id', case when inv.shared and inv.status in ('sent', 'paid') then inv.id end,
                           'work', case when m.work_done_at is not null then 'done'
                                        when m.paid_on is not null then 'started' else 'waiting' end)
                         order by m.milestone_pos nulls last, m.created_at), '[]')
                         from public.crm_payments m
                         left join public.crm_documents inv on inv.id = m.document_id
                         where m.phase_id = ph.id and m.kind <> 'care' and m.milestone_name is not null)
        ) order by ph.number), '[]')
      from public.crm_project_phases ph where ph.project_id = p_project and ph.shared),
    'steps', (
      select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'due_on', s.due_on, 'done', s.done_at is not null)
                               order by s.position), '[]')
      from public.crm_project_steps s where s.project_id = p_project and s.shared));
end $$;

-- ---------------------------------------------------------------------------
-- Sending an offer also shares the project's progress list (the steps); notes, costs and fees are never shared.
-- ---------------------------------------------------------------------------
create or replace function public.crm_offer_send(p_phase uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph  public.crm_project_phases;
  v_d public.crm_documents;
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase for update;
  if not found then return null; end if;
  if exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status in ('sent', 'accepted')) then
    raise exception 'This offer was already sent.' using errcode = 'P0001';
  end if;
  select * into v_d from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status = 'draft' order by d.created_at desc limit 1;
  if not found then raise exception 'Prepare the offer first (steps 1 and 2).' using errcode = 'P0001'; end if;
  perform public.crm_document_status(v_d.id, 'sent');
  perform public.crm_portal_share('project', ph.project_id, true);
  perform public.crm_portal_share('phase', p_phase, true);
  perform public.crm_portal_share('document', v_d.id, true);
  update public.crm_project_steps set shared = true where project_id = ph.project_id and shared = false;
  return jsonb_build_object('id', v_d.id, 'number', v_d.number) || public.crm_offer_people(p_phase);
end $$;

-- ---------------------------------------------------------------------------
-- A file link can be shared with the client as it is added (default: private, as before, for any older caller).
-- ---------------------------------------------------------------------------
drop function if exists public.crm_file_add(uuid, text, text);

create or replace function public.crm_file_add(p_client uuid, p_label text, p_url text, p_shared boolean default false)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform public.crm_require_owner();
  insert into public.crm_files (client_id, label, url, shared) values (p_client, btrim(p_label), btrim(p_url), coalesce(p_shared, false));
  return true;
end $$;

drop function if exists public.crm_project_file_add(uuid, text, text);

create or replace function public.crm_project_file_add(p_project uuid, p_label text, p_url text, p_shared boolean default false)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_client uuid;
begin
  perform public.crm_require_owner();
  select client_id into v_client from public.crm_projects where id = p_project;
  if not found then return false; end if;
  insert into public.crm_files (client_id, project_id, label, url, shared) values (v_client, p_project, btrim(p_label), btrim(p_url), coalesce(p_shared, false));
  return true;
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('portal_approve_phase', 'crm_offer_send', 'crm_file_add', 'crm_project_file_add', 'crm_portal_project_work')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    -- same access as before: signed-in users only; the portal reader (called by other functions) for nobody
    if f.proname <> 'crm_portal_project_work' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: functions 5, open_to_public 0, client_callable 4 (everything but crm_portal_project_work).
select count(*) as functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')) as client_callable
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('portal_approve_phase', 'crm_offer_send', 'crm_file_add', 'crm_project_file_add', 'crm_portal_project_work');

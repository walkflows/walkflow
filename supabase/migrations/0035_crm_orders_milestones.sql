-- WALKFLOW CRM: orders and milestones (step 1 of the Orders redesign).
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0034.
-- One transaction: if any part fails, nothing changes. Safe to run twice. Nothing is moved, renamed or deleted.
--
-- An "order" is the existing project phase (same record, new label). A "milestone" is a payment of that phase.
-- This adds four OPTIONAL columns to payments (empty on every existing row, so existing payments look exactly as before):
--   milestone_name, milestone_due ('acceptance' | 'halfway' | 'delivery' | 'date'), milestone_pos, work_done_at
-- and three OWNER-ONLY functions:
--   crm_order_plan(phase, details)      save what is included, the price and the payment plan; make the draft offer
--   crm_order_invoice(payment)          make the invoice for one milestone, fill it in, send it and share it
--   crm_order_work(payment, on)         tick or untick "work done" for one milestone (needs the payment first)
-- Sending the offer itself still uses crm_offer_send from 0034. Nothing here emails anyone: the website does that afterwards.

begin;

do $$
begin
  if to_regprocedure('public.crm_offer_send(uuid)') is null then
    raise exception 'Stop: run 0034 first.';
  end if;
end $$;

alter table public.crm_payments
  add column if not exists milestone_name text check (milestone_name is null or char_length(btrim(milestone_name)) between 1 and 120),
  add column if not exists milestone_due  text check (milestone_due is null or milestone_due in ('acceptance', 'halfway', 'delivery', 'date')),
  add column if not exists milestone_pos  smallint check (milestone_pos is null or milestone_pos between 1 and 20),
  add column if not exists work_done_at   timestamptz;

-- p: scope, price_amount, currency (optional), valid_until (optional), milestones: [{name, amount, due, due_on}]
create or replace function public.crm_order_plan(p_phase uuid, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ph      public.crm_project_phases;
  q       public.crm_projects;
  v_scope text := btrim(coalesce(p ->> 'scope', ''));
  v_price numeric;
  v_cur   text;
  v_valid date;
  v_ms    jsonb := p -> 'milestones';
  v_n     integer;
  v_sum   numeric := 0;
  v_i     integer;
  v_name  text;
  v_amt   numeric;
  v_due   text;
  v_date  date;
  v_kind  text;
  v_dep   numeric := 0;
  v_doc   public.crm_documents;
  v_id    uuid;
  v_terms text := '';
begin
  perform public.crm_require_owner();
  select * into ph from public.crm_project_phases where id = p_phase for update;
  if not found then return null; end if;
  select * into q from public.crm_projects where id = ph.project_id;
  if ph.status in ('delivered', 'cancelled') then raise exception 'This order is closed. Reopen it first.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status in ('sent', 'accepted'))
     or exists (select 1 from public.crm_documents d where d.phase_id = p_phase and d.kind = 'invoice' and d.status <> 'void')
     or exists (select 1 from public.crm_payments x where x.phase_id = p_phase and x.kind <> 'care' and (x.paid_on is not null or x.document_id is not null)) then
    raise exception 'The offer or an invoice was already sent, so the plan is locked. Use Advanced to change it.' using errcode = 'P0001';
  end if;
  if char_length(v_scope) = 0 or char_length(v_scope) > 5000 then raise exception 'Describe what is included (up to 5000 characters).' using errcode = 'P0001'; end if;
  begin v_price := (p ->> 'price_amount')::numeric; exception when others then v_price := null; end;
  if v_price is null or v_price <= 0 or v_price > 100000000 or v_price <> round(v_price, 2) then raise exception 'Enter the total price as a number above zero.' using errcode = 'P0001'; end if;
  v_cur := coalesce(nullif(p ->> 'currency', ''), ph.currency, public.crm_phase_currency(ph.project_id, ph.id), q.currency);
  if v_cur is null or not exists (select 1 from public.crm_currencies c where c.code = v_cur) then raise exception 'Choose a currency for the price.' using errcode = 'P0001'; end if;
  begin v_valid := coalesce(nullif(p ->> 'valid_until', '')::date, public.crm_today() + 30); exception when others then v_valid := null; end;
  if v_valid is null or v_valid < public.crm_today() then raise exception 'The offer must be valid until a date that is not in the past.' using errcode = 'P0001'; end if;
  if v_ms is null or jsonb_typeof(v_ms) <> 'array' then raise exception 'Choose a payment plan.' using errcode = 'P0001'; end if;
  v_n := jsonb_array_length(v_ms);
  if v_n < 1 or v_n > 12 then raise exception 'A plan has between 1 and 12 payments.' using errcode = 'P0001'; end if;

  -- check every milestone before changing anything
  for v_i in 0 .. v_n - 1 loop
    v_name := btrim(coalesce(v_ms -> v_i ->> 'name', ''));
    if char_length(v_name) = 0 or char_length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then raise exception 'Payment %: give it a name (up to 120 characters).', v_i + 1 using errcode = 'P0001'; end if;
    begin v_amt := (v_ms -> v_i ->> 'amount')::numeric; exception when others then v_amt := null; end;
    if v_amt is null or v_amt <= 0 or v_amt <> round(v_amt, 2) then raise exception 'Payment %: enter an amount above zero.', v_i + 1 using errcode = 'P0001'; end if;
    v_due := coalesce(v_ms -> v_i ->> 'due', '');
    if v_due not in ('acceptance', 'halfway', 'delivery', 'date') then raise exception 'Payment %: choose when it is due.', v_i + 1 using errcode = 'P0001'; end if;
    if v_due = 'date' then
      begin v_date := (v_ms -> v_i ->> 'due_on')::date; exception when others then v_date := null; end;
      if v_date is null then raise exception 'Payment %: choose the due date.', v_i + 1 using errcode = 'P0001'; end if;
    end if;
    v_sum := v_sum + v_amt;
  end loop;
  if v_sum <> v_price then raise exception 'The payments add up to % but the total is %. Make them match.', v_sum, v_price using errcode = 'P0001'; end if;

  perform public.crm_phase_check(ph.project_id, ph.id, jsonb_build_object('name', ph.name, 'price_amount', v_price::text, 'currency', v_cur));

  delete from public.crm_payments x where x.phase_id = p_phase and x.kind <> 'care' and x.paid_on is null and x.document_id is null;
  for v_i in 0 .. v_n - 1 loop
    v_name := btrim(v_ms -> v_i ->> 'name');
    v_amt := (v_ms -> v_i ->> 'amount')::numeric;
    v_due := v_ms -> v_i ->> 'due';
    v_date := case when v_due = 'date' then (v_ms -> v_i ->> 'due_on')::date end;
    v_kind := case when v_i = 0 and v_due = 'acceptance' then 'deposit'
                   when v_i = v_n - 1 and (v_n > 1 or v_due <> 'acceptance') then 'final'
                   else 'extra' end;
    if v_kind = 'deposit' then v_dep := v_amt; end if;
    insert into public.crm_payments (client_id, project_id, phase_id, kind, amount, currency, due_on, milestone_name, milestone_due, milestone_pos)
    values (q.client_id, q.id, p_phase, v_kind, v_amt, v_cur, v_date, v_name, v_due, v_i + 1);
    v_terms := v_terms || (v_i + 1) || '. ' || v_name || ': ' || to_char(v_amt, 'FM999999990.00') || ' ' || v_cur || ' ('
      || case v_due when 'acceptance' then 'due when you accept' when 'halfway' then 'due halfway through' when 'delivery' then 'due on delivery' else 'due ' || to_char(v_date, 'DD Mon YYYY') end || E')\n';
  end loop;
  v_terms := 'Payment plan:' || E'\n' || v_terms || E'\nBy pressing Accept you agree to this order, its price and its payment plan.';

  update public.crm_project_phases set scope = v_scope, price_amount = v_price, currency = v_cur,
    deposit_percent = least(100, greatest(0, round(100 * v_dep / v_price)::integer)) where id = p_phase;
  perform public.crm_phase_no_deposit(p_phase);

  select * into v_doc from public.crm_documents d where d.phase_id = p_phase and d.kind = 'proposal' and d.status = 'draft' order by d.created_at desc limit 1;
  if found then v_id := v_doc.id;
  else v_id := ((public.crm_phase_document_add(p_phase, jsonb_build_object('kind', 'proposal', 'title', left(ph.name, 190), 'currency', v_cur))) ->> 'id')::uuid; end if;
  perform public.crm_document_save(v_id, jsonb_build_object('title', left(ph.name, 190), 'currency', v_cur, 'valid_until', v_valid::text, 'intro', v_scope, 'terms', v_terms));
  delete from public.crm_document_lines where document_id = v_id;
  perform public.crm_line_add(v_id, left(ph.name, 300), 1, v_price);
  return jsonb_build_object('id', v_id, 'number', (select d.number from public.crm_documents d where d.id = v_id));
end $$;

-- The invoice for one milestone: made, filled in, sent and shared in one step.
create or replace function public.crm_order_invoice(p_payment uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  x       public.crm_payments;
  ph      public.crm_project_phases;
  v_id    uuid;
  v_title text;
  v_new   uuid;
begin
  perform public.crm_require_owner();
  select * into x from public.crm_payments where id = p_payment for update;
  if not found then return null; end if;
  if x.phase_id is null or x.kind = 'care' then raise exception 'This payment is not part of an order.' using errcode = 'P0001'; end if;
  if x.paid_on is not null or x.document_id is not null then raise exception 'This milestone already has an invoice.' using errcode = 'P0001'; end if;
  select * into ph from public.crm_project_phases where id = x.phase_id for update;
  if ph.status = 'cancelled' then raise exception 'This order is cancelled.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.crm_project_steps s where s.phase_id = ph.id and s.step_key = 'accepted' and s.done_at is not null) then
    raise exception 'The client has not accepted this order yet.' using errcode = 'P0001';
  end if;
  v_title := left(coalesce(x.milestone_name, initcap(x.kind) || ' payment') || ': ' || ph.name, 190);
  v_id := ((public.crm_phase_document_add(ph.id, jsonb_build_object('kind', 'invoice', 'title', v_title, 'currency', x.currency))) ->> 'id')::uuid;
  perform public.crm_document_save(v_id, jsonb_build_object('title', v_title, 'currency', x.currency, 'payment_kind', x.kind, 'due_on', ''));
  perform public.crm_line_add(v_id, left(v_title, 300), 1, x.amount);
  perform public.crm_document_status(v_id, 'sent');
  perform public.crm_portal_share('document', v_id, true);
  -- sending takes over a planned deposit/final payment, or makes a new payment for other kinds: keep the milestone details either way
  select id into v_new from public.crm_payments where document_id = v_id order by created_at limit 1;
  if v_new is not null and v_new <> x.id then
    update public.crm_payments set milestone_name = x.milestone_name, milestone_due = x.milestone_due, milestone_pos = x.milestone_pos
    where id = v_new;
    update public.crm_payments set due_on = coalesce(x.due_on, due_on) where id = v_new and x.milestone_due = 'date';
    delete from public.crm_payments where id = x.id and document_id is null and paid_on is null;
  end if;
  return jsonb_build_object('id', v_id, 'number', (select d.number from public.crm_documents d where d.id = v_id)) || public.crm_offer_people(ph.id);
end $$;

-- "Work done" (or "work started") for one milestone. Needs the payment recorded first.
create or replace function public.crm_order_work(p_payment uuid, p_on boolean)
returns boolean language plpgsql set search_path = '' as $$
declare
  x  public.crm_payments;
  ph public.crm_project_phases;
begin
  perform public.crm_require_owner();
  if p_on is null then return false; end if;
  select * into x from public.crm_payments where id = p_payment for update;
  if not found or x.phase_id is null or x.kind = 'care' then return false; end if;
  select * into ph from public.crm_project_phases where id = x.phase_id for update;
  if p_on then
    if x.paid_on is null then raise exception 'Record the payment first.' using errcode = 'P0001'; end if;
    update public.crm_payments set work_done_at = coalesce(work_done_at, now()) where id = p_payment;
    perform public.crm_phase_tick(ph.id, 'build');
    if ph.status not in ('delivered', 'cancelled')
       and not exists (select 1 from public.crm_payments y where y.phase_id = ph.id and y.kind <> 'care' and y.work_done_at is null) then
      perform public.crm_phase_set(ph.id, 'delivered');
    end if;
  else
    update public.crm_payments set work_done_at = null where id = p_payment;
    if ph.status = 'delivered' then perform public.crm_phase_set(ph.id, 'reopen'); end if;
  end if;
  return true;
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('crm_order_plan', 'crm_order_invoice', 'crm_order_work')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

commit;

-- Shown after a successful run. Expected: order_functions 3, open_to_public 0, client_callable 3, new_columns 4
-- (each function refuses anyone who is not the owner).
select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('crm_order_plan', 'crm_order_invoice', 'crm_order_work')) as order_functions,
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('crm_order_plan', 'crm_order_invoice', 'crm_order_work')
            and has_function_privilege('anon', p.oid, 'execute')) as open_to_public,
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('crm_order_plan', 'crm_order_invoice', 'crm_order_work')
            and has_function_privilege('authenticated', p.oid, 'execute')) as client_callable,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crm_payments'
          and column_name in ('milestone_name', 'milestone_due', 'milestone_pos', 'work_done_at')) as new_columns;

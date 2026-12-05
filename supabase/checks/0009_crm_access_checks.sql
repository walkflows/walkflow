-- WALKFLOW CRM step 1: proof that outsiders cannot read or change anything.
-- Run in the Supabase SQL Editor AFTER the CRM database files, 0009 to 0018.
-- It creates a few made-up test rows, tries them as a visitor, as a signed-in stranger and as you, and then undoes
-- everything: nothing is saved. Success shows one row: ALL CRM ACCESS CHECKS PASSED.
-- Any problem stops with a message starting "FAILED:".

do $$
declare
  v_tables text[];
  t        text;
  n        bigint;
  v_owner  text;
  v_client uuid;
  v_doc    uuid;
  blocked  boolean;
begin
  select array_agg(tablename::text order by tablename) into v_tables
  from pg_tables where schemaname = 'public' and tablename like 'crm\_%';
  if coalesce(array_length(v_tables, 1), 0) <> 24 then
    raise exception 'FAILED: expected 24 crm_ tables, found %', coalesce(array_length(v_tables, 1), 0);
  end if;

  foreach t in array v_tables loop
    if not (select c.relrowsecurity from pg_class c where c.oid = format('public.%I', t)::regclass) then
      raise exception 'FAILED: row level security is off on %', t;
    end if;
    if has_table_privilege('anon', format('public.%I', t), 'select, insert, update, delete, truncate')
       or has_any_column_privilege('anon', format('public.%I', t), 'select, insert, update') then
      raise exception 'FAILED: the public key has access to %', t;
    end if;
    if has_table_privilege('authenticated', format('public.%I', t), 'truncate') then
      raise exception 'FAILED: a signed-in login can empty %', t;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.crm_is_owner()', 'execute') then
    raise exception 'FAILED: the public key can call crm_is_owner()';
  end if;

  select email into v_owner from public.crm_staff where role = 'owner' and active order by created_at limit 1;
  if v_owner is null then raise exception 'FAILED: no owner on the staff list'; end if;

  -- Everything below happens inside a block that is always undone.
  begin
    insert into public.crm_clients (name) values ('CHECK client') returning id into v_client;
    insert into public.crm_contacts (client_id, name, email) values (v_client, 'CHECK person', 'check@example.com');
    insert into public.crm_leads (client_id, source_key, external_ref) values (v_client, 'other', 'check-ref-1');
    insert into public.crm_internal_notes (client_id, body) values (v_client, 'CHECK private note');

    -- 1. A website visitor (public key).
    set local role anon;
    foreach t in array v_tables loop
      blocked := false;
      begin execute format('select count(*) from public.%I', t) into n;
      exception when insufficient_privilege then blocked := true; end;
      if not blocked then raise exception 'FAILED: a visitor can query %', t; end if;
    end loop;
    reset role;

    -- 2. Someone signed in who is not on the staff list.
    perform set_config('request.jwt.claims', '{"role":"authenticated","email":"stranger@example.com"}', true);
    set local role authenticated;
    foreach t in array v_tables loop
      execute format('select count(*) from public.%I', t) into n;
      if n <> 0 then raise exception 'FAILED: a stranger can read % row(s) from %', n, t; end if;
    end loop;
    blocked := false;
    begin insert into public.crm_clients (name) values ('CHECK intruder');
    exception when insufficient_privilege then blocked := true; end;
    if not blocked then raise exception 'FAILED: a stranger can add a client'; end if;
    update public.crm_clients set name = 'CHECK changed' where id = v_client;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAILED: a stranger can change a client'; end if;
    delete from public.crm_internal_notes where client_id = v_client;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAILED: a stranger can delete notes'; end if;
    blocked := false;
    begin insert into public.crm_staff (email, role) values ('stranger@example.com', 'owner');
    exception when insufficient_privilege then blocked := true; end;
    if not blocked then raise exception 'FAILED: a stranger can join the staff list'; end if;
    reset role;

    -- 3. You, the owner.
    perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'email', v_owner)::text, true);
    set local role authenticated;
    select count(*) into n from public.crm_clients where id = v_client;
    if n <> 1 then raise exception 'FAILED: the owner cannot read clients'; end if;
    update public.crm_clients set name = 'CHECK renamed' where id = v_client;
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'FAILED: the owner cannot change clients'; end if;
    blocked := false;
    begin insert into public.crm_staff (email, role) values ('another@example.com', 'owner');
    exception when insufficient_privilege then blocked := true; end;
    if not blocked then raise exception 'FAILED: the staff list can be changed through the website'; end if;
    blocked := false;
    begin insert into public.crm_clients (name, currency) values ('CHECK naira', 'NGN');
    exception when foreign_key_violation then blocked := true; end;
    if not blocked then raise exception 'FAILED: NGN was accepted'; end if;
    blocked := false;
    begin insert into public.crm_leads (client_id, source_key, external_ref) values (v_client, 'other', 'check-ref-1');
    exception when unique_violation then blocked := true; end;
    if not blocked then raise exception 'FAILED: the same submission created two leads'; end if;

    -- 4. A sent document is locked.
    insert into public.crm_documents (client_id, kind, number, title, currency, total)
      values (v_client, 'invoice', 'CHECK-1', 'CHECK invoice', 'USD', 100) returning id into v_doc;
    insert into public.crm_document_lines (document_id, description, unit_price) values (v_doc, 'CHECK line', 100);
    update public.crm_documents set status = 'sent', sent_at = now() where id = v_doc;
    blocked := false;
    begin update public.crm_documents set total = 1 where id = v_doc;
    exception when check_violation then blocked := true; end;
    if not blocked then raise exception 'FAILED: a sent document can be edited'; end if;
    blocked := false;
    begin update public.crm_document_lines set unit_price = 1 where document_id = v_doc;
    exception when check_violation then blocked := true; end;
    if not blocked then raise exception 'FAILED: the lines of a sent document can be edited'; end if;
    blocked := false;
    begin delete from public.crm_documents where id = v_doc;
    exception when check_violation then blocked := true; end;
    if not blocked then raise exception 'FAILED: a sent document can be deleted'; end if;
    update public.crm_documents set status = 'paid' where id = v_doc;
    blocked := false;
    begin delete from public.crm_clients where id = v_client;
    exception when foreign_key_violation or restrict_violation then blocked := true; end;
    if not blocked then raise exception 'FAILED: a client with an invoice can be deleted'; end if;
    reset role;

    raise exception 'CRM_CHECKS_UNDO';
  exception when raise_exception then
    if sqlerrm <> 'CRM_CHECKS_UNDO' then raise; end if;
  end;

  if exists (select 1 from public.crm_clients where name like 'CHECK %') then
    raise exception 'FAILED: test rows were left behind';
  end if;
end $$;

select 'ALL CRM ACCESS CHECKS PASSED' as result;

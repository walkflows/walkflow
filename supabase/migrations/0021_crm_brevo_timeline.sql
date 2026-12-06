-- WALKFLOW CRM, step 10b: put the "Email tips" timeline lines on the lead page too.
--
-- Run ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project, AFTER 0020.
-- 0020 attached these lines to the client only, and the lead page shows only lines attached to the lead.
-- This replaces one function (crm_brevo_push) and moves the existing "Email tips: ..." lines onto the client's newest lead.
-- Nothing is deleted. Safe to run twice.

begin;

do $$
begin
  if to_regprocedure('public.crm_brevo_push(jsonb)') is null then
    raise exception 'Stop: run 0020_crm_brevo_sync.sql first.';
  end if;
end $$;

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

-- Existing lines written by 0020 (only those beginning "Email tips:" with no lead yet).
update public.crm_activities a set lead_id = (select l.id from public.crm_leads l where l.client_id = a.client_id order by l.received_at desc limit 1)
where a.kind = 'system' and a.lead_id is null and a.summary like 'Email tips:%';

revoke all on function public.crm_brevo_push(jsonb) from public, anon, authenticated;

commit;

-- Expected: 0 lines still without a lead (for clients that have a lead), 0 open to the public key.
select
  (select count(*) from public.crm_activities a where a.summary like 'Email tips:%' and a.lead_id is null
     and exists (select 1 from public.crm_leads l where l.client_id = a.client_id)) as lines_without_lead,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'crm_brevo_push' and has_function_privilege('anon', p.oid, 'execute')) as open_to_public_key;

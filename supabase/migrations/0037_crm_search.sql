-- WALKFLOW CRM step H: one search box for clients, leads, projects, orders, and proposals, contracts and invoices.
-- Run once in the Supabase SQL Editor (safe to run twice). Adds one owner-only read function; no table changes.
begin;

create or replace function public.crm_search(p_q text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q text := btrim(coalesce(p_q, ''));
  pat text;
begin
  perform public.crm_require_owner();
  if char_length(q) < 2 or char_length(q) > 100 then
    return jsonb_build_object('clients', '[]'::jsonb, 'leads', '[]'::jsonb, 'projects', '[]'::jsonb, 'orders', '[]'::jsonb, 'documents', '[]'::jsonb);
  end if;
  -- what was typed is matched as plain text, so % and _ are not wildcards
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return jsonb_build_object(
    'clients', (select coalesce(jsonb_agg(x.j), '[]') from (
      select jsonb_build_object('id', c.id, 'title', c.name,
        'detail', concat_ws(' · ', (select concat_ws(', ', k.name, k.email) from public.crm_contacts k where k.client_id = c.id order by k.is_primary desc, k.created_at limit 1),
                  c.status, case when c.archived_at is not null then 'archived' end)) as j
      from public.crm_clients c
      where c.name ilike pat or c.website ilike pat or exists (select 1 from public.crm_contacts k where k.client_id = c.id and (k.name ilike pat or k.email ilike pat or k.whatsapp ilike pat))
      order by (c.archived_at is not null), c.updated_at desc limit 8) x),
    'leads', (select coalesce(jsonb_agg(x.j), '[]') from (
      select jsonb_build_object('id', l.id, 'title', c.name,
        'detail', concat_ws(' · ', s.name, l.service, to_char(l.received_at, 'DD Mon YYYY'), case when l.archived_at is not null then 'archived' end)) as j
      from public.crm_leads l join public.crm_clients c on c.id = l.client_id join public.crm_pipeline_stages s on s.key = l.stage_key
      left join public.crm_contacts k on k.id = l.contact_id
      where c.name ilike pat or k.name ilike pat or k.email ilike pat or l.service ilike pat or l.message ilike pat
      order by (l.archived_at is not null), l.received_at desc limit 8) x),
    'projects', (select coalesce(jsonb_agg(x.j), '[]') from (
      select jsonb_build_object('id', p.id, 'title', p.name,
        'detail', concat_ws(' · ', c.name, replace(p.status, '_', ' '), case when p.archived_at is not null then 'archived' end)) as j
      from public.crm_projects p join public.crm_clients c on c.id = p.client_id
      where p.name ilike pat or p.service ilike pat or c.name ilike pat
      order by (p.archived_at is not null), p.updated_at desc limit 8) x),
    'orders', (select coalesce(jsonb_agg(x.j), '[]') from (
      select jsonb_build_object('id', h.id, 'project_id', p.id, 'title', h.name,
        'detail', concat_ws(' · ', p.name, c.name, h.status)) as j
      from public.crm_project_phases h join public.crm_projects p on p.id = h.project_id join public.crm_clients c on c.id = p.client_id
      where h.name ilike pat or h.scope ilike pat or p.name ilike pat or c.name ilike pat
      order by (p.archived_at is not null), h.updated_at desc limit 8) x),
    'documents', (select coalesce(jsonb_agg(x.j), '[]') from (
      select jsonb_build_object('id', d.id, 'title', d.number || ' · ' || d.title,
        'detail', concat_ws(' · ', d.kind, d.status, c.name, d.currency || ' ' || to_char(d.total, 'FM999,999,999,990.00'))) as j
      from public.crm_documents d join public.crm_clients c on c.id = d.client_id
      where d.number ilike pat or d.title ilike pat or c.name ilike pat
      order by d.created_at desc limit 8) x));
end $$;

revoke all on function public.crm_search(text) from public, anon, authenticated;
grant execute on function public.crm_search(text) to authenticated;

commit;

-- Shown after a successful run. Expected: functions 1, open_to_public 0.
select count(*) as functions,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as open_to_public
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'crm_search';

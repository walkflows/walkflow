-- WALKFLOW blog: table access grants — PREPARED, NOT APPLIED. Run AFTER 0005_blog_admin.sql.
--
-- Why this file exists: newer Supabase projects do NOT give the API roles (anon / authenticated) any access to new
-- tables automatically. Without these grants every request fails with "permission denied for table" (error 42501)
-- before Row Level Security is even looked at. Row Level Security (0005) still decides WHICH rows each role may
-- see or change; these grants only open the door to the tables.
--
--   anon          (the public website key)   -> read only; the policies limit it to published posts and categories.
--   authenticated (a signed-in login)        -> read and write; the policies limit writes to the admin email.
--   blog_admin    (the admin email table)    -> stays closed to both. Nothing is granted on it.
--
-- Safe to run twice. It does not change any data and does not need your email.

begin;

grant usage on schema public to anon, authenticated;

grant select on public.blog_categories, public.blog_posts to anon, authenticated;
grant insert, update, delete on public.blog_categories, public.blog_posts to authenticated;

commit;

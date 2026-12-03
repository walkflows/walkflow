-- WALKFLOW blog: "Related service" box, chosen per post in the editor.
-- Run in the Supabase SQL Editor of the project "WALKFLOW WEBSITE", AFTER 0005, 0006 and 0007. Safe to run more than once.
--
-- Adds ONE optional column to blog_posts. No existing data changes. The existing Row Level Security and table grants on
-- blog_posts already cover the new column: visitors can read it on published posts, only the admin email can change it.
-- The website only accepts the address (slug) of a real service page; the check below is a second guard on its shape.

alter table public.blog_posts
  add column if not exists related_service text
  check (related_service is null or related_service ~ '^[a-z0-9-]{1,60}$');

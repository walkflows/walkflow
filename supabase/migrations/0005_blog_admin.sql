-- WALKFLOW blog + admin dashboard (Phase 1).
--
-- Run this ONCE, by hand, in the Supabase SQL Editor of the "WALKFLOW WEBSITE" project
-- (WALKFLOW's own project for this website, and no other project).
-- It is safe to run twice: every statement is "if not exists" / "drop ... if exists".
-- It does not touch auth users, other tables or any existing data.
--
-- !!! BEFORE YOU RUN IT: edit the ONE line near the bottom that says PUT-YOUR-ADMIN-EMAIL-HERE
-- !!! and put your admin email there (the same address as ADMIN_EMAIL). It is not written in this file on
-- !!! purpose, because this repository is public. If you forget, nobody can write anything (it fails closed).
--
-- Then run 0006_blog_grants.sql (opens the tables to the API roles; newer Supabase projects need it).
--
-- What it creates
--   1. blog_categories  - the editable category list (seeded with 5).
--   2. blog_posts       - posts with SEO fields, cover image and draft/published status.
--   3. blog_admin       - ONE row: the admin email. Nobody can read or change it through the website's API.
--   4. Row Level Security:
--        * the PUBLIC (anon key) can read PUBLISHED posts and the categories, nothing else;
--        * only the ONE admin email (checked inside the database, from the signed-in login) can read
--          drafts and create, edit or delete posts, categories and blog images.
--      That is on top of two other locks: public sign-ups are off in the project, and the website itself
--      checks the email against ADMIN_EMAIL before every admin action.
--   5. Storage rules for the existing public "blog-images" bucket: anyone can VIEW an image
--      (that is what "public" means), only the admin can upload, replace or delete.

begin;

-- ---------------------------------------------------------------------------
-- The admin identity (one row). Used by every write policy below.
-- ---------------------------------------------------------------------------
create table if not exists public.blog_admin (
  id boolean primary key default true check (id), -- "check (id)" allows exactly one row
  email text not null check (email = lower(email))
);
alter table public.blog_admin enable row level security;
-- No policies on purpose: the website's keys can never read or change this table.
revoke all on public.blog_admin from anon, authenticated;

-- True only when the signed-in login belongs to the admin email. Runs with the table owner's rights so it can
-- read blog_admin, while the table stays closed to everyone else. Fails closed: no row / no login = false.
create or replace function public.is_blog_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    lower((select auth.jwt() ->> 'email')) = (select a.email from public.blog_admin a where a.id),
    false
  );
$$;
revoke all on function public.is_blog_admin() from public;
grant execute on function public.is_blog_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Categories
-- ---------------------------------------------------------------------------
create table if not exists public.blog_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 50),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint blog_categories_name_key unique (name),
  constraint blog_categories_slug_key unique (slug)
);

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title text not null check (char_length(title) between 1 and 140),
  summary text not null default '' check (char_length(summary) <= 300),
  -- Already cleaned by the website before saving, and cleaned again before it is shown.
  content_html text not null default '' check (char_length(content_html) <= 200000),
  -- "restrict": a category that still has posts cannot be deleted by accident.
  category_id uuid references public.blog_categories (id) on delete restrict,
  cover_image_url text check (cover_image_url is null or char_length(cover_image_url) <= 500),
  cover_image_alt text check (cover_image_alt is null or char_length(cover_image_alt) <= 200),
  seo_title text check (seo_title is null or char_length(seo_title) <= 70),
  meta_description text check (meta_description is null or char_length(meta_description) <= 170),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_posts_slug_key unique (slug),
  constraint blog_posts_published_has_date check (status <> 'published' or published_at is not null)
);

create index if not exists blog_posts_status_published_idx on public.blog_posts (status, published_at desc);
create index if not exists blog_posts_category_idx on public.blog_posts (category_id);

-- Keep updated_at honest even if a client forgets to send it.
create or replace function public.blog_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists blog_posts_touch_updated_at on public.blog_posts;
create trigger blog_posts_touch_updated_at
  before update on public.blog_posts
  for each row execute function public.blog_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.blog_categories enable row level security;
alter table public.blog_posts enable row level security;

-- Categories: everyone can read, only the admin can change.
drop policy if exists "categories are readable by everyone" on public.blog_categories;
create policy "categories are readable by everyone"
  on public.blog_categories for select
  to anon, authenticated
  using (true);

drop policy if exists "admin can insert categories" on public.blog_categories;
create policy "admin can insert categories"
  on public.blog_categories for insert
  to authenticated
  with check ((select public.is_blog_admin()));

drop policy if exists "admin can update categories" on public.blog_categories;
create policy "admin can update categories"
  on public.blog_categories for update
  to authenticated
  using ((select public.is_blog_admin())) with check ((select public.is_blog_admin()));

drop policy if exists "admin can delete categories" on public.blog_categories;
create policy "admin can delete categories"
  on public.blog_categories for delete
  to authenticated
  using ((select public.is_blog_admin()));

-- Posts: the public sees PUBLISHED posts only. Drafts are readable by the admin only.
drop policy if exists "published posts are readable by everyone" on public.blog_posts;
create policy "published posts are readable by everyone"
  on public.blog_posts for select
  to anon, authenticated
  using (status = 'published');

drop policy if exists "admin can read all posts" on public.blog_posts;
create policy "admin can read all posts"
  on public.blog_posts for select
  to authenticated
  using ((select public.is_blog_admin()));

drop policy if exists "admin can insert posts" on public.blog_posts;
create policy "admin can insert posts"
  on public.blog_posts for insert
  to authenticated
  with check ((select public.is_blog_admin()));

drop policy if exists "admin can update posts" on public.blog_posts;
create policy "admin can update posts"
  on public.blog_posts for update
  to authenticated
  using ((select public.is_blog_admin())) with check ((select public.is_blog_admin()));

drop policy if exists "admin can delete posts" on public.blog_posts;
create policy "admin can delete posts"
  on public.blog_posts for delete
  to authenticated
  using ((select public.is_blog_admin()));

-- The anonymous (public) key must never be able to write, whatever the policies say.
revoke insert, update, delete, truncate on public.blog_categories from anon;
revoke insert, update, delete, truncate on public.blog_posts from anon;

-- ---------------------------------------------------------------------------
-- Storage: the existing public "blog-images" bucket
-- ---------------------------------------------------------------------------
-- Viewing a public bucket's files needs no policy. These let only the admin change files.
drop policy if exists "admin can upload blog images" on storage.objects;
create policy "admin can upload blog images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'blog-images' and (select public.is_blog_admin()));

drop policy if exists "admin can replace blog images" on storage.objects;
create policy "admin can replace blog images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'blog-images' and (select public.is_blog_admin()))
  with check (bucket_id = 'blog-images' and (select public.is_blog_admin()));

drop policy if exists "admin can delete blog images" on storage.objects;
create policy "admin can delete blog images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'blog-images' and (select public.is_blog_admin()));

-- ---------------------------------------------------------------------------
-- Starting categories (editable later from the dashboard)
-- ---------------------------------------------------------------------------
insert into public.blog_categories (name, slug, sort_order) values
  ('Web Design', 'web-design', 1),
  ('Automation', 'automation', 2),
  ('AI', 'ai', 3),
  ('Case Studies', 'case-studies', 4),
  ('Guides', 'guides', 5)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- >>> EDIT THIS LINE BEFORE RUNNING <<<  Replace PUT-YOUR-ADMIN-EMAIL-HERE with your admin email (lower case).
-- Running the file again with a different address replaces it.
-- ---------------------------------------------------------------------------
insert into public.blog_admin (id, email) values (true, lower('PUT-YOUR-ADMIN-EMAIL-HERE'))
on conflict (id) do update set email = excluded.email;

commit;

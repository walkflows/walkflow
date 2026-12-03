-- WALKFLOW blog: likes and comments.
-- Run in the Supabase SQL Editor of the project "WALKFLOW WEBSITE", AFTER 0005 and 0006. Safe to run once; nothing here touches existing tables or data.
--
-- How it is locked down (same ideas as the blog):
--  * The two new tables have Row Level Security ON and NO access for visitors (anon). Visitors can only use the four small
--    functions below. Each function checks its input and only works for PUBLISHED posts.
--  * Only the admin email (public.is_blog_admin(), from 0005) can read comments (including emails), approve, reply to and delete them.
--    The admin can change only status / reply columns, never the visitor's name, email or text.
--  * The public function that lists comments returns APPROVED comments only and never the email address.
--  * Visitors' like "voter" is a one-way hash (sha-256 of a random browser id, made by the website). The raw id is never stored.
--  * Flood guards inside the database (these also protect against someone calling the API directly, bypassing the website):
--      - at most 3 comments per email address per hour,
--      - at most 200 comments waiting for approval at the same time,
--      - at most 120 new likes per post per minute.

-- ---------------------------------------------------------------- tables
create table if not exists public.blog_likes (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.blog_posts (id) on delete cascade,
  voter_hash  text not null check (char_length(voter_hash) = 64),
  created_at  timestamptz not null default now(),
  unique (post_id, voter_hash)
);
create index if not exists blog_likes_post_idx on public.blog_likes (post_id, created_at);

create table if not exists public.blog_comments (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references public.blog_posts (id) on delete cascade,
  author_name   text not null check (char_length(author_name) between 1 and 80),
  author_email  text not null check (char_length(author_email) between 3 and 254),
  body          text not null check (char_length(body) between 2 and 2000),
  status        text not null default 'pending' check (status in ('pending', 'approved')),
  reply_text    text check (reply_text is null or char_length(reply_text) between 1 and 2000),
  replied_at    timestamptz,
  approved_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists blog_comments_post_idx   on public.blog_comments (post_id, status, created_at);
create index if not exists blog_comments_status_idx on public.blog_comments (status, created_at desc);

alter table public.blog_likes    enable row level security;
alter table public.blog_comments enable row level security;

-- ---------------------------------------------------------------- admin-only access (RLS)
drop policy if exists blog_likes_admin_select on public.blog_likes;
create policy blog_likes_admin_select on public.blog_likes
  for select to authenticated using ((select public.is_blog_admin()));

drop policy if exists blog_comments_admin_select on public.blog_comments;
create policy blog_comments_admin_select on public.blog_comments
  for select to authenticated using ((select public.is_blog_admin()));

drop policy if exists blog_comments_admin_update on public.blog_comments;
create policy blog_comments_admin_update on public.blog_comments
  for update to authenticated
  using ((select public.is_blog_admin())) with check ((select public.is_blog_admin()));

drop policy if exists blog_comments_admin_delete on public.blog_comments;
create policy blog_comments_admin_delete on public.blog_comments
  for delete to authenticated using ((select public.is_blog_admin()));

-- Table access for the signed-in role only (visitors get none). New Supabase projects need these grants explicitly.
revoke all on public.blog_likes, public.blog_comments from anon, authenticated;
grant select on public.blog_likes to authenticated;
grant select, delete on public.blog_comments to authenticated;
grant update (status, reply_text, replied_at, approved_at) on public.blog_comments to authenticated;

-- ---------------------------------------------------------------- functions visitors may call
-- Like count and "did this browser already like it?" for one published post.
create or replace function public.blog_like_state(p_slug text, p_voter text default null)
returns table (like_count bigint, liked boolean)
language sql stable security definer set search_path = ''
as $$
  select
    (select count(*) from public.blog_likes l where l.post_id = p.id),
    (p_voter is not null and exists (select 1 from public.blog_likes l where l.post_id = p.id and l.voter_hash = p_voter))
  from public.blog_posts p
  where p.slug = p_slug and p.status = 'published';
$$;

-- Add one like (once per voter per post). Returns the new count.
create or replace function public.blog_like(p_slug text, p_voter text)
returns table (like_count bigint, liked boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  v_post uuid;
begin
  if p_voter is null or char_length(p_voter) <> 64 then
    return;
  end if;
  select id into v_post from public.blog_posts where slug = p_slug and status = 'published';
  if v_post is null then
    return;
  end if;
  if (select count(*) from public.blog_likes where post_id = v_post and created_at > now() - interval '1 minute') < 120 then
    insert into public.blog_likes (post_id, voter_hash) values (v_post, p_voter) on conflict (post_id, voter_hash) do nothing;
  end if;
  return query select (select count(*) from public.blog_likes where post_id = v_post), exists (select 1 from public.blog_likes where post_id = v_post and voter_hash = p_voter);
end;
$$;

-- Approved comments of one published post. NEVER returns the email address.
create or replace function public.blog_approved_comments(p_slug text)
returns table (id uuid, author_name text, body text, reply_text text, replied_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.author_name, c.body, c.reply_text, c.replied_at, c.created_at
  from public.blog_comments c
  join public.blog_posts p on p.id = c.post_id
  where p.slug = p_slug and p.status = 'published' and c.status = 'approved'
  order by c.created_at asc
  limit 200;
$$;

-- Save a new comment as "pending". The website has already cleaned the text; the table checks the lengths again.
-- Returns: ok | not_found | invalid | too_many | busy
create or replace function public.blog_submit_comment(p_slug text, p_name text, p_email text, p_body text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_post uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_body text := btrim(coalesce(p_body, ''));
begin
  if char_length(v_name) not between 1 and 80
     or char_length(v_body) not between 2 and 2000
     or char_length(v_email) not between 3 and 254
     or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return 'invalid';
  end if;
  select id into v_post from public.blog_posts where slug = p_slug and status = 'published';
  if v_post is null then
    return 'not_found';
  end if;
  if (select count(*) from public.blog_comments where lower(author_email) = v_email and created_at > now() - interval '1 hour') >= 3 then
    return 'too_many';
  end if;
  if (select count(*) from public.blog_comments where status = 'pending') >= 200 then
    return 'busy';
  end if;
  insert into public.blog_comments (post_id, author_name, author_email, body) values (v_post, v_name, v_email, v_body);
  return 'ok';
end;
$$;

-- Only these four functions are open to visitors; nothing else is.
revoke all on function public.blog_like_state(text, text)            from public;
revoke all on function public.blog_like(text, text)                  from public;
revoke all on function public.blog_approved_comments(text)           from public;
revoke all on function public.blog_submit_comment(text, text, text, text) from public;
grant execute on function public.blog_like_state(text, text)            to anon, authenticated;
grant execute on function public.blog_like(text, text)                  to anon, authenticated;
grant execute on function public.blog_approved_comments(text)           to anon, authenticated;
grant execute on function public.blog_submit_comment(text, text, text, text) to anon, authenticated;

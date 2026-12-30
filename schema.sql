-- CampusConnect MVP database schema
-- Run this entire script in Supabase Dashboard > SQL Editor > New query.
-- Safe to re-run: uses IF NOT EXISTS and drops/recreates only named policies.

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists posts_created_at_idx on public.posts(created_at desc);
create index if not exists posts_author_id_idx on public.posts(author_id);

create table if not exists public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id,user_id)
);
create index if not exists post_likes_user_id_idx on public.post_likes(user_id);

alter table public.posts enable row level security;
alter table public.post_likes enable row level security;

drop policy if exists "Signed-in students can read posts" on public.posts;
create policy "Signed-in students can read posts" on public.posts
for select to authenticated using (true);

drop policy if exists "Students can create their own posts" on public.posts;
create policy "Students can create their own posts" on public.posts
for insert to authenticated with check (auth.uid() = author_id);

drop policy if exists "Authors can delete their own posts" on public.posts;
create policy "Authors can delete their own posts" on public.posts
for delete to authenticated using (auth.uid() = author_id);

drop policy if exists "Signed-in students can read likes" on public.post_likes;
create policy "Signed-in students can read likes" on public.post_likes
for select to authenticated using (true);

drop policy if exists "Students can like as themselves" on public.post_likes;
create policy "Students can like as themselves" on public.post_likes
for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Students can remove their own likes" on public.post_likes;
create policy "Students can remove their own likes" on public.post_likes
for delete to authenticated using (auth.uid() = user_id);

-- The frontend embeds the author's profile name through this relationship.
-- Ensure authenticated users can read the profiles table (the existing policy
-- created during setup already grants this). Do not store private data here.

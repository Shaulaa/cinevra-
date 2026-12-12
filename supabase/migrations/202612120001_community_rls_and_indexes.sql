begin;

-- Gabungkan policy SELECT untuk authenticated di community_posts supaya tidak ada
-- dua permissive policy yang overlap pada aksi SELECT untuk role yang sama.
drop policy if exists owner_access on public.community_posts;
drop policy if exists public_read on public.community_posts;
drop policy if exists authenticated_read on public.community_posts;
drop policy if exists owner_insert on public.community_posts;
drop policy if exists owner_update on public.community_posts;
drop policy if exists owner_delete on public.community_posts;

create policy public_read on public.community_posts
  for select to anon
  using (published);

create policy authenticated_read on public.community_posts
  for select to authenticated
  using (published or (select auth.uid()) = user_id);

create policy owner_insert on public.community_posts
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy owner_update on public.community_posts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy owner_delete on public.community_posts
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Tambah covering index untuk foreign key user_id pada community_likes & community_reports.
create index if not exists community_likes_user_id_idx on public.community_likes(user_id);
create index if not exists community_reports_user_id_idx on public.community_reports(user_id);

commit;

begin;

drop index if exists public.community_reports_user_id_idx;
drop index if exists public.community_likes_user_id_idx;

drop policy if exists owner_delete on public.community_posts;
drop policy if exists owner_update on public.community_posts;
drop policy if exists owner_insert on public.community_posts;
drop policy if exists authenticated_read on public.community_posts;
drop policy if exists public_read on public.community_posts;
drop policy if exists owner_access on public.community_posts;

create policy owner_access on public.community_posts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy public_read on public.community_posts
  for select to anon, authenticated
  using (published);

commit;

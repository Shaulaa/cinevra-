begin;

-- Peta identitas publik acak agar user_id akun tidak pernah terekspos ke publik.
create table if not exists public.community_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  public_key uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.community_profiles enable row level security;
drop policy if exists owner_access on public.community_profiles;
create policy owner_access on public.community_profiles for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.community_profiles from public, anon, authenticated;

-- Indeks untuk query profil publik dan daftar postingan per penulis.
create index if not exists community_posts_author_feed on public.community_posts(user_id, created_at desc, id desc) where published;

-- Pastikan setiap penulis otomatis punya public_key saat mempublikasikan postingan.
create or replace function public.community_ensure_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.community_profiles(user_id) values (new.user_id) on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists community_posts_ensure_profile on public.community_posts;
create trigger community_posts_ensure_profile
  before insert on public.community_posts
  for each row execute function public.community_ensure_profile();

-- Backfill penulis yang sudah pernah mempublikasikan postingan sebelum migrasi ini.
insert into public.community_profiles(user_id)
select distinct user_id from public.community_posts
on conflict (user_id) do nothing;

-- Perbarui feed publik agar menyertakan author_key (bukan user_id).
create or replace function public.community_feed(p_kind text default 'all', p_mine boolean default false, p_before_time timestamptz default null, p_before_id uuid default null, p_limit integer default 12)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id desc), '[]'::jsonb) from (
    select p.id, p.kind, case when p.user_id = auth.uid() then p.source_key else null end as source_key,
      cp.public_key as author_key,
      p.display_name, p.title, p.body, p.rating, p.items, p.spoilers, p.published, p.created_at, p.updated_at,
      coalesce(p.user_id = auth.uid(), false) as is_owner,
      (select count(*) from public.community_likes l where l.post_id = p.id) as like_count,
      exists(select 1 from public.community_likes l where l.post_id = p.id and l.user_id = auth.uid()) as is_liked
    from public.community_posts p
    left join public.community_profiles cp on cp.user_id = p.user_id
    where (case when p_mine then p.user_id = auth.uid() else p.published end)
      and (p_kind = 'all' or p.kind = p_kind)
      and (p_before_time is null or (p.created_at, p.id) < (p_before_time, p_before_id))
      and (p_mine or not exists(select 1 from public.community_reports r where r.post_id = p.id and r.user_id = auth.uid()))
    order by p.created_at desc, p.id desc limit least(greatest(coalesce(p_limit, 12), 1), 24)
  ) q
$$;

-- Ringkasan profil publik berdasarkan author_key (hanya dari postingan yang dipublikasikan).
create or replace function public.community_author_profile(p_author_key uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select (
    select jsonb_build_object(
      'author_key', cp.public_key,
      'display_name', (
        select p2.display_name
        from public.community_posts p2
        where p2.user_id = cp.user_id and p2.published
        order by p2.updated_at desc, p2.created_at desc, p2.id desc
        limit 1
      ),
      'review_count', count(*) filter (where p.kind = 'review'),
      'list_count', count(*) filter (where p.kind = 'list'),
      'member_since', min(p.created_at)
    )
    from public.community_profiles cp
    join public.community_posts p on p.user_id = cp.user_id and p.published
    where cp.public_key = p_author_key
    group by cp.public_key, cp.user_id
  )
$$;

-- Postingan publik milik penulis tertentu dengan paginasi cursor.
create or replace function public.community_author_posts(p_author_key uuid, p_kind text default 'all', p_before_time timestamptz default null, p_before_id uuid default null, p_limit integer default 12)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id desc), '[]'::jsonb) from (
    select p.id, p.kind, case when p.user_id = auth.uid() then p.source_key else null end as source_key,
      cp.public_key as author_key,
      p.display_name, p.title, p.body, p.rating, p.items, p.spoilers, p.published, p.created_at, p.updated_at,
      coalesce(p.user_id = auth.uid(), false) as is_owner,
      (select count(*) from public.community_likes l where l.post_id = p.id) as like_count,
      exists(select 1 from public.community_likes l where l.post_id = p.id and l.user_id = auth.uid()) as is_liked
    from public.community_profiles cp
    join public.community_posts p on p.user_id = cp.user_id
    where cp.public_key = p_author_key
      and p.published
      and (p_kind = 'all' or p.kind = p_kind)
      and (p_before_time is null or (p.created_at, p.id) < (p_before_time, p_before_id))
      and not exists(select 1 from public.community_reports r where r.post_id = p.id and r.user_id = auth.uid())
    order by p.created_at desc, p.id desc limit least(greatest(coalesce(p_limit, 12), 1), 24)
  ) q
$$;

revoke all on function public.community_ensure_profile() from public, anon, authenticated;
revoke all on function public.community_author_profile(uuid), public.community_author_posts(uuid,text,timestamptz,uuid,integer) from public, anon, authenticated;
grant execute on function public.community_author_profile(uuid), public.community_author_posts(uuid,text,timestamptz,uuid,integer) to anon, authenticated;

commit;

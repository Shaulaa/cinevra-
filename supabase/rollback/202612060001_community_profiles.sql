begin;

-- Nonaktifkan RPC profil publik tanpa menghapus data community_profiles atau postingan.
revoke execute on function public.community_author_profile(uuid),
  public.community_author_posts(uuid,text,timestamptz,uuid,integer) from anon, authenticated;

-- Kembalikan community_feed ke proyeksi sebelum migrasi profil publik.
create or replace function public.community_feed(p_kind text default 'all', p_mine boolean default false, p_before_time timestamptz default null, p_before_id uuid default null, p_limit integer default 12)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id desc), '[]'::jsonb) from (
    select p.id, p.kind, case when p.user_id = auth.uid() then p.source_key else null end as source_key, p.display_name, p.title, p.body, p.rating, p.items, p.spoilers, p.published, p.created_at, p.updated_at,
      coalesce(p.user_id = auth.uid(), false) as is_owner,
      (select count(*) from public.community_likes l where l.post_id = p.id) as like_count,
      exists(select 1 from public.community_likes l where l.post_id = p.id and l.user_id = auth.uid()) as is_liked
    from public.community_posts p
    where (case when p_mine then p.user_id = auth.uid() else p.published end)
      and (p_kind = 'all' or p.kind = p_kind)
      and (p_before_time is null or (p.created_at, p.id) < (p_before_time, p_before_id))
      and (p_mine or not exists(select 1 from public.community_reports r where r.post_id = p.id and r.user_id = auth.uid()))
    order by p.created_at desc, p.id desc limit least(greatest(coalesce(p_limit, 12), 1), 24)
  ) q
$$;

commit;

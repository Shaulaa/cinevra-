begin;

-- Tambah dukungan urutan kustom (position) dan flag peringkat (ranked)
-- untuk koleksi akun yang tersinkronisasi lewat Supabase.
alter table public.custom_lists
  add column if not exists ranked boolean not null default false;

alter table public.watchlist_items
  add column if not exists position integer not null default 0;

alter table public.custom_list_items
  add column if not exists position integer not null default 0;

-- Backfill posisi awal berdasarkan urutan tampilan sebelumnya (created_at terbaru duluan)
with ordered_watchlist as (
  select
    user_id,
    media_type,
    tmdb_id,
    (row_number() over (partition by user_id order by created_at desc, media_type asc, tmdb_id asc) - 1)::integer as pos
  from public.watchlist_items
)
update public.watchlist_items w
set position = o.pos
from ordered_watchlist o
where w.user_id = o.user_id
  and w.media_type = o.media_type
  and w.tmdb_id = o.tmdb_id;

with ordered_list_items as (
  select
    user_id,
    list_id,
    media_type,
    tmdb_id,
    (row_number() over (partition by user_id, list_id order by created_at desc, media_type asc, tmdb_id asc) - 1)::integer as pos
  from public.custom_list_items
)
update public.custom_list_items i
set position = o.pos
from ordered_list_items o
where i.user_id = o.user_id
  and i.list_id = o.list_id
  and i.media_type = o.media_type
  and i.tmdb_id = o.tmdb_id;

create or replace function public.library_apply(p_changes jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid(); change jsonb; r jsonb; kind text; mid bigint;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 10000 or octet_length(p_changes::text) > 4000000 then raise exception 'Invalid change set'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  for change in select value from jsonb_array_elements(p_changes) loop
    r := change->'row'; kind := r->>'media_type'; mid := (r->>'tmdb_id')::bigint;
    if change->>'op' = 'delete' then
      case change->>'table'
        when 'watchlist_items' then delete from public.watchlist_items where user_id = uid and media_type = kind and tmdb_id = mid;
        when 'custom_lists' then delete from public.custom_lists where user_id = uid and id = r->>'id';
        when 'custom_list_items' then delete from public.custom_list_items where user_id = uid and list_id = r->>'list_id' and media_type = kind and tmdb_id = mid;
        when 'personal_reviews' then delete from public.personal_reviews where user_id = uid and media_type = kind and tmdb_id = mid;
        when 'watched_episodes' then delete from public.watched_episodes where user_id = uid and media_type = kind and tmdb_id = mid and season_number = (r->>'season_number')::integer and episode_number = (r->>'episode_number')::integer;
        else raise exception 'Unknown table';
      end case;
    elsif change->>'op' = 'upsert' then
      case change->>'table'
        when 'watchlist_items' then
          insert into public.watchlist_items(user_id, media_type, tmdb_id, payload, position)
          values(uid, kind, mid, (r->'payload') || jsonb_build_object('id', mid, 'type', kind), coalesce((r->>'position')::integer, 0))
          on conflict(user_id, media_type, tmdb_id) do update set payload = excluded.payload, position = excluded.position;
        when 'custom_lists' then
          insert into public.custom_lists(user_id, id, name, ranked)
          values(uid, r->>'id', trim(r->>'name'), coalesce((r->>'ranked')::boolean, false))
          on conflict(user_id, id) do update set name = excluded.name, ranked = excluded.ranked;
        when 'custom_list_items' then
          insert into public.custom_list_items(user_id, list_id, media_type, tmdb_id, payload, position)
          values(uid, r->>'list_id', kind, mid, (r->'payload') || jsonb_build_object('id', mid, 'type', kind), coalesce((r->>'position')::integer, 0))
          on conflict(user_id, list_id, media_type, tmdb_id) do update set payload = excluded.payload, position = excluded.position;
        when 'personal_reviews' then
          insert into public.personal_reviews(user_id, media_type, tmdb_id, rating, watched_on, note, item)
          values(uid, kind, mid, (r->>'rating')::smallint, (r->>'watched_on')::date, coalesce(r->>'note',''), nullif(r->'item','null'::jsonb))
          on conflict(user_id, media_type, tmdb_id) do update set rating = excluded.rating, watched_on = excluded.watched_on, note = excluded.note, item = excluded.item;
        when 'watched_episodes' then
          insert into public.watched_episodes(user_id, media_type, tmdb_id, season_number, episode_number)
          values(uid, kind, mid, (r->>'season_number')::integer, (r->>'episode_number')::integer) on conflict do nothing;
        else raise exception 'Unknown table';
      end case;
    else raise exception 'Unknown operation';
    end if;
  end loop;
  if (select count(*) from public.custom_lists where user_id = uid) > 20 then raise exception 'List limit reached'; end if;
end;
$$;

create or replace function public.library_import(p_data jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid(); entry jsonb; local_list jsonb; record jsonb; key text; kind text; mid bigint; lid text; ep text; n integer := 0;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if octet_length(p_data::text) > 2000000 or jsonb_typeof(p_data->'cinevra_watchlist') is distinct from 'array' or jsonb_typeof(p_data->'cinevra_lists') is distinct from 'array' or jsonb_typeof(p_data->'cinevra_personal') is distinct from 'object' then raise exception 'Invalid guest collection'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  for entry in select value from jsonb_array_elements(p_data->'cinevra_watchlist') loop
    insert into public.watchlist_items(user_id,media_type,tmdb_id,payload,position,created_at)
    values(uid,entry->>'type',(entry->>'id')::bigint,entry,n,now() - n * interval '1 millisecond') on conflict do nothing;
    n := n + 1;
  end loop;
  for local_list in select value from jsonb_array_elements(p_data->'cinevra_lists') loop
    select id into lid from public.custom_lists where user_id = uid and (id = local_list->>'id' or lower(trim(name)) = lower(trim(local_list->>'name'))) order by (id = local_list->>'id') desc limit 1;
    if lid is null then
      lid := local_list->>'id';
      insert into public.custom_lists(user_id,id,name,ranked)
      values(uid,lid,trim(local_list->>'name'),coalesce((local_list->>'ranked')::boolean,false));
    end if;
    if jsonb_typeof(local_list->'items') is distinct from 'array' then raise exception 'Invalid list items'; end if;
    n := 0;
    for entry in select value from jsonb_array_elements(local_list->'items') loop
      insert into public.custom_list_items(user_id,list_id,media_type,tmdb_id,payload,position,created_at)
      values(uid,lid,entry->>'type',(entry->>'id')::bigint,entry,n,now() - n * interval '1 millisecond') on conflict do nothing;
      n := n + 1;
    end loop;
  end loop;
  for key, record in select * from jsonb_each(p_data->'cinevra_personal') loop
    if key !~ '^(movie|tv):[1-9][0-9]*$' then raise exception 'Invalid title identity'; end if;
    kind := split_part(key, ':', 1); mid := split_part(key, ':', 2)::bigint;
    if coalesce(record->>'rating','') <> '' or coalesce(record->>'watchedOn','') <> '' or coalesce(record->>'note','') <> '' then
      insert into public.personal_reviews(user_id,media_type,tmdb_id,rating,watched_on,note,item)
      values(uid,kind,mid,nullif(record->>'rating','')::smallint,nullif(record->>'watchedOn','')::date,coalesce(record->>'note',''),nullif(record->'item','null'::jsonb)) on conflict do nothing;
    end if;
    if record ? 'episodes' then
      if jsonb_typeof(record->'episodes') <> 'array' then raise exception 'Invalid episodes'; end if;
      for ep in select jsonb_array_elements_text(record->'episodes') loop
        if ep !~ '^[1-9][0-9]*:[1-9][0-9]*$' then raise exception 'Invalid episode'; end if;
        insert into public.watched_episodes(user_id,media_type,tmdb_id,season_number,episode_number)
        values(uid,kind,mid,split_part(ep,':',1)::integer,split_part(ep,':',2)::integer) on conflict do nothing;
      end loop;
    end if;
  end loop;
  if (select count(*) from public.custom_lists where user_id = uid) > 20 then raise exception 'List limit reached'; end if;
end;
$$;

revoke all on function public.library_apply(jsonb), public.library_import(jsonb) from public, anon;
grant execute on function public.library_apply(jsonb), public.library_import(jsonb) to authenticated;

commit;

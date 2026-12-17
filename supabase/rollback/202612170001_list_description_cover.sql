begin;

alter table public.custom_lists drop column if exists cover_path;
alter table public.custom_lists drop column if exists description;

commit;

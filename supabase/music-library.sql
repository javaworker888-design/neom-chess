create table if not exists public.neom_music_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.neom_music_tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  artist text not null default '' check (char_length(artist) <= 100),
  contributor_initial text not null check (char_length(btrim(contributor_initial)) = 1),
  license_name text not null check (char_length(btrim(license_name)) between 2 and 100),
  license_reference text not null check (char_length(btrim(license_reference)) between 12 and 1000),
  rights_confirmed boolean not null default false check (rights_confirmed),
  storage_path text not null unique,
  uploader_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'approved')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null
);

create index if not exists neom_music_tracks_uploader_status_idx
  on public.neom_music_tracks (uploader_id, status, created_at desc);

create or replace function public.is_neom_music_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.neom_music_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_neom_music_admin() from public;
grant execute on function public.is_neom_music_admin() to anon, authenticated;

create or replace function public.neom_music_upload_quota_available()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and (select count(*) from public.neom_music_tracks
      where uploader_id = (select auth.uid())) < 10
    and (select count(*) from public.neom_music_tracks
      where uploader_id = (select auth.uid()) and status = 'pending') < 3;
$$;

revoke all on function public.neom_music_upload_quota_available() from public;
grant execute on function public.neom_music_upload_quota_available() to authenticated;

alter table public.neom_music_admins enable row level security;
alter table public.neom_music_tracks enable row level security;

grant select on public.neom_music_admins to authenticated;
grant select, insert, update, delete on public.neom_music_tracks to authenticated;

drop policy if exists "Admins can read music admins" on public.neom_music_admins;
create policy "Admins can read music admins"
  on public.neom_music_admins for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_neom_music_admin()));

drop policy if exists "Public can read approved tracks and owners their submissions" on public.neom_music_tracks;
drop policy if exists "Contributors and admins can read private submissions" on public.neom_music_tracks;
create policy "Contributors and admins can read private submissions"
  on public.neom_music_tracks for select to authenticated
  using (
    uploader_id = (select auth.uid())
    or (select public.is_neom_music_admin())
  );

drop policy if exists "Signed-in users can submit rights-cleared tracks for review" on public.neom_music_tracks;
create policy "Signed-in users can submit rights-cleared tracks for review"
  on public.neom_music_tracks for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and status = 'pending'
    and rights_confirmed
    and reviewed_at is null
    and reviewed_by is null
    and storage_path like ((select auth.uid())::text || '/%')
    and (select public.neom_music_upload_quota_available())
  );

create or replace view public.neom_approved_music_tracks
with (security_barrier = true)
as
  select id, title, artist, contributor_initial, license_name, license_reference, storage_path, created_at
  from public.neom_music_tracks
  where status = 'approved';

grant select on public.neom_approved_music_tracks to anon, authenticated;

drop policy if exists "Admins can review music submissions" on public.neom_music_tracks;
create policy "Admins can review music submissions"
  on public.neom_music_tracks for update to authenticated
  using ((select public.is_neom_music_admin()))
  with check ((select public.is_neom_music_admin()));

drop policy if exists "Admins can remove music submissions" on public.neom_music_tracks;
create policy "Admins can remove music submissions"
  on public.neom_music_tracks for delete to authenticated
  using ((select public.is_neom_music_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'neom-music',
  'neom-music',
  false,
  20971520,
  array['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/aac', 'audio/flac']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload music into their own folder" on storage.objects;
create policy "Users can upload music into their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'neom-music'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.neom_music_upload_quota_available())
  );

drop policy if exists "Approved music is playable and users can access their submissions" on storage.objects;
create policy "Approved music is playable and users can access their submissions"
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'neom-music'
    and (
      (select public.is_neom_music_admin())
      or exists (
        select 1 from public.neom_approved_music_tracks as track
        where track.storage_path = name
      )
    )
  );

drop policy if exists "Admins can delete stored music" on storage.objects;
create policy "Admins can delete stored music"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'neom-music'
    and (
      (select public.is_neom_music_admin())
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and not exists (
          select 1 from public.neom_music_tracks as track
          where track.storage_path = name
        )
      )
    )
  );

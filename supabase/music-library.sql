create table if not exists public.neom_music_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create unique index if not exists neom_music_admins_single_owner_idx
  on public.neom_music_admins ((true));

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

create table if not exists public.neom_site_settings (
  id smallint primary key default 1 check (id = 1),
  uploads_enabled boolean not null default true,
  announcement text not null default '' check (char_length(announcement) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

insert into public.neom_site_settings (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.neom_music_contributor_restrictions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id)
);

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
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  total_count bigint;
  pending_count bigint;
begin
  if current_user_id is null then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(current_user_id::text, 0)
  );

  if not exists (
    select 1 from public.neom_site_settings
    where id = 1 and uploads_enabled
  ) or exists (
    select 1 from public.neom_music_contributor_restrictions
    where user_id = current_user_id
  ) then
    return false;
  end if;

  select count(*), count(*) filter (where status = 'pending')
  into total_count, pending_count
  from public.neom_music_tracks
  where uploader_id = current_user_id;

  return total_count < 10 and pending_count < 3;
end;
$$;

revoke all on function public.neom_music_upload_quota_available() from public;
grant execute on function public.neom_music_upload_quota_available() to authenticated;

create or replace function public.neom_music_admin_contributors()
returns table (
  user_id uuid,
  email text,
  total_submissions bigint,
  pending_submissions bigint,
  approved_submissions bigint,
  restricted boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    users.id,
    users.email::text,
    count(track.id),
    count(track.id) filter (where track.status = 'pending'),
    count(track.id) filter (where track.status = 'approved'),
    restriction.user_id is not null
  from auth.users as users
  join public.neom_music_tracks as track on track.uploader_id = users.id
  left join public.neom_music_contributor_restrictions as restriction
    on restriction.user_id = users.id
  where (select public.is_neom_music_admin())
  group by users.id, users.email, restriction.user_id
  order by max(track.created_at) desc;
$$;

revoke all on function public.neom_music_admin_contributors() from public;
grant execute on function public.neom_music_admin_contributors() to authenticated;

alter table public.neom_music_admins enable row level security;
alter table public.neom_music_tracks enable row level security;
alter table public.neom_site_settings enable row level security;
alter table public.neom_music_contributor_restrictions enable row level security;

revoke all on public.neom_music_admins from anon, public;
revoke all on public.neom_music_tracks from anon, public;
revoke all on public.neom_site_settings from anon, public;
revoke all on public.neom_music_contributor_restrictions from anon, public;

grant select on public.neom_music_admins to authenticated;
grant select, insert, update, delete on public.neom_music_tracks to authenticated;
grant select on public.neom_site_settings to authenticated;
grant update on public.neom_site_settings to authenticated;
grant select, insert, update, delete on public.neom_music_contributor_restrictions to authenticated;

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

drop policy if exists "Public can read Neom site settings" on public.neom_site_settings;
drop policy if exists "Admins can read Neom site settings" on public.neom_site_settings;
create policy "Admins can read Neom site settings"
  on public.neom_site_settings for select to authenticated
  using ((select public.is_neom_music_admin()));

drop policy if exists "Admins can update Neom site settings" on public.neom_site_settings;
create policy "Admins can update Neom site settings"
  on public.neom_site_settings for update to authenticated
  using ((select public.is_neom_music_admin()))
  with check ((select public.is_neom_music_admin()));

create or replace view public.neom_public_site_settings
with (security_barrier = true)
as
  select id, uploads_enabled, announcement
  from public.neom_site_settings
  where id = 1;

revoke all on public.neom_public_site_settings from public;
grant select on public.neom_public_site_settings to anon, authenticated;

drop policy if exists "Admins can manage contributor restrictions" on public.neom_music_contributor_restrictions;
create policy "Admins can manage contributor restrictions"
  on public.neom_music_contributor_restrictions for all to authenticated
  using ((select public.is_neom_music_admin()))
  with check ((select public.is_neom_music_admin()));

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
  select track.id, track.title, track.artist, track.contributor_initial, track.license_name, track.license_reference, track.storage_path, track.created_at
  from public.neom_music_tracks as track
  where track.status = 'approved'
    and not exists (
      select 1 from public.neom_music_contributor_restrictions as restriction
      where restriction.user_id = track.uploader_id
    );

revoke all on public.neom_approved_music_tracks from public;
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

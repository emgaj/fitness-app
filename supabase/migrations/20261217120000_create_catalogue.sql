-- Create the shared, read-only video catalogue. Unlike public.profiles these
-- tables are not per-person: every signed-in person reads the same rows, and no
-- API role may write them. Rows are curated by migration only, following
-- context/foundation/video-catalogue-rubric.md, so later slices can reference
-- trainers and videos by foreign key.
--
-- Ordered enum labels are deliberate, as in
-- 20260930100000_add_survey_answers_to_profiles.sql. Postgres sorts enum values
-- by creation order, and later insertions require BEFORE/AFTER placement, so the
-- intensity scale is declared from least to greatest now. S-03/S-05 reuse both
-- types for logged sessions.
create type public.workout_type as enum ('cardio', 'strength');
create type public.workout_intensity as enum ('light', 'moderate', 'intense');

create table public.trainers (
  id text primary key,
  display_name text not null,
  created_at timestamptz not null default now(),
  -- snake_case ids match the values already stored in
  -- public.profiles.preferred_trainers by the survey endpoint.
  constraint trainers_id_format
    check (id ~ '^[a-z][a-z0-9]*(_[a-z0-9]+)*$')
);

comment on table public.trainers is
  'Shared, read-only trainer catalogue. Curated by migration only: a new trainer is a new row with a new id, and existing ids are never renamed. Rows are never deleted because videos and survey answers reference them.';

comment on column public.trainers.id is
  'Stable snake_case trainer id, the same value stored in public.profiles.preferred_trainers. Never renamed or reused.';

comment on column public.trainers.display_name is
  'Trainer name as published by the trainer.';

comment on column public.trainers.created_at is
  'Database-owned creation timestamp for the trainer row.';

create table public.videos (
  id text primary key,
  trainer_id text not null references public.trainers(id),
  title text not null,
  url text not null,
  duration_minutes smallint not null,
  type public.workout_type not null,
  intensity public.workout_intensity not null,
  high_impact boolean not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint videos_id_format
    check (id ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
  constraint videos_title_not_blank
    check (btrim(title) <> ''),
  constraint videos_url_https
    check (url ~ '^https://'),
  constraint videos_url_unique
    unique (url),
  constraint videos_duration_minutes_range
    check (duration_minutes between 1 and 180)
);

comment on table public.videos is
  'Shared, read-only video catalogue tagged per context/foundation/video-catalogue-rubric.md. Curated by migration only. A video that disappears or is replaced is retired by setting is_active = false; rows are never deleted because later plan and session rows reference them.';

comment on column public.videos.id is
  'Stable kebab-case video id prefixed with the trainer code (cg-, cf-). Unique across the catalogue and never reused, including after retirement.';

comment on column public.videos.trainer_id is
  'Trainer who published the video. References public.trainers.id.';

comment on column public.videos.title is
  'Video title as published by the trainer. Never blank.';

comment on column public.videos.url is
  'Canonical https URL of the video. Unique so the same video cannot be catalogued twice under different ids.';

comment on column public.videos.duration_minutes is
  'Whole minutes of the full video including warm-up and cool-down, rounded up.';

comment on column public.videos.type is
  'Dominant training effect of the whole video: cardio or strength.';

comment on column public.videos.intensity is
  'Talk-test intensity of the working part of the video. Between two levels, the higher one is tagged.';

comment on column public.videos.high_impact is
  'True when any segment requires jumping and no low-impact alternative is shown on screen. Never proposed to people with impact_allowed = false.';

comment on column public.videos.is_active is
  'False once the video is retired. Retirement replaces deletion.';

comment on column public.videos.created_at is
  'Database-owned creation timestamp for the video row.';

-- Video selection filters active rows by slot (type x intensity) before any
-- duration, impact or trainer filtering, so index exactly that shape.
create index videos_type_intensity_active_idx
  on public.videos (type, intensity)
  where is_active;

-- Enable RLS immediately after creating the tables, before any policy exists,
-- so both stay closed by default for API roles throughout the migration.
alter table public.trainers enable row level security;
alter table public.videos enable row level security;

-- Revoke first, then grant, so the resulting ACL is exactly what this file
-- states (see 20260928095800_lock_down_profiles_grants.sql). Supabase's default
-- privileges in schema public would otherwise leave ALL, including TRUNCATE
-- that RLS cannot filter, on both API roles. authenticated gets SELECT only:
-- there is no client write path to the catalogue.
revoke all on public.trainers from anon, authenticated;
grant select on public.trainers to authenticated;

revoke all on public.videos from anon, authenticated;
grant select on public.videos to authenticated;

-- Anonymous users never read the catalogue. These policies are deliberately
-- redundant behind both RLS deny-by-default and the anon revoke: they document
-- the intent and keep denying if a future migration accidentally grants anon
-- table access.
create policy trainers_anon_select_denied
  on public.trainers
  for select
  to anon
  using (false);

comment on policy trainers_anon_select_denied on public.trainers is
  'Explicit anon denial: redundant with revoked table privileges and RLS deny-by-default, kept as durable documentation and a second layer.';

create policy videos_anon_select_denied
  on public.videos
  for select
  to anon
  using (false);

comment on policy videos_anon_select_denied on public.videos is
  'Explicit anon denial: redundant with revoked table privileges and RLS deny-by-default, kept as durable documentation and a second layer.';

-- Every signed-in person reads the whole shared catalogue; there is no owner
-- column to filter on.
create policy trainers_authenticated_select_all
  on public.trainers
  for select
  to authenticated
  using (true);

comment on policy trainers_authenticated_select_all on public.trainers is
  'The trainer catalogue is shared: every authenticated person can select every row.';

create policy videos_authenticated_select_all
  on public.videos
  for select
  to authenticated
  using (true);

comment on policy videos_authenticated_select_all on public.videos is
  'The video catalogue is shared: every authenticated person can select every row, including retired ones, so references from older plans and sessions still resolve.';

-- No insert, update or delete policy exists on either table, and no API role
-- holds those privileges. Catalogue writes happen only in migrations, which run
-- as the table owner and bypass both layers.

-- Register the trainer ids the survey has stored since S-01 as real rows. The
-- ids are fixed by video-catalogue-rubric.md and never change.
insert into public.trainers (id, display_name)
values
  ('caroline_girvan', 'Caroline Girvan'),
  ('codziennie_fit', 'CodziennieFit');

-- Reconcile the provisional comment from the survey migration now that the
-- trainer table exists.
comment on column public.profiles.preferred_trainers is
  'Skippable setup survey answer. NULL means the question was not asked at the stored survey_version; a skipped answer is stored in-band as {no_preference}. Every other value is a public.trainers.id. Arrays cannot carry foreign keys, so the survey endpoint validates the values against public.trainers.';

-- Store each person's daily proposals so "today's pick" survives reloads and
-- the same row is rendered on every open of the day, and store the person's
-- timezone so "today" is their local date rather than the server's.
--
-- One row per person per local date. The row is written on the first open of
-- the day and rebuilt in place only when the survey is retaken later that day,
-- so the history of past days also feeds the no-repeat ranking.
create table public.day_proposals (
  user_id uuid not null references auth.users(id) on delete cascade,
  local_date date not null,
  type public.workout_type not null,
  intensity public.workout_intensity not null,
  pick_video_id text not null references public.videos(id),
  alt_1_video_id text null references public.videos(id),
  alt_2_video_id text null references public.videos(id),
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, local_date),
  constraint day_proposals_videos_distinct
    check (
      (alt_1_video_id is null or alt_1_video_id <> pick_video_id)
      and (alt_2_video_id is null or alt_2_video_id <> pick_video_id)
      and (alt_1_video_id is null or alt_2_video_id is null or alt_1_video_id <> alt_2_video_id)
    ),
  constraint day_proposals_alternatives_in_order
    check (alt_1_video_id is not null or alt_2_video_id is null)
);

comment on table public.day_proposals is
  'One row per person per local date holding that day''s slot, pick and up to two alternatives. Written on the first open of the day and rebuilt in place when the survey is retaken after generated_at; rows for earlier days are never rewritten.';

comment on column public.day_proposals.user_id is
  'Owner of the row. References auth.users.id; the on-delete cascade keeps account deletion and proposal deletion in one lifecycle.';

comment on column public.day_proposals.local_date is
  'The person''s calendar date in public.profiles.timezone (Europe/Warsaw when that is NULL or invalid), computed by the app.';

comment on column public.day_proposals.type is
  'Workout type of the day''s slot in the person''s week template.';

comment on column public.day_proposals.intensity is
  'Workout intensity of the day''s slot in the person''s week template.';

comment on column public.day_proposals.pick_video_id is
  'The proposed video for the day. References public.videos.id; retired videos keep resolving because videos are never deleted.';

comment on column public.day_proposals.alt_1_video_id is
  'First alternative video, or NULL when the slot has no further eligible video. Distinct from the pick.';

comment on column public.day_proposals.alt_2_video_id is
  'Second alternative video, or NULL when the slot has fewer eligible videos. Only set when alt_1_video_id is set, and distinct from the pick and the first alternative.';

comment on column public.day_proposals.generated_at is
  'When the proposals in this row were last computed. Compared with public.profiles.survey_completed_at to decide whether today''s row must be rebuilt.';

comment on column public.day_proposals.created_at is
  'Database-owned creation timestamp for the row.';

-- Enable RLS immediately after creating the table, before any policy exists,
-- so it stays closed by default for API roles throughout the migration.
alter table public.day_proposals enable row level security;

-- Revoke first, then grant, so the resulting ACL is exactly what this file
-- states (see 20260928095800_lock_down_profiles_grants.sql). Supabase's default
-- privileges in schema public would otherwise leave ALL, including TRUNCATE
-- that RLS cannot filter, on both API roles. authenticated gets no DELETE:
-- rows are removed only by the auth.users cascade.
revoke all on public.day_proposals from anon, authenticated;
grant select, insert, update on public.day_proposals to authenticated;

-- Anonymous users never reach proposal rows. These policies are deliberately
-- redundant behind both RLS deny-by-default and the anon revoke: they document
-- the intent, satisfy the per-role/per-operation convention, and keep denying
-- if a future migration accidentally grants anon table access.
create policy day_proposals_anon_select_denied
  on public.day_proposals
  for select
  to anon
  using (false);

comment on policy day_proposals_anon_select_denied on public.day_proposals is
  'Explicit anon denial: redundant with revoked table privileges and RLS deny-by-default, kept as durable documentation and a second layer.';

create policy day_proposals_anon_insert_denied
  on public.day_proposals
  for insert
  to anon
  with check (false);

comment on policy day_proposals_anon_insert_denied on public.day_proposals is
  'Explicit anon denial: proposals are written only for a signed-in person.';

create policy day_proposals_anon_update_denied
  on public.day_proposals
  for update
  to anon
  using (false)
  with check (false);

comment on policy day_proposals_anon_update_denied on public.day_proposals is
  'Explicit anon denial: anonymous clients cannot read or modify proposal rows even if grants drift later.';

create policy day_proposals_anon_delete_denied
  on public.day_proposals
  for delete
  to anon
  using (false);

comment on policy day_proposals_anon_delete_denied on public.day_proposals is
  'Explicit anon denial: proposal deletion is tied to account deletion, never anonymous clients.';

-- Authenticated users read only their own rows. auth.uid() comes from the JWT
-- sent by the cookie-bound Supabase client.
create policy day_proposals_authenticated_select_own
  on public.day_proposals
  for select
  to authenticated
  using (auth.uid() = user_id);

comment on policy day_proposals_authenticated_select_own on public.day_proposals is
  'Owners can select only rows whose user_id matches auth.uid(); other people''s rows are invisible.';

-- The dashboard creates today's row on the first open of the day, so owners
-- insert their own rows. WITH CHECK stops a row being written for someone else.
create policy day_proposals_authenticated_insert_own
  on public.day_proposals
  for insert
  to authenticated
  with check (auth.uid() = user_id);

comment on policy day_proposals_authenticated_insert_own on public.day_proposals is
  'Owners can insert only rows whose user_id matches auth.uid().';

-- Owners rebuild today's row in place after retaking the survey. WITH CHECK
-- repeats the ownership test so an update cannot reassign the row.
create policy day_proposals_authenticated_update_own
  on public.day_proposals
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

comment on policy day_proposals_authenticated_update_own on public.day_proposals is
  'Owners can update only their own rows, and the WITH CHECK prevents changing user_id to another person.';

-- Proposal rows are history for the no-repeat ranking and are removed only by
-- the auth.users cascade. Redundant with the missing DELETE grant.
create policy day_proposals_authenticated_delete_denied
  on public.day_proposals
  for delete
  to authenticated
  using (false);

comment on policy day_proposals_authenticated_delete_denied on public.day_proposals is
  'Authenticated clients cannot delete proposal rows; account deletion cascades through the auth.users foreign key.';

-- The person's timezone, captured from the browser when the survey is
-- submitted. Nullable: profiles that predate this column, or a browser that
-- sends no valid zone, fall back to Europe/Warsaw in the app.
alter table public.profiles
  add column timezone text null,
  add constraint profiles_timezone_length
    check (timezone is null or char_length(timezone) between 1 and 64);

comment on column public.profiles.timezone is
  'IANA timezone name (for example Europe/Warsaw) captured from the browser by the survey and validated by the app before it is saved. NULL means no valid zone is known; the app then uses Europe/Warsaw to compute the person''s local date.';

-- No grant change for profiles: the existing table-level UPDATE grant and
-- profiles_authenticated_update_own already let a person set only their own
-- timezone, as with the survey columns in
-- 20260930100000_add_survey_answers_to_profiles.sql.

-- Store the workouts a person did outside the catalogue, and remember why a
-- stored day advised rest.
--
-- One row per person per local date: an own workout is that day's session,
-- whatever was proposed or answered. There is deliberately no foreign key to
-- public.day_proposals, because a workout can be logged for a day on which
-- nothing was proposed.
create table public.own_workouts (
  user_id uuid not null references auth.users(id) on delete cascade,
  local_date date not null,
  type public.workout_type not null,
  intensity public.workout_intensity not null,
  logged_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, local_date)
);

-- Enable RLS immediately after creating the table, before any policy exists,
-- so it stays closed by default for API roles throughout the migration.
alter table public.own_workouts enable row level security;

comment on table public.own_workouts is
  'One row per person per local date holding a workout they did outside the catalogue. It replaces that day''s proposed session. It can be replaced or removed. The app, not the database, limits which days can be logged.';

comment on column public.own_workouts.user_id is
  'Owner of the row. References auth.users.id; the on-delete cascade keeps account deletion and workout deletion in one lifecycle.';

comment on column public.own_workouts.local_date is
  'The person''s local calendar date on which the workout was done. The day may have no proposal.';

comment on column public.own_workouts.type is
  'Cardio or strength, as stated by the person.';

comment on column public.own_workouts.intensity is
  'Light, moderate or intense, as stated by the person.';

comment on column public.own_workouts.logged_at is
  'When the current entry was saved. Set by the app again when the entry is replaced.';

comment on column public.own_workouts.created_at is
  'Database-owned creation timestamp for the row.';

-- Revoke first, then grant, so the resulting ACL is exactly what this file
-- states (see 20260928095800_lock_down_profiles_grants.sql). Supabase's default
-- privileges in schema public would otherwise leave ALL, including TRUNCATE
-- that RLS cannot filter, on both API roles. Unlike the other personal tables,
-- authenticated gets DELETE: a workout logged by mistake can be removed.
revoke all on public.own_workouts from anon, authenticated;
grant select, insert, update, delete on public.own_workouts to authenticated;

-- Anonymous users never reach own workouts. These policies are deliberately
-- redundant behind both RLS deny-by-default and the anon revoke: they document
-- the intent, satisfy the per-role/per-operation convention, and keep denying
-- if a future migration accidentally grants anon table access.
create policy own_workouts_anon_select_denied
  on public.own_workouts
  for select
  to anon
  using (false);

comment on policy own_workouts_anon_select_denied on public.own_workouts is
  'Explicit anon denial: redundant with revoked table privileges and RLS deny-by-default, kept as durable documentation and a second layer.';

create policy own_workouts_anon_insert_denied
  on public.own_workouts
  for insert
  to anon
  with check (false);

comment on policy own_workouts_anon_insert_denied on public.own_workouts is
  'Explicit anon denial: workouts are logged only for a signed-in person.';

create policy own_workouts_anon_update_denied
  on public.own_workouts
  for update
  to anon
  using (false)
  with check (false);

comment on policy own_workouts_anon_update_denied on public.own_workouts is
  'Explicit anon denial: anonymous clients cannot read or modify workouts even if grants drift later.';

create policy own_workouts_anon_delete_denied
  on public.own_workouts
  for delete
  to anon
  using (false);

comment on policy own_workouts_anon_delete_denied on public.own_workouts is
  'Explicit anon denial: only the owner removes a workout, never anonymous clients.';

-- Authenticated users reach only their own rows. auth.uid() comes from the JWT
-- sent by the cookie-bound Supabase client.
create policy own_workouts_authenticated_select_own
  on public.own_workouts
  for select
  to authenticated
  using (auth.uid() = user_id);

comment on policy own_workouts_authenticated_select_own on public.own_workouts is
  'Owners can select only rows whose user_id matches auth.uid(); other people''s rows are invisible.';

create policy own_workouts_authenticated_insert_own
  on public.own_workouts
  for insert
  to authenticated
  with check (auth.uid() = user_id);

comment on policy own_workouts_authenticated_insert_own on public.own_workouts is
  'Owners can insert only rows whose user_id matches auth.uid().';

-- WITH CHECK repeats the ownership test so an update cannot reassign the row.
create policy own_workouts_authenticated_update_own
  on public.own_workouts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

comment on policy own_workouts_authenticated_update_own on public.own_workouts is
  'Owners can update only their own rows, and the WITH CHECK prevents changing user_id to another person.';

create policy own_workouts_authenticated_delete_own
  on public.own_workouts
  for delete
  to authenticated
  using (auth.uid() = user_id);

comment on policy own_workouts_authenticated_delete_own on public.own_workouts is
  'Owners can delete only rows whose user_id matches auth.uid().';

-- Why a stored day advised rest. The codes come from
-- context/foundation/coaching-week-spec.md (M1, M2). Nothing ties a code to the
-- row's type and intensity: the Worker released before this column rewrites
-- those two without knowing it, so such a constraint would break a rollback.
alter table public.day_proposals
  add column rest_reason text null
  constraint day_proposals_rest_reason_known
    check (rest_reason in ('off_plan_run_intense', 'off_plan_run_long'));

comment on column public.day_proposals.rest_reason is
  'Reason code when the day advised rest; the videos are then the light alternative on offer. NULL for a normal session.';

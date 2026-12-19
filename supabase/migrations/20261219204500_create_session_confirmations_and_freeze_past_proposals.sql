-- Store each person's answer to "did this session happen?", and make the
-- proposal that an answer refers to unchangeable once its day has passed.
--
-- One row per person per proposed day. The workout type and intensity are
-- deliberately not copied here: they stay only in public.day_proposals, which
-- is why past proposals must not change after they have been answered.
create table public.session_confirmations (
  user_id uuid not null,
  local_date date not null,
  happened boolean not null,
  answered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, local_date),
  foreign key (user_id, local_date)
    references public.day_proposals (user_id, local_date) on delete cascade
);

-- Enable RLS immediately after creating the table, before any policy exists,
-- so it stays closed by default for API roles throughout the migration.
alter table public.session_confirmations enable row level security;

comment on table public.session_confirmations is
  'One row per person per proposed day holding whether that day''s session happened. An answer can be corrected. The app, not the database, limits which days can be answered; type and intensity are read from public.day_proposals.';

comment on column public.session_confirmations.user_id is
  'Owner of the row. With local_date it references public.day_proposals, whose auth.users cascade also removes the answers when the account is deleted.';

comment on column public.session_confirmations.local_date is
  'The proposed day the answer is about, equal to public.day_proposals.local_date. A day without a proposal cannot be answered.';

comment on column public.session_confirmations.happened is
  'TRUE when the person says the session happened, FALSE when they say it did not. A missing row means no answer.';

comment on column public.session_confirmations.answered_at is
  'When the current answer was given. Set by the app again when the answer is corrected.';

comment on column public.session_confirmations.created_at is
  'Database-owned creation timestamp for the row.';

-- Revoke first, then grant, so the resulting ACL is exactly what this file
-- states (see 20260928095800_lock_down_profiles_grants.sql). Supabase's default
-- privileges in schema public would otherwise leave ALL, including TRUNCATE
-- that RLS cannot filter, on both API roles. authenticated gets no DELETE:
-- an answer is corrected with an update and removed only by the cascade.
revoke all on public.session_confirmations from anon, authenticated;
grant select, insert, update on public.session_confirmations to authenticated;

-- Anonymous users never reach answers. These policies are deliberately
-- redundant behind both RLS deny-by-default and the anon revoke: they document
-- the intent, satisfy the per-role/per-operation convention, and keep denying
-- if a future migration accidentally grants anon table access.
create policy session_confirmations_anon_select_denied
  on public.session_confirmations
  for select
  to anon
  using (false);

comment on policy session_confirmations_anon_select_denied on public.session_confirmations is
  'Explicit anon denial: redundant with revoked table privileges and RLS deny-by-default, kept as durable documentation and a second layer.';

create policy session_confirmations_anon_insert_denied
  on public.session_confirmations
  for insert
  to anon
  with check (false);

comment on policy session_confirmations_anon_insert_denied on public.session_confirmations is
  'Explicit anon denial: answers are written only for a signed-in person.';

create policy session_confirmations_anon_update_denied
  on public.session_confirmations
  for update
  to anon
  using (false)
  with check (false);

comment on policy session_confirmations_anon_update_denied on public.session_confirmations is
  'Explicit anon denial: anonymous clients cannot read or modify answers even if grants drift later.';

create policy session_confirmations_anon_delete_denied
  on public.session_confirmations
  for delete
  to anon
  using (false);

comment on policy session_confirmations_anon_delete_denied on public.session_confirmations is
  'Explicit anon denial: answer deletion is tied to account deletion, never anonymous clients.';

-- Authenticated users read only their own rows. auth.uid() comes from the JWT
-- sent by the cookie-bound Supabase client.
create policy session_confirmations_authenticated_select_own
  on public.session_confirmations
  for select
  to authenticated
  using (auth.uid() = user_id);

comment on policy session_confirmations_authenticated_select_own on public.session_confirmations is
  'Owners can select only rows whose user_id matches auth.uid(); other people''s rows are invisible.';

-- WITH CHECK stops an answer being written for someone else. The foreign key
-- alone would not: it only requires that the other person has a proposal.
create policy session_confirmations_authenticated_insert_own
  on public.session_confirmations
  for insert
  to authenticated
  with check (auth.uid() = user_id);

comment on policy session_confirmations_authenticated_insert_own on public.session_confirmations is
  'Owners can insert only rows whose user_id matches auth.uid().';

-- Owners correct an answer in place. WITH CHECK repeats the ownership test so
-- an update cannot reassign the row.
create policy session_confirmations_authenticated_update_own
  on public.session_confirmations
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

comment on policy session_confirmations_authenticated_update_own on public.session_confirmations is
  'Owners can update only their own rows, and the WITH CHECK prevents changing user_id to another person.';

-- Redundant with the missing DELETE grant.
create policy session_confirmations_authenticated_delete_denied
  on public.session_confirmations
  for delete
  to authenticated
  using (false);

comment on policy session_confirmations_authenticated_delete_denied on public.session_confirmations is
  'Authenticated clients cannot delete answers; account deletion cascades through public.day_proposals.';

-- Freeze proposals outside yesterday to tomorrow in UTC. Time zones span
-- UTC-12 to UTC+14, so a person's local date is always within one day of the
-- UTC date and the app's own write of today's row is never refused. The
-- database does not use the person's timezone, so a row can stay writable for
-- up to two days after its local date. Reading is not limited.
alter policy day_proposals_authenticated_insert_own
  on public.day_proposals
  with check (
    auth.uid() = user_id
    and local_date between (now() at time zone 'utc')::date - 1
                       and (now() at time zone 'utc')::date + 1
  );

comment on policy day_proposals_authenticated_insert_own on public.day_proposals is
  'Owners can insert only rows whose user_id matches auth.uid() and whose local_date is within one day of the current UTC date.';

-- USING freezes rows that are already old; WITH CHECK stops a current row
-- being moved to a date outside the window.
alter policy day_proposals_authenticated_update_own
  on public.day_proposals
  using (
    auth.uid() = user_id
    and local_date between (now() at time zone 'utc')::date - 1
                       and (now() at time zone 'utc')::date + 1
  )
  with check (
    auth.uid() = user_id
    and local_date between (now() at time zone 'utc')::date - 1
                       and (now() at time zone 'utc')::date + 1
  );

comment on policy day_proposals_authenticated_update_own on public.day_proposals is
  'Owners can update only their own rows whose local_date is within one day of the current UTC date, so past proposals are frozen. The WITH CHECK prevents changing user_id to another person or moving a row outside that window.';

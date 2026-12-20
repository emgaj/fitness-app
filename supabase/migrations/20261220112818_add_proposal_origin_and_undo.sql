-- Remember how a stored day's session came about, and let a person undo a path
-- they chose on an unplanned day.
--
-- The default describes a planned session: that is what every existing row is,
-- and what the Worker released before these columns writes without naming them.
-- Nothing ties origin to type, intensity or rest_reason: that Worker rewrites
-- those columns without knowing origin, so such a constraint would break a
-- rollback.
--
-- A CHECK whose result is NULL passes. day_proposals_moved_from_only_when_moved
-- therefore never compares a nullable value, and it is what refuses a move
-- without a source day; day_proposals_moved_from_later_same_week judges only
-- rows that have one. Weeks run from Monday to Sunday, so a later day at most 6
-- days away is in the same week exactly when its ISO weekday is greater.
alter table public.day_proposals
  add column origin text not null default 'planned',
  add column moved_from date null,
  add constraint day_proposals_origin_known
    check (origin in ('planned', 'moved', 'one_off')),
  add constraint day_proposals_moved_from_only_when_moved
    check ((origin = 'moved') = (moved_from is not null)),
  add constraint day_proposals_moved_from_later_same_week
    check (
      moved_from - local_date between 1 and 6
      and extract(isodow from moved_from) > extract(isodow from local_date)
    );

comment on column public.day_proposals.origin is
  'How the day''s session came about: planned (from the week template), moved (a later session of the same week done on this day instead) or one_off (an extra session). The person chooses moved and one_off on an unplanned day.';

comment on column public.day_proposals.moved_from is
  'The planned day that a moved session was taken from: a later day of the same Monday-to-Sunday week as local_date. Set exactly when origin is moved, otherwise NULL.';

comment on table public.day_proposals is
  'One row per person per local date holding that day''s slot, origin, pick and up to two alternatives. A planned row is written on the first open of the day and rebuilt in place when the survey is retaken after generated_at. A moved or one-off row is written when the person chooses that path, and can be deleted while its local_date is within one day of the current UTC date. Rows for earlier days are never rewritten or deleted, except with the account.';

-- Revoke first, then grant, so the resulting ACL is exactly what this file
-- states. DELETE is new for authenticated; the policy below narrows it to paths
-- that the person chose.
revoke all on public.day_proposals from anon, authenticated;
grant select, insert, update, delete on public.day_proposals to authenticated;

-- Undoing a chosen path deletes its row. Planned rows stay, because they are
-- history for the no-repeat ranking. The date window is the one that freezes
-- past proposals for insert and update.
--
-- public.session_confirmations references this table with on delete cascade, so
-- undoing a path also removes the answer about that day, if there is one. The
-- person still cannot delete an answer on its own.
drop policy day_proposals_authenticated_delete_denied on public.day_proposals;

create policy day_proposals_authenticated_delete_own_chosen
  on public.day_proposals
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    and local_date between (now() at time zone 'utc')::date - 1
                       and (now() at time zone 'utc')::date + 1
    and origin <> 'planned'
  );

comment on policy day_proposals_authenticated_delete_own_chosen on public.day_proposals is
  'Owners can delete only their own rows whose origin is not planned and whose local_date is within one day of the current UTC date. The cascade also removes the answer in public.session_confirmations for that day.';

-- The policy itself does not change; its comment said that only account
-- deletion removes proposals.
comment on policy day_proposals_anon_delete_denied on public.day_proposals is
  'Explicit anon denial: only the owner undoes a chosen path, never anonymous clients.';

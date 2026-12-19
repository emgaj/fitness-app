-- Refuse nested weekday lists in the survey answers.
--
-- A signed-in person may update their own row directly through the API, so the
-- survey endpoint's validation is not enough. The existing constraints accept
-- a nested list such as {{mon},{wed}}: cardinality(), array_is_distinct() and
-- <@ look only at the elements and ignore the nesting. The app then reads a
-- list of lists, cannot find the days in it, and shows a week with missing or
-- wrong sessions and no error.
--
-- array_ndims() is 1 for a flat list. An empty list gives NULL, which a CHECK
-- accepts; profiles_training_days_five_distinct and
-- profiles_intense_days_two_of_training_days already refuse empty lists.
--
-- Adding a constraint validates the existing rows. If one is nested, this
-- migration fails as a whole and changes nothing.
alter table public.profiles
  add constraint profiles_training_days_flat
    check (training_days is null or array_ndims(training_days) = 1),
  add constraint profiles_intense_days_flat
    check (intense_days is null or array_ndims(intense_days) = 1);

comment on constraint profiles_training_days_flat on public.profiles is
  'training_days is a flat list. A nested list passes the count and distinctness rules, but the app cannot read it.';

comment on constraint profiles_intense_days_flat on public.profiles is
  'intense_days is a flat list. A nested list passes the count and membership rules, but the app cannot read it.';

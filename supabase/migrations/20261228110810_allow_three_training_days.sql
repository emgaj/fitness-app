-- Allow a training week of three days as well as four and five (roadmap S-12).
--
-- A three-day week has one intense day; four and five days still have two. The
-- rule for intense_days therefore depends on the number of training days, and
-- its new name no longer says "two". A wrong number of training days asks for
-- two intense days, so such a row breaks only the rule for training_days.
--
-- Every row that satisfied the old rules satisfies the new ones, so the app
-- that is live while this is applied keeps working.
alter table public.profiles
  drop constraint profiles_training_days_count_distinct,
  drop constraint profiles_intense_days_two_of_training_days,
  add constraint profiles_training_days_count_distinct
    check (
      training_days is null
      or (
        cardinality(training_days) in (3, 4, 5)
        and public.array_is_distinct(training_days)
      )
    ),
  add constraint profiles_intense_days_count_of_training_days
    check (
      intense_days is null
      or (
        training_days is not null
        and cardinality(intense_days) = case when cardinality(training_days) = 3 then 1 else 2 end
        and public.array_is_distinct(intense_days)
        and intense_days <@ training_days
      )
    );

comment on column public.profiles.training_days is
  'Blocking setup survey answer: three, four or five different planned training weekdays. NULL means the question was not asked at the stored survey_version.';

comment on column public.profiles.intense_days is
  'Blocking setup survey answer formerly named high_energy_days in survey-spec.md: one of training_days in a three-day week, otherwise exactly two. It is only written in the same UPDATE as training_days so retaking the survey cannot leave hard days outside the newly chosen training days.';

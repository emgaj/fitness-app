-- Allow a training week of four days as well as five (roadmap S-11).
--
-- The number of days is the length of training_days and has no column of its
-- own. The rule for intense_days stays: a four-day week also has exactly two.
-- Three days stay refused until the app can plan them (S-12). The new name
-- carries no number, so that change can keep it.
--
-- Every row that satisfied the old rule satisfies the new one, so the app that
-- is live while this is applied keeps working.
alter table public.profiles
  drop constraint profiles_training_days_five_distinct,
  add constraint profiles_training_days_count_distinct
    check (
      training_days is null
      or (
        cardinality(training_days) in (4, 5)
        and public.array_is_distinct(training_days)
      )
    );

comment on column public.profiles.training_days is
  'Blocking setup survey answer: four or five different planned training weekdays. NULL means the question was not asked at the stored survey_version.';

comment on column public.profiles.intense_days is
  'Blocking setup survey answer formerly named high_energy_days in survey-spec.md: exactly two of training_days. It is only written in the same UPDATE as training_days so retaking the survey cannot leave hard days outside the newly chosen training days.';

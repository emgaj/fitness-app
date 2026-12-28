import React, { useMemo, useState, useSyncExternalStore } from "react";
import { CircleAlert, Dumbbell } from "lucide-react";
import { ServerError } from "@/components/auth/ServerError";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { WEEKDAY_LABELS } from "@/lib/copy";
import { focusOutline } from "@/lib/styles";
import { cn } from "@/lib/utils";
import {
  NO_PREFERENCE,
  SAVED_TRAINERS_UNKNOWN_FIELD,
  SURVEY_ACTIVITY_LEVELS,
  SURVEY_BLOCKING_FIELDS,
  SURVEY_EXPERIENCE_LEVELS,
  SURVEY_GOALS,
  SURVEY_SESSION_MINUTES,
  TRAINING_DAY_COUNTS,
  WEEKDAY_ORDER,
  intenseDayCount,
  type SurveyActivityLevel,
  type SurveyAnswers,
  type SurveyExperience,
  type SurveyGoal,
  type SurveySessionMinutes,
  type Trainer,
  type Weekday,
} from "@/types";

export type SurveyFormInitialAnswers = Partial<{
  [Field in keyof SurveyAnswers]: SurveyAnswers[Field] | null;
}>;

interface Props {
  initialAnswers?: SurveyFormInitialAnswers;
  trainerOptions: Trainer[];
  // True when the saved answers could not be loaded, so the form cannot show which trainers are saved.
  savedTrainersUnknown?: boolean;
  serverError?: string | null;
}

type BlockingField = (typeof SURVEY_BLOCKING_FIELDS)[number];
type FieldErrors = Partial<Record<BlockingField, string>>;
type ImpactAllowedValue = "" | "true" | "false";

const NO_PREFERENCE_LABEL = "No preference";
const REQUIRED_SECTION_COUNT = 4;
const MAX_TRAINING_DAYS = Math.max(...TRAINING_DAY_COUNTS);

const QUESTION_TEXT = {
  goal: "What are you training for?",
  activity_last_month: "Over the last month, how many days a week did you actually train?",
  cardio_experience: "How much cardio have you been doing?",
  strength_experience: "How much strength training have you been doing?",
  training_days: "Which three to five days do you plan to train?",
  preferred_trainers: "Any trainers you prefer?",
  session_minutes: "How long is a realistic session for you?",
  impact_allowed: "Can you jump where you train?",
  intense_days: "Which of your training days do you have the most in you?",
} as const;

const GOAL_LABELS: Record<SurveyGoal, string> = {
  weight_loss: "Weight loss",
  healthy_lifestyle: "Healthy lifestyle",
  strength: "Strength",
};

const ACTIVITY_LEVEL_LABELS: Record<SurveyActivityLevel, string> = {
  "0": "Not at all",
  under_1: "Less than once a week",
  "1_2": "1–2 days a week",
  "3_4": "3–4 days a week",
  "5_plus": "5 or more days a week",
};

const EXPERIENCE_LABELS: Record<SurveyExperience, string> = {
  none: "None",
  occasional: "Occasional",
  regular_under_6m: "Regular, less than 6 months",
  regular_6m_plus: "Regular, 6 months or more",
};

const SESSION_MINUTES_LABELS: Record<SurveySessionMinutes, string> = {
  "20": "20 minutes",
  "30": "30 minutes",
  "45": "45 minutes",
  "60_plus": "60 minutes or more",
};

export default function SurveyForm({
  initialAnswers = {},
  trainerOptions,
  savedTrainersUnknown = false,
  serverError,
}: Props) {
  // The hidden timezone field is rendered from React state, never written to the DOM by hand: a submit with
  // validation errors re-renders the form, which would reset a hand-set value back to its defaultValue. The
  // server snapshot is "" so hydration matches the server markup; the browser's zone replaces it right after.
  const timezone = useSyncExternalStore(subscribeToNothing, browserTimezone, () => "");
  const trainerChoices = useMemo<Trainer[]>(
    () => [...trainerOptions, { id: NO_PREFERENCE, display_name: NO_PREFERENCE_LABEL }],
    [trainerOptions],
  );

  const [goal, setGoal] = useState<SurveyGoal | "">(initialAnswers.goal ?? "weight_loss");
  const [activityLastMonth, setActivityLastMonth] = useState<SurveyActivityLevel | "">(
    initialAnswers.activity_last_month ?? "",
  );
  const [cardioExperience, setCardioExperience] = useState<SurveyExperience | "">(
    initialAnswers.cardio_experience ?? "",
  );
  const [strengthExperience, setStrengthExperience] = useState<SurveyExperience | "">(
    initialAnswers.strength_experience ?? "",
  );
  const [trainingDays, setTrainingDays] = useState<Weekday[]>(initialAnswers.training_days ?? []);
  const [intenseDays, setIntenseDays] = useState<Weekday[]>(initialAnswers.intense_days ?? []);
  const [sessionMinutes, setSessionMinutes] = useState<SurveySessionMinutes | "">(initialAnswers.session_minutes ?? "");
  const [impactAllowed, setImpactAllowed] = useState<ImpactAllowedValue>(
    getInitialImpactAllowed(initialAnswers.impact_allowed),
  );
  const [preferredTrainers, setPreferredTrainers] = useState<string[]>(() =>
    getInitialTrainerSelection(initialAnswers.preferred_trainers, trainerOptions),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  // Without a trainer list the saved trainers cannot be shown, so they are resubmitted unchanged
  // unless the person picks "No preference" on purpose.
  const keptSavedTrainers =
    trainerOptions.length === 0 && !preferredTrainers.includes(NO_PREFERENCE)
      ? (initialAnswers.preferred_trainers ?? []).filter((trainerId) => trainerId !== NO_PREFERENCE)
      : [];

  const completedRequiredSections = useMemo(() => {
    const completed = [
      goal === "weight_loss",
      isEnumValue(activityLastMonth, SURVEY_ACTIVITY_LEVELS) &&
        isEnumValue(cardioExperience, SURVEY_EXPERIENCE_LEVELS) &&
        isEnumValue(strengthExperience, SURVEY_EXPERIENCE_LEVELS),
      isValidTrainingDays(trainingDays) &&
        isValidIntenseDays(intenseDays, trainingDays) &&
        isEnumValue(sessionMinutes, SURVEY_SESSION_MINUTES),
      impactAllowed === "true" || impactAllowed === "false",
    ].filter(Boolean).length;

    return completed;
  }, [
    activityLastMonth,
    cardioExperience,
    goal,
    impactAllowed,
    intenseDays,
    sessionMinutes,
    strengthExperience,
    trainingDays,
  ]);

  const progressValue = (completedRequiredSections / REQUIRED_SECTION_COUNT) * 100;
  const intenseDaysDisabled = !TRAINING_DAY_COUNTS.includes(trainingDays.length);
  const trainingDaysFull = trainingDays.length >= MAX_TRAINING_DAYS;
  const intenseCount = intenseDayCount(trainingDays.length);
  const intenseDaysFull = intenseDays.length >= intenseCount;
  const errorCount = Object.values(errors).filter(Boolean).length;

  function validate(): FieldErrors {
    const next: FieldErrors = {};

    if (!isEnumValue(goal, SURVEY_GOALS)) {
      next.goal = "Choose the goal you want to train for.";
    } else if (goal !== "weight_loss") {
      next.goal = "Weight loss is the only goal supported in this version.";
    }

    if (!isEnumValue(activityLastMonth, SURVEY_ACTIVITY_LEVELS)) {
      next.activity_last_month = "Choose how often you trained in the last month.";
    }

    if (!isEnumValue(cardioExperience, SURVEY_EXPERIENCE_LEVELS)) {
      next.cardio_experience = "Choose your cardio training experience.";
    }

    if (!isEnumValue(strengthExperience, SURVEY_EXPERIENCE_LEVELS)) {
      next.strength_experience = "Choose your strength training experience.";
    }

    if (!isEnumValue(sessionMinutes, SURVEY_SESSION_MINUTES)) {
      next.session_minutes = "Choose how long each session can be.";
    }

    if (!isValidTrainingDays(trainingDays)) {
      // How many intense days are right depends on the training days, so they are not judged yet.
      next.training_days = "Choose three to five different training days.";
    } else if (intenseDays.length !== intenseCount) {
      next.intense_days = intenseCount === 1 ? "Choose exactly one intense day." : "Choose exactly two intense days.";
    } else if (!isValidIntenseDays(intenseDays, trainingDays)) {
      next.intense_days =
        intenseCount === 1
          ? "Your intense day must be one of your training days."
          : "Intense days must be two of your training days.";
    }

    if (impactAllowed !== "true" && impactAllowed !== "false") {
      next.impact_allowed = "Choose whether high-impact movement is allowed.";
    }

    setErrors(next);
    return next;
  }

  function clearError(field: BlockingField) {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    const nextErrors = validate();
    const firstInvalidField = SURVEY_BLOCKING_FIELDS.find((field) => nextErrors[field]);

    if (firstInvalidField) {
      event.preventDefault();
      document.getElementById(firstInvalidField)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function updateTrainingDay(day: Weekday, checked: boolean) {
    const nextTrainingDays = checked
      ? sortWeekdays([...trainingDays, day])
      : trainingDays.filter((selectedDay) => selectedDay !== day);

    setTrainingDays(nextTrainingDays);
    setIntenseDays((current) => current.filter((selectedDay) => nextTrainingDays.includes(selectedDay)));
    clearError("training_days");
    clearError("intense_days");
  }

  function updateIntenseDay(day: Weekday, checked: boolean) {
    setIntenseDays((current) =>
      checked ? sortWeekdays([...current, day]) : current.filter((selectedDay) => selectedDay !== day),
    );
    clearError("intense_days");
  }

  function updatePreferredTrainer(trainerId: string, checked: boolean) {
    setPreferredTrainers((current) => {
      if (trainerId === NO_PREFERENCE) {
        return checked ? [NO_PREFERENCE] : [];
      }

      const withoutNoPreference = current.filter((id) => id !== NO_PREFERENCE);
      return checked
        ? sortTrainers([...withoutNoPreference, trainerId], trainerOptions)
        : withoutNoPreference.filter((id) => id !== trainerId);
    });
  }

  return (
    <form method="POST" action="/api/survey" className="space-y-6" onSubmit={handleSubmit} noValidate>
      <input type="hidden" name="timezone" value={timezone} />
      {savedTrainersUnknown ? <input type="hidden" name={SAVED_TRAINERS_UNKNOWN_FIELD} value="true" /> : null}
      <ServerError message={serverError} />

      <div className="bg-secondary text-secondary-foreground rounded-[20px] p-4">
        <div className="mb-2.5 flex items-center justify-between gap-4 text-[15px]">
          <p className="font-bold">Required progress</p>
          <p>
            {completedRequiredSections} of {REQUIRED_SECTION_COUNT} sections
          </p>
        </div>
        <Progress
          value={progressValue}
          aria-label="Required survey sections completed"
          className="border-border bg-background [&_[data-slot=progress-indicator]]:bg-primary h-3 border-2"
        />
      </div>

      <SurveySection title="Your goal" description="Required">
        <RadioQuestion id="goal" question={QUESTION_TEXT.goal} error={errors.goal}>
          <RadioGroup
            name="goal"
            value={goal}
            onValueChange={(value) => {
              if (isEnumValue(value, SURVEY_GOALS)) {
                setGoal(value);
                clearError("goal");
              }
            }}
          >
            {SURVEY_GOALS.map((option) => (
              <RadioOption
                key={option}
                id={`goal-${option}`}
                value={option}
                label={GOAL_LABELS[option]}
                disabled={option !== "weight_loss"}
                soon={option !== "weight_loss"}
              />
            ))}
          </RadioGroup>
        </RadioQuestion>
      </SurveySection>

      <SurveySection title="Your recent training" description="Required">
        <RadioQuestion
          id="activity_last_month"
          question={QUESTION_TEXT.activity_last_month}
          error={errors.activity_last_month}
        >
          <RadioGroup
            name="activity_last_month"
            value={activityLastMonth}
            onValueChange={(value) => {
              if (isEnumValue(value, SURVEY_ACTIVITY_LEVELS)) {
                setActivityLastMonth(value);
                clearError("activity_last_month");
              }
            }}
          >
            {SURVEY_ACTIVITY_LEVELS.map((option) => (
              <RadioOption
                key={option}
                id={`activity-last-month-${option}`}
                value={option}
                label={ACTIVITY_LEVEL_LABELS[option]}
              />
            ))}
          </RadioGroup>
        </RadioQuestion>

        <RadioQuestion
          id="cardio_experience"
          question={QUESTION_TEXT.cardio_experience}
          error={errors.cardio_experience}
        >
          <RadioGroup
            name="cardio_experience"
            value={cardioExperience}
            onValueChange={(value) => {
              if (isEnumValue(value, SURVEY_EXPERIENCE_LEVELS)) {
                setCardioExperience(value);
                clearError("cardio_experience");
              }
            }}
          >
            {SURVEY_EXPERIENCE_LEVELS.map((option) => (
              <RadioOption
                key={option}
                id={`cardio-experience-${option}`}
                value={option}
                label={EXPERIENCE_LABELS[option]}
              />
            ))}
          </RadioGroup>
        </RadioQuestion>

        <RadioQuestion
          id="strength_experience"
          question={QUESTION_TEXT.strength_experience}
          error={errors.strength_experience}
        >
          <RadioGroup
            name="strength_experience"
            value={strengthExperience}
            onValueChange={(value) => {
              if (isEnumValue(value, SURVEY_EXPERIENCE_LEVELS)) {
                setStrengthExperience(value);
                clearError("strength_experience");
              }
            }}
          >
            {SURVEY_EXPERIENCE_LEVELS.map((option) => (
              <RadioOption
                key={option}
                id={`strength-experience-${option}`}
                value={option}
                label={EXPERIENCE_LABELS[option]}
              />
            ))}
          </RadioGroup>
        </RadioQuestion>
      </SurveySection>

      <SurveySection title="Your week" description="Required">
        <CheckboxQuestion
          id="training_days"
          question={QUESTION_TEXT.training_days}
          error={errors.training_days}
          note={trainingDaysNote(trainingDays.length)}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {WEEKDAY_ORDER.map((day) => (
              <CheckboxOption
                key={day}
                id={`training-day-${day}`}
                name="training_days"
                value={day}
                label={WEEKDAY_LABELS[day]}
                checked={trainingDays.includes(day)}
                disabled={trainingDaysFull && !trainingDays.includes(day)}
                onCheckedChange={(checked) => {
                  updateTrainingDay(day, checked);
                }}
                error={errors.training_days}
              />
            ))}
          </div>
        </CheckboxQuestion>

        <CheckboxQuestion
          id="intense_days"
          question={QUESTION_TEXT.intense_days}
          error={errors.intense_days}
          disabledReason={
            intenseDaysDisabled
              ? "Choose at least three training days first. Then pick one of them for a harder session, or two if you train four or five days."
              : undefined
          }
          note={intenseDaysDisabled ? undefined : intenseDaysNote(intenseDays.length, intenseCount)}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {trainingDays.map((day) => (
              <CheckboxOption
                key={day}
                id={`intense-day-${day}`}
                name="intense_days"
                value={day}
                label={WEEKDAY_LABELS[day]}
                checked={intenseDays.includes(day)}
                disabled={intenseDaysDisabled || (intenseDaysFull && !intenseDays.includes(day))}
                onCheckedChange={(checked) => {
                  updateIntenseDay(day, checked);
                }}
                error={errors.intense_days}
              />
            ))}
          </div>
        </CheckboxQuestion>

        <RadioQuestion id="session_minutes" question={QUESTION_TEXT.session_minutes} error={errors.session_minutes}>
          <RadioGroup
            name="session_minutes"
            value={sessionMinutes}
            onValueChange={(value) => {
              if (isEnumValue(value, SURVEY_SESSION_MINUTES)) {
                setSessionMinutes(value);
                clearError("session_minutes");
              }
            }}
          >
            {SURVEY_SESSION_MINUTES.map((option) => (
              <RadioOption
                key={option}
                id={`session-minutes-${option}`}
                value={option}
                label={SESSION_MINUTES_LABELS[option]}
              />
            ))}
          </RadioGroup>
        </RadioQuestion>
      </SurveySection>

      <SurveySection title="Your space" description="Required">
        <RadioQuestion id="impact_allowed" question={QUESTION_TEXT.impact_allowed} error={errors.impact_allowed}>
          <RadioGroup
            name="impact_allowed"
            value={impactAllowed}
            onValueChange={(value) => {
              if (value === "true" || value === "false") {
                setImpactAllowed(value);
                clearError("impact_allowed");
              }
            }}
          >
            <RadioOption id="impact-allowed-yes" value="true" label="Yes" />
            <RadioOption id="impact-allowed-no" value="false" label="No" />
          </RadioGroup>
        </RadioQuestion>
      </SurveySection>

      <SurveySection
        title="Your trainers"
        description="Optional — this starting list will grow as the catalogue grows."
      >
        <CheckboxQuestion id="preferred_trainers" question={QUESTION_TEXT.preferred_trainers}>
          <div className="grid gap-3 sm:grid-cols-2">
            {trainerChoices.map((trainer) => (
              <CheckboxOption
                key={trainer.id}
                id={`preferred-trainer-${trainer.id}`}
                name="preferred_trainers"
                value={trainer.id}
                label={trainer.display_name}
                checked={preferredTrainers.includes(trainer.id)}
                onCheckedChange={(checked) => {
                  updatePreferredTrainer(trainer.id, checked);
                }}
              />
            ))}
          </div>
          {keptSavedTrainers.map((trainerId) => (
            <input key={trainerId} type="hidden" name="preferred_trainers" value={trainerId} />
          ))}
        </CheckboxQuestion>
      </SurveySection>

      {errorCount > 0 ? (
        <p role="alert" className="text-destructive flex items-center gap-2 text-[15px] font-semibold">
          <CircleAlert className="size-4 shrink-0" />
          {errorCount === 1
            ? "One answer still needs fixing — we've scrolled you to it."
            : `${errorCount} answers still need fixing — we've scrolled you to the first one.`}
        </p>
      ) : null}

      <SubmitButton pendingText="Saving survey..." icon={<Dumbbell className="size-4" />}>
        Save survey
      </SubmitButton>
    </form>
  );
}

// The zone never changes while the page is open, so there is nothing to subscribe to.
function subscribeToNothing(): () => void {
  return () => undefined;
}

// The server validates the zone and keeps the stored one when it is missing or invalid, so a failure here is harmless.
function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
}

interface SurveySectionProps {
  title: string;
  description: string;
  children: React.ReactNode;
}

function SurveySection({ title, description, children }: SurveySectionProps) {
  return (
    <Card className="border-secondary gap-5 rounded-[28px] border-2 p-6 shadow-none">
      <CardHeader className="gap-0.5 px-0">
        <CardTitle className="font-display text-[22px] leading-[1.15] font-semibold">{title}</CardTitle>
        <CardDescription className="text-foreground text-[15px]">{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-8 px-0">{children}</CardContent>
    </Card>
  );
}

interface QuestionProps {
  id: string;
  question: string;
  error?: string;
  disabledReason?: string;
  note?: string;
  children: React.ReactNode;
}

function RadioQuestion({ id, question, error, disabledReason, note, children }: QuestionProps) {
  return (
    <QuestionShell id={id} question={question} error={error} disabledReason={disabledReason} note={note}>
      {children}
    </QuestionShell>
  );
}

function CheckboxQuestion({ id, question, error, disabledReason, note, children }: QuestionProps) {
  return (
    <QuestionShell id={id} question={question} error={error} disabledReason={disabledReason} note={note}>
      {children}
    </QuestionShell>
  );
}

function QuestionShell({ id, question, error, disabledReason, note, children }: QuestionProps) {
  const describedBy =
    [disabledReason ? `${id}-disabled` : undefined, note ? `${id}-note` : undefined, error ? `${id}-error` : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <fieldset id={id} className="space-y-3" aria-invalid={Boolean(error)} aria-describedby={describedBy}>
      <legend className="text-foreground p-0 text-[17px] font-extrabold">{question}</legend>
      {note ? (
        <p id={`${id}-note`} className="text-[15px]">
          {note}
        </p>
      ) : null}
      {disabledReason ? (
        <p id={`${id}-disabled`} className="bg-highlight rounded-[14px] px-3.5 py-2.5 text-[15px]">
          {disabledReason}
        </p>
      ) : null}
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-destructive flex items-center gap-1.5 text-[15px] font-semibold"
        >
          <CircleAlert className="size-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

// An answer row on white with the form border. A checked row gets a navy border 3 px wide (2 px plus a 1 px inset ring)
// as well as the control's raspberry dot or tick, so colour is never the only sign.
const optionRow = cn(
  "flex items-center gap-3 rounded-[14px] border-2 border-border bg-background px-3.5 py-3",
  "has-data-[state=checked]:border-foreground has-data-[state=checked]:inset-ring-1 has-data-[state=checked]:inset-ring-foreground",
);
const optionLabel = "flex flex-1 items-center text-[17px] leading-[1.4] font-normal";
const radioControl = cn(
  focusOutline,
  "size-5 border-2 border-border bg-background text-primary shadow-none data-[state=checked]:border-primary [&_svg]:size-2.5",
);
// In an invalid question the unchecked boxes get a red edge; a checked box keeps its raspberry one.
const checkboxControl = cn(
  focusOutline,
  "size-5 rounded-[5px] border-2 border-border bg-background shadow-none",
  "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
  "aria-invalid:data-[state=checked]:border-primary",
);

interface RadioOptionProps {
  id: string;
  value: string;
  label: string;
  disabled?: boolean;
  soon?: boolean;
}

function RadioOption({ id, value, label, disabled = false, soon = false }: RadioOptionProps) {
  return (
    <div className={cn(optionRow, disabled && "opacity-60")}>
      <RadioGroupItem id={id} value={value} disabled={disabled} className={radioControl} />
      <Label htmlFor={id} className={cn(optionLabel, "justify-between gap-3")}>
        <span>{label}</span>
        {soon ? (
          <span className="border-foreground bg-highlight rounded-full border-[1.5px] px-[9px] py-px text-[13px] leading-[1.4] font-bold">
            soon
          </span>
        ) : null}
      </Label>
    </div>
  );
}

interface CheckboxOptionProps {
  id: string;
  name: string;
  value: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  error?: string;
}

function CheckboxOption({
  id,
  name,
  value,
  label,
  checked,
  onCheckedChange,
  disabled = false,
  error,
}: CheckboxOptionProps) {
  return (
    <div className={cn(optionRow, disabled && "opacity-60")}>
      <Checkbox
        id={id}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${name}-error` : undefined}
        className={checkboxControl}
        onCheckedChange={(nextChecked) => {
          onCheckedChange(nextChecked === true);
        }}
      />
      <Label htmlFor={id} className={optionLabel}>
        {label}
      </Label>
    </div>
  );
}

function isEnumValue<Value extends string>(value: string, options: readonly Value[]): value is Value {
  return options.includes(value as Value);
}

function isValidTrainingDays(days: Weekday[]) {
  return (
    TRAINING_DAY_COUNTS.includes(days.length) &&
    new Set(days).size === days.length &&
    days.every((day) => WEEKDAY_ORDER.includes(day))
  );
}

function trainingDaysNote(chosen: number) {
  if (chosen >= MAX_TRAINING_DAYS) return "5 of 5 chosen — uncheck a day to swap it.";
  if (chosen === 4) return "4 chosen. You can add one more.";
  return chosen === 3 ? "3 chosen. You can add one or two more." : `${chosen} chosen. Choose three to five.`;
}

// Going down to three training days can leave two intense days ticked. The person decides which one stays.
function intenseDaysNote(chosen: number, allowed: number) {
  if (chosen > allowed) return "2 chosen, but a three-day week has one. Uncheck one.";
  if (chosen < allowed) return `${chosen} of ${allowed} chosen.`;
  return allowed === 1 ? "1 of 1 chosen — uncheck the day to swap it." : "2 of 2 chosen — uncheck a day to swap it.";
}

function isValidIntenseDays(days: Weekday[], trainingDays: Weekday[]) {
  return (
    days.length === intenseDayCount(trainingDays.length) &&
    new Set(days).size === days.length &&
    days.every((day) => trainingDays.includes(day))
  );
}

function sortWeekdays(days: Weekday[]) {
  const selected = new Set(days);
  return WEEKDAY_ORDER.filter((day) => selected.has(day));
}

function sortTrainers(trainers: string[], trainerOptions: Trainer[]) {
  const selected = new Set(trainers);
  return trainerOptions.map((trainer) => trainer.id).filter((trainerId) => selected.has(trainerId));
}

function getInitialTrainerSelection(values: string[] | null | undefined, trainerOptions: Trainer[]): string[] {
  if (!values) {
    return [];
  }

  // Ids that are no longer in the loaded trainer list are simply not pre-checked.
  const realTrainers = sortTrainers(values, trainerOptions);
  if (realTrainers.length > 0) {
    return realTrainers;
  }

  return values.includes(NO_PREFERENCE) ? [NO_PREFERENCE] : [];
}

function getInitialImpactAllowed(value?: boolean | null): ImpactAllowedValue {
  if (value === true) {
    return "true";
  }

  if (value === false) {
    return "false";
  }

  return "";
}

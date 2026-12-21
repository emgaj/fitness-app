# Survey and account pages wording (S-10)

Every visible string on the nine pages S-10 restyles (sign in, sign up, confirm email, forgot password, reset link, new password, reset sent, password changed, survey) and in their shared form parts (`src/components/auth/*`). The restyle changes how text looks and where it sits, not what it says. The mockup that shows the strings in place: `mockups/account-pages.html`.

The password-reset strings were approved in `context/changes/password-reset/plan.md` ("Approved copy") and stay locked.

Status: **approved by the owner on 2026-12-21, as proposed (confirm email keeps its emoji).**

## Main heading (h1) per page

Each page keeps exactly one `<h1>`, with the text it has today (F6). In the restyle it sits in `<main>`, after the shared header, with the kettlebell beside it on the account pages.

| Page             | Path                     | h1                                                                    | Source                                               |
| ---------------- | ------------------------ | --------------------------------------------------------------------- | ---------------------------------------------------- |
| Sign in          | `/auth/signin`           | Sign in                                                               | `src/pages/auth/signin.astro:12`                     |
| Sign up          | `/auth/signup`           | Sign up                                                               | `src/pages/auth/signup.astro:12`                     |
| Confirm email    | `/auth/confirm-email`    | Registration successful (development) / Check your email (production) | `src/pages/auth/confirm-email.astro:9`, `:15`        |
| Forgot password  | `/auth/forgot-password`  | Reset your password                                                   | `src/pages/auth/forgot-password.astro:8` (AuthCard)  |
| Reset link       | `/auth/reset-link`       | Set a new password                                                    | `src/pages/auth/reset-link.astro:15` (AuthCard)      |
| New password     | `/auth/new-password`     | Set a new password                                                    | `src/pages/auth/new-password.astro:20` (AuthCard)    |
| Reset sent       | `/auth/reset-sent`       | Check your email                                                      | `src/pages/auth/reset-sent.astro:7` (AuthCard)       |
| Password changed | `/auth/password-changed` | Password changed                                                      | `src/pages/auth/password-changed.astro:5` (AuthCard) |
| Survey           | `/survey`                | Tell HomeFit how you train                                            | `src/pages/survey.astro:59`                          |

## Unchanged

Wording and source stay as they are. Only the styling, and on the account pages the shell around the card, changes.

### Tab titles

| Page                    | Text                          | Source                                  |
| ----------------------- | ----------------------------- | --------------------------------------- |
| Sign in                 | Sign in                       | `src/pages/auth/signin.astro:8`         |
| Sign up                 | Sign up                       | `src/pages/auth/signup.astro:8`         |
| Confirm email           | the page's h1 (both variants) | `src/pages/auth/confirm-email.astro:21` |
| The five AuthCard pages | the page's h1                 | `src/components/auth/AuthCard.astro:11` |
| Survey                  | Training survey               | `src/pages/survey.astro:54`             |

### Shared header

| Where                      | Text                        | Source                                                                                                      |
| -------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Every account page, survey | HomeFit (brand link to `/`) | Already approved on the home page and dashboard: `src/pages/index.astro:33`, `src/pages/dashboard.astro:36` |
| Survey only                | Sign out                    | Already approved on the dashboard: `src/pages/dashboard.astro:42` (plan Decision 1)                         |

These two strings are not new wording, but they are new on these pages: today the account pages and the survey have no header.

### Shared form parts

| Where                            | Text                             | Source                                      |
| -------------------------------- | -------------------------------- | ------------------------------------------- |
| Password toggle (screen readers) | Show password                    | `src/components/auth/PasswordToggle.tsx:14` |
| Password toggle (screen readers) | Hide password                    | `src/components/auth/PasswordToggle.tsx:14` |
| Server error box                 | (shows the message it is given)  | `src/components/auth/ServerError.tsx:13`    |
| Submit button while sending      | (shows each form's pending text) | `src/components/auth/SubmitButton.tsx:23`   |

### Sign in

| Where                    | Text                                                                                                         | Source                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Field label              | Email                                                                                                        | `src/components/auth/SignInForm.tsx:47`                           |
| Placeholder              | you@example.com                                                                                              | `src/components/auth/SignInForm.tsx:53`                           |
| Field label              | Password                                                                                                     | `src/components/auth/SignInForm.tsx:60`                           |
| Placeholder              | Your password                                                                                                | `src/components/auth/SignInForm.tsx:67`                           |
| Field error              | Email is required                                                                                            | `src/components/auth/SignInForm.tsx:21`                           |
| Field error              | Enter a valid email address                                                                                  | `src/components/auth/SignInForm.tsx:23`                           |
| Field error              | Password is required                                                                                         | `src/components/auth/SignInForm.tsx:26`                           |
| Button                   | Sign in                                                                                                      | `src/components/auth/SignInForm.tsx:83`                           |
| Button, pending          | Signing in...                                                                                                | `src/components/auth/SignInForm.tsx:82`                           |
| Link                     | Forgot password?                                                                                             | `src/pages/auth/signin.astro:17`                                  |
| Line                     | Don't have an account?                                                                                       | `src/pages/auth/signin.astro:21`                                  |
| Link                     | Sign up                                                                                                      | `src/pages/auth/signin.astro:23`                                  |
| Server error             | We couldn't sign you in. Wait a moment, then try again.                                                      | `src/lib/copy.ts:37` `SIGN_IN_UNAVAILABLE`                        |
| Server error             | Supabase's own sign-in message (e.g. a wrong password), passed through as it comes                           | `src/pages/api/auth/signin.ts:18`                                 |
| Server error             | Supabase is not configured                                                                                   | `src/pages/api/auth/signin.ts:12`                                 |
| Server error (sent here) | We couldn't check your sign-in. Wait a moment, then open your dashboard again.                               | `src/lib/copy.ts:34` `AUTH_CHECK_FAILED` (`src/middleware.ts:66`) |
| Server error (sent here) | You're signed out, so your survey was not saved. Sign in, then fill it in again.                             | `src/lib/copy.ts:60` `SURVEY_SIGNED_OUT`                          |
| Server error (sent here) | We couldn't check your sign-in, so your survey was not saved. Wait a moment, then open your survey again.    | `src/lib/copy.ts:58` `SURVEY_AUTH_CHECK_FAILED`                   |
| Server error (sent here) | You're signed out, so your answer was not saved. Sign in, then answer again.                                 | `src/lib/copy.ts:67` `SESSION_SIGNED_OUT`                         |
| Server error (sent here) | We couldn't check your sign-in, so your answer was not saved. Wait a moment, then open your dashboard again. | `src/lib/copy.ts:68` `SESSION_AUTH_CHECK_FAILED`                  |
| Server error (sent here) | You're signed out, so nothing was changed. Sign in, then try again.                                          | `src/lib/copy.ts:80` `WORKOUT_SIGNED_OUT`                         |
| Server error (sent here) | We couldn't check your sign-in, so nothing was changed. Wait a moment, then open your dashboard again.       | `src/lib/copy.ts:81` `WORKOUT_AUTH_CHECK_FAILED`                  |

### Sign up

| Where           | Text                                                       | Source                                     |
| --------------- | ---------------------------------------------------------- | ------------------------------------------ |
| Field label     | Email                                                      | `src/components/auth/SignUpForm.tsx:70`    |
| Placeholder     | you@example.com                                            | `src/components/auth/SignUpForm.tsx:76`    |
| Field label     | Password                                                   | `src/components/auth/SignUpForm.tsx:83`    |
| Placeholder     | Min. 6 characters                                          | `src/components/auth/SignUpForm.tsx:90`    |
| Field label     | Confirm password                                           | `src/components/auth/SignUpForm.tsx:107`   |
| Placeholder     | Re-enter your password                                     | `src/components/auth/SignUpForm.tsx:114`   |
| Hint            | {n} more character needed / {n} more characters needed     | `src/components/auth/SignUpForm.tsx:60-61` |
| Field error     | Email is required                                          | `src/components/auth/SignUpForm.tsx:26`    |
| Field error     | Enter a valid email address                                | `src/components/auth/SignUpForm.tsx:28`    |
| Field error     | Password is required                                       | `src/components/auth/SignUpForm.tsx:32`    |
| Field error     | Password must be at least 6 characters                     | `src/components/auth/SignUpForm.tsx:34`    |
| Field error     | Please confirm your password                               | `src/components/auth/SignUpForm.tsx:38`    |
| Field error     | Passwords do not match                                     | `src/components/auth/SignUpForm.tsx:40`    |
| Button          | Create account                                             | `src/components/auth/SignUpForm.tsx:130`   |
| Button, pending | Creating account...                                        | `src/components/auth/SignUpForm.tsx:129`   |
| Line            | Already have an account?                                   | `src/pages/auth/signup.astro:16`           |
| Link            | Sign in                                                    | `src/pages/auth/signup.astro:18`           |
| Server error    | Supabase's own sign-up message, passed through as it comes | `src/pages/api/auth/signup.ts:15`          |
| Server error    | Supabase is not configured                                 | `src/pages/api/auth/signup.ts:10`          |

### Confirm email

| Variant     | Where   | Text                                                                                     | Source                                  |
| ----------- | ------- | ---------------------------------------------------------------------------------------- | --------------------------------------- |
| Development | Emoji   | ✅                                                                                       | `src/pages/auth/confirm-email.astro:8`  |
| Development | Heading | Registration successful                                                                  | `src/pages/auth/confirm-email.astro:9`  |
| Development | Text    | Your account has been created. You can now sign in.                                      | `src/pages/auth/confirm-email.astro:10` |
| Development | Link    | Go to sign in                                                                            | `src/pages/auth/confirm-email.astro:11` |
| Production  | Emoji   | 📧                                                                                       | `src/pages/auth/confirm-email.astro:14` |
| Production  | Heading | Check your email                                                                         | `src/pages/auth/confirm-email.astro:15` |
| Production  | Text    | We've sent a confirmation link to your email address. Click it to activate your account. | `src/pages/auth/confirm-email.astro:16` |
| Production  | Link    | Back to sign in                                                                          | `src/pages/auth/confirm-email.astro:17` |

### Forgot password

| Where           | Text                                                                            | Source                                          |
| --------------- | ------------------------------------------------------------------------------- | ----------------------------------------------- |
| Text            | Enter your email address and we'll send you a link to set a new password.       | `src/pages/auth/forgot-password.astro:10`       |
| Field label     | Email                                                                           | `src/components/auth/ForgotPasswordForm.tsx:27` |
| Placeholder     | you@example.com                                                                 | `src/components/auth/ForgotPasswordForm.tsx:33` |
| Field error     | Email is required                                                               | `src/lib/services/password-reset.ts:16`         |
| Field error     | Enter a valid email address                                                     | `src/lib/services/password-reset.ts:17`         |
| Button          | Send link                                                                       | `src/components/auth/ForgotPasswordForm.tsx:41` |
| Button, pending | Sending...                                                                      | `src/components/auth/ForgotPasswordForm.tsx:40` |
| Link            | Back to sign in                                                                 | `src/pages/auth/forgot-password.astro:15`       |
| Server error    | We couldn't send a link. Wait a moment, then try again.                         | `src/lib/copy.ts:41` `RESET_NOT_SENT`           |
| Server error    | This link is invalid, has expired or was already used. Request a new one below. | `src/lib/copy.ts:42` `RESET_LINK_REJECTED`      |
| Server error    | Supabase is not configured                                                      | `src/pages/api/auth/forgot-password.ts:20`      |

### Reset link

| Where        | Text                                                                   | Source                                      |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------- |
| Text         | Press Continue to choose a new password.                               | `src/pages/auth/reset-link.astro:16`        |
| Button       | Continue (no pending text: the button is only disabled)                | `src/pages/auth/reset-link.astro:24`        |
| Server error | We couldn't check your link. Wait a moment, then press Continue again. | `src/lib/copy.ts:43` `RESET_LINK_UNCHECKED` |
| Server error | Supabase is not configured                                             | `src/pages/api/auth/reset-link.ts:33`       |

### New password

| Where           | Text                                                                                                | Source                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Text            | For {email}                                                                                         | `src/pages/auth/new-password.astro:22`                                        |
| Field label     | New password                                                                                        | `src/components/auth/NewPasswordForm.tsx:38`                                  |
| Placeholder     | Min. 6 characters                                                                                   | `src/components/auth/NewPasswordForm.tsx:45`                                  |
| Field label     | Confirm new password                                                                                | `src/components/auth/NewPasswordForm.tsx:61`                                  |
| Placeholder     | Re-enter your password                                                                              | `src/components/auth/NewPasswordForm.tsx:68`                                  |
| Hint            | {n} more character needed / {n} more characters needed                                              | `src/components/auth/NewPasswordForm.tsx:30`                                  |
| Field error     | Password is required                                                                                | `src/lib/services/password-reset.ts:24`                                       |
| Field error     | Password must be at least 6 characters                                                              | `src/lib/services/password-reset.ts:26`                                       |
| Field error     | Password can't be longer than 72 characters                                                         | `src/lib/copy.ts:51` `PASSWORD_TOO_LONG`                                      |
| Field error     | Please confirm your password                                                                        | `src/lib/services/password-reset.ts:31`                                       |
| Field error     | Passwords do not match                                                                              | `src/lib/services/password-reset.ts:33`                                       |
| Button          | Save password                                                                                       | `src/components/auth/NewPasswordForm.tsx:84`                                  |
| Button, pending | Saving...                                                                                           | `src/components/auth/NewPasswordForm.tsx:83`                                  |
| Server error    | Choose a stronger password.                                                                         | `src/lib/copy.ts:50` `PASSWORD_TOO_WEAK`                                      |
| Server error    | That's already your password, so nothing was changed. Choose a different one or keep using it.      | `src/lib/copy.ts:48` `PASSWORD_UNCHANGED`                                     |
| Server error    | We couldn't confirm that your password was changed. Wait a moment, then try again.                  | `src/lib/copy.ts:46` `RESET_SAVE_UNCONFIRMED`                                 |
| Server error    | We couldn't check your reset link, so your password was not changed. Wait a moment, then try again. | `src/lib/copy.ts:44` `RESET_SESSION_UNCHECKED` (also `new-password.astro:17`) |
| Server error    | Supabase is not configured                                                                          | `src/pages/api/auth/new-password.ts:23`                                       |

### Reset sent

| Where | Text                                                                                                                                                             | Source                                 |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Text  | If there's an account for that address, you'll get a link to set a new password. It works for one hour. If nothing arrives, check your spam folder or try again. | `src/pages/auth/reset-sent.astro:9-10` |
| Link  | Try again                                                                                                                                                        | `src/pages/auth/reset-sent.astro:14`   |
| Link  | Back to sign in                                                                                                                                                  | `src/pages/auth/reset-sent.astro:17`   |

### Password changed

| Where | Text                                                        | Source                                    |
| ----- | ----------------------------------------------------------- | ----------------------------------------- |
| Text  | You're signed in here and signed out on your other devices. | `src/pages/auth/password-changed.astro:6` |
| Link  | Go to dashboard                                             | `src/pages/auth/password-changed.astro:9` |

### Survey

`SurveyForm` below is `src/components/survey/SurveyForm.tsx`.

| Where                            | Text                                                                                           | Source                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Progress box                     | Required progress                                                                              | `SurveyForm:259`                                                  |
| Progress box                     | {n} of 4 sections                                                                              | `SurveyForm:261`                                                  |
| Progress bar (screen readers)    | Required survey sections completed                                                             | `SurveyForm:266`                                                  |
| Section title                    | Your goal                                                                                      | `SurveyForm:271`                                                  |
| Section title                    | Your recent training                                                                           | `SurveyForm:297`                                                  |
| Section title                    | Your week                                                                                      | `SurveyForm:377`                                                  |
| Section title                    | Your space                                                                                     | `SurveyForm:462`                                                  |
| Section title                    | Your trainers                                                                                  | `SurveyForm:481`                                                  |
| Section description (first four) | Required                                                                                       | `SurveyForm:271, 297, 377, 462`                                   |
| Section description (trainers)   | Optional — this starting list will grow as the catalogue grows.                                | `SurveyForm:482`                                                  |
| Question                         | What are you training for?                                                                     | `SurveyForm:50`                                                   |
| Question                         | Over the last month, how many days a week did you actually train?                              | `SurveyForm:51`                                                   |
| Question                         | How much cardio have you been doing?                                                           | `SurveyForm:52`                                                   |
| Question                         | How much strength training have you been doing?                                                | `SurveyForm:53`                                                   |
| Question                         | Which five days do you plan to train?                                                          | `SurveyForm:54`                                                   |
| Question                         | Any trainers you prefer?                                                                       | `SurveyForm:55`                                                   |
| Question                         | How long is a realistic session for you?                                                       | `SurveyForm:56`                                                   |
| Question                         | Can you jump where you train?                                                                  | `SurveyForm:57`                                                   |
| Question                         | Which two of your five days do you have the most in you?                                       | `SurveyForm:58`                                                   |
| Goal options                     | Weight loss / Healthy lifestyle / Strength                                                     | `SurveyForm:62-64`                                                |
| Pill on the two disabled goals   | soon                                                                                           | `SurveyForm:633`                                                  |
| Recent training options          | Not at all / Less than once a week / 1–2 days a week / 3–4 days a week / 5 or more days a week | `SurveyForm:68-72`                                                |
| Cardio and strength options      | None / Occasional / Regular, less than 6 months / Regular, 6 months or more                    | `SurveyForm:76-79`                                                |
| Training and intense day options | Mon / Tue / Wed / Thu / Fri / Sat / Sun                                                        | `src/lib/copy.ts:14-20` `WEEKDAY_LABELS`                          |
| Session length options           | 20 minutes / 30 minutes / 45 minutes / 60 minutes or more                                      | `SurveyForm:83-86`                                                |
| Jump options                     | Yes / No                                                                                       | `SurveyForm:474-475`                                              |
| Trainer options                  | No preference                                                                                  | `SurveyForm:46`                                                   |
| Trainer options                  | the trainers' names (Caroline Girvan, CodziennieFit): catalogue data, not page wording         | `supabase/migrations/20261217120000_create_catalogue.sql:165-166` |
| Training days note               | {n} of 5 chosen.                                                                               | `SurveyForm:382`                                                  |
| Training days note               | 5 of 5 chosen — uncheck a day to swap it.                                                      | `SurveyForm:382`                                                  |
| Intense days note                | {n} of 2 chosen.                                                                               | `SurveyForm:417`                                                  |
| Intense days note                | 2 of 2 chosen — uncheck a day to swap it.                                                      | `SurveyForm:416`                                                  |
| Intense days, disabled reason    | Choose exactly five training days first; then pick two of those days for harder sessions.      | `SurveyForm:409`                                                  |
| Question error                   | Choose the goal you want to train for.                                                         | `SurveyForm:165` (server: `src/lib/services/survey.ts:30`)        |
| Question error                   | Weight loss is the only goal supported in this version.                                        | `SurveyForm:167` (server: `survey.ts:32`)                         |
| Question error                   | Choose how often you trained in the last month.                                                | `SurveyForm:171` (server: `survey.ts:37`)                         |
| Question error                   | Choose your cardio training experience.                                                        | `SurveyForm:175` (server: `survey.ts:42`)                         |
| Question error                   | Choose your strength training experience.                                                      | `SurveyForm:179` (server: `survey.ts:47`)                         |
| Question error                   | Choose how long each session can be.                                                           | `SurveyForm:183` (server: `survey.ts:52`)                         |
| Question error                   | Choose exactly five different training days.                                                   | `SurveyForm:187` (server: `survey.ts:57`)                         |
| Question error                   | Choose exactly two intense days.                                                               | `SurveyForm:191` (server: `survey.ts:62`)                         |
| Question error                   | Intense days must be two of your five training days.                                           | `SurveyForm:193` (server: `survey.ts:64`)                         |
| Question error                   | Choose whether high-impact movement is allowed.                                                | `SurveyForm:197` (server: `survey.ts:69`)                         |
| Summary above Save               | One answer still needs fixing — we've scrolled you to it.                                      | `SurveyForm:510`                                                  |
| Summary above Save               | {n} answers still need fixing — we've scrolled you to the first one.                           | `SurveyForm:511`                                                  |
| Button                           | Save survey                                                                                    | `SurveyForm:516`                                                  |
| Button, pending                  | Saving survey...                                                                               | `SurveyForm:515`                                                  |
| Server error (page load)         | Supabase is not configured. Saved survey answers cannot be loaded right now.                   | `src/pages/survey.astro:15`                                       |
| Server error (page load)         | We could not load your saved survey answers. You can still submit the form.                    | `src/pages/survey.astro:31`                                       |
| Server error (page load)         | We could not load the trainer list. You can still submit the form without choosing a trainer.  | `src/pages/survey.astro:47`                                       |
| Server error (save)              | Supabase is not configured                                                                     | `src/pages/api/survey.ts:10`                                      |
| Server error (save)              | Survey submission could not be read.                                                           | `src/pages/api/survey.ts:23`                                      |
| Server error (save)              | We could not check the trainer list, so the survey was not saved. Please try again.            | `src/pages/api/survey.ts:29`                                      |
| Server error (save)              | Survey submission is invalid.                                                                  | `src/pages/api/survey.ts:36`                                      |
| Server error (save)              | Your profile could not be found, so the survey was not saved.                                  | `src/pages/api/survey.ts:42`                                      |
| Server error (save)              | We couldn't confirm that your survey was saved. Check your answers below and save again.       | `src/lib/copy.ts:56` `SURVEY_SAVE_UNCONFIRMED`                    |
| Server error (save)              | any question error above, sent back from the server                                            | `src/pages/api/survey.ts:35-37`                                   |

## New

None. The mockup needs no string that the pages do not already have. The header's "HomeFit" and the survey's "Sign out" are existing approved strings, listed under "Shared header" above.

## Removed

None. The visual parts that go are not wording: the dark "cosmic" background, the glass cards and the gradient headings.

## Approval

- [x] Owner approves this list: 2026-12-21, no changes; confirm email keeps its emoji.

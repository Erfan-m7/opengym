# Changelog

Peak System is a fork of openGym. For openGym's own history (up to v1.2.3 at the point of the
fork), see the changelog in the [upstream repository](https://github.com/DuarteSantos8/openGym).

## 0.2.0 — The engine

The app is now built around an engine that holds one plan per person, rehearses it in simulation
before it changes anything, and is changed only through its commands. The Mentor is its
interface. With no plan started the app behaves as 0.1.0 did. Design: [docs/ENGINE_PLAN.md](docs/ENGINE_PLAN.md);
reference: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Added

- **The engine** (`frontend/src/peak/engine/`): a person model from the intake; a planner that
  turns it into one definition (food targets, sleep times, training split and program, focus and
  reading blocks around work, rules, season, which areas to work on, page layout) from published
  formulas inside fixed limits; a schema of every changeable value with its bounds and check,
  including the engine's own settings (deload size, stall length, follow-through assumed, new
  habits a week, a sleep floor) and sleep trades above that floor; a weekly schedule and a
  168-hour budget; commands as the only way to change anything, with a history in which every
  accepted change can be reverted; and a projection of the running plan onto the fields the rest
  of the app reads.
- **Rehearsal.** A plan is simulated for 12 weeks (the week hour by hour, energy balance and weight
  range, training load, follow-through, outcomes, returns over time, goal gaps) and adjusted
  within its limits before it can start; a plan with a blocking problem cannot start. Every
  proposed change is simulated over four weeks before and after.
- **Calibration and the weekly engine review.** After 14 logged days the engine learns the
  person's own follow-through, bedtime drift, training rate and energy need; the review compares
  last week with the simulation and proposes up to three changes.
- **Eighteen life areas in six groups** behind one interface: the original eight, with Skin and
  looks widened into Presentation, and ten new ones: Health, Learning, Communication, AI
  leverage, Career, Money, Home, Community, Direction and Leisure. The new areas run on a plan
  and each starts off. Each area has its questions, values, hours in the week, Today steps,
  check-in fields, simulation, review rules, plays, KPIs and limits, and one page model serves
  all eighteen.
- **The playbook** (System → Playbook): every area's plays ranked by cost, size of benefit, time
  to first benefit, how long it lasts and evidence, and staggered by pace.
- **A daily KPI tracker** on Today (up to five lead measures) and its week on the Week page.
- **Mission, goals, stretch goals and shots** in Direction and Career. Rehearsal never changes a
  goal.
- **The Mentor** (new Mentor tab): the intake, Mentor home (mission, the engine's state,
  proposals with their simulated before and after, the plan editable row by row, history with
  revert), re-plan from changed answers, and "start from what the app already knows".
- **The Mentor conversation** with Claude, acting only through fourteen engine tools that read,
  simulate and file proposals; there is no tool to accept, decline or revert. Prepared questions
  for tailoring the plan, reverse-engineering a goal, weighing a course, choosing what to study,
  reviewing the week and trading sleep for a deadline.
- **Forms for everything the conversation can file.** Every value of the plan that holds an object
  or a list of objects (courses, goals, goal paths, health routines, AI tasks, home tasks and the
  admin slot, what is coming up, cardio, focus and reading blocks, a sleep trade) declares its
  editor as data on its path; one editor draws it on the area pages and in the Mentor's plan, and
  every save still goes through the value's own check. A sleep trade made this way is filed as a
  proposal with its price, like one from the conversation; a course shows the worth-it arithmetic
  as it is filled in; a goal path always carries the survivorship line. Without Claude, nothing
  the Mentor can do is out of reach.
- **Optional web lookup** for course questions: with `AI_WEB_SEARCH=1` the relay adds Anthropic's
  web search tool (three searches a call at most) and returns the pages used. Off by default.
- Settings: an Engine section with the status and Stop.
- Tests for every engine, area and Mentor module, and smoke-run cases for every new route,
  every area page and every redirect; the browser kit can stub Claude replies that call tools.

### Changed

- **Three tabs: Today · Mentor · System.** Week moved under Mentor (`/mentor/week`); Gym
  (`/system/gym`), Areas, the Playbook, Rehearsal, Him and Know (`/system/know`) are System's
  pages. The old paths (`/week`, `/gym`, `/gym/workout`, `/know`, `/know/claims`) redirect.
- Simulate is now the Rehearsal page: the rehearsal of the plan (or the running plan simulated
  from today) above the quick model and the AI twin.
- Today's setup screen offers "Set up with your Mentor" above the quick-start form.
- While a plan runs, Today's day plan takes its bedtime (a traded one included), meals, focus and
  reading blocks from the plan; the Gym runs a program generated for the plan's split (full body
  2 or 3 days, upper/lower 4, upper/lower plus a fifth day, push/pull/legs 6); and the edits
  Settings, Him, "Arrange this page", the Gym choices, the season and the area switches already
  allowed are recorded as the person's own changes in the engine's history.
- Double progression's deload size and stall length are read from the engine's settings
  (unchanged defaults: 10%, three sessions).
- Plan sharing also carries the running plan's settings and which areas are on, never the food
  numbers, a sleep trade or anything inside an area; an import onto a running plan is checked
  against the receiver's own limits.
- The Claude relay accepts up to 16 tools per request (was 8) and an optional `web` flag.
- The stored state gains `engine`, `mentor`, `targets` and `layout`. A 0.1.0 state loads
  unchanged, with the engine not started.

### Removed

- The five-tab bar (Today, Week, System, Gym, Know).
- `docs/MENTOR_PLAN.md`, an earlier plan superseded by `docs/ENGINE_PLAN.md` and folded into
  `docs/ARCHITECTURE.md`.

### Not verified in this version

- No request has been made to the real Anthropic API; the Mentor conversation, web lookup and all
  other AI features are tested against stubbed replies only.
- Docker Compose was not run end to end; the Docker images were not built in the development
  environment.
- Importers are tested with fixtures using each app's documented headers, not real exports.

## 0.1.0 — Peak System

The first version of Peak System as an app of its own: a self-hosted personal life-system with
five sections.

- **Today** runs the day as a timeline that adapts to last night's sleep, energy, drinks and
  stress, with a daily capacity label (Recover, Steady, Push), a water counter, lifting targets
  and a day note that becomes a check-in.
- **Week** has a scorecard, next week's plan, one 7-day experiment, the weekly review and a
  calendar file of the plan.
- **Gym** has an A/B program with double progression, guided workouts, exercise recommendations
  by goal, a 1,324-exercise library with animated demos, and history import.
- **System** has the overview (scores, season, links found in your own data), the simulator
  with the AI twin, the character page and eight life areas.
- **Know** has the ranked protocol and the claim checker.

Accounts are passkeys; data is JSON files on your own server; guest mode keeps everything on one
device. With an Anthropic API key on the server, signed-in users get the Claude features (day-note
parsing, AI twin and simulations, claim check, skin check, people planner); without one each of
them falls back or shows that it needs Claude.

The product logic was ported from a vanilla-JS prototype ([docs/HISTORY.md](docs/HISTORY.md))
into ES modules under `frontend/src/peak/`, and its pages were rebuilt on openGym's React
components.

### Changed from openGym

**Kept**

- The React + Vite frontend shell and its design system: controls, icons, line chart, heatmap,
  body map, exercise media, sheets and toast.
- The exercise library (1,324 exercises with images, animated demos, step instructions and
  muscle data) and the exercise detail sheet.
- The framework-less Node API: passkey (WebAuthn) accounts, signed session cookies, "sign out
  everywhere", per-user JSON state with atomic writes, invite-only signup.
- Guest mode.
- Docker Compose, the nginx image, the one-time media download.
- The AGPL-3.0 licence and attribution.

**Adapted**

- The guided workout (set-by-set logging with the demo on screen, rest timer, screen wake lock)
  now runs Peak System's program and writes to its lift log.
- History import (FitNotes, Strong, Hevy, generic CSV, Apple Health body weight) now writes
  Peak System's state and never overwrites what is already logged.
- Plan sharing now covers the whole system (rules, goals, if-then plans, training days, program
  picks) instead of gym routines, still without logs or measurements, and adds a printable page.
- The state synced to the server is Peak System's (`peak-system-v1`), not openGym's. The API
  stores it as an opaque blob. An openGym state is not migrated.
- The session cookie is now `peaksid`; openGym sessions are not carried over.
- Invite-only signup now uses shared codes from `INVITE_CODE` in `.env` instead of single-use
  codes generated in an admin dashboard.
- The interface is English only.

**Added**

- A constrained Claude relay in the API (`/api/ai/limits`, `/api/ai/messages`) using a
  server-side `ANTHROPIC_API_KEY`, with per-user and instance-wide daily budgets.
- Goal-based exercise recommendations, and a link from every program lift to its tutorial.
- A calendar export of the plan as an `.ics` file.
- A Playwright smoke run over every route (`frontend/e2e/`).

**Removed**

- The AI Coach added earlier in this fork (provider CLIs, OAuth and token flows, consent and
  admin cards), with its setup guides and planning documents.
- User-built routines, the weekly plan and day overrides, supersets, openGym's progression
  policies, 1RM estimates and RIR/RPE effort tracking. Peak System's program and double
  progression replace them.
- The body-weight sheets, stats and history views (weight, sleep and lifts are logged through
  Peak System's check-ins and charts).
- The admin dashboard, presence, account disabling and generated invite codes.
- Web push notifications and reminders.
- The Capacitor Android and iOS projects.
- The demo build and its GitHub Pages workflow, the marketing website, and the prebuilt
  container images and their publish workflow (the app is built from source by
  `docker compose up --build`).
- The locale packs (eleven languages besides English) and the translated instruction packs.

### Not verified in this version

- The Docker images were not built in the development environment.
- No request has been made to the real Anthropic API; AI features are tested against stubs.
- Importers are tested with fixtures using each app's documented headers, not real exports.

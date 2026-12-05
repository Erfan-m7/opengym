# Changelog

Peak System is a fork of openGym. For openGym's own history (up to v1.2.3 at the point of the
fork), see the changelog in the [upstream repository](https://github.com/DuarteSantos8/openGym).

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

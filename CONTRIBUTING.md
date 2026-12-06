# Contributing to Peak System

Peak System is small and dependency-light on purpose: easy to read, easy to self-host. Changes
that keep it that way are welcome.

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first. It describes the layout, the rules the
code follows and how to add a view, a module, a changeable value, a life area, an engine tool or
an AI feature. [docs/ENGINE_PLAN.md](docs/ENGINE_PLAN.md) explains why the engine is built the
way it is.

## Project layout

```
frontend/  React + Vite app. src/peak holds the state and all product logic: src/peak/engine
           is the engine (its life areas in engine/areas), src/peak/mentor the Mentor's page
           models. src/views and src/components render them, src/lib holds browser helpers.
api/       Node API with no framework: passkeys, sessions, per-user state, the Claude relay.
web/       Dockerfile (builds the frontend, serves it with nginx) and nginx.conf.
scripts/   fetch-media.sh.
docs/      architecture, the engine's design, self-hosting, prototype history and research notes.
media/     exercise images and GIFs (gitignored, fetched at runtime).
data/      runtime data (gitignored).
```

## Running for development

```bash
# API on :3000 (ORIGIN lets passkeys work against the Vite dev server)
cd api && npm i && ORIGIN=http://localhost:5173 DATA_DIR=./data node server.js

# frontend with hot reload on :5173
cd frontend && npm i && npm run dev
```

Guest mode ("Continue without an account") needs no API. Exercise media comes from a CDN in
development (`frontend/.env.development`). To run the whole thing as it is deployed:
`cp .env.example .env && docker compose up -d --build`, then <http://localhost:8080>.

## Before you open a pull request

```bash
cd frontend && npm run lint && npm test && npm run build
cd api && npm test
```

CI runs the same commands and builds both Docker images. If you changed a view, also run the
browser smoke test (`npm run build && npm run e2e` in `frontend/`; it needs Playwright with
Chromium, see the README) and look at the page at phone width in both themes.

## Guidelines

- **Logic goes in the engine, with a test.** Anything that decides a number, a threshold, a
  wording or what happens next belongs in `frontend/src/peak/` as a `…Model()` or `act…()`
  function, with a test beside it that asserts concrete values. Components render models and
  call actions; they do not derive anything.
- **No DOM in the engine.** Nothing under `frontend/src/peak/` (the engine and the Mentor's
  models included) touches `document`, `window`, navigation or focus. Commands return
  `{ok}` or `{error}` and leave what to show to the caller.
- **Every change goes through a command.** The person, the draft and the live definition change
  only through the engine's commands (`frontend/src/peak/engine/commands.js`, plus `rehearse()`,
  `learn()`, `review()` and the playbook's `startPlay()` / `stopPlay()`), never by writing
  `state.engine` or a projected field from anywhere else. Code that writes a field the engine
  projects (profile times, training days, rules, areas, season, targets, Gym choices, layout)
  calls `edit()` while a plan is running. A new changeable value goes into the schema
  (`PATHS` in `engine/config.js`, or an area's `paths`) with a check that states its bounds;
  nothing applies a value that has not passed it.
- **Mind the import cycle.** The engine modules, `core.js` and the modules it imports load each
  other, so no top-level code may call a function or read a constant from another module of the
  cycle. `util.js`, `store.js`, `engine/bounds.js`, `engine/areas/base.js`, `engine/person.js`,
  `engine/clock.js`, `engine/areas/kit.js` and `engine/areas/plays8.js` stay below it: keep their
  imports as they are. Rule 6 in the architecture document has the details; `store.test.js`
  loads every module first in turn and fails when this breaks.
- **Areas register themselves.** An area is one module in `engine/areas/` that calls
  `registerArea()` at its top level and is imported by `engine/areas/index.js`. Do not wire an
  area into the schema, the pages, the check-in or the playbook by hand; declare it on the area
  (`paths`, `fieldDefs`, `modelDefs`, `done`, `plays`, `kpis`) and the registry does the rest.
  Plays carry an honest evidence grade; arithmetic on the person's own numbers is not evidence.
- **Goals are never tuned.** Rehearsal, re-planning and the review may change the way to a goal,
  never the goal: no remedy may touch a path `isGoalPath()` in `engine/simulate.js` recognises
  (the mission, goals, KPIs, goal paths, shots). Name a new aim's key accordingly, or add it to
  `GOAL_PATHS`.
- **The Mentor can only propose.** `engine/tools.js` must not import or call a command that
  accepts, declines, reverts, edits, starts or stops anything; proposals go through `propose()`.
  `tools.test.js` pins this; change it only with the tools.
- **Behaviour of ported logic is deliberate.** Thresholds, rounding and product copy in the
  engine came from many review rounds of the prototype. Change them on purpose, say why, and
  update the tests.
- **Reuse before writing.** Controls, charts, sheets and icons already exist in
  `src/components/`. Use CSS variables so both themes work.
- **Keep the exercise dataset out of the first chunk.** Anything that imports
  `lib/exercises.js` is loaded with `import()`.
- **Keep it dependency-light.** The frontend's runtime dependencies are React, React Router and
  Zustand. The API has two: `@simplewebauthn/server` and `@anthropic-ai/sdk`. A new dependency
  needs a good reason.
- **The AI relay is an allowlist.** Do not widen what `api/ai.js` accepts or forwards without a
  test and a reason: every field and block type is rebuilt from a list, and the model, limits and
  hosted tools are chosen by the server. Never log prompt content. When a feature, or a Mentor
  tool, sends something new to Claude, update "What is sent to Claude" in the README and the table
  in SECURITY.md.
- **Health wording.** Text learned from the user's own data is hedged and non-causal ("goes
  with", not "causes"). The app does not diagnose; AI prompts route anything prescription-only
  to "ask a doctor".
- **Don't commit** `media/`, `data/` or `.env`.

## Reporting bugs and asking questions

Open an [issue](https://github.com/Erfan-m7/peak-system/issues) with what you did, what you expected,
what happened, and your browser and OS. For sign-in problems include your `RP_ID` and `ORIGIN`
(never the contents of `data/`); most of them are an origin mismatch. For anything
security-related, follow [SECURITY.md](SECURITY.md) instead.

## Licence

By contributing you agree that your work is licensed under the project's
[GNU AGPL v3.0](LICENSE).

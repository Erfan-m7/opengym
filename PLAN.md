# Peak System — refactor plan and working contract

This repository started as **openGym** (a self-hosted gym tracker: React + Vite frontend, Node API,
passkeys, JSON storage) with a **Peak System** prototype added under `peak-system/` (one
self-contained vanilla-JS page published as a claude.ai Artifact, "UI and plan only").

**Goal:** Peak System becomes the product. openGym shrinks to one section of it, **Gym**, whose job
is: recommend exercises for the user's goal, and let them watch the animated tutorials. Everything in
openGym that does not serve Peak System is removed. Peak's hand-rolled UI is rebuilt on openGym's
React components (charts, heatmap, body map, sheets, controls, icons).

Every sub-agent reads this file first. Sections 3–6 are a contract: file ownership, names and rules
are fixed so agents can work in parallel without colliding.

---

## 1. Decisions

| Topic | Decision |
| --- | --- |
| Frontend | One React 19 + Vite app (`frontend/`), HashRouter, zustand. Peak's views are rewritten as JSX on openGym's components and design system (`index.css`, `components/ui.jsx`, `LineChart`, `Heatmap`, `BodyMap`, `Media`, sheets, `Icon`). |
| Peak logic | Ported **verbatim in behaviour** from `peak-system/src/*.js` into ES modules under `frontend/src/peak/`. Same identifier names, named exports. Only the HTML-string views are rewritten. |
| State | Peak's state object (`peak-system-v1` shape) is the app state. Module-level, mutated in place, `save()` persists and re-renders (section 4). openGym's old state shape (`routines`, `workouts`, `bodyweight`, …) is gone. |
| Backend | Kept and slimmed: passkey accounts, guest mode, per-user state sync (`/api/data`), invite-only signup. Added: a Claude proxy (`/api/ai/*`) that replaces the Artifact runtime's `sample`. |
| AI | Server-side Claude via `ANTHROPIC_API_KEY`. No key, or guest mode → every AI feature falls back exactly as the prototype does outside claude.ai. |
| Calendar | The Artifact's Google Calendar connector is replaced by a downloadable `.ics` file with the same repeating events. |
| Dictation | Web Speech API where the browser has it; hidden otherwise. |
| Gym | Peak's A/B program, double progression and lift log stay (they are Peak logic). From openGym: the 1,324-exercise library, images + GIF demos, step instructions, muscle data and body map, and the **guided workout** (set-by-set logging with the demo on screen, rest timer, screen wake lock), now driven by Peak's program. New: goal-based exercise recommendations; every program lift links to its tutorial. |
| Imports | Kept: training history from FitNotes, Strong, Hevy and generic CSV, body weight from Apple Health. Imported sessions land in `state.gym.workouts` and feed Peak's lift log and weight log (section 4.4). |
| Plan sharing | Kept and widened to the whole system: one small file with the user's *plan* (rules, goals, if-then plans, training days, program, gym goal and picks) and no logs or measurements; importing merges. Plus a printable page of the plan. |
| Language | English only. The 12 locale packs and translated instruction packs are removed, `t()` calls are inlined. |
| Media | Unchanged: `media/img`, `media/gif` fetched once (`scripts/fetch-media.sh` or the compose `media` service), served by nginx. `VITE_IMG_BASE` / `VITE_GIF_BASE` can point at a CDN. |

### Removed from openGym
AI Coach (api/coach, Coach views, Agent SDK / Codex, OAuth), user-built routines, the weekly plan and
day overrides (Peak's program and training days replace them), supersets, openGym's progression rules /
1RM / effort (RIR/RPE) (Peak's double progression replaces them), body-weight sheets, stats and history
views, admin dashboard and presence, web push and reminders, the Capacitor Android
and iOS projects, the demo build and GitHub Pages workflow, the marketing `website/`, `ai-enablement/`,
`openGym_AI_Strategy.pdf`, the Claude/ChatGPT setup guides, locale packs.

### Kept from openGym
`components/`: `ui.jsx`, `Icon.jsx`, `LineChart.jsx`, `Heatmap.jsx` (generalised), `BodyMap.jsx`,
`Media.jsx`, `Modals.jsx`, `Toast.jsx`, `ErrorBoundary.jsx`. `lib/`: `api.js`, `exercises.js`,
`exercises-data.js`, `muscles.js`, `body-paths.js`, `format.js`, `nav.js`. `store/useUI.js`,
`index.css`, `views/Login.jsx`, the exercise library list and exercise detail sheet, the guided
workout view with `RestTimer`, `lib/sound.js` and `lib/wakelock.js`, `lib/import-csv.js`, `lib/plan-share.js`
(the last three views/libs are adapted to Peak's state in Phase 3; originals are at git commit `59fa429`).
API: sessions, WebAuthn, state storage, atomic writes. Infra: compose, nginx, Dockerfiles, media fetch.
`LICENSE` (AGPL-3.0) and `NOTICE.md` stay: this is still a fork and the attribution is required.

---

## 2. Target layout

```
frontend/
  src/
    App.jsx  main.jsx  index.css
    components/          openGym components (kept) + TabBar
    components/peak/     Peak building blocks: Vis.jsx, Shared.jsx, Rich.jsx + cross-slice pieces (section 5)
    lib/                 api.js ai.js dictation.js exercises*.js muscles.js body-paths.js format.js nav.js
    peak/                Peak engine (no React except the usePeak hook in store.js)
      util.js data.js store.js core.js vis.js
      char.js log.js run.js cap.js adapt.js water.js gym.js week.js exp.js cal.js
      links.js system.js sim.js twin.js skin.js people.js claim.js lib.js
      gymrec.js          new: goal-based exercise recommendations
      testing/fixture.js seeded states for tests
    store/               useStore.js (session + sync), useUI.js (sheets, toast)
    styles/              one CSS file per view slice
    views/               Today Week Gym System Simulate Character Areas Area Protocol Claims Settings Login
  e2e/                   Playwright smoke run over every route
api/                     server.js (auth, data, config) + ai.js (Claude proxy) + tests
web/  scripts/  docker-compose.yml  docs/
```

### Routes (HashRouter)

| Route | View | Legacy hash |
| --- | --- | --- |
| `/today` | Today (setup shown here until `state.setup`) | `#today` |
| `/week` | Week | `#week` |
| `/gym` | Gym: program, lift log, recommended, library | new (program + lift log came from `#train`) |
| `/gym/workout` | Guided workout (today's Peak session) | openGym `/workout` |
| `/system` | System overview | `#system`, `#you` |
| `/system/simulate` | Simulator + AI twin | `#simulate` |
| `/system/character` | Him: character, rules | `#character` |
| `/system/areas` | Areas list | `#areas` |
| `/area/:id` | Area page (`sleep train fuel focus mood people limits looks`) | `#<area id>` |
| `/know` | Protocol | `#protocol` |
| `/know/claims` | Claims | `#verdicts`, `#know` |
| `/settings` | Profile, appearance, account, backup, AI status | new |

Tab bar: **Today · Week · Gym · System · Know**. Settings is reached from a gear in the page header.

---

## 3. File ownership

An agent edits **only** the files its brief assigns. To change a file someone else owns, report it in
your final message instead of editing. Nobody runs `git commit`, `git stash`, `git checkout`,
`git reset` or `git clean`; delete files with plain `rm`. The lead integrates and commits between phases.

| Phase | Agent | Owns |
| --- | --- | --- |
| 1a | Shell | everything in `frontend/` **except** `src/peak/`, `src/components/peak/`, `src/lib/ai.js`, `src/styles/peak.css` |
| 1a | Core | `frontend/src/peak/{util,data,store,core,vis}.js`, `peak/testing/`, `frontend/src/components/peak/{Vis,Shared,Rich}.jsx`, `frontend/src/styles/peak.css` |
| 1a | API | `api/`, `web/`, `scripts/`, `docker-compose.yml`, `.env.example`, `.dockerignore`, `.github/`, `frontend/src/lib/ai.js` |
| 1b | Parts-1 | `frontend/src/peak/{char,log,run,cap,adapt,water,gym,week,exp,cal}.js` + their tests |
| 1b | Parts-2 | `frontend/src/peak/{links,system,sim,twin,skin,people,claim,lib}.js` + their tests |
| 2 | Lead | `frontend/src/peak/gymmap.js` (Peak lift names ↔ library exercise ids) |
| 3 | View agents | their `views/*.jsx`, `styles/<slice>.css`, the `components/peak/*` files listed for them in section 5 |
| 3 | Workout | `views/Workout.jsx`, `peak/workout.js`, `components/RestTimer.jsx`, `lib/{sound,wakelock}.js`, timer parts of `store/useUI.js`, `styles/workout.css` |
| 3 | Data | `lib/import-csv.js`, `peak/importer.js`, `peak/share.js`, `lib/plan-share.js`, `views/Settings.jsx`, `views/PlanPrint.jsx`, `styles/data.css` |
| 4 | Finish | docs, `e2e/`, removal of `peak-system/`, root-level files |

---

## 4. Engine contract (`frontend/src/peak/`)

### 4.1 Module map

| Legacy file | Logic goes to | Notes |
| --- | --- | --- |
| `data.js` | `peak/data.js` | same constants, exported. Keep the verdict-source patching out: `VERDICTS` rows keep their committed shape. |
| `app_a.js` | `peak/util.js` (pure helpers: `esc pad key addDays fromKey monday nice TIME sum avg sg plural`), `peak/store.js` (state), `peak/core.js` (everything else that is logic) | `core.js` **re-exports everything** from `util.js`, `store.js` and `data.js`, so any other module can take every `app_a.js`/`data.js` name from `./core.js`. |
| `part_vis.js` | `peak/vis.js` | logic only (`STATS`, `LIFT_ALIAS`, `liftGoal`, `splitBody`, …) |
| `part_<x>.js` | `peak/<x>.js` | `x` ∈ char log run gym links cap adapt week exp system cal sim twin skin people claim water lib |
| `app_z.js` | nothing in the engine | shell helpers move to the React shell; the big `click`/`submit`/`change` handlers are ported by the view agent that owns each control |

A list of every legacy top-level name per file is in `peak-system/SYMBOLS.md`.

### 4.2 `peak/store.js`

```js
export const LS = 'peak-system-v1'
export let state              // live binding. Mutated in place everywhere; reassigned only inside store.js
export const ui               // transient UI state the engine reads (ui.day, ui.route, ui.llm, …). Never persisted
export function fresh()       // legacy fresh(), plus prefs and gym (below)
export function normalize(s)  // legacy normalize(), preserving prefs and gym
export function save()        // legacy save(): stamp state.updated, prune, write localStorage; then notify + onSave hooks
export function touch()       // re-render without saving (legacy render(1) after a ui.* change)
export function subscribe(fn) // → unsubscribe
export function getRev()      // monotonically increasing integer, bumped by save()/touch()/replaceState()
export function usePeak()     // React hook (useSyncExternalStore). Returns state; the component re-renders on every bump
export function replaceState(raw, {persist = true} = {})  // normalize(raw) → state. Used by sync pull, backup import, tests
export function exportState() // deep JSON copy of state
export function resetState()  // fresh() → state, persisted
export function onSave(fn)    // called after every save(); the session store uses it to schedule a server push
export function toast(msg, opts)   // opts.undo: () => void adds an Undo action. Delegates to setToast()'s handler
export function setToast(fn)       // the shell registers the real toast
export const L, setL          // legacy log accessors
```

State additions over the legacy shape (both survive `normalize`):
`state.prefs = {theme: 'dark' | 'light', accent: 'lime' | …, body: 'male' | 'female'}` and
`state.gym = {}` (owned by the Gym slice: goal, equipment, level, saved exercises).

The legacy `connect()` / `push()` / `setSync()` (Artifact `db`) are **not** ported; sync is the
session store's job through `onSave`, `exportState`, `replaceState` and `state.updated`.

### 4.3 Porting rules

1. **Same names, named exports.** Every legacy top-level function/constant that is logic is exported
   under its legacy name from its target module. Import what you need by name; `./core.js` has
   every `app_a.js` and `data.js` name.
2. **Behaviour is frozen.** Do not "improve" thresholds, wording, rounding or maths. Copy the code,
   change only what ES modules and the rules below force.
3. **No DOM in the engine.** No `document`, `$()`, `innerHTML`, `location.hash`, focus handling.
   - `render()` / `render(1)` → `touch()`.
   - `toast(msg)` → `toast` from the store. `toastU(msg)` (undo toast) → `toast(msg, {undo: fn})`.
   - Status text poked into the DOM (`$("#skinstat").textContent = …`) → set a `ui.*` field and `touch()`.
   - `route()` → `ui.route` (the shell keeps it set to the legacy view id: `today`, `week`, `system`,
     `simulate`, `character`, `areas`, `protocol`, `verdicts`, `gym`, `settings`, or an area id).
   - `focusBack(...)`, `scrollIntoView`, `window.scrollTo` → dropped; views handle focus.
4. **Views are not ported into the engine.** A legacy function whose job is to return page markup
   (`vToday`, `programCard`, `expCard`, `skinSection`, …) is left for Phase 3. If such a function
   contains real computation, extract that computation into an exported function named
   `<legacyName>Model()` that returns plain data, so the JSX can stay thin. List every skipped view
   function and every `…Model()` you created in your final report.
5. **Inline markup in engine text is allowed, action attributes are not.** Short strings with
   `<b>`, `<i>`, `<span class>` stay as they are and are rendered with `<Rich html={…}/>`; anything
   user-typed inside them must still go through `esc()`. Attribute strings such as
   `'data-act="go" data-v="train" data-to="k-squat"'` become plain objects with the same fields:
   `{act: 'go', v: 'train', to: 'k-squat'}`. Views run them through `runAct` (section 5).
6. **Platform calls.**
   - `window.claude.use("sample")` → `getAI()` from `../lib/ai.js` (same `json()` / `limits()` shape).
   - `window.claude.use("dictation")` → `getDictation()` from `../lib/dictation.js`.
   - `window.claude.use("mcp")` calendar calls → `.ics` generation in `peak/cal.js` (`calEvents()` stays;
     add `calICS()` returning the file text).
7. **Tests.** Each engine module with real logic gets a `*.test.js` beside it (vitest), driven by
   `peak/testing/fixture.js` (`threeWeeks()`, `seed(raw)`), asserting concrete numbers taken from the
   legacy behaviour. Run `npx vitest run src/peak` and `npx eslint src/peak` before reporting.
8. Lines in the legacy source are very long and dense. Reformat to readable multi-line code when
   you port, but do not rename locals for the sake of it.

### 4.4 Gym data (`state.gym`)

```js
state.gym = {
  goal, equip, level,        // recommendation inputs (Gym slice)
  picks: { A: [{id, sets, reps}], B: [...] },   // exercises the user added to a session from recommendations
  restSec: 90,
  workouts: [                // finished guided or imported sessions, oldest first
    { id, d: 'YYYY-MM-DD', start, end, name, session: 'A' | 'B' | null, imported?: 'strong' | …,
      entries: [{ id /* library exercise id, or null */, name? /* set when an import could not match the library */,
                  slot?: 'squat'|'hinge'|'push'|'press'|'pull', sets: [{ w, r, sec?, done }] }] }
  ],
  active: null               // the workout in progress, same shape plus { cur, k }
}
```

Peak's engine keeps reading `state.lifts[day][slot] = {ex, kg, reps, sets}` and `state.log[day].train`;
it never reads `state.gym.workouts`. The bridge is one-way and lives in `peak/workout.js`:

- **Start**: `buildSession(k)` turns `sessionFor(k)` + `sessionTargets(k)` (main lifts with their kg × reps
  × sets targets), the session's accessories and `state.gym.picks` into workout entries. Library ids come
  from `peak/gymmap.js` (`exIdOf(name)`, `nameOfEx(id)`, `slotOfEx(id)`).
- **Finish**: `finishWorkout()` appends to `state.gym.workouts` and calls `workoutToLifts(workout, {overwrite})`
  (exported from `peak/workout.js`; mutates `state`, does not `save()` or toast), which
  writes one `state.lifts[day][slot]` row per program lift (working weight, lowest reps reached across the
  done sets, number of done sets — the convention Peak's double progression expects) and marks the day's
  training step done exactly as the legacy lift form does.
- **Imports** use the same `workoutToLifts` for days that have no lift row yet, set `log[day].train = 'lift'`
  when unset, and write Apple Health body weight to `state.w[day]`. Existing entries are never overwritten.

---

## 5. View contract

- Views call engine functions directly while rendering and start with `const state = usePeak()`.
  Handlers mutate `state` (or call an engine function), then `save()`; pure UI toggles use React state,
  or a `ui.*` field + `touch()` when the engine reads that field.
- **Reuse before writing.** Buttons, fields, switches, segmented controls, steppers, sliders, checks,
  rows and sections come from `components/ui.jsx`; line charts from `LineChart`; year/14-day activity
  from `Heatmap`; muscles from `BodyMap`; exercise demos from `Media`/`Thumb`; bottom sheets and
  confirms from `useUI` (`openSheet`, `confirmSheet`); icons from `Icon`. A Peak-specific visual
  (ring, range bar, ripple/flow map, radar, timeline) is written once in `components/peak/Vis.jsx`
  and reused. No new hand-rolled chart where `LineChart` fits.
- Styling uses openGym's CSS variables and classes from `index.css`. Slice-specific rules go in
  `styles/<slice>.css`, imported by the view. Do not edit `index.css` or another slice's CSS.
- Legacy HTML-string helpers become React components named in PascalCase after the legacy function:
  `ring()` → `Ring`, `rangeBar()` → `RangeBar`, `insRow()` → `InsRow`.
- `components/peak/Shared.jsx` exports `runAct(desc)` (executes an engine action object such as
  `{act: 'go', v, to}`), `useArrive()` (scroll to / focus the element a `go(view, to)` asked for) and
  the `app_a.js` shared pieces (`InsRow`, `Bars`, `Spark`, `GoalBar`, `CiRow`, …).
- `lib/nav.js` exports `go(view, to)` (legacy view id → route, section 2) and `nav(path)`.
- Wording is product copy that went through many review rounds: keep the text of the legacy views.
- Accessibility carried over from the prototype: real buttons and labels, visible focus, 44 px tap
  targets, `aria-pressed` / `aria-expanded` where the legacy markup had them.

### Cross-slice components (Phase 3)

| Component file (`components/peak/`) | From legacy | Owner | Used by |
| --- | --- | --- | --- |
| `TargetList.jsx` (default `TargetList({k, fold})`) | `tgtList` | Gym | Today |
| `LogForms.jsx` (`LogCard({n, sel, today})`, `SleepForm({sel, n})`, `WeightForm({sel})`, `LiftQuick({sel, only})`, `Pills({k, n})`) | `part_log.js` views | Today | System (area pages) |
| `ReviewCard.jsx` (`ReviewCard`), `Setup.jsx` (`Setup`) | `reviewCard`, `vSetup` | Today | Week, System, Simulate |
| `WaterStrip.jsx` | `waterStrip` | Today | — |
| `ExpCard.jsx` | `expCard` | Week | — |
| `CalRow.jsx` | `calRow` | Week | — |
| `Links.jsx` (`LinkMap`, `LinkRows`, `DrinkChain`) | `part_links.js` views | System | Today |
| `Twin.jsx` (`TwinSection`) | `twinSection` | Simulate | — |
| `Skin.jsx` (`SkinSection`), `People.jsx` (`PplSection`, `PplAISection`) | area extras | Agents slice | System (area pages) |

View slices: **Today** (`part_run`, `part_log`, `part_adapt`, `part_cap`, `part_water`, `vToday`,
`vSetup`, `reviewCard`), **Week** (`part_week`, `part_exp`, `part_cal`), **System** (`part_system`,
`part_links`, `part_char`, `vAreas`, `vArea`, area charts), **Simulate** (`part_sim`, `part_twin`),
**Agents** (`part_skin`, `part_people`, `part_claim`, `part_lib`: Claims, Protocol, Skin, People),
**Gym** (`part_gym`, `liftLog`, `strengthChart`, library, tutorials, recommendations),
**Workout** (guided workout from openGym's `views/Workout.jsx` and the workout lifecycle in `sheets.jsx`,
rebuilt on `state.gym` and Peak's program), **Data** (imports, whole-system plan sharing and print,
Settings wiring).

---

## 6. Backend contract

```
GET  /api/health                      { ok }
GET  /api/config                      { name, inviteOnly, ai: boolean }
GET  /api/me                          { user }                      401 when signed out
POST /api/register/options|verify     passkey signup ({name, code?})
POST /api/login/options|verify        passkey sign-in
POST /api/logout  /api/logout/all
GET  /api/data                        { state }                     per-user Peak state
PUT  /api/data                        { state }  → { ok }
GET  /api/ai/limits                   { tools, images: {mediaTypes, maxInputBytes, maxCount}, … }
POST /api/ai/messages                 constrained Claude Messages relay (signed-in users only, rate-limited)
```

`frontend/src/lib/ai.js`: `getAI()` resolves to `null` (guest, or the server has no key) or to an
object with the Artifact `sample` shape the prototype already uses:
`json(prompt, {modelTier, images, tools: [{name, description, inputSchema, execute}], signal, cache})`
and `limits()`, throwing `{code}` errors with the codes in `TWIN_ERR` (`part_twin.js`).
The tool loop runs in the browser (tools read local state); the server never executes tools.

---

## 7. Phases

1. **1a** (parallel): Shell, Core, API. **1b** (parallel, after Core): Parts-1, Parts-2.
2. **Integrate**: lead builds, lints, runs tests, fixes seams, commits.
3. **Views** (parallel): Today, Week, System, Simulate, Agents, Gym, Workout, Data.
4. **Finish**: remove `peak-system/` (research notes move to `docs/research/`), rewrite README and
   docs, CI, Playwright smoke run over every route with a seeded state in light and dark, code review,
   final fixes, commit and push.

Done means: `npm run build`, `npm run lint`, `npm test` (frontend) and `npm test` (api) pass; the
smoke run loads every route without console errors; no file in the repo belongs only to a removed
feature.

---

## 8. Phase 3 handbook (view agents)

Phase 1 is integrated: the shell, the engine (561 tests) and the API build and pass. Every route
renders a placeholder from `components/Placeholder.jsx`; your job is to replace yours.

### Where things are
- **Legacy reference** (wording, structure, behaviour): `peak-system/src/*.js` (views are HTML-string
  functions; `app_z.js` has the click/submit/change handlers), `peak-system/src/style.css`. Lines are
  very long: read with `fold -w 300` or Read with offset/limit, never from truncated output. To see the
  legacy page: `cd peak-system/src && HARNESS=harness-dev.html python3 build.py`, then open
  `harness-dev.html` with Playwright (`peak-system/review-kit/kit.js` shows seeding).
- **Engine**: `frontend/src/peak/<x>.js`. `grep -n "^export" frontend/src/peak/<x>.js` lists the API.
  For each legacy view function `foo()` there is a `fooModel()` returning plain data (numbers, labels,
  flags, action objects) and for each legacy control an `act<Name>()` function. **Do not re-derive
  logic in a component**: if a model lacks something, add a field to the model in the engine module
  (you may edit the engine modules of your own slice; keep their tests green and add a test).
- **Original openGym files** for features being adapted (Workout, imports, plan share):
  `git show 59fa429:frontend/src/<path>`.

### Building blocks
- `components/ui.jsx`: `Button({variant: plain|primary|tinted|danger|ghost, size: sm|xs, icon, trailingIcon})`,
  `NumberField`, `TextField`, `TextArea`, `SearchField`, `Switch`, `Segmented({options:[{value,label,icon?}], value, onChange})`,
  `Stepper`, `Slider`, `Check`, `Section({title, footer})`, `Row({icon, iconTint, title, subtitle, value, accessory, onClick})`, `SelectRow`.
- `components/Header.jsx`: `Header({title, subtitle, back, onBack, gear = true, children})`.
- `components/LineChart.jsx`: `LineChart({points:[{t, y, d?, m?, note?}], h, unit, color, axes, goal, invert})`.
- `components/Heatmap.jsx`: `Heatmap({values: {'YYYY-MM-DD': n}, onDay, weeks, label})`.
- `components/BodyMap.jsx`: `BodyMap({load, body, onMuscle, selected})`, `BodyMapLegend`. `Media({ex})`, `Thumb({ex})`.
- `components/Icon.jsx`: `<Icon name>`; every Peak area id and tab id is a valid name (`sleep`, `train`, `fuel`,
  `focus`, `mood`, `people`, `limits`, `looks`, `today`, `week`, `gym`, `system`, `know`), plus the openGym set.
- `store/useUI.js`: `useUI.getState().openSheet(close => <JSX/>, {kind: 'sheet'|'center'})`, `confirmSheet({title, message, confirmText, danger, onConfirm})`, `toast(msg, {undo})`.
- `components/peak/Vis.jsx`: `PIcon`, `Ring({p, c, size, children})`, `Fact`, `Facts({items, n, trio})`, `Tile`, `ARow`,
  `BedChart`, `StrengthChart`, `Dots14`, `IfThen({plan})`, `RangeBar({now, lo, hi})`, `FlowMap({edges})`, `Days14`.
- `components/peak/Shared.jsx`: `runAct(desc)`, `useArrive()`, `flash()`, `InsRow({x, showArea, noPlan})`, `Bars`, `Spark`,
  `AreaChart({a, e, n})`, `GoalBar`, `CiRow({f, k, n})`. `components/peak/Rich.jsx`: `<Rich html>` for engine markup.
- `lib/nav.js`: `go(view, to)`, `nav(path)`, `ROUTES`. `lib/exercise-sheet.jsx`: `openExercise(idOrEx)` — outside the
  Gym chunk load it with `import('../lib/exercise-sheet.jsx')` so the 888 KB dataset stays out of the first chunk.
  `peak/gymmap.js`: `exIdOf(name)`, `accIds(name)`, `nameOfEx(id)`, `slotOfEx(id)` (ids only, safe anywhere).
- CSS: openGym tokens and classes from `index.css` (`.card`, `.list`, `.item`, `.chips`/`.chip`, `.tag`, `.tiles`,
  `.sect`/`.sect-b`, `.btn`, `.input`, `.muted`, `.small`, `.dim`, `.row`, `.grow` …). Peak building blocks are in
  `styles/peak.css` with a `pk-` prefix; status letters used as classes: `w` on track, `l` partly, `a` act now,
  `s` no data, `p` accent. Put your own rules in `styles/<slice>.css` with a slice prefix, import it from your view.
  Both themes must work: use variables, never literal colours.

### Rules that came out of phase 1
- `vSystemModel()`, `vSimModel()`, `vWeekModel()` signal "not set up yet" (`null` / `{setup: false}`): render `<Setup/>`
  (`components/peak/Setup.jsx`, owned by the Today slice) in that case.
- Season form: use `actSeason` / `actSeasonEdit` from `peak/system.js`. Area on/off: `actAreaOn` / `actAreaOff` from
  `peak/lib.js`. "Try it for 7 days" buttons anywhere: `actExpStart(id, now)` from `peak/exp.js`.
- Every button on the weekly review card must also call `actReviewed` (`peak/week.js`).
- Claude availability: `SAMPLE` / `SAMPLE_LIMITS` (live bindings from `peak/twin.js`) and `ui.llm`; the models expose
  `can`. Where legacy copy said "open this page in claude.ai", write: "Needs Claude: sign in on a server with a
  Claude key." Guests never have Claude.
- `actDraft(text)` (day note) does not re-render: keep the textarea value in component state and re-sync from
  `ui.draft` when the engine changes it (dictation, parse result).
- Never use `LIFE`, `AREA`, `H`, `GROUPS`, `TONE`, `VLABEL` at module top level in an **engine** file (import cycle);
  in components and inside functions it is fine.
- Typing actions (`actTwinQ`, `actClaimQ`, …) call `touch()`, so inputs can be controlled from the model.
- Views that the user can reach by `go(view, to)` call `useArrive()` once; keep the legacy element ids that
  engine actions target (`k-<slot>`, `lifts`, `program`, `plan-<area>`, `goal`, `say`, …).

### Checking your work
Other agents are editing other views at the same time, so `npm run build` may fail for reasons that
are not yours. Use, from `frontend/`:
- `npx eslint <your files>` (must be clean) and `npx vitest run <your tests>`.
- A dev server on **your own port** (`npx vite --port <port> --strictPort &`; kill it when done) and
  `node e2e/shot.mjs --port <port> --route <route> --seed 3weeks --out <png> [--light] [--full] [--at 08:30] [--signed-in]`,
  which prints console errors. `e2e/kit.mjs` (`open({port, route, seed, scheme, at, signedIn, aiReply})`) is the
  same thing as a library for scripted interaction: click through your controls, assert on text, and stub
  Claude's answer with `aiReply`. Look at your screenshots (Read the PNG) in dark and light at 390 × 844 and
  at 1280 wide; fix overlap, clipped text and unreadable contrast.
- Screenshots and scratch scripts go in `/tmp/claude-0/s/316821025117/scratchpad/<slice>/`, never in the repo.
- Exercise images come from a CDN this sandbox blocks; broken thumbnails in screenshots are expected.

Ports: Today 5201 · Week 5202 · System 5203 · Simulate 5204 · Agents 5205 · Gym 5206 · Workout 5207 · Data 5208.

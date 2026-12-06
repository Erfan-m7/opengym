# The Engine — requirement and design

Status: built. This document is the requirement and the design reasoning behind the engine (the
"why"). The engine as it exists is documented in [ARCHITECTURE.md](ARCHITECTURE.md), which is the
reference; where the two differ, the code and ARCHITECTURE.md are right. Notes marked **As built**
record where the build deliberately differs from what is written here. Section 10 is kept as
history. An earlier plan that put the Mentor at the centre was folded into this document and
ARCHITECTURE.md and removed; here the Mentor is the interface and the engine is the centre.

## 1. The requirement, restated

> Peak System is an engine whose job is to run one person's life, and to make that person a high
> performer: well above average, with the benefits arriving early enough to compound.
> It holds a model of the person and a definition of how their days, weeks and training should go.
> Before it guides anyone, it **rehearses** that definition in simulation and corrects it until it holds
> up. Then it guides the real person, watches what actually happens, and keeps correcting.
> All capability lives in the engine. The **Mentor** is how a person talks to it: the place to tell
> it who they are and what they want, and the only way to change how it runs.

Seven statements follow from that, and each one is a rule for the code.

1. **One engine, one definition.** Everything the app does for a person comes from a single
   definition held by the engine: targets, schedule, training program, rules, which screens show
   what. No screen has its own settings.
2. **Simulate first.** No definition guides the person until the engine has run it forward in
   simulation, found what breaks, and fixed it. The same applies to every later change: it is
   simulated before it is applied, and the person sees the before and after.
3. **The engine learns the person.** Simulation starts from published averages. As logs arrive, the
   engine calibrates to this person (how often they really do each step, how their weight actually
   responds, when they really go to bed) and its simulations get more accurate.
4. **The Mentor has no powers of its own.** Whatever the Mentor does, by form, button or
   conversation with Claude, is a command to the engine. If the engine cannot do it, the Mentor
   cannot do it. If Claude is unavailable, the same commands are available as forms and buttons.
5. **The whole of life, not training.** The engine covers eighteen areas in six groups (Body, Mind,
   Edge, Work, People, Self), defined in `docs/research/life-areas.md`. Training is one of them. Every area
   is built the same way, and every hour of the week belongs to exactly one area, so the engine can
   tell when a life as planned does not fit into a week.
6. **Invest for return, soonest first.** Time, energy, attention and money are capital. Everything the
   engine can recommend is a *play* with a cost, a benefit, a time to first benefit, a duration and an
   evidence grade (`docs/research/high-performer.md`). The engine starts what is cheap, fast and
   compounding first, a few at a time. Sleep is part of the accounting, not outside it: the engine
   may trade it for time when the return beats the priced cost, it holds up in the person's own
   signals, and it stays above a floor (`high-performer.md` §5).

7. **Mindset plus system.** The person brings the mission; the engine is the system
   (`high-performer.md` §7). Direction holds the mission and goals, which may be far beyond the
   current plan: rehearsal judges the week, never the size of a goal, and tuning never lowers one.
   Each area offers lead measures; up to five become the daily KPI tracker on Today. Low-cost,
   long-odds attempts are tracked as shots, by count. The Mentor can reverse-engineer a goal from
   people who reached it, always with the survivorship caveat.

## 2. The engine's life cycle

```
            ┌────────────── Mentor (interface) ──────────────┐
            │  tell it about you · ask · propose a change     │
            └───────────────────────┬─────────────────────────┘
                                    │ commands
   person ──► PLAN ──► REHEARSE ──► GO LIVE ──► GUIDE ──► OBSERVE ──► CALIBRATE ─┐
                 ▲        │  tune until it holds                       │         │
                 │        └── flags, projections, what was changed     ▼         │
                 └────────────────────── REVIEW (weekly): drift, proposals ◄─────┘
```

| Stage | What the engine does | What the person sees |
| --- | --- | --- |
| **Plan** | Turns the person model into a draft definition (targets, schedule, program, rules, layout) | Nothing yet |
| **Rehearse** | Simulates the draft for 12 weeks; scores it; adjusts it within safety bounds; repeats until nothing blocks | A rehearsal page: a simulated first week, projected weight / strength / sleep / plan-kept ranges, what the engine found and what it changed, a readiness score |
| **Go live** | Commits the rehearsed definition; every screen now follows it | "Start" |
| **Guide** | Runs the day: the timeline, targets, sessions, the next step | Today |
| **Observe** | Takes in check-ins, notes, workouts, weigh-ins | Logging as today |
| **Calibrate** | Learns this person's rates and responses from the logs | "The engine knows you from N days" |
| **Review** | Weekly: compares what happened with what was simulated, re-simulates, files proposed changes | Proposals, each with its simulated before and after |

A person who never opens the Mentor still gets an engine: the default definition (today's behaviour)
is simply the engine's built-in starting point.

## 3. What the engine consists of

`frontend/src/peak/engine/` becomes the heart of the code. Existing modules stay, but they stop
owning decisions: they read the definition.

| Module | Capability |
| --- | --- |
| `person.js` | The person model: body, objectives, identity, schedule, constraints, pace. Validation |
| `config.js` | The definition's schema: every value that can be changed, its bounds and its check. The single safety gate |
| `plan.js` | Person → draft definition (energy, food, sleep, day shape, training, identity, layout) |
| `program.js` | Training goal, days and equipment → the gym program |
| `schedule.js` | Definition → the blocks of any weekday (sleep, work, commute, training, meals, focus, reading). Pure. Used by both simulation and the real day |
| `simulate.js` | Runs a definition forward: feasibility, load, energy balance, adherence, outcomes; returns flags, projections and a readiness score. Pure. Reuses the outcome curves in `sim.js` |
| `tune.js` | Rehearsal loop: simulate → find what blocks → adjust within bounds → repeat; records what it changed and why |
| `calibrate.js` | Learns personal parameters from the logs (building on `adapt.js` `stepRate`, the weight trend, sleep stats) |
| `commands.js` | The only door: set person, plan, rehearse, go live, propose, accept, decline, revert, review. Keeps the change history |
| `project.js` | Writes the live definition onto the fields older modules still read, so nothing is configured in two places |
| `review.js` | Weekly review: drift between simulated and actual, rule-based proposals |
| `tools.js` | The command set described for Claude: the Mentor's conversation is tool calls into `commands.js` |
| `index.js` | The facade views and the Mentor import |

**As built:** the engine also has `bounds.js` (the limits, importing nothing), `clock.js` (clock
arithmetic on a definition's day), `layout.js`, `playbook.js`, `kpi.js` and `todaycard.js`.
`rehearse()` lives in `tune.js` and `review()` in `review.js`; they are commands in the sense
used here, but not in `commands.js`. ARCHITECTURE.md has the module map.

`frontend/src/peak/mentor/` shrinks to the interface: the intake form models, the Mentor home's model
and the conversation (prompt, turn handling, fallbacks). It imports the engine; the engine never imports it.

## 4. Areas

Eighteen areas, each a small module in `engine/areas/` with the same eight faces
(`docs/research/life-areas.md` section 3):

| Group | Areas |
| --- | --- |
| Body | Sleep · Training · Food · Health · Presentation |
| Mind | Focus · Mood |
| Edge | Learning · Communication · AI leverage |
| Work | Career · Money · Home |
| People | People · Community |
| Self | Direction · Leisure · Limits |

```js
area = {
  id, t, group, sub,
  model(person)            → the fields the intake asks for this area
  defaults(person)         → this area's part of the definition
  paths                    → its changeable values: {[path]: {label, fmt, check}}
  blocks(def, dow)         → [{id, kind, at, minutes, fixed?}]   the hours it claims that weekday
  steps(def, day)          → [{id, at, label, do, why}]          what Today asks for
  fields                   → the check-in fields it logs
  simulate(def, ctx)       → {series?, outcomes?, flags}         projections and what can go wrong
  review(def, logs)        → proposals from the person's own data
  plays                    → [{id, t, cost: {minutes, money, effort}, benefit, first /* days */,
                               lasts: 'fades' | 'holds' | 'compounds', evidence, start(def) → ops}]
  limits                   → what the engine must not do here, as text shown to the person
}
```

Eight areas exist today as `LIFE` entries with goals, check-in fields, coaching rules and evidence
(sleep, train, fuel, focus, mood, people, limits, looks). They are wrapped, not rewritten: the area
module delegates to the existing code and adds the faces it lacks (`blocks`, `simulate`, `plays`);
Looks widens into Presentation. The ten
new areas (health, learning, communication, AI leverage, career, money, home, community, direction,
leisure) are written against
the interface directly, starting plain: the person's own numbers, arithmetic, and no claims the guide
does not support.

**As built:** the interface has more faces than the eight above, all declared on the area and
picked up by the app without further wiring: `defaults(person)` (the area's part of a new
definition), `modelDefs` (the questions it asks, stored in `person.areas`), `fieldDefs` and
`fieldEvery` (new check-in fields, and how often they are asked), `done` (which check-in field
ticking a step writes), `kpis` (below) and `playsFor` (plays that depend on the definition, such
as a course being weighed). Presentation keeps the id `looks`. The ten newer areas run only on a
live definition, and a new definition starts each of them off.

**The week is a budget.** `schedule.js` lays out every area's blocks for each weekday. Sleep is
budgeted first, fixed blocks (work, commute, appointments) next, then the rest in the order of the person's
priorities. The total cannot exceed 168 hours; what is left is reported as free time, and Leisure has
a protected minimum. A definition that does not fit fails rehearsal with a flag on the area that
overflows. **As built:** overlaps between blocks are reported as clashes, not resolved; Leisure's
minimum (10 hours a week to start, a value the person can move) is a warning while Leisure is on.

**KPIs.** An area's `kpis` face lists its lead measures: `[{id, t, unit, from: {field} | {step},
target(def) → number | bool}]`, each a number the person controls today. `areas.direction.kpis`
holds the chosen ids (up to five). `engine/kpi.js` gives `kpiModel(day)` (each KPI's value against
target, and the last 14 days as a run) for the tracker card on Today (module id `kpi`) and
`kpiWeekModel()` for the Week page and the weekly review. **As built:** the tracker is daily: each
KPI reads as hit, missed or not logged for a day, and the week view counts days and the run still
going.

**Goals and shots.** `areas.direction.mission` and `areas.direction.goals` (`[{t, by, stretch,
area?, measure?}]`). No remedy in `tune.js` may change either. Where a goal names a measure an area
simulates, the simulation reports the gap and the changes that would close it. `areas.career.shots`
is a weekly number; the `shots` signal is a stepper; a "no" is logged like any other attempt.

**The playbook.** `engine/playbook.js` ranks every area's plays for this person (low cost, large
benefit, early first benefit, compounding, firm evidence; multipliers such as sleep first) and
staggers them by the person's pace. The plan a person rehearses is the top of that list turned into
a definition; the rest is what the engine proposes next. The existing Protocol (habits ranked by
return) is the playbook's seed. **As built:** the draft a person rehearses comes from the planner
(`plan.js`) and each area's `defaults`, not from the playbook. The playbook is a separate ranking,
staggered by `policy.newPerWeek`; starting a play files a proposal (or, for a habit that changes
nothing in the definition, records it as started).

**Advice stops where a professional starts.** Health organises care and never gives it. Money does
arithmetic on the person's own numbers and never recommends a financial product. Mood keeps its
"see a GP" and crisis paths. Career and Learning are different: there the engine does recommend
specific courses and qualifications, when they pass the worth-it test and with what to verify before
paying (`high-performer.md` §6).

## 5. The definition and the state

```js
state.engine = {
  v: 1,
  person,                    // who the engine runs
  status: 'default' | 'rehearsal' | 'live',
  config,                    // the live definition (null while status is 'default')
  draft: {config, sim, tuning: [{path, from, to, why}], readiness} | null,   // what is being rehearsed
  model: {n, at, adherence: {[stepId]: p}, bedDrift, trainRate, needAdj},     // calibration
  changes: [{id, at, source: 'planner' | 'mentor' | 'review' | 'you', title, why,
             ops: [{path, to}], sim: {before, after} | null,
             status: 'open' | 'accepted' | 'declined' | 'reverted', before?: [{path, from}]}],
  runs: [{id, at, kind: 'rehearsal' | 'change' | 'review', weeks, readiness, flags: n}]   // last 10
}
state.mentor = {chat: [{role: 'you' | 'mentor', text, at, changes?: [id]}]}   // last 30
```

**As built:** the stored shape also has `draft.stale` (the person's answers changed since it was
built), `model.short` (energy and mood the day after a short night), `before[].why` on a change
(the reason a value had, restored on revert), `state.engine.plays` (plays started from the
playbook that change nothing in the definition) and `cites` on a Mentor turn (pages a web lookup
returned). ARCHITECTURE.md has the exact shape.

The definition (`config`) is the planner's plan — `food`, `sleep`, `train`, `day`, `identity`,
`layout`, `why` — plus `areas: {[areaId]: {on, ...that area's values}}` for all eighteen areas, and
`policy` for the engine settings that were constants in code and that the Mentor should be able to
change: progression (`deloadPct`, `stallSessions`), adherence assumed in simulation, how many new
habits may start in one week, and the sleep floor (`sleepFloor`).

`state.targets`, `state.layout`, `state.gym.program`, `state.profile`, `state.char`, `state.areas` and
`state.season` remain, as **projections** of the live definition written only by `project.js`. Direct
edits the app already allows (Settings, the Him page, arrange-this-page) become engine commands with
source `you`, so there is still one history and one way in. **As built:** `stop()` returns the
engine to its default state and leaves the projected fields with the values they had. A shared plan
file carries the live definition without its food section, a sleep trade or any area's own values:
for the areas it says only which are on.

## 6. Simulation, concretely

Deterministic and pure: `simulate(config, person, model, {weeks = 12})` returns

```js
{weeks,
 week1: [{dow, blocks: [{id, kind, start, minutes}], free}],          // the simulated first week
 series: {weight: [{w, v, lo, hi}], kept: [...], sleep: [...], load: [...]},
 outcomes: [{id, label, now, lo, hi, unit}],                           // at the horizon
 flags: [{level: 'block' | 'warn' | 'note', path, text, fix?}],
 readiness}                                                            // 0–100
```

- **Feasibility.** Each weekday's blocks are laid out from `schedule.js`. Overlaps, a session inside
  work hours, training within two hours of bed, less sleep than the definition asks for, no room for
  a meal after training: each is a flag tied to the path that causes it.
- **Load and recovery.** Weekly hard sets per muscle from the program, sessions against sleep hours
  and the capacity rules the app already uses.
- **Energy.** Calories against need → weekly weight change with a range, time to a target weight when
  there is one. The planner's guardrails (calorie floor, no deficit under 18 or at a low weight for
  height, capped loss rate) are flags of level `block`. **As built:** there is no time to a target
  weight, because the person model has no target weight; the simulation gives the weekly change
  and its range.
- **Adherence.** The chance each step is done: the person's own rate once `calibrate` has data, a
  prior by pace and number of new habits before that. Too many new habits at once is a flag whose
  fix is to phase them in. **As built:** phasing is by area, not by habit: the prior falls with
  each area started beyond the three a plan begins with and the pace's allowance, and the fix
  starts the lowest-priority of those areas later (switched off for now).
- **Return over time.** For anything that accumulates (hours practised, pages read, money saved) the
  totals at the horizon, and the same totals if the person started a year later. Hours and amounts
  only; no invented income figures. The first two weeks must contain plays whose first benefit falls
  inside them, or rehearsal flags the plan as slow to pay.
- **Outcomes.** Strength, energy, mood, sleep at the horizon with low and high estimates, from the
  curves already in `sim.js`, scaled by expected adherence. Same hedged wording as the current
  simulator: ranges from research, not a promise.

**Sleep trades.** `config.sleep.trade = {hours, until, play, why} | null`. `simulate` prices a trade
(the guide's effects of short sleep, then the person's own next-day energy, mood and focus once
`calibrate` has them) against the return of the play the hours go to. `review` checks whether it is
holding up (energy, mood, focus blocks, training targets, illness against the person's baseline) and
proposes ending it with recovery nights when two signals slip. `policy.sleepFloor = {week, night}`
(6 and 5 hours to start) bounds every trade; the config check has a hard lower bound beneath it.

**Courses and qualifications.** A recommendation is a play of kind `course`: `{name, provider, what
it unlocks, cost, hoursPerWeek, weeks, firstBenefit, alternatives, verify: [...]}`. It comes from the
Mentor's conversation with Claude, passes the worth-it test in `high-performer.md` §6, and must fit
the rehearsed week and the self-investment budget. With `AI_WEB_SEARCH` enabled on the server, Claude
checks price, dates and accreditation on the web and cites where; without it, those items stay in
`verify` for the person. **As built:** courses are stored in `areas.career.courses`, always filed
as "weighing", and Career turns them into plays (`playsFor`). Accepting a priced course needs the
person to confirm they checked the price, dates and recognition themselves.

**Rehearsal** (`tune.js`): simulate; for each `block` or `warn` with a known fix, apply the fix
inside the config's bounds (move the session, shorten it, drop a training day and re-split, raise
calories toward need, widen the sleep window, shorten the reading block, phase habits); simulate
again; stop when nothing blocks or after eight rounds. Every adjustment is recorded with its reason
and shown to the person. A definition with a remaining `block` cannot go live. **As built:** a
remedy is kept only when the next simulation is strictly better (fewer blocks, or as many and a
higher readiness). Two remedies were added: switching off the lowest-priority optional area that
holds time, and any fix a flag carries itself. No remedy whose ops touch a goal (the mission,
goals, KPIs, goal paths, the number of shots) is tried, and Direction is never switched off.

**Changes** are simulated before and after (four weeks is enough) so each proposal shows what it
would move.

**Calibration** (`calibrate.js`): after 14 logged days — per-step completion rates, average bedtime
against target, training sessions done against planned, and an adjustment to estimated energy need
from the weight trend when the person is on a planned deficit or surplus. Bounded, and reported in
plain words ("your weight is moving slower than predicted, so the engine now assumes you need about
150 kcal less than the formula says"). **As built:** bedtime is the median minutes late over five
nights or more, the need adjustment stays within ±300 kcal, and calibration also compares energy and
mood the day after a short night with the rest, where the person's own days show a link.

## 7. The Mentor, concretely

- **Input.** The intake (body, objectives, identity, work schedule, training, food, sleep, reading,
  pace, and each area's own questions) writes the person model.
- **Control.** A conversation box and a set of controls. With Claude: the person writes, Claude
  answers by calling engine tools (`get_person`, `get_config`, `get_logs`, `simulate_change`,
  `propose_change`, `explain`, `list_options`). Without Claude: the same things as forms and buttons
  (edit a value → it becomes a proposal with its simulation).
  **As built:** fourteen tools: `get_person`, `get_definition`, `get_status`, `get_logs`,
  `get_playbook`, `get_kpis`, `list_options`, `lookup_guide`, `get_area`, `simulate_change`,
  `propose_change`, `propose_sleep_trade`, `propose_course`, `save_goal_path`. None can accept,
  decline or revert. A value the person edits on the Mentor page is applied at once as their own
  change (source `you`) and can be reverted, rather than filed as a proposal. Filing a sleep trade,
  a course to weigh or a goal path has no form: those come only from the conversation; without
  Claude a running trade can still be ended by hand.
- **Approval.** Every change is a proposal the person accepts; accepted changes can be reverted.
- The Mentor shows the engine's state (default / rehearsing / live, readiness, what it has learned)
  and links to the rehearsal.

## 8. The app around it

| Tab | Role | Contents |
| --- | --- | --- |
| **Today** | The engine guiding | The day it laid out, in the layout it chose |
| **Mentor** | The interface | Conversation, profile, proposals, the week (plan and review) |
| **System** | The engine itself | Overview (state, readiness, drift, the week as hours per area), **Rehearsal / Simulate** (the rehearsal run, what-if, the AI twin), the eighteen Areas (Gym is Training's workspace, Him is Direction's), the Playbook, Know |

**As built:** System's pages are Overview, Gym, Areas, Playbook, Rehearsal, Him and Know. The
engine's state and readiness are on the Mentor home; readiness, drift and the week as hours per
area are on the Rehearsal page; the Overview keeps its earlier sections. Settings has an Engine section with the status
and Stop.

First run: Today offers "Set up with your Mentor" (and "Quick start" with the defaults). Intake →
rehearsal page → Go live.

## 9. What changes in the code already written

- **Nothing built so far is discarded.** The planner, profile, weekly rules, program generator,
  layout registry and three-tab navigation written before the engine became engine modules as mapped in
  section 3. Moving them is a rename plus the `state.engine` shape.
- **`dayPlan`** stops hard-coding the day's offsets where the definition says otherwise: it takes its
  blocks from `schedule.js` (work, training, focus, reading), keeping today's output exactly when the
  engine is in its default state. **As built:** it takes the bedtime (a traded one included), the
  meals, the focus blocks and the reading block from the schedule; training time and days come
  through the projected `state.char`.
- **`sim.js` and `twin.js`** stay as the what-if tools and move under the engine's Rehearsal page;
  `simulate.js` reuses the outcome curves rather than duplicating them.
- **`adapt.js`, `cap.js`, `exp.js`, `links.js`** are engine capabilities already; they are listed in
  the engine facade and read the definition where they used constants.
- **Settings, Him, arrange-this-page** issue engine commands instead of writing fields.

## 10. Build order (history)

The order the engine was built in, kept as a record. Every step is done.


1. *(running)* Planner and person model · program generator · navigation and layout.
2. **Engine core:** move the above into `engine/`, add `config`, the area interface and registry,
   `schedule` with the weekly time budget, `commands`, `project`, the `state.engine` shape, and
   `dayPlan` reading the schedule. Everything existing still passes.
3. **Areas and playbook:** wrap the eight existing areas (Looks widens into Presentation); write the
   ten new ones (model, definition, blocks, steps, check-in fields, simulation, review rules, plays,
   limits) and their pages in System; rank the plays into the playbook.
4. **Simulation:** `simulate`, `tune`, `calibrate`, `review`, and the Rehearsal page in System,
   including the week shown as hours per area.
5. **Mentor interface:** intake across all areas, home, proposals with before/after, Settings and Him
   as commands.
6. **Claude:** tools, conversation, tailoring and the weekly review through commands.
7. **Finish:** docs (this file and the earlier Mentor plan fold into `ARCHITECTURE.md`), browser
   checks of every flow, CI.

## 11. How I have read two phrases, so they can be corrected

- **"First in a simulation for training and getting it right"** — the *engine* is what gets trained:
  it rehearses the person's definition in simulation and corrects it before it guides them, and it
  keeps calibrating from their real logs. It does not mean the person practises inside a simulated
  app before using the real one.
- **"The mentor can change the system/engine"** — the Mentor can change the engine's *definition and
  settings* (anything in the config schema, including layout and the engine's own policy values),
  always as a simulated proposal. It cannot change the engine's code or step outside its safety bounds.

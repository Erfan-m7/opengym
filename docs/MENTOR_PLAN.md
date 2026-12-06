# AI Mentor and Planner — refined plan

Status: approved, being built. Sections 1–9 are the product plan; section 10 records the decisions; section 11 is the build contract for the agents doing the work.

## 1. The idea in one paragraph

Today Peak System asks for four numbers (weight, height, bedtime, wake time) and then gives everyone
the same program, the same protein rule and the same shape of day. The Mentor replaces that with
**one profile → one plan → the whole app follows it**. You say who you are, what you want, what kind
of person you are becoming and what your week actually looks like. The planner turns that into a
complete plan: training split and exercises, calories and protein, when to sleep and wake, when to
train, work, focus and read, and the rules that fit the identity you chose. Claude acts as the mentor
on top: it tailors the plan to you, explains every choice, answers questions, and re-plans from what
you actually log.

## 2. Three layers

| Layer | What it does | Needs Claude? |
| --- | --- | --- |
| **Profile** | Who you are, what you want, your constraints | No |
| **Planner** | Rules and published formulas → a complete, bounded plan. Deterministic and unit-tested | No |
| **Mentor** | Tailors the plan to the person, explains it, answers questions, proposes changes from your logs | Yes |

The split matters. Numbers that affect health (calories, sleep, training load) come from the
planner, inside fixed safety bounds, so they are the same every time and can be tested. Claude
chooses and adjusts **within** those bounds and writes the reasoning; it never invents a number the
planner would refuse. Without a Claude key, or as a guest, you still get the full plan.

## 3. The profile (about two minutes, editable any time)

- **Body:** age, sex, height, weight, optional body-fat estimate.
- **Objectives:** pick up to three, ranked — get lean ("shredded"), build muscle, get stronger,
  general fitness, sharper mind (focus and learning), better sleep, calmer mood, more social, career
  or skill.
- **Identity:** the kind of person you are becoming. Chips (Athlete, Shredded, Strong, Intellectual,
  Builder, Calm, Social) plus your own words. Several can be combined, e.g. "shredded and
  intellectual".
- **Work or study schedule:** which days, start and end, commute, fixed / flexible / shift work.
- **Training constraints:** days a week you can train, session length, equipment, experience,
  injuries or movements to avoid, preferred time of day.
- **Food:** eating pattern (anything / vegetarian / vegan / halal …), meals a day, foods to avoid.
- **Sleep:** early or late type, hours you need, any fixed wake time.
- **Mind:** reading goal (minutes a day or books a month), what you want to learn, when you like to read.
- **Pace:** gentle / steady / hard. Sets how fast targets move and how many new habits start at once.

## 4. What the plan contains

Every item carries a value, a one-line reason in plain hedged wording, where it came from (formula,
the guide, or your own data) and what it changes in the app.

- **Training:** split, training days and time, the sessions, exercises chosen from the library for
  your equipment, sets and rep ranges, progression rule, conditioning and step target when the goal
  calls for it.
- **Food:** calories, protein, fat, carbohydrate, water, meal timing around training, and the weekly
  weight change to expect.
- **Sleep and the shape of the day:** wake, bed, wind-down, last caffeine, morning light.
- **Work, focus and reading:** deep-work blocks placed inside your work hours, a reading block at the
  time you chose, a study routine if learning is an objective.
- **Identity:** your who-statement, three to five rules and "won'ts" that match the identity, the
  season's three priorities, and which life areas to work on first.
- **Weekly rhythm:** what happens on which day, and the review day.

## 5. How the planner decides (deterministic)

- **Energy:** resting need from the Mifflin-St Jeor equation; daily need from an activity factor
  built from your training days and step target.
- **Calories by objective:** lean out → 15–20% below need; build muscle → 5–10% above; otherwise at
  need. Pace moves the figure inside that range.
- **Protein:** 1.6 g/kg by default, up to 2.2 g/kg when leaning out; fat at least 0.6 g/kg;
  carbohydrate is the remainder. (1.6–2.2 g/kg is already the range in your guide.)
- **Split by days available:** 2 → full body twice; 3 → full body A/B/C; 4 → upper/lower; 5 → upper/lower
  plus a third day pattern; 6 → push/pull/legs twice. Objective shifts rep ranges and volume
  (strength lower reps, muscle moderate, lean keeps the lifting and adds conditioning).
- **Exercises:** picked per movement from the library by equipment and level, reusing the existing
  recommendation tables; injuries remove movements.
- **Sleep:** bed = wake − sleep need; wake from work start, commute and morning routine, nudged by
  early/late type; consistent on weekends.
- **Day shape:** training goes before or after work by preference and session length; focus blocks go
  in the first half of the work day; reading goes where you asked, never inside the wind-down phone
  rule; caffeine cut-off stays 9 hours before bed.
- **Identity → rules:** each identity maps to a small set of rules and areas (Intellectual → reading
  block, focus area, study technique from the guide; Shredded → food area, step target, weekly
  weigh-in rule).

## 6. What the Mentor (Claude) adds

1. **Tailoring.** Reads the profile, the planner's draft and your last four weeks of logs. Returns
   adjustments chosen from allowed options, each with a reason. Every adjustment is validated against
   the planner's bounds before you see it.
2. **Proposals you accept one by one.** Nothing changes without your approval. Each accepted change
   is snapshotted and can be reverted.
3. **Ask your mentor.** A question box ("why 2,400 kcal?", "I can only train twice this week",
   "bench hurts my shoulder"). Claude answers from your plan, your logs and the guide, and can attach
   a proposal to its answer.
4. **Weekly re-plan.** On the review day it reads adherence, weight trend, stalled lifts, sleep and
   mood, and proposes at most three changes.

Without Claude the weekly re-plan still runs as rules (for example: weight flat for two weeks while
leaning out → 100–150 kcal lower, never below the floor).

## 7. How the plan drives the app

The plan is stored once (`state.mentor`: profile, plan, accepted changes, history) and applied to the
fields the app already reads, so every screen follows without special cases:

| Plan item | Where it lands | Screens that follow |
| --- | --- | --- |
| Wake, bed | profile times | Today timeline, Sleep area, Week plan, calendar file |
| Training days and time | character day shape | Today, Week, Gym, calendar file |
| Split and sessions | a data-driven gym program (replaces the fixed A/B) | Gym, guided workout, Today targets |
| Calories, protein, fat, carbs, water, steps | new targets read everywhere targets are shown | Today meals, Food area, check-in, Simulate |
| Work, focus, reading blocks | new steps in the day plan | Today, Week scorecard |
| Identity, rules, priorities, areas | character, season, areas | Him page, System overview, check-in |

The existing A/B program becomes the default program in the same format, so current users and the
progression tests keep working. Progression is generalised from the five main lifts to any exercise,
using the workout history that guided workouts and imports already write.

## 8. Guardrails

- Calories never go below resting need or a fixed floor, the deficit is capped at 20–25%, and the
  expected loss is capped at about 0.5–1% of body weight a week.
- No deficit is planned for anyone under 18, or when weight for height is already low; the plan says
  why and suggests seeing a doctor.
- Wording stays hedged and non-medical, as elsewhere in the app. Injuries, medication and health
  conditions are answered with "ask a doctor", not a prescription.
- If notes or answers suggest disordered eating, cutting suggestions stop and the support message the
  app already has is shown.
- Everything Claude returns is checked: numbers inside bounds, exercise ids that exist, sane times.
  Anything that fails is dropped, not shown.
- Privacy: the profile and recent logs are sent to Claude only when you use the Mentor. Guests are
  never sent anywhere. The plan-share file gets the plan but not the body numbers.

## 9. Build order

1. **Profile and planner.** Intake, the planner engine with tests, the plan page, apply and revert.
   Useful on its own, no Claude needed.
2. **Program generator.** Splits, the data-driven program, guided workout, Today and Gym following it.
3. **Mentor.** Tailoring, proposals, ask-your-mentor, weekly re-plan.
4. **Finish.** Docs, browser checks on every flow, a real run against Claude if a key is available.

## 10. Decisions

1. **Control:** the Mentor proposes; you accept each change. Accepted changes can be reverted.
2. **Gym program:** generated from your days, goal and equipment. The fixed A/B is the default until
   the Mentor has a profile.
3. **Navigation:** three tabs, **Today · Mentor · System**. Gym, Protocol and Claims move inside
   System. The Week page (scorecard, week plan, experiment, review) moves inside Mentor, because the
   weekly plan and review are the Mentor's rhythm.
4. **Layout and data are the Mentor's to shape.** The Mentor can reorder and hide the cards on Today
   and the sections of System, reorder System's pages, and change any plan value, always as a
   proposal you accept.
5. **Scope:** all stages, in order.

## 11. Build contract

### 11.1 State

```js
state.mentor = {
  profile,                  // intake answers (peak/mentor/profile.js: normProfile)
  plan,                     // the plan in force (shape below); null until the first plan is started
  proposals: [{id, at, source: 'planner' | 'mentor' | 'weekly' | 'you', title, why,
               changes: [{path, to}], status: 'open' | 'accepted' | 'declined' | 'reverted', before?: [{path, from}]}],
  chat: [{role: 'you' | 'mentor', text, at, proposals?: [id]}],   // last 30
  weekly: 'YYYY-MM-DD'      // Monday of the last week the weekly re-plan ran for
}
state.targets = {kcal, protein, fat, carbs, water, steps}   // written by apply; read by nums()
state.gym.program = {v: 1, split, name, sessions: [session], order: [sessionId]}
state.layout = {today: [moduleId], system: [moduleId], nav: [pageId], hidden: [moduleId]}
```
All four survive `normalize()` (bounded, unknown ids dropped) and are **excluded** from nothing in the
backup; the plan-share bundle carries `mentor.plan` minus `food` (body-derived) and never `mentor.profile`,
`mentor.chat` or `targets`.

### 11.2 Plan shape (`peak/mentor/planner.js`: `buildPlan(profile, {now})`)

```js
plan = {
  v: 1, built: 'YYYY-MM-DD',
  food:  {bmr, need, mode: 'cut' | 'gain' | 'maintain', pct, kcal, protein, fat, carbs, water /* glasses */, meals, rate /* kg per week, signed */},
  sleep: {wake: 'HH:MM', bed: 'HH:MM', hours, caffeine: 'HH:MM'},
  train: {days: [dow], at: 'HH:MM', minutes, split: 'full2' | 'full3' | 'ul4' | 'ulf5' | 'ppl6',
          goal, equip, level, steps, cardio: {perWeek, minutes, kind} | null, avoid: [slot]},
  day:   {work: {days: [dow], start, end} | null, focus: [{at: 'HH:MM', minutes}], read: {at: 'HH:MM', minutes} | null},
  identity: {who, rules: [{t, m}], wont: [{t, m}], areas: [areaId], season: {name, prio: [s, s, s]}},
  layout: {today: [moduleId], system: [moduleId], nav: [pageId], hidden: [moduleId]},
  why:   {[path]: 'one hedged sentence'}
}
```
`train.goal | equip | level` use the ids already in `peak/gymrec.js` (`GOALS`, `EQUIPS`, `LEVELS`).
The program itself is not stored in the plan: `peak/mentor/program.js` `buildProgram(plan.train)`
derives it, and apply writes the result to `state.gym.program`.

**Paths.** `planner.js` exports `PLAN_PATHS`: `{[path]: {label, group: 'food' | 'sleep' | 'train' | 'day' | 'identity' | 'layout', fmt(value) → text, check(value, plan, profile) → {ok, value} | {ok: false, why}}}`
for every value a proposal may change (`food.kcal`, `food.protein`, `sleep.wake`, `sleep.bed`,
`train.days`, `train.at`, `train.split`, `train.goal`, `train.equip`, `train.level`, `train.steps`,
`train.cardio`, `day.focus`, `day.read`, `identity.who`, `identity.rules`, `identity.wont`,
`identity.areas`, `identity.season`, `layout.today`, `layout.system`, `layout.nav`, `layout.hidden`, …).
`check` is the single gate: manual edits, planner diffs and everything Claude returns go through it.
`getPath(plan, path)`, `setPath(plan, path, value)` are exported too.

### 11.3 Layout registry (`peak/mentor/layout.js`)

```
Today modules:   timeline* · targets · water · session · adjust · insights · close* · review
System modules:  score* · season · map · domains · experiments · rhythm · sleep · since · momentum · radar
System pages:    overview* · gym · areas · simulate · character · know
```
`*` = locked: always shown, `timeline` and `score`/`overview` always first. Exports: `TODAY_MODULES`,
`SYSTEM_MODULES`, `SYSTEM_PAGES` (id → {t, locked}), `DEFAULT_LAYOUT`, `normLayout(raw)`,
`todayModules()` / `systemModules()` / `systemPages()` → the visible ids in order from `state.layout`
(falling back to the default), `layoutFor(profile)` → the layout the planner proposes.
Views render their cards by mapping over these lists; a card that has nothing to show still returns null.

### 11.4 Program (`peak/mentor/program.js`, `peak/gym.js`)

```js
session = {id, t, sub, main: [lift], acc: [acc]}
lift = {id /* stable key within the program, e.g. 'squat', 'push2' */, slot? /* one of the five Peak slots */, ex /* display name */,
        exId /* library id */, sets, lo, hi, inc, bw /* start = bw × body weight; 0 = bodyweight */}
acc  = {name, exIds: [libraryId], sets, lo, hi, sec? /* timed */, each?}
```
`DEFAULT_PROGRAM` is today's A/B in this format; `program()` returns `state.gym.program` or the
default. `sessionFor(k)` returns a session **id**, cycling through `order` by the number of training
days logged before `k` (identical to today's behaviour for A/B). `exTarget` keeps its rule
(one more rep → top of range → more weight; two sessions under the range or three stalled → 10% lighter),
reading a lift's history from `state.lifts[day][slot]` when the lift has a `slot` and from
`state.gym.workouts` (by `exId`) when it has none. Every existing test of the A/B behaviour must
still pass unchanged in meaning.

### 11.5 Apply (`peak/mentor/apply.js`)

`draftPlan()`, `planDiff(a, b)` → `[{path, label, group, from, to, fromTxt, toTxt, why}]`,
`addProposal({source, title, why, changes})` → id or null (every change through `check`; empty after
checking → null), `acceptProposal(id)`, `declineProposal(id)`, `revertProposal(id)`,
`startPlan()` (first run: adopt the planner's draft whole), `replan()` (profile edited: diff the
plan in force against a fresh draft and file the differences as `planner` proposals, grouped by
`group`), `applyPlan(plan)` (write-through: `profile.bed/wake`, `char.trainDays/trainAt/who/rules/wont`,
`areas`, `season`, `targets`, `gym.goal/equip/level/program`, `layout`), and the models the views
render: `mentorHomeModel()`, `planModel()`, `proposalsModel()`.

### 11.6 Mentor AI (`peak/mentor/ai.js`)

`mentorTailor()`, `mentorAsk(text)`, `mentorWeekly()` use `getAI().json()` with tools
(`get_profile`, `get_plan`, `get_logs`, `lookup_guide`, `list_options(path)`), and return
`{text, proposals: [{title, why, changes: [{path, to}]}]}`; every proposal is filed through
`addProposal` (so through `check`). `peak/mentor/weekly.js` `weeklyRules()` produces the same shape
without Claude. Prompts tell Claude what it may change (the `PLAN_PATHS` list with their bounds) and
that everything else is fixed.

### 11.7 Routes and ownership

| Route | View |
| --- | --- |
| `/mentor` | Mentor home: plan summary, open proposals, ask box (intake first when there is no profile) |
| `/mentor/profile` | Intake / edit profile |
| `/mentor/week` | The Week page (moved; `/week` redirects) |
| `/system`, `/system/gym`, `/system/gym/workout`, `/system/simulate`, `/system/character`, `/system/areas`, `/area/:id`, `/system/know`, `/system/know/claims` | System pages (`/gym*` and `/know*` redirect) |

Rules from the refactor still apply (`docs/ARCHITECTURE.md`): no DOM in the engine, no logic in
components, models and `act…` functions, reuse the existing components, hedged wording, tests beside
every engine module, the exercise dataset stays out of the first chunk.

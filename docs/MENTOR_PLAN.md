# AI Mentor and Planner — refined plan

Status: plan for review. Nothing here is built yet.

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

## 10. Decisions needed before building

1. **Control:** proposals you accept (recommended), or changes applied automatically.
2. **Gym program:** generate the split from your days and goal, replacing the fixed A/B
   (recommended), or keep A/B and only add exercises to it.
3. **Where it lives:** its own tab, or a page inside System.
4. **Scope now:** build all three stages in one go, or stage 1 first.

// Every limit the planner (engine/plan.js) and the schema's checks (engine/config.js) use.
// A module of its own, importing nothing, so both can read it at their top level whichever of
// them is imported first (see the import-cycle rule in docs/ARCHITECTURE.md).

export const PLAN_BOUNDS = {
  // energy
  kcalFloor: {m: 1500, f: 1200},                       // kcal a day; the floor is max(resting need, this)
  kcalStep: 10,                                        // calories are kept to the nearest 10
  kcalPerKg: 7700,
  deficitPct: {gentle: 15, steady: 17.5, hard: 20},    // what the planner sets when leaning out
  surplusPct: {gentle: 5, steady: 7.5, hard: 10},      // what the planner sets when building
  maxDeficitPct: 25,                                   // what a check accepts
  maxSurplusPct: 15,
  lossPctWeek: {gentle: .5, steady: .75, hard: 1},     // expected loss the planner allows, % of body weight a week
  maxLossPctWeek: 1,                                   // what a check accepts
  maxGainPctWeek: .5,                                  // the top of the guide's gain range
  modeBand: 3,                                         // within 3% of need counts as maintaining
  minAgeDeficit: 18,                                   // no deficit under this age
  minBmiDeficit: 18.5,                                 // no deficit under this weight for height
  // macros
  protein: {def: 1.6, cut: {gentle: 1.8, steady: 2, hard: 2.2}, lo: 1.2, hi: 2.2},   // g per kg
  fat: {lo: .6, hi: 1.5, share: .25, maxShare: .35},                                 // g per kg; share of energy
  water: {mlPerKg: 30, lo: 6, hi: 14},                 // glasses of WATER_ML
  meals: {lo: 2, hi: 5},
  // movement
  steps: {lo: 4000, hi: 15000, step: 500, base: 7000, fitness: 8000, lean: {gentle: 8000, steady: 9000, hard: 10000}},
  activity: {base: 1.2, perDay: .035, per1000: .025, from: 4000, lo: 1.2, hi: 1.75},
  // training
  trainDays: {lo: 2, hi: 6},
  minutes: {lo: 30, hi: 120, step: 5},
  bedGap: 120,                                         // training ends at least this long before bed
  avoidMax: 20,                                        // movements, accessories and exercises left out
  cardio: {perWeek: {lo: 1, hi: 5}, minutes: {lo: 10, hi: 60, step: 5}},
  // sleep
  sleep: {lo: 6, hi: 10, teen: 8, caffeine: 540, phone: 30, wind: 60},
  routine: {base: 60, early: -30, late: 15, afterTrain: 45, beforeTrain: 30},   // minutes; the nudge moves the wake time
  wakeNoWork: {early: '06:30', middle: '07:30', late: '08:30'},
  // the day
  focus: {max: 2, lo: 25, hi: 120, step: 5},
  read: {lo: 5, hi: 120, step: 5},
  // identity
  text: {who: 160, line: 120, lines: 12, planLines: 8, seasonName: 40, prio: 60, why: 300},
  areas: {start: 3, max: 8},
}

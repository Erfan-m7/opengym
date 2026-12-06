// The planner: one profile in, one complete plan out. Deterministic, bounded, no Claude.
//
//   buildPlan(profile, {now}) → plan (contract 11.2), or null while the profile is incomplete
//
// Every number that touches health comes from a published formula or from the app's own guide
// (peak/data.js), inside the fixed bounds in PLAN_BOUNDS. The same bounds are enforced again by
// PLAN_PATHS[path].check, the single gate for manual edits, planner diffs and everything the
// Mentor returns. Nothing here reads or writes the state: apply.js does that.
//
// Sources, in one place:
//   resting need      Mifflin-St Jeor (1990): 10·kg + 6.25·cm − 5·age + 5 (men) or − 161 (women)
//   activity factor   1.2 (the standard sedentary multiplier) plus training days and steps; see activityFactor()
//   kcal per kg       7,700 kcal per kg of body fat, the conventional figure for turning a daily
//                     deficit or surplus into an expected weekly change
//   protein           1.6 to 2.2 g/kg, the guide's range (store.js nums(): protein, proteinMax)
//   gain rate         0.25 to 0.5% of body weight a week, the Food area's goal (core.js)
//   fat               at least 0.6 g/kg (plan section 5); 25% of energy by default, inside the
//                     20 to 35% range of the dietary reference intakes
//   water             about 30 ml/kg in 250 ml glasses, 6 to 14: the base figure of water.js waterTarget()
//   steps             7,000 to 10,000 a day, the guide's range (data.js "move")
//   caffeine          last cup 9 hours before bed (data.js "caffeine"; store.js nums().coffee)
//   phone down        30 minutes before bed (store.js nums().phone; char.js dayPlan)
//   sleep             7 to 9 hours (char.js dayPlan); 8 or more under 18 (the usual 8 to 10 h advice for teenagers)
//   calorie floors    1,500 kcal for men and 1,200 for women, the usual lowest intakes advised
//                     without medical supervision; and never below resting need
import { clock, toMin, pad, key } from '../util.js'
import { AREA_IDS, CMKEYS_, SLOTS } from '../store.js'
import { AREA } from '../core.js'
import { GOALS, EQUIPS, LEVELS, GROUPS, ISOLATION, plainName } from '../gymrec.js'
import { WATER_ML } from '../water.js'
import { layoutFor, normLayout, TODAY_MODULES, SYSTEM_MODULES, SYSTEM_PAGES } from './layout.js'
import { normProfile, profileComplete, bmiOf, isTime, cleanText } from './profile.js'

/* ---------- bounds: every limit the planner and the checks use ---------- */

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
const PB = PLAN_BOUNDS

export const SPLITS = {
  full2: {t: 'Full body, 2 days', days: 2},
  full3: {t: 'Full body, 3 days', days: 3},
  ul4: {t: 'Upper / lower, 4 days', days: 4},
  ulf5: {t: 'Upper / lower plus a fifth day', days: 5},
  ppl6: {t: 'Push / pull / legs, 6 days', days: 6},
}
export const SPLIT_FOR = {2: 'full2', 3: 'full3', 4: 'ul4', 5: 'ulf5', 6: 'ppl6'}
// default training days (0 = Sunday): hard days spread out where the count allows
export const DAY_PATTERNS = {2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6]}
export const CARDIO_KINDS = [{id: 'steady', t: 'steady'}, {id: 'interval', t: 'intervals'}]
export const PLAN_GROUPS = [
  {id: 'food', t: 'Food'}, {id: 'sleep', t: 'Sleep'}, {id: 'train', t: 'Training'},
  {id: 'day', t: 'Your day'}, {id: 'identity', t: 'Identity'}, {id: 'layout', t: 'Layout'},
]

/* ---------- small helpers ---------- */

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const mod = m => ((m % 1440) + 1440) % 1440
const hhmm = m => pad(Math.floor(mod(m) / 60)) + ':' + pad(mod(m) % 60)
const rTo = (v, s) => Math.round(v / s) * s
const upTo = (v, s) => Math.ceil(v / s - 1e-9) * s
const downTo = (v, s) => Math.floor(v / s + 1e-9) * s
// whole grams either side of a g/kg bound, safe from float noise (70 × 2.2 = 154.00000000000003)
const gUp = v => Math.ceil(v - 1e-6)
const gDown = v => Math.floor(v + 1e-6)
const fin = v => typeof v === 'number' && Number.isFinite(v)
const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const at12 = t => clock(t, 0).txt
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six']
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const labelOf = (list, id) => (list.find(x => x[0] === id) || [])[1] || String(id)

// the normalized profile when a plan can be built from it, else null
function ready(profile) {
  const p = normProfile(profile)
  return profileComplete(p) ? p : null
}
// the work schedule that shapes the day: null without work or without work days
function workOf(p) {
  const w = p.work
  if (w.kind === 'none' || !w.days.length) return null
  return {kind: w.kind, days: w.days, start: w.start, end: w.end, commute: w.commute, len: mod(toMin(w.end) - toMin(w.start))}
}
// the waking day as minutes after wake-up: rel(clock minutes) → 0 … awake
function geo(sleep) {
  const wake = toMin(sleep.wake), bed = toMin(sleep.bed)
  return {wake, bed, awake: mod(bed - wake), rel: m => mod(m - wake)}
}

/* ---------- what the objectives ask for ---------- */

const GYM_OBJ = ['lean', 'muscle', 'strength', 'fitness']
const IDENTITY_GOAL = {shredded: 'lean', strong: 'strength', athlete: 'fitness'}

/** The training goal (an id from gymrec GOALS): the first ranked objective that is a training
    objective, then the first identity that implies one, else general fitness. */
export function trainGoal(profile) {
  const p = normProfile(profile)
  return p.objectives.find(o => GYM_OBJ.includes(o)) || p.identities.map(i => IDENTITY_GOAL[i]).find(Boolean) || 'fitness'
}
/** What the ranked objectives ask of food: 'cut' when "get lean" comes before "build muscle",
    'gain' the other way round, else 'maintain'. Identities never set a deficit or a surplus. */
export function wantMode(profile) {
  const o = normProfile(profile).objectives.find(x => x === 'lean' || x === 'muscle')
  return o === 'lean' ? 'cut' : o === 'muscle' ? 'gain' : 'maintain'
}
/** Why no deficit may be planned: 'minor' (under 18), 'lowbmi' (BMI under 18.5), or ''. */
export function noDeficit(profile) {
  const p = normProfile(profile), bmi = bmiOf(p)
  if (p.body.age != null && p.body.age < PB.minAgeDeficit) return 'minor'
  if (bmi != null && bmi < PB.minBmiDeficit) return 'lowbmi'
  return ''
}
/** Daily steps by objective: the guide's 7,000; 8,000 for fitness; 8,000 to 10,000 by pace when leaning out. */
export function stepsFor(profile) {
  const p = normProfile(profile), g = trainGoal(p)
  return g === 'lean' ? PB.steps.lean[p.pace] : g === 'fitness' ? PB.steps.fitness : PB.steps.base
}

/* ---------- energy ---------- */

/** Activity factor: 1.2 for a day with no exercise, plus 0.035 for each training day a week and
    0.025 for each 1,000 steps a day above 4,000, kept inside 1.2 to 1.75.
    The mapping is the planner's own and sits a little under the classic table on purpose
    (3 days and 8,000 steps → 1.405 against "lightly active" 1.375; 5 days and 10,000 → 1.525
    against "moderately active" 1.55; 6 days and 12,000 → 1.61 against "very active" 1.725). */
export function activityFactor(days, steps) {
  const a = PB.activity
  const f = a.base * 1000 + a.perDay * 1000 * days + Math.round(a.per1000 * (steps - a.from))
  return clamp(Math.round(f), a.lo * 1000, a.hi * 1000) / 1000
}

/** {bmr, af, need}: resting need (Mifflin-St Jeor), the activity factor and the daily need, in kcal.
    days and steps default to the profile's training days and its step target. */
export function energy(profile, {days, steps} = {}) {
  const p = ready(profile)
  if (!p) return null
  const b = p.body
  const bmr = Math.round(10 * b.kg + 6.25 * b.cm - 5 * b.age + (b.sex === 'm' ? 5 : -161))
  const af = activityFactor(fin(days) ? days : p.training.daysPerWeek, fin(steps) ? steps : stepsFor(p))
  return {bmr, af, need: Math.round(bmr * af)}
}

/** The lowest calories a plan or a proposal may set: resting need or the fixed floor for the
    person's sex, whichever is higher, and never above the daily need itself. */
export function kcalFloor(profile, en = energy(profile)) {
  const p = ready(profile)
  if (!p || !en) return null
  return Math.min(upTo(Math.max(en.bmr, PB.kcalFloor[p.body.sex]), PB.kcalStep), rTo(en.need, PB.kcalStep))
}

// pct, rate, mode and carbohydrate follow from need, kcal, protein and fat
function foodDerived(f) {
  const pct = Math.round((f.kcal - f.need) / f.need * 1000) / 10 + 0   // + 0: never −0
  f.pct = pct
  f.mode = pct <= -PB.modeBand ? 'cut' : pct >= PB.modeBand ? 'gain' : 'maintain'
  f.rate = Math.round((f.kcal - f.need) * 7 / PB.kcalPerKg * 100) / 100 + 0
  f.carbs = Math.max(0, Math.round((f.kcal - 4 * f.protein - 9 * f.fat) / 4))
  return f
}

/** The food section of the plan. Calories by objective and pace, then the guardrails:
    no deficit under 18 or at a low weight for height; the expected loss capped by pace (0.5, 0.75
    or 1% of body weight a week); never under kcalFloor(); a surplus never faster than 0.5% a week.
    Protein 1.6 g/kg, or 1.8 / 2.0 / 2.2 g/kg by pace when leaning out; fat 25% of energy and at
    least 0.6 g/kg; carbohydrate is the remainder and is never negative. */
export function macros(profile, en = energy(profile)) {
  const p = ready(profile)
  if (!p || !en) return null
  const kg = p.body.kg, want = wantMode(p), block = noDeficit(p), floor = kcalFloor(p, en), S = PB.kcalStep
  let kcal = rTo(en.need, S)
  if (want === 'cut' && !block) {
    const byPct = en.need * (1 - PB.deficitPct[p.pace] / 100)
    const byRate = en.need - kg * PB.lossPctWeek[p.pace] / 100 * PB.kcalPerKg / 7
    kcal = Math.min(rTo(en.need, S), Math.max(upTo(Math.max(byPct, byRate), S), floor))   // rounded up: the safe side
  } else if (want === 'gain') {
    const byPct = en.need * (1 + PB.surplusPct[p.pace] / 100)
    const byRate = en.need + kg * PB.maxGainPctWeek / 100 * PB.kcalPerKg / 7
    kcal = Math.max(rTo(en.need, S), downTo(Math.min(byPct, byRate), S))
  }
  const f = foodDerived({bmr: en.bmr, need: en.need, mode: '', pct: 0, kcal, protein: 0, fat: 0, carbs: 0, water: 0, meals: p.food.meals, rate: 0})
  const perKg = f.mode === 'cut' ? PB.protein.cut[p.pace] : PB.protein.def
  const fatLo = gUp(kg * PB.fat.lo)
  f.protein = Math.round(kg * perKg)
  f.fat = Math.max(fatLo, Math.round(kcal * PB.fat.share / 9))
  if (4 * f.protein + 9 * f.fat > kcal) f.fat = fatLo                                      // a heavy body on few calories:
  if (4 * f.protein + 9 * f.fat > kcal) f.protein = Math.floor((kcal - 9 * f.fat) / 4)     // fat to its floor, then protein to fit
  f.water = clamp(Math.round(kg * PB.water.mlPerKg / WATER_ML), PB.water.lo, PB.water.hi)
  return foodDerived(f)
}

/* ---------- sleep ---------- */

// where the wake time comes from: {wake, basis: 'fixed' | 'train' | 'work' | 'type', allow}
function wakeBasis(p, force) {
  const W = workOf(p), R = PB.routine
  if (!force && p.sleep.wake) return {wake: p.sleep.wake, basis: 'fixed', allow: 0}
  if (W) {
    const morning = force || p.training.at === 'morning'
    const allow = morning
      ? R.beforeTrain + p.training.minutes + R.afterTrain
      : R.base - (p.sleep.chronotype === 'early' ? R.early : p.sleep.chronotype === 'late' ? R.late : 0)
    return {wake: hhmm(downTo(toMin(W.start) - W.commute - allow, 15)), basis: morning ? 'train' : 'work', allow}
  }
  return {wake: PB.wakeNoWork[p.sleep.chronotype], basis: 'type', allow: 0}
}

/** {wake, bed, hours, caffeine}. Wake is the fixed wake time when one is given; otherwise work
    start minus the commute minus a morning routine (60 minutes; an early type gets 30 more, a late
    type 15 fewer; a morning trainer gets 30 + the session + 45 instead); otherwise 06:30 / 07:30 /
    08:30 by type. Bed is wake minus the hours of sleep asked for (8 at least under 18). Last
    caffeine is 9 hours before bed. One wake time for all seven days.
    {force: true} ignores a fixed wake time and makes room for a morning session before work. */
export function sleepPlan(profile, {force = false} = {}) {
  const p = ready(profile)
  if (!p) return null
  const {wake} = wakeBasis(p, force)
  const hours = p.body.age < PB.minAgeDeficit ? Math.max(PB.sleep.teen, p.sleep.hours) : p.sleep.hours
  const bed = hhmm(toMin(wake) - hours * 60)
  return {wake, bed, hours, caffeine: hhmm(toMin(bed) - PB.sleep.caffeine)}
}

/* ---------- training ---------- */

/** The training section without its clock time (dayShape() places it): days from the profile's
    own days when they match the count, else the default pattern; the split for that many days;
    goal, equipment and level as gymrec ids; steps by objective; cardio when leaning out or
    training for fitness; the movements to leave out. */
export function trainPlan(profile) {
  const p = ready(profile)
  if (!p) return null
  const n = p.training.daysPerWeek, goal = trainGoal(p)
  let cardio = null
  if (goal === 'lean') cardio = {perWeek: p.pace === 'hard' ? 3 : 2, minutes: 30, kind: 'steady'}
  else if (goal === 'fitness') cardio = {perWeek: 2, minutes: 30, kind: p.training.level === 'regular' ? 'interval' : 'steady'}
  if (cardio) cardio.perWeek = Math.min(cardio.perWeek, Math.max(1, 7 - n))   // leave a day off
  return {
    days: p.training.days.length === n ? p.training.days.slice() : DAY_PATTERNS[n].slice(),
    minutes: p.training.minutes,
    split: SPLIT_FOR[n],
    goal, equip: p.training.equip, level: p.training.level,
    steps: stepsFor(p),
    cardio,
    avoid: p.training.avoid.slice(),
  }
}

// '' when a session of `minutes` at `at` fits the day, else 'bed' (ends inside the last 2 hours
// before bed, or during sleep) or 'work' (overlaps fixed or shift work hours on a training day).
// The checks use the work hours as they are; the planner also keeps the commute clear (commute: true).
function trainClash(at, minutes, days, sleep, p, {commute = false} = {}) {
  const g = geo(sleep), a = g.rel(toMin(at))
  if (a + minutes > g.awake - PB.bedGap) return 'bed'
  const W = workOf(p)
  if (W && (W.kind === 'fixed' || W.kind === 'shift') && days.some(d => W.days.includes(d))) {
    const c = commute ? W.commute : 0, s = g.rel(toMin(W.start)) - c, len = W.len + 2 * c
    if ([s, s - 1440].some(x => a < x + len && x < a + minutes)) return 'work'
  }
  return ''
}

/* ---------- the shape of the day ---------- */

const MINDFUL = ['mind', 'career', 'intellectual', 'builder']

/** {at, slot, fits, work, focus, read}: when to train, the focus blocks and the reading block.
    Training: the preferred time when it fits, then evening (30 minutes after getting home), morning
    (30 minutes after waking), midday; never inside fixed or shift work hours on a work day (nor
    inside the commute either side, unless {strict: false}) and never ending within 2 hours of bed.
    `fits` is false when no time passes both rules (buildPlan then moves the wake time).
    With no work on the training days, evening is 10.5 hours after waking and midday 5 hours after.
    Focus: one block (two on a hard pace, or on a steady pace with a mind, career, Intellectual or
    Builder choice) of 90 minutes (60 on a gentle pace without such a choice), from 15 minutes into
    the work day and inside its first half; with no work, two hours after waking, or 45 minutes
    after a morning session. A block that would overlap training starts 15 minutes after it.
    Reading: at the time asked: 'morning' 30 minutes after waking, 'lunch' at the midpoint of the
    work day (5.5 hours after waking with no work), 'evening' ending as the wind-down starts (an
    hour before bed), 'bed' ending as the phone goes down, 30 minutes before bed. */
export function dayShape(profile, sleep = sleepPlan(profile), train = trainPlan(profile), {strict = true} = {}) {
  const p = ready(profile)
  if (!p || !sleep || !train) return null
  const g = geo(sleep), W = workOf(p), mins = train.minutes
  const onWorkDay = !!W && train.days.some(d => W.days.includes(d))
  const ok = t => !trainClash(t, mins, train.days, sleep, p, {commute: strict})

  // training
  const slots = {
    morning: hhmm(g.wake + PB.routine.beforeTrain),
    lunch: hhmm(W ? rTo(toMin(W.start) + W.len / 2, 15) : g.wake + 300),
    evening: hhmm(onWorkDay ? upTo(toMin(W.end) + W.commute + 30, 15) : rTo(g.wake + 630, 15)),
    late: hhmm(downTo(g.bed - PB.bedGap - mins, 15)),
  }
  const pref = p.training.at
  const tries = [[pref, isTime(pref) ? pref : slots[pref]], ['evening', slots.evening], ['morning', slots.morning], ['lunch', slots.lunch], ['late', slots.late]]
  const hit = tries.find(([, t]) => ok(t))
  const at = hit ? hit[1] : tries[0][1], slot = hit ? hit[0] : pref
  const tA = g.rel(toMin(at)), tB = tA + mins
  const clear = (a, m) => (a < tB && tA < a + m ? tB + 15 : a)   // a block that would overlap training starts after it

  // focus blocks
  const mindful = p.objectives.concat(p.identities).some(x => MINDFUL.includes(x))
  const count = p.pace === 'hard' || (mindful && p.pace === 'steady') ? 2 : 1
  let len = p.pace === 'gentle' && !mindful ? 60 : 90
  const focus = []
  let a = W ? g.rel(upTo(toMin(W.start) + 15, 15)) : tA < 180 ? tB + PB.routine.afterTrain : 120
  const half = W ? g.rel(toMin(W.start)) + Math.max(60, W.len / 2) : Infinity
  for (let i = 0; i < count; i++) {
    a = upTo(clear(a, len), 15)
    if (a + len > half && len > 60) len = 60
    if ((i && a + len > half) || a + len > g.awake - PB.sleep.wind) break
    focus.push({at: hhmm(g.wake + a), minutes: len})
    a += len + 15
  }

  // reading
  let read = null
  if (p.mind.read >= PB.read.lo) {
    let m = p.mind.read
    const last = g.awake - PB.sleep.phone                                       // phone down
    let r = {morning: 30, lunch: W ? g.rel(rTo(toMin(W.start) + W.len / 2, 15)) : 330, evening: g.awake - PB.sleep.wind - m, bed: last - m}[p.mind.readAt]
    r = Math.max(0, clear(r, m))
    if (r + m > last) m = Math.max(PB.read.lo, downTo(last - r, 5))
    if (r + m <= last) read = {at: hhmm(g.wake + r), minutes: m}
  }
  return {at, slot, fits: !!hit, work: W ? {days: W.days.slice(), start: W.start, end: W.end} : null, focus, read}
}

/* ---------- identity ---------- */

const WHO = {
  athlete: 'Trains like an athlete.', shredded: 'Stays lean.', strong: 'Lifts heavy.', intellectual: 'Reads every day.',
  builder: 'Builds and ships.', calm: 'Stays calm under pressure.', social: 'Shows up for people.',
}
// three rules and two won'ts per identity, in the voice of charDefaults(); m is a measure id from char.js CM
export const IDENTITY_LINES = {
  athlete: {
    rules: [{t: 'Seven hours of sleep or more.', m: 'sleep7'}, {t: '7,000 steps on rest days too.', m: 'steps'}, {t: 'Protein target most days.', m: 'protein'}],
    wont: [{t: 'No more than 4 drinks.', m: 'drinks4'}, {t: 'No skipping the warm-up.', m: 'none'}],
  },
  shredded: {
    rules: [{t: 'Protein target most days.', m: 'protein'}, {t: 'Steps target every day.', m: 'steps'}, {t: 'Weigh in weekly, judge the average.', m: 'none'}],
    wont: [{t: 'No liquid calories on weekdays.', m: 'none'}, {t: 'No more than 4 drinks.', m: 'drinks4'}],
  },
  strong: {
    rules: [{t: 'Add a rep or a little weight each session.', m: 'none'}, {t: 'Protein target most days.', m: 'protein'}, {t: 'Creatine every day.', m: 'crea'}],
    wont: [{t: 'No grinding reps: stop 1 to 2 short.', m: 'none'}, {t: 'No more than 4 drinks.', m: 'drinks4'}],
  },
  intellectual: {
    rules: [{t: 'Read every day.', m: 'none'}, {t: 'One focus block a day.', m: 'blocks'}, {t: 'Test yourself instead of rereading.', m: 'none'}],
    wont: [{t: 'No phone in a focus block.', m: 'none'}, {t: 'No reading on a phone in bed.', m: 'phone'}],
  },
  builder: {
    rules: [{t: 'One focus block a day.', m: 'blocks'}, {t: 'Hardest task first.', m: 'none'}, {t: 'Finish one thing every week.', m: 'none'}],
    wont: [{t: 'No phone in a focus block.', m: 'none'}, {t: 'No starting two things at once.', m: 'none'}],
  },
  calm: {
    rules: [{t: 'Daylight every day.', m: 'out'}, {t: 'Seven hours of sleep or more.', m: 'sleep7'}, {t: 'Ten slow minutes outside when stress is high.', m: 'none'}],
    wont: [{t: 'No more than 4 drinks.', m: 'drinks4'}, {t: 'No vaping or betting.', m: 'vice'}],
  },
  social: {
    rules: [{t: 'Plans with people every week.', m: 'social'}, {t: 'Reply the same day.', m: 'none'}, {t: 'Say yes to the first invitation.', m: 'none'}],
    wont: [{t: 'No cancelling on the day.', m: 'none'}, {t: 'No more than 4 drinks.', m: 'drinks4'}],
  },
}
// with no identity chosen, the first objectives stand in
const OBJ_IDENTITY = {lean: 'shredded', muscle: 'strong', strength: 'strong', fitness: 'athlete', mind: 'intellectual', sleep: 'calm', mood: 'calm', social: 'social', career: 'builder'}
const OBJ_AREAS = {lean: ['fuel', 'train'], muscle: ['train', 'fuel'], strength: ['train'], fitness: ['train'], mind: ['focus'], sleep: ['sleep'], mood: ['mood'], social: ['people'], career: ['focus']}
const IDENTITY_AREAS = {athlete: ['train'], shredded: ['fuel'], strong: ['train'], intellectual: ['focus'], builder: ['focus'], calm: ['mood'], social: ['people']}
// objective → [season name, its priority]
const SEASON = {
  lean: ['Lean out', 'Hold the calorie target six days in seven.'],
  muscle: ['Build muscle', 'Add a rep or a little weight every session.'],
  strength: ['Get stronger', 'Progress the main lifts every week.'],
  fitness: ['Get fitter', 'Hit the step target every day.'],
  mind: ['Sharpen the mind', 'One focus block every work day.'],
  sleep: ['Fix sleep', 'Same wake time, seven days a week.'],
  mood: ['Steady mood', 'Daylight and a walk every day.'],
  social: ['Show up', 'One plan with people every week.'],
  career: ['Build the skill', 'One focus block on the skill every work day.'],
}
const SEASON_FILL = ['Same wake time, seven days a week.', 'Every planned session, every week.', 'Protein target most days.']

// lists merged one line from each in turn, so every identity is represented when the list is capped
function interleave(lists, max, taken) {
  const out = []
  for (let i = 0; out.length < max && lists.some(l => i < l.length); i++) {
    for (const l of lists) {
      const x = l[i]
      if (x && out.length < max && !taken.has(x.t)) {
        taken.add(x.t)
        out.push({t: x.t, m: x.m})
      }
    }
  }
  return out
}

/** {who, rules, wont, areas, season}. The who-statement joins a short line per identity with the
    person's own words. Rules: same wake time and the training days first, then the identities'
    lines in turn, then "Low for two weeks: see a GP."; won'ts likewise, closing with "No training
    through injury." and "No crash diets."; eight of each at most. Areas: up to three, from the
    ranked objectives, then the identities, then sleep. Season: named for the first objective, with
    one priority per objective, filled up to three. */
export function identityPlan(profile) {
  const p = ready(profile)
  if (!p) return null
  const n = p.training.daysPerWeek, T = PB.text
  const own = p.who && !/[.!?…]$/.test(p.who) ? p.who + '.' : p.who
  const who = p.identities.map(i => WHO[i]).concat(own).filter(Boolean).join(' ').slice(0, T.who)
  const idn = p.identities.length ? p.identities : [...new Set(p.objectives.map(o => OBJ_IDENTITY[o]))].slice(0, 2)

  const head = [{t: 'Same wake time every day.', m: 'wake'}, {t: n === 2 ? 'Train twice a week.' : `Train ${WORDS[n]} times a week.`, m: n >= 3 ? 'train3' : 'none'}]
  const tail = [{t: 'Low for two weeks: see a GP.', m: 'none'}]
  const seenR = new Set(head.concat(tail).map(x => x.t))
  const rules = head.concat(interleave(idn.map(i => IDENTITY_LINES[i].rules), T.planLines - head.length - tail.length, seenR), tail)

  const headW = [{t: 'No phone in bed.', m: 'phone'}, {t: 'No caffeine after {coffee}.', m: 'caf'}]
  const tailW = [{t: 'No training through injury.', m: 'none'}, {t: 'No crash diets.', m: 'none'}]
  const seenW = new Set(headW.concat(tailW).map(x => x.t))
  const wont = headW.concat(interleave(idn.map(i => IDENTITY_LINES[i].wont), T.planLines - headW.length - tailW.length, seenW), tailW)

  const areas = [...new Set(p.objectives.flatMap(o => OBJ_AREAS[o]).concat(p.identities.flatMap(i => IDENTITY_AREAS[i]), 'sleep'))].slice(0, PB.areas.start)
  const prio = [...new Set(p.objectives.map(o => SEASON[o][1]).concat(SEASON_FILL))].slice(0, 3)
  return {who, rules, wont, areas, season: {name: SEASON[p.objectives[0]][0], prio}}
}

/* ---------- the reasons ---------- */

function whyFor(plan, p, ctx) {
  const f = plan.food, s = plan.sleep, t = plan.train, d = plan.day, kg = p.body.kg, n = t.days.length
  const block = noDeficit(p), want = wantMode(p), perKg = (f.protein / kg).toFixed(1)
  const W = workOf(p), doctor = ' It is worth seeing a doctor before trying to lose weight.'
  let kcal
  if (want === 'cut' && block === 'minor') kcal = `Set at your estimated need of ${n3(f.need)} kcal. No deficit is planned under 18, because you are still growing.` + doctor
  else if (want === 'cut' && block === 'lowbmi') kcal = `Set at your estimated need of ${n3(f.need)} kcal. Your weight is already low for your height, so no deficit is planned.` + doctor
  else if (f.mode === 'cut') {
    const held = f.kcal === ctx.floor ? ' Held at the floor: the plan never goes below your resting need.' : -f.pct < PB.deficitPct[p.pace] - 1 ? ` Held there so the expected loss stays near ${PB.lossPctWeek[p.pace]}% of body weight a week.` : ''
    kcal = `About ${Math.round(-f.pct)}% under the ${n3(f.need)} kcal the Mifflin-St Jeor equation estimates you use, which should mean about ${Math.abs(f.rate).toFixed(2)} kg a week.${held} An estimate: judge it by your weekly weight average.`
  } else if (f.mode === 'gain') kcal = `About ${Math.round(f.pct)}% over the ${n3(f.need)} kcal the Mifflin-St Jeor equation estimates you use. A small surplus is enough to build; a bigger one mostly adds fat.`
  else if (want === 'cut') kcal = `Set at ${n3(f.kcal)} kcal: your estimated need is already close to the lowest the plan will go, so there is no room for a deficit. More steps will do more than less food.`
  else kcal = `Your estimated need: resting need from the Mifflin-St Jeor equation (${n3(f.bmr)} kcal) times an activity factor for ${n} training days and ${n3(t.steps)} steps.`

  const wakeWhy = {
    fixed: 'Your fixed wake time, kept on weekends too.',
    work: `Leaves ${ctx.wake.allow} minutes before you need to leave for work. Same time on weekends: a fixed wake time anchors your body clock.`,
    train: `Early enough to train and wash before you leave for work. Same time on weekends.${ctx.forced ? ' No other time fits training around your work hours, so this replaces your fixed wake time.' : ''}`,
    type: `A usual time for ${p.sleep.chronotype === 'middle' ? 'an in-between' : p.sleep.chronotype === 'early' ? 'an early' : 'a late'} type with no fixed start. Same time on weekends.`,
  }[ctx.wake.basis] + (W && W.kind === 'shift' ? ' Built on your usual shift; on other shifts keep the same hours of sleep.' : '')
  const slotWhy = {
    morning: '30 minutes after waking, done before the day starts.',
    lunch: 'In the middle of the day, which your hours allow.',
    evening: W ? '30 minutes after you get home from work.' : 'Late afternoon, when most people lift best.',
    late: 'The latest start that still ends 2 hours before bed.',
  }[ctx.slot] || 'The time you asked for.'
  const moved = ctx.slot !== p.training.at ? ' Your preferred time does not fit around work, the commute and bed.' : ''
  const cardio = t.cardio
    ? `${t.cardio.perWeek} × ${t.cardio.minutes} minutes of ${t.cardio.kind === 'interval' ? 'intervals' : 'steady cardio'} a week. In the studies your guide cites, cardio did not reduce muscle growth or strength.`
    : 'None planned: your objectives do not call for it. Steps still count.'
  return {
    'food.kcal': kcal,
    'food.protein': `${perKg} g per kg of body weight. Your guide’s range is 1.6 to 2.2 g/kg${f.mode === 'cut' ? '; the higher end helps keep muscle while leaning out' : ''}.`,
    'food.fat': `At least 0.6 g per kg, here about a quarter of your calories. The rest goes to carbohydrate: about ${f.carbs} g.`,
    'food.water': `About 30 ml per kg in 250 ml glasses, the rule the app already uses. Two more on training days.`,
    'food.meals': `${f.meals} meals with about ${Math.round(f.protein / f.meals)} g of protein each. Spreading protein over the day supports muscle better than one big serve.`,
    'sleep.wake': wakeWhy,
    'sleep.bed': `${s.hours} hours before your wake time${p.body.age < PB.minAgeDeficit && s.hours > p.sleep.hours ? ' (8 at least under 18)' : ''}. Last caffeine at ${at12(s.caffeine)}, 9 hours before bed.`,
    'train.days': `${n} days, as you said you have, with rest days between hard days where the week allows.`,
    'train.at': slotWhy + moved,
    'train.minutes': `The session length you chose. Warm-up included.`,
    'train.split': `${SPLITS[t.split].t}: the split that fits ${n} training days, so each muscle is trained about twice a week.`,
    'train.goal': `${labelOf(GOALS, t.goal)}, from your ranked objectives. It sets rep ranges and how much conditioning is added.`,
    'train.equip': 'The equipment you said you have. Exercises are chosen to fit it.',
    'train.level': t.level === 'new' ? 'New to lifting: start lighter than you think and build the load gradually.' : 'Training regularly: the full program from the first week.',
    'train.steps': `${n3(t.steps)} steps a day. In your guide most of the benefit is reached by 7,000, with a little more up to about 10,000${t.goal === 'lean' ? '; walking is the cheapest way to widen a deficit' : ''}.`,
    'train.cardio': cardio,
    'train.avoid': t.avoid.length ? 'Left out because you asked. For pain or an injury, ask a doctor or physio rather than training around it.' : 'Nothing left out. Add a movement here if one hurts, and see a doctor or physio about the pain.',
    'day.focus': d.focus.length
      ? `${d.focus.length === 1 ? 'One block' : 'Two blocks'} ${W ? 'in the first half of your work day' : 'after your morning routine'}, when attention is usually best. One task, notifications off.`
      : 'No block fits the day as it stands.',
    'day.read': d.read
      ? {
          bed: `Ends as the phone goes down, 30 minutes before bed. Paper or an e-reader, not a phone.`,
          evening: 'Ends as your wind-down starts. Paper or an e-reader keeps the light low.',
          lunch: 'In the middle of the day, away from your desk if you can.',
          morning: 'Soon after waking, before the day gets loud.',
        }[p.mind.readAt]
      : 'No reading block: you set reading to 0 minutes.',
    'identity.who': 'Built from the identities you chose and your own words. Edit it until it sounds like you.',
    'identity.rules': 'A short list that fits who you are becoming. Each one is tracked from your check-ins where it can be.',
    'identity.wont': 'The few things that undo the rest. Kept short on purpose.',
    'identity.areas': `Up to three areas to start, from your ranked objectives. Add more once these hold.`,
    'identity.season': 'Named for your first objective, with one priority for each objective.',
    'layout.today': 'The cards your objectives use most come first. Nothing is hidden.',
    'layout.system': 'The sections your objectives use most come first. Nothing is hidden.',
    'layout.nav': 'The pages your objectives use most come first.',
    'layout.hidden': 'Nothing is hidden to start. Hide what you do not use.',
  }
}

/* ---------- the plan ---------- */

/** The complete plan for a profile (contract 11.2), or null while required answers are missing.
    Deterministic: the same profile and date give the same plan. */
export function buildPlan(profile, {now = new Date()} = {}) {
  const p = ready(profile)
  if (!p) return null
  const tr = trainPlan(p)
  let forced = false, sleep = sleepPlan(p), day = dayShape(p, sleep, tr)
  if (!day.fits) {
    // nothing fits around work with this wake time: get up early enough to train before work
    // (with work hours and a commute that leave no room at all, the commute stops counting)
    const s2 = sleepPlan(p, {force: true})
    let d2 = dayShape(p, s2, tr)
    if (!d2.fits) d2 = dayShape(p, s2, tr, {strict: false})
    if (d2.fits) {
      forced = true
      sleep = s2
      day = d2
    }
  }
  const en = energy(p, {days: tr.days.length, steps: tr.steps})
  const plan = {
    v: 1, built: key(now),
    food: macros(p, en),
    sleep,
    train: {days: tr.days, at: day.at, minutes: tr.minutes, split: tr.split, goal: tr.goal, equip: tr.equip, level: tr.level, steps: tr.steps, cardio: tr.cardio, avoid: tr.avoid},
    day: {work: day.work, focus: day.focus, read: day.read},
    identity: identityPlan(p),
    layout: normLayout(layoutFor(p)),
    why: {},
  }
  plan.why = whyFor(plan, p, {floor: kcalFloor(p, en), wake: wakeBasis(p, forced), forced, slot: day.slot})
  return plan
}

/* ---------- paths: every value a proposal may change ---------- */

const yes = value => ({ok: true, value})
const no = why => ({ok: false, why})
const NOT_NUM = 'That is not a number.'
const NOT_LIST = 'That is not a list.'

// 'H:MM' or 'HH:MM' → 'HH:MM', or '' when it is not a clock time
function asTime(v) {
  if (typeof v !== 'string') return ''
  const m = /^(\d{1,2}):(\d\d)$/.exec(v.trim()), t = m ? pad(+m[1]) + ':' + m[2] : ''
  return isTime(t) ? t : ''
}
// the plan's own need, recomputed from the profile and the plan's training (stored numbers are not trusted)
function needOf(plan, p) {
  const t = obj(obj(plan).train)
  return energy(p, {days: Array.isArray(t.days) && t.days.length ? t.days.length : undefined, steps: fin(t.steps) ? t.steps : undefined})
}
const clashWhy = c => (c === 'bed' ? 'That ends within 2 hours of bed, or during sleep.' : 'That falls inside your work hours on a work day.')
function idCheck(list, what) {
  return v => (typeof v === 'string' && list().includes(v) ? yes(v) : no(`Not a known ${what}.`))
}
// free text that will be shown: a string, cleaned, inside its length, no markup
function text(v, max, {empty = false} = {}) {
  if (typeof v !== 'string') return no('That is not text.')
  const t = cleanText(v, max + 1)
  if (/[<>]/.test(t)) return no('Plain text only.')
  if (t.length > max) return no(`Too long: ${max} characters at most.`)
  if (!t && !empty) return no('Empty.')
  return yes(t)
}
function lines(v) {
  if (!Array.isArray(v)) return no(NOT_LIST)
  if (v.length > PB.text.lines) return no(`Too many lines: ${PB.text.lines} at most.`)
  const out = []
  for (const r of v) {
    if (!r || typeof r !== 'object') return no('Each line needs its text.')
    const t = text(r.t, PB.text.line)
    if (!t.ok) return t
    const m = r.m === undefined ? 'none' : r.m
    if (!CMKEYS_().includes(m)) return no('Not a known measure.')
    out.push(r.own ? {t: t.value, m, own: 1} : {t: t.value, m})
  }
  return yes(out)
}
function layoutList(list, reg) {
  return v => {
    if (!Array.isArray(v)) return no(NOT_LIST)
    if (v.some(id => typeof id !== 'string' || !Object.hasOwn(reg(), id))) return no('Not a known card or page.')
    return yes(normLayout({[list]: v})[list])
  }
}
// What train.avoid may hold, as program.js buildProgram() reads it: a lift slot (every lift of that
// movement), an accessory key (that accessory), or a curated exercise id (skipped for the next in its list).
function avoidKinds() {
  const ex = new Set()
  for (const g of Object.values(GROUPS).concat(Object.values(ISOLATION))) {
    for (const list of Object.values(obj(g.ex))) for (const x of Array.isArray(list) ? list : []) if (x && typeof x.id === 'string') ex.add(x.id)
  }
  return {slots: SLOTS.map(s => s[0]), acc: Object.keys(ISOLATION).concat('core'), ex}
}
const avoidName = id => (SLOTS.some(s => s[0] === id) ? labelOf(SLOTS, id) : id === 'core' ? 'Core' : Object.hasOwn(ISOLATION, id) ? ISOLATION[id].t : plainName(id) || String(id))
const regs = () => [TODAY_MODULES, SYSTEM_MODULES, SYSTEM_PAGES]
const regOf = id => regs().find(r => Object.hasOwn(r, id))
const names = (v, reg) => (Array.isArray(v) ? v.map(id => (reg(id) || {})[id]?.t || id).join(', ') : '')
const fmtLines = v => (Array.isArray(v) && v.length ? v.map(r => r.t).join(' · ') : 'None')

function kcalCheck(value, plan, p) {
  if (!fin(value)) return no(NOT_NUM)
  const v = rTo(value, PB.kcalStep), en = needOf(plan, p), need = en.need, floor = kcalFloor(p, en), kg = p.body.kg, f = obj(plan.food)
  const block = noDeficit(p)
  if (block && v < rTo(need, PB.kcalStep)) {
    return no(block === 'minor'
      ? 'No deficit is planned under 18. A doctor is the right person to ask about losing weight.'
      : 'Weight is already low for height, so no deficit is planned. It is worth seeing a doctor first.')
  }
  if (v < floor) return no(`Under the floor of ${n3(floor)} kcal: the plan never goes below resting need.`)
  if (v < need * (1 - PB.maxDeficitPct / 100)) return no(`More than ${PB.maxDeficitPct}% under your estimated need of ${n3(need)} kcal.`)
  if ((need - v) * 7 / PB.kcalPerKg > kg * PB.maxLossPctWeek / 100 + 1e-9) return no(`That would mean losing more than about ${PB.maxLossPctWeek}% of body weight a week.`)
  if (v > need * (1 + PB.maxSurplusPct / 100)) return no(`More than ${PB.maxSurplusPct}% over your estimated need of ${n3(need)} kcal.`)
  if (fin(f.protein) && fin(f.fat) && 4 * f.protein + 9 * f.fat > v) return no('Protein and fat alone come to more than that.')
  return yes(v)
}
function sleepCheck(side) {
  return (value, plan, p) => {
    const t = asTime(value)
    if (!t) return no('That is not a clock time.')
    const s = Object.assign({}, obj(plan.sleep), {[side]: t})
    if (!isTime(s.wake) || !isTime(s.bed)) return no('The plan has no sleep times to check against.')
    const h = mod(toMin(s.wake) - toMin(s.bed)) / 60
    if (h < PB.sleep.lo) return no(`That leaves under ${PB.sleep.lo} hours in bed.`)
    if (h > PB.sleep.hi) return no(`That is over ${PB.sleep.hi} hours in bed.`)
    const tr = obj(plan.train)
    if (isTime(tr.at) && fin(tr.minutes) && trainClash(tr.at, tr.minutes, [], s, p) === 'bed') return no('Training would then end within 2 hours of bed. Move training first.')
    return yes(t)
  }
}
// a change to the training time, length or days against the rest of the plan
function trainFit(plan, p, patch) {
  const t = Object.assign({}, obj(plan.train), patch), s = obj(plan.sleep)
  if (!isTime(t.at) || !fin(t.minutes) || !Array.isArray(t.days) || !isTime(s.wake) || !isTime(s.bed)) return ''
  return trainClash(t.at, t.minutes, t.days, s, p)
}
function blockCheck(v, b) {
  if (!v || typeof v !== 'object') return no('A block needs a time and a length.')
  const t = asTime(v.at)
  if (!t) return no('That is not a clock time.')
  if (!fin(v.minutes)) return no(NOT_NUM)
  const m = rTo(v.minutes, b.step)
  if (m < b.lo || m > b.hi) return no(`Between ${b.lo} and ${b.hi} minutes.`)
  return yes({at: t, minutes: m})
}

const P = (label, group, hint, fmt, check, options) => {
  const safe = (value, plan, profile) => {
    try {
      const r = check(clone(value), obj(plan), normProfile(profile))
      return r && r.ok ? {ok: true, value: r.value} : {ok: false, why: (r && r.why) || 'Not allowed.'}
    } catch {
      return {ok: false, why: 'That value cannot be read.'}
    }
  }
  const show = v => { try { return String(fmt(v)) } catch { return '' } }
  return options ? {label, group, hint, fmt: show, check: safe, options} : {label, group, hint, fmt: show, check: safe}
}
const opts = list => () => list().map(([id, t]) => ({id, t}))

/** Every value a proposal may change: path → {label, group, hint, fmt(value) → text,
    check(value, plan, profile) → {ok: true, value} | {ok: false, why}, options?() → [{id, t}]}.
    check never throws, never mutates, and returns the value normalised (rounded, sorted, trimmed);
    anything outside PLAN_BOUNDS, of the wrong type, or that would break a guardrail for this
    profile is refused with a reason. A proposal's changes are checked in order against a working
    copy of the plan: see checkChanges(). */
export const PLAN_PATHS = {
  'food.kcal': P('Calories', 'food', 'kcal a day, to the nearest 10; from the floor (resting need, or 1,500 men / 1,200 women) to 15% over need; at most 25% under need and 1% of body weight a week; no deficit under 18 or under BMI 18.5',
    v => `${n3(v)} kcal`, kcalCheck),
  'food.protein': P('Protein', 'food', 'g a day; 1.2 to 2.2 g per kg of body weight; must fit inside the calories with fat',
    v => `${v} g`, (value, plan, p) => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value), kg = p.body.kg, lo = gDown(kg * PB.protein.lo), hi = gUp(kg * PB.protein.hi), f = obj(plan.food)
      if (v < lo || v > hi) return no(`Between ${lo} and ${hi} g for your weight (${PB.protein.lo} to ${PB.protein.hi} g per kg).`)
      if (fin(f.kcal) && fin(f.fat) && 4 * v + 9 * f.fat > f.kcal) return no('That does not fit inside your calories.')
      return yes(v)
    }),
  'food.fat': P('Fat', 'food', 'g a day; at least 0.6 g per kg; at most 1.5 g per kg or 35% of calories; must fit inside the calories with protein',
    v => `${v} g`, (value, plan, p) => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value), kg = p.body.kg, f = obj(plan.food), lo = gUp(kg * PB.fat.lo)
      const hi = Math.max(gDown(kg * PB.fat.hi), fin(f.kcal) ? gDown(f.kcal * PB.fat.maxShare / 9) : 0)
      if (v < lo || v > hi) return no(`Between ${lo} and ${hi} g for your weight and calories.`)
      if (fin(f.kcal) && fin(f.protein) && 4 * f.protein + 9 * v > f.kcal) return no('That does not fit inside your calories.')
      return yes(v)
    }),
  'food.water': P('Water', 'food', 'glasses of 250 ml on a rest day; 6 to 14',
    v => `${v} glasses`, value => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value)
      return v < PB.water.lo || v > PB.water.hi ? no(`Between ${PB.water.lo} and ${PB.water.hi} glasses.`) : yes(v)
    }),
  'food.meals': P('Meals a day', 'food', '2 to 5',
    v => `${v} meals`, value => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value)
      return v < PB.meals.lo || v > PB.meals.hi ? no(`Between ${PB.meals.lo} and ${PB.meals.hi} meals.`) : yes(v)
    }),

  'sleep.wake': P('Wake', 'sleep', 'HH:MM; 6 to 10 hours after bed', at12, sleepCheck('wake')),
  'sleep.bed': P('Bed', 'sleep', 'HH:MM; 6 to 10 hours before wake; training must still end 2 hours before it', at12, sleepCheck('bed')),

  'train.split': P('Split', 'train', 'full2 | full3 | ul4 | ulf5 | ppl6; must cover the training days (change the split before adding a day)',
    v => (SPLITS[v] || {}).t || String(v), (value, plan) => {
      if (typeof value !== 'string' || !Object.hasOwn(SPLITS, value)) return no('Not a known split.')
      const n = Array.isArray(obj(plan.train).days) ? plan.train.days.length : 0
      return n > SPLITS[value].days ? no(`${SPLITS[value].t} covers ${SPLITS[value].days} days and the plan has ${n}. Change the days first.`) : yes(value)
    }, () => Object.entries(SPLITS).map(([id, s]) => ({id, t: s.t}))),
  'train.days': P('Training days', 'train', 'days of the week, 0 = Sunday; 2 to 6 of them; no more than the split covers',
    v => (Array.isArray(v) ? v.map(d => DN[d]).join(', ') : ''), (value, plan, p) => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return no('Days are numbered 0 (Sunday) to 6.')
      const v = [...new Set(value)].sort((a, b) => a - b), split = SPLITS[obj(plan.train).split]
      if (v.length < PB.trainDays.lo || v.length > PB.trainDays.hi) return no(`Between ${PB.trainDays.lo} and ${PB.trainDays.hi} training days.`)
      if (split && v.length > split.days) return no(`${split.t} covers ${split.days} days. Change the split first.`)
      const c = trainFit(plan, p, {days: v})
      return c ? no(clashWhy(c)) : yes(v)
    }),
  'train.at': P('Training time', 'train', 'HH:MM; not inside fixed or shift work hours on a work day; must end 2 hours before bed',
    at12, (value, plan, p) => {
      const t = asTime(value)
      if (!t) return no('That is not a clock time.')
      const c = trainFit(plan, p, {at: t})
      return c ? no(clashWhy(c)) : yes(t)
    }),
  'train.minutes': P('Session length', 'train', 'minutes, to the nearest 5; 30 to 120; must still end 2 hours before bed',
    v => `${v} min`, (value, plan, p) => {
      if (!fin(value)) return no(NOT_NUM)
      const v = rTo(value, PB.minutes.step)
      if (v < PB.minutes.lo || v > PB.minutes.hi) return no(`Between ${PB.minutes.lo} and ${PB.minutes.hi} minutes.`)
      const c = trainFit(plan, p, {minutes: v})
      return c ? no(clashWhy(c)) : yes(v)
    }),
  'train.goal': P('Training goal', 'train', 'muscle | strength | lean | fitness | mobility', v => labelOf(GOALS, v), idCheck(() => GOALS.map(x => x[0]), 'goal'), opts(() => GOALS)),
  'train.equip': P('Equipment', 'train', 'gym | dumbbells | home', v => labelOf(EQUIPS, v), idCheck(() => EQUIPS.map(x => x[0]), 'equipment choice'), opts(() => EQUIPS)),
  'train.level': P('Experience', 'train', 'new | regular', v => labelOf(LEVELS, v), idCheck(() => LEVELS.map(x => x[0]), 'level'), opts(() => LEVELS)),
  'train.steps': P('Steps', 'train', 'steps a day, to the nearest 500; 4,000 to 15,000',
    v => `${n3(v)} steps`, value => {
      if (!fin(value)) return no(NOT_NUM)
      const v = rTo(value, PB.steps.step)
      return v < PB.steps.lo || v > PB.steps.hi ? no(`Between ${n3(PB.steps.lo)} and ${n3(PB.steps.hi)} steps.`) : yes(v)
    }),
  'train.cardio': P('Cardio', 'train', 'null, or {perWeek 1 to 5, minutes 10 to 60, kind steady | interval}',
    v => (v ? `${v.perWeek} × ${v.minutes} min ${v.kind === 'interval' ? 'intervals' : 'steady'}` : 'None'), value => {
      if (value === null) return yes(null)
      if (!value || typeof value !== 'object' || Array.isArray(value)) return no('Cardio is sessions a week, minutes and a kind, or none.')
      if (!fin(value.perWeek) || !fin(value.minutes)) return no(NOT_NUM)
      const n = Math.round(value.perWeek), m = rTo(value.minutes, PB.cardio.minutes.step), C = PB.cardio
      if (n === 0) return yes(null)
      if (n < C.perWeek.lo || n > C.perWeek.hi) return no(`Between ${C.perWeek.lo} and ${C.perWeek.hi} sessions a week.`)
      if (m < C.minutes.lo || m > C.minutes.hi) return no(`Between ${C.minutes.lo} and ${C.minutes.hi} minutes.`)
      if (!CARDIO_KINDS.some(k => k.id === value.kind)) return no('Not a known kind of cardio.')
      return yes({perWeek: n, minutes: m, kind: value.kind})
    }),
  'train.avoid': P('Movements left out', 'train', 'up to 20 of: a movement (squat | hinge | push | pull | press), an accessory (quads, hams, calves, …, core), or the library id of a curated exercise',
    v => (Array.isArray(v) && v.length ? v.map(avoidName).join(', ') : 'None'), value => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      const K = avoidKinds(), kind = id => (K.slots.includes(id) ? 0 : K.acc.includes(id) ? 1 : K.ex.has(id) ? 2 : -1)
      if (value.some(id => typeof id !== 'string' || kind(id) < 0)) return no('Not a known movement or exercise.')
      const v = [...new Set(value)]
      if (v.length > PB.avoidMax) return no(`${PB.avoidMax} at most.`)
      // movements first, in slot order; then accessories; then single exercises, as given
      return yes(K.slots.filter(id => v.includes(id)).concat(K.acc.filter(id => v.includes(id)), v.filter(id => kind(id) === 2)))
    }, () => SLOTS.map(([id, t]) => ({id, t})).concat(Object.keys(ISOLATION).map(id => ({id, t: ISOLATION[id].t})), {id: 'core', t: 'Core'})),

  'day.focus': P('Focus blocks', 'day', 'up to 2 blocks of {at HH:MM, minutes 25 to 120}; inside the waking day; not overlapping',
    v => (Array.isArray(v) && v.length ? v.map(b => `${at12(b.at)} (${b.minutes} min)`).join(', ') : 'None'), (value, plan) => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.length > PB.focus.max) return no(`${PB.focus.max} blocks at most.`)
      const s = obj(plan.sleep), g = isTime(s.wake) && isTime(s.bed) ? geo(s) : null, out = []
      for (const b of value) {
        const r = blockCheck(b, PB.focus)
        if (!r.ok) return r
        if (g && g.rel(toMin(r.value.at)) + r.value.minutes > g.awake) return no('That block runs into your sleep.')
        out.push(r.value)
      }
      const rel = b => (g ? g.rel(toMin(b.at)) : toMin(b.at))
      out.sort((a, b) => rel(a) - rel(b))
      if (out.length === 2 && rel(out[0]) + out[0].minutes > rel(out[1])) return no('The two blocks overlap.')
      return yes(out)
    }),
  'day.read': P('Reading', 'day', 'null, or {at HH:MM, minutes 5 to 120}; ends before the phone goes down, 30 minutes before bed',
    v => (v ? `${at12(v.at)}, ${v.minutes} min` : 'None'), (value, plan) => {
      if (value === null) return yes(null)
      const r = blockCheck(value, PB.read)
      if (!r.ok) return r
      const s = obj(plan.sleep)
      if (isTime(s.wake) && isTime(s.bed)) {
        const g = geo(s)
        if (g.rel(toMin(r.value.at)) + r.value.minutes > g.awake - PB.sleep.phone) return no('Reading ends before the phone goes down, 30 minutes before bed.')
      }
      return r
    }),

  'identity.who': P('Who you are becoming', 'identity', 'plain text, up to 160 characters', v => String(v || ''), v => text(v, PB.text.who, {empty: true})),
  'identity.rules': P('Rules', 'identity', 'up to 12 lines of {t: text up to 120 characters, m: a measure id or "none"}', fmtLines, lines,
    () => CMKEYS_().map(id => ({id, t: id}))),
  'identity.wont': P('Won’ts', 'identity', 'up to 12 lines of {t: text up to 120 characters, m: a measure id or "none"}', fmtLines, lines,
    () => CMKEYS_().map(id => ({id, t: id}))),
  'identity.areas': P('Areas to work on', 'identity', '1 to 8 of sleep | train | fuel | focus | mood | people | limits | looks',
    v => (Array.isArray(v) ? v.map(id => (AREA[id] || {}).t || id).join(', ') : ''), value => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.some(id => typeof id !== 'string' || !AREA_IDS.includes(id))) return no('Not a known area.')
      const v = [...new Set(value)]
      return v.length ? yes(v) : no('At least one area.')
    }, () => AREA_IDS.map(id => ({id, t: (AREA[id] || {}).t || id}))),
  'identity.season': P('Season', 'identity', '{name: up to 40 characters, prio: up to 3 lines of up to 60 characters}',
    v => (v ? [v.name].concat((v.prio || []).filter(Boolean)).join(' · ') : ''), value => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return no('A season is a name and three priorities.')
      const name = text(value.name, PB.text.seasonName)
      if (!name.ok) return name
      if (!Array.isArray(value.prio) || value.prio.length > 3) return no('Three priorities at most.')
      const prio = []
      for (const x of value.prio) {
        const t = text(x, PB.text.prio, {empty: true})
        if (!t.ok) return t
        prio.push(t.value)
      }
      while (prio.length < 3) prio.push('')
      return yes({name: name.value, prio})
    }),

  'layout.today': P('Today’s cards', 'layout', 'the Today card ids in order; "timeline" stays first', v => names(v, () => TODAY_MODULES), layoutList('today', () => TODAY_MODULES)),
  'layout.system': P('System sections', 'layout', 'the System section ids in order; "score" stays first', v => names(v, () => SYSTEM_MODULES), layoutList('system', () => SYSTEM_MODULES)),
  'layout.nav': P('System pages', 'layout', 'the System page ids in order; "overview" stays first', v => names(v, () => SYSTEM_PAGES), layoutList('nav', () => SYSTEM_PAGES)),
  'layout.hidden': P('Hidden cards and pages', 'layout', 'ids of cards, sections or pages to hide; locked ones cannot be hidden',
    v => (Array.isArray(v) && v.length ? names(v, regOf) : 'None'), value => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.some(id => typeof id !== 'string' || !regOf(id))) return no('Not a known card or page.')
      const locked = value.find(id => regOf(id)[id].locked)
      if (locked) return no(`${regOf(locked)[locked].t} is always shown.`)
      return yes([...new Set(value)])
    }),
}

/** The value at a path ('food.kcal'), or undefined. */
export function getPath(plan, path) {
  let v = plan
  for (const k of String(path).split('.')) {
    if (!v || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined
    v = v[k]
  }
  return v
}

/** Set one PLAN_PATHS value on the plan, in place, and return the plan. Values that follow from it
    are kept in step: food.need (from the training days and steps), pct, rate, mode and carbs;
    sleep.hours and caffeine; a reading block left inside the last 30 minutes before a new bedtime
    moves to end as the phone goes down. Unknown paths are ignored. It does not check the value:
    pass what PLAN_PATHS[path].check returned. */
export function setPath(plan, path, value) {
  if (!plan || typeof plan !== 'object' || !Object.hasOwn(PLAN_PATHS, path)) return plan
  const [a, b] = path.split('.')
  if (!plan[a] || typeof plan[a] !== 'object' || Array.isArray(plan[a])) plan[a] = {}
  plan[a][b] = clone(value)
  const f = plan.food, t = plan.train, s = plan.sleep, d = plan.day
  if (f && typeof f === 'object' && (a === 'food' || path === 'train.days' || path === 'train.steps')) {
    if (fin(f.bmr) && t && Array.isArray(t.days) && fin(t.steps)) f.need = Math.round(f.bmr * activityFactor(t.days.length, t.steps))
    if (fin(f.need) && f.need > 0 && fin(f.kcal) && fin(f.protein) && fin(f.fat)) foodDerived(f)
  }
  if (a === 'sleep' && s && isTime(s.wake) && isTime(s.bed)) {
    const g = geo(s)
    s.hours = Math.round(mod(g.wake - g.bed) / 60 * 100) / 100
    s.caffeine = hhmm(g.bed - PB.sleep.caffeine)
    const r = d && d.read
    if (r && isTime(r.at) && fin(r.minutes) && g.rel(toMin(r.at)) + r.minutes > g.awake - PB.sleep.phone) {
      r.minutes = Math.min(r.minutes, Math.max(PB.read.lo, g.awake - PB.sleep.phone))
      r.at = hhmm(g.bed - PB.sleep.phone - r.minutes)
    }
  }
  return plan
}

/** Check a proposal's changes against a working copy of the plan, in order, so that each change is
    judged with the earlier ones applied (a split and its days, calories and protein). A change
    that fails gets one more try after the others, so the order of a dependent pair does not matter.
    → {ok: every change passed, plan: the copy with the passing changes applied,
       changes: [{path, to}] normalised and in the order they must be applied,
       dropped: [{path, why}]}. The plan given is not touched. */
export function checkChanges(changes, plan, profile) {
  const work = clone(plan) || {}, out = [], dropped = []
  let todo = []
  for (const c of Array.isArray(changes) ? changes : []) {
    const path = c && typeof c === 'object' ? c.path : undefined
    if (typeof path === 'string' && Object.hasOwn(PLAN_PATHS, path)) todo.push({path, to: c.to})
    else dropped.push({path: String(path), why: 'Not something a proposal can change.'})
  }
  for (let pass = 0; pass < 2; pass++) {
    const failed = []
    for (const c of todo) {
      const r = PLAN_PATHS[c.path].check(c.to, work, profile)
      if (!r.ok) {
        failed.push(pass ? {path: c.path, why: r.why} : c)
        continue
      }
      setPath(work, c.path, r.value)
      out.push({path: c.path, to: r.value})
    }
    if (pass) dropped.push(...failed)
    todo = failed
  }
  return {ok: !dropped.length && out.length > 0, plan: work, changes: out, dropped}
}

/** A stored plan made safe to use: the planner's draft for this profile, with every stored value
    that still passes its check laid over it. Stored numbers that no longer pass (the profile
    changed, the data was edited by hand or came from another device) fall back to the draft's.
    null while the profile is incomplete. */
export function normPlan(raw, profile, {now = new Date()} = {}) {
  const draft = buildPlan(profile, {now})
  if (!draft) return null
  const r = obj(raw), paths = Object.keys(PLAN_PATHS)
  // two passes: a value can depend on one that comes later in the list (the days and their split)
  for (let pass = 0; pass < 2; pass++) {
    for (const path of paths) {
      const v = getPath(r, path)
      if (v === undefined) continue
      const c = PLAN_PATHS[path].check(v, draft, profile)
      if (c.ok) setPath(draft, path, c.value)
    }
  }
  if (typeof r.built === 'string' && /^\d{4}-\d\d-\d\d$/.test(r.built)) draft.built = r.built
  const why = obj(r.why)
  for (const path of paths) if (typeof why[path] === 'string' && why[path]) draft.why[path] = cleanText(why[path], PB.text.why)
  return draft
}

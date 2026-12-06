// The person the engine runs: the intake answers, their vocabulary and their bounds; and the
// stored shape of the engine itself (state.engine, state.mentor) with the policy defaults.
//
//   state.engine.person = normProfile(answers)      (null until the intake is saved)
//
// "Profile" is the older name for the person model and both sets of names are exported
// (normProfile = normPerson, profileComplete = personComplete, …).
//
// Everything here is pure: no state, no DOM. The module imports util.js and areas/base.js (the
// area registry, which itself imports nothing) only, which is what lets store.js call normEngine()
// and policyOf() from normalize() and nums() without an import cycle.
// Keep it that way: nothing in this file may import store.js, core.js or any module that does.
//
// The person is body data and personal answers. It is never part of a shared plan, and it goes to
// Claude only when the person uses the Mentor.
//
// person.areas = {[areaId]: {[fieldId]: value}} holds what each area needs to know beyond the
// answers above (an area's `modelDefs`, areas/base.js). It is bounded from each area's own table
// and holds real answers only, so the key is absent until there is one: read an area's answers,
// with their defaults, through known(person, areaId) from areas/base.js.
import { TIME, days, key, pad } from '../util.js'
import { normAreaAnswers } from './areas/base.js'

/* ---------- vocabulary: [{id, t, sub?}], in display order ---------- */

export const SEXES = [
  {id: 'm', t: 'Male'},
  {id: 'f', t: 'Female'},
]
// ranked, up to three. The ids are also the keys layout.js orders the pages by.
export const OBJECTIVES = [
  {id: 'lean', t: 'Get lean', sub: 'Lose fat, keep muscle'},
  {id: 'muscle', t: 'Build muscle', sub: 'Gain size steadily'},
  {id: 'strength', t: 'Get stronger', sub: 'Heavier main lifts'},
  {id: 'fitness', t: 'General fitness', sub: 'Fitter, more energy'},
  {id: 'mind', t: 'Sharper mind', sub: 'Focus and learning'},
  {id: 'sleep', t: 'Better sleep', sub: 'Regular hours, easier mornings'},
  {id: 'mood', t: 'Calmer mood', sub: 'Steadier under pressure'},
  {id: 'social', t: 'More social', sub: 'More time with people'},
  {id: 'career', t: 'Career or skill', sub: 'Progress on work that matters'},
]
// the kind of person you are becoming; up to three, combined
export const IDENTITIES = [
  {id: 'athlete', t: 'Athlete', sub: 'Trains, recovers, repeats'},
  {id: 'shredded', t: 'Shredded', sub: 'Lean all year'},
  {id: 'strong', t: 'Strong', sub: 'Lifts heavy'},
  {id: 'intellectual', t: 'Intellectual', sub: 'Reads and studies'},
  {id: 'builder', t: 'Builder', sub: 'Makes things and ships them'},
  {id: 'calm', t: 'Calm', sub: 'Steady under pressure'},
  {id: 'social', t: 'Social', sub: 'Shows up for people'},
]
export const WORK_KINDS = [
  {id: 'fixed', t: 'Fixed hours', sub: 'Same start and end most days'},
  {id: 'flexible', t: 'Flexible', sub: 'You choose when you work'},
  {id: 'shift', t: 'Shift work', sub: 'Hours change week to week'},
  {id: 'none', t: 'No fixed work', sub: 'No work or study schedule'},
]
export const DIETS = [
  {id: 'any', t: 'Anything'},
  {id: 'vegetarian', t: 'Vegetarian'},
  {id: 'vegan', t: 'Vegan'},
  {id: 'pescatarian', t: 'Pescatarian'},
  {id: 'halal', t: 'Halal'},
  {id: 'kosher', t: 'Kosher'},
]
export const CHRONOTYPES = [
  {id: 'early', t: 'Early type', sub: 'Up early without trying'},
  {id: 'middle', t: 'In between'},
  {id: 'late', t: 'Late type', sub: 'Sharper in the evening'},
]
export const PACES = [
  {id: 'gentle', t: 'Gentle', sub: 'Small changes, one at a time'},
  {id: 'steady', t: 'Steady', sub: 'The middle of every range'},
  {id: 'hard', t: 'Hard', sub: 'The far end of every range'},
]
// preferred training time: one of these ids, or a clock time 'HH:MM'
export const TRAIN_TIMES = [
  {id: 'morning', t: 'Morning', sub: 'Before work'},
  {id: 'lunch', t: 'Midday', sub: 'Only when your hours are flexible'},
  {id: 'evening', t: 'Evening', sub: 'After work'},
]
export const READ_TIMES = [
  {id: 'morning', t: 'Morning'},
  {id: 'lunch', t: 'Lunch'},
  {id: 'evening', t: 'Evening'},
  {id: 'bed', t: 'Before bed', sub: 'Paper or an e-reader'},
]
// The same ids as EQUIPS and LEVELS in peak/gymrec.js and SLOTS in peak/store.js. They are repeated
// here because this module may not import either; profile.test.js keeps them in step.
export const EQUIP_OPTS = [
  {id: 'gym', t: 'Full gym'},
  {id: 'dumbbells', t: 'Dumbbells and a bench'},
  {id: 'home', t: 'Bodyweight and bands'},
]
export const LEVEL_OPTS = [
  {id: 'new', t: 'New to lifting'},
  {id: 'regular', t: 'Training regularly'},
]
// movements to leave out of the program (the five Peak lift slots)
export const AVOID_OPTS = [
  {id: 'squat', t: 'Squat', sub: 'Knee-dominant leg work'},
  {id: 'hinge', t: 'Hinge', sub: 'Deadlift patterns'},
  {id: 'push', t: 'Push', sub: 'Bench and push-up patterns'},
  {id: 'pull', t: 'Pull', sub: 'Rows and pull-ups'},
  {id: 'press', t: 'Press', sub: 'Overhead pressing'},
]

/* ---------- bounds ---------- */

// kg and cm are the limits the setup and details forms already use (char.js: actSetup, actProfile)
export const PROFILE_BOUNDS = {
  age: {lo: 13, hi: 90},
  cm: {lo: 140, hi: 220},
  kg: {lo: 40, hi: 200},
  bf: {lo: 3, hi: 60},                    // body fat, %
  pick: 3,                                // objectives and identities: up to three each
  commute: {lo: 0, hi: 180},              // minutes, one way
  workMax: 960,                           // a work day longer than 16 h is read as a mistake
  daysPerWeek: {lo: 2, hi: 6},
  minutes: {lo: 30, hi: 120, step: 5},    // session length
  meals: {lo: 2, hi: 5},
  hours: {lo: 7, hi: 9.5, step: .5},      // sleep need
  read: {lo: 0, hi: 120, step: 5},        // minutes a day
  text: {who: 160, injuries: 300, avoid: 200, topics: 200},
}

// the answers a plan cannot be built without
export const PROFILE_REQUIRED = [
  {id: 'body.age', t: 'Age'},
  {id: 'body.sex', t: 'Sex'},
  {id: 'body.cm', t: 'Height'},
  {id: 'body.kg', t: 'Weight'},
  {id: 'objectives', t: 'At least one objective'},
  {id: 'training.daysPerWeek', t: 'Training days a week'},
]

/* ---------- small pure helpers ---------- */

const B = PROFILE_BOUNDS
const ids = table => table.map(x => x.id)
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

/** A real clock time: 'HH:MM' with HH 00–23 and MM 00–59. (TIME alone also matches '99:99'.) */
export function isTime(t) {
  return typeof t === 'string' && TIME.test(t) && +t.slice(0, 2) < 24 && +t.slice(3) < 60
}

// a finite number from a number or a numeric string (form fields arrive as strings); else NaN
function num(x) {
  const v = typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN
  return Number.isFinite(v) ? v : NaN
}
// required number: outside the range it is not an answer (null), so the form asks again
function need(x, {lo, hi}, dp = 0) {
  const v = num(x), r = Math.round(v * 10 ** dp) / 10 ** dp
  return Number.isNaN(v) || r < lo || r > hi ? null : r
}
// optional setting: pulled into the range, on its step; the default when it is not a number
function setting(x, {lo, hi, step = 1}, def) {
  const v = num(x)
  return Number.isNaN(v) ? def : clamp(Math.round(v / step) * step, lo, hi)
}
// known ids only, once each, in the order given, at most max
function pickIds(x, table, max = table.length) {
  const ok = ids(table)
  return [...new Set((Array.isArray(x) ? x : []).filter(v => typeof v === 'string' && ok.includes(v)))].slice(0, max)
}
const oneOf = (x, table, def) => (typeof x === 'string' && ids(table).includes(x) ? x : def)
// days of the week 0 (Sunday) to 6, once each, in order
function dows(x) {
  return [...new Set((Array.isArray(x) ? x : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
}
/** Free text someone typed: a string, control characters out, whitespace collapsed, capped. */
export function cleanText(x, max) {
  if (typeof x !== 'string') return ''
  return x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}
const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3)
const hhmm = m => pad(Math.floor((((m % 1440) + 1440) % 1440) / 60)) + ':' + pad((((m % 1440) + 1440) % 1440) % 60)

/* ---------- the profile ---------- */

/** A blank profile: the required answers empty, every setting at its default. */
export function profileDefaults() {
  return {
    v: 1,
    body: {age: null, sex: '', cm: null, kg: null, bf: null},
    objectives: [],
    identities: [],
    who: '',
    work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', commute: 30},
    training: {daysPerWeek: null, days: [], minutes: 60, equip: 'gym', level: 'new', at: 'evening', avoid: [], injuries: ''},
    food: {diet: 'any', meals: 4, avoid: ''},
    sleep: {chronotype: 'middle', hours: 8, wake: ''},
    mind: {read: 20, readAt: 'evening', topics: ''},
    pace: 'steady',
  }
}

/** Any value → a complete profile inside the bounds. Unknown ids are dropped, numbers bounded,
    free text capped. `areas` (each area's own answers, bounded by its modelDefs) is present only
    when it holds an answer. Never throws: this runs on synced and imported data. */
export function normProfile(raw) {
  const d = profileDefaults()
  try {
    const r = obj(raw), b = obj(r.body), w = obj(r.work), t = obj(r.training), f = obj(r.food), s = obj(r.sleep), m = obj(r.mind)
    const sex = b.sex === 'm' || b.sex === 'f' ? b.sex : ''
    const start = isTime(w.start) ? w.start : d.work.start
    let end = isTime(w.end) ? w.end : d.work.end
    const len = (toMin(end) - toMin(start) + 1440) % 1440
    if (!len || len > B.workMax) end = hhmm(toMin(start) + 480)
    const dpw = num(t.daysPerWeek)
    const out = {
      v: 1,
      body: {
        age: need(Math.floor(num(b.age)), B.age),
        sex,
        cm: need(b.cm, B.cm),
        kg: need(b.kg, B.kg, 1),
        bf: need(b.bf, B.bf, 1),
      },
      objectives: pickIds(r.objectives, OBJECTIVES, B.pick),
      identities: pickIds(r.identities, IDENTITIES, B.pick),
      who: cleanText(r.who, B.text.who),
      work: {
        kind: oneOf(w.kind, WORK_KINDS, d.work.kind),
        days: Array.isArray(w.days) ? dows(w.days) : d.work.days,
        start, end,
        commute: setting(w.commute, B.commute, d.work.commute),
      },
      training: {
        daysPerWeek: Number.isNaN(dpw) ? null : clamp(Math.round(dpw), B.daysPerWeek.lo, B.daysPerWeek.hi),
        days: dows(t.days),
        minutes: setting(t.minutes, B.minutes, d.training.minutes),
        equip: oneOf(t.equip, EQUIP_OPTS, d.training.equip),
        level: oneOf(t.level, LEVEL_OPTS, d.training.level),
        at: isTime(t.at) ? t.at : oneOf(t.at, TRAIN_TIMES, d.training.at),
        avoid: ids(AVOID_OPTS).filter(id => pickIds(t.avoid, AVOID_OPTS).includes(id)),   // in slot order
        injuries: cleanText(t.injuries, B.text.injuries),
      },
      food: {
        diet: oneOf(f.diet, DIETS, d.food.diet),
        meals: setting(f.meals, B.meals, d.food.meals),
        avoid: cleanText(f.avoid, B.text.avoid),
      },
      sleep: {
        chronotype: oneOf(s.chronotype, CHRONOTYPES, d.sleep.chronotype),
        hours: setting(s.hours, B.hours, d.sleep.hours),
        wake: isTime(s.wake) ? s.wake : '',
      },
      mind: {
        read: setting(m.read, B.read, d.mind.read),
        readAt: oneOf(m.readAt, READ_TIMES, d.mind.readAt),
        topics: cleanText(m.topics, B.text.topics),
      },
      pace: oneOf(r.pace, PACES, d.pace),
    }
    // what the areas know: answers only, so the key exists only once there is one
    const areas = normAreaAnswers(r.areas)
    if (Object.keys(areas).length) out.areas = areas
    return out
  } catch {
    return d   // a hostile object (throwing getters and the like): a blank profile, not a crash
  }
}

/** The required answers still empty, as ids from PROFILE_REQUIRED. */
export function profileMissing(profile) {
  const p = normProfile(profile), out = []
  if (p.body.age == null) out.push('body.age')
  if (!p.body.sex) out.push('body.sex')
  if (p.body.cm == null) out.push('body.cm')
  if (p.body.kg == null) out.push('body.kg')
  if (!p.objectives.length) out.push('objectives')
  if (p.training.daysPerWeek == null) out.push('training.daysPerWeek')
  return out
}
/** True when a plan can be built from this profile. */
export function profileComplete(profile) { return !profileMissing(profile).length }

/** Weight for height (kg/m²), or null while either is missing. */
export function bmiOf(profile) {
  const b = obj(obj(profile).body), kg = num(b.kg), cm = num(b.cm)
  return kg > 0 && cm > 0 ? kg / ((cm / 100) ** 2) : null
}

/* ---------- seeding the intake from what the app already knows ---------- */

// the same reading of the lifting-goal text as guessGoal() in gymrec.js
function goalFromText(text) {
  const g = String(text || '').toLowerCase()
  if (/\b(fat|lean|cut|shred|lose)/.test(g)) return 'lean'
  if (/\b(muscle|size|bigger|mass|bulk|gain)/.test(g)) return 'muscle'
  if (/\b(fit|cardio|run|endur|stamina)/.test(g)) return 'fitness'
  if (/\d\s*(kg|reps?\b|x\b)/.test(g) || /\b(strong|strength|bench|squat|deadlift|press|pull-?up|chin|row)/.test(g)) return 'strength'
  return ''
}
const AREA_OBJ = {focus: 'mind', sleep: 'sleep', mood: 'mood', people: 'social'}

/** The intake's starting values from a Peak state (pass `state`): weight from the last week of
    weigh-ins, height, wake time and sleep window, training days and time, the Gym choices, and
    objectives suggested by the lifting goal and the areas in use. Nothing is taken from a state
    that was never set up, because its numbers are placeholders. Age, sex and the objectives are
    always for the person to confirm. Returns a normalized profile. */
export function profileFromState(s, {now = new Date()} = {}) {
  const p = profileDefaults()
  try {
    s = obj(s)
    const pr = obj(s.profile), ch = obj(s.char), gym = obj(s.gym), W = obj(s.w)
    const ws = days(key(now), 7).map(k => +W[k]).filter(Boolean)
    if (ws.length) p.body.kg = ws.reduce((a, b) => a + b, 0) / ws.length
    if (!s.setup) return normProfile(p)
    if (p.body.kg == null) p.body.kg = pr.kg
    p.body.cm = pr.cm
    if (isTime(pr.wake)) {
      p.sleep.wake = pr.wake
      if (isTime(pr.bed)) p.sleep.hours = ((toMin(pr.wake) - toMin(pr.bed) + 1440) % 1440) / 60
    }
    const td = dows(ch.trainDays)
    if (td.length) {
      p.training.daysPerWeek = td.length
      if (td.length >= B.daysPerWeek.lo && td.length <= B.daysPerWeek.hi) p.training.days = td
    }
    if (isTime(ch.trainAt)) p.training.at = ch.trainAt
    p.training.equip = gym.equip
    p.training.level = gym.level
    p.who = typeof ch.who === 'string' ? ch.who : ''
    const areas = Array.isArray(s.areas) ? s.areas : []
    const goal = ['lean', 'muscle', 'strength', 'fitness'].includes(gym.goal) ? gym.goal : goalFromText(s.goal)
    p.objectives = [goal].concat(areas.map(a => AREA_OBJ[a])).filter(Boolean)
  } catch { /* an odd state: whatever was read so far, normalized below */ }
  return normProfile(p)
}

/* ---------- person-named aliases ---------- */

export const PERSON_BOUNDS = PROFILE_BOUNDS
export const PERSON_REQUIRED = PROFILE_REQUIRED
export const personDefaults = profileDefaults
export const normPerson = normProfile
export const personMissing = profileMissing
export const personComplete = profileComplete
export const personFromState = profileFromState

/* ---------- policy: the engine's own settings (bounds here, checks in config.js) ---------- */

// lo / hi are what a check accepts; `hard` is the lower bound in code that no setting goes under
export const POLICY_BOUNDS = {
  deloadPct: {lo: 5, hi: 20, def: 10},                  // % lighter after a stall (gym.js exTarget)
  stallSessions: {lo: 2, hi: 5, def: 3},                // sessions at one weight with no rep gained
  adherence: {lo: .5, hi: 1, step: .05, def: .8},       // follow-through assumed in simulation (sim.js assumes 0.8)
  newPerWeek: {lo: 1, hi: 5, def: {gentle: 1, steady: 2, hard: 3}},   // new habits started in one week, by pace
  sleepFloor: {week: {hard: 5, hi: 8, def: 6}, night: {hard: 4, def: 5}, step: .25},   // hours
  trade: {maxDays: 28, step: .25, play: 80, why: 300},
}

/** The policy a definition starts with, for a pace ('gentle' | 'steady' | 'hard'). */
export function policyDefaults(pace) {
  const P = POLICY_BOUNDS
  return {
    deloadPct: P.deloadPct.def, stallSessions: P.stallSessions.def, adherence: P.adherence.def,
    newPerWeek: P.newPerWeek.def[pace] || P.newPerWeek.def.steady,
    sleepFloor: {week: P.sleepFloor.week.def, night: P.sleepFloor.night.def},
  }
}

const numIn = (v, lo, hi, def) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : def)

/** Any stored policy → a complete one inside the bounds; a value out of range falls back to its default. */
export function normPolicy(raw, pace) {
  const d = policyDefaults(pace), P = POLICY_BOUNDS
  try {
    const r = obj(raw), f = obj(r.sleepFloor)
    const week = numIn(f.week, P.sleepFloor.week.hard, P.sleepFloor.week.hi, d.sleepFloor.week)
    return {
      deloadPct: numIn(r.deloadPct, P.deloadPct.lo, P.deloadPct.hi, d.deloadPct),
      stallSessions: Math.round(numIn(r.stallSessions, P.stallSessions.lo, P.stallSessions.hi, d.stallSessions)),
      adherence: numIn(r.adherence, P.adherence.lo, P.adherence.hi, d.adherence),
      newPerWeek: Math.round(numIn(r.newPerWeek, P.newPerWeek.lo, P.newPerWeek.hi, d.newPerWeek)),
      sleepFloor: {week, night: numIn(f.night, P.sleepFloor.night.hard, week, Math.min(d.sleepFloor.night, week))},
    }
  } catch {
    return d
  }
}

/** The policy in force for a state.engine value: the live definition's, else the defaults.
    At the defaults every reader behaves exactly as it did when these were constants. */
export function policyOf(engine) {
  const e = obj(engine)
  return e.status === 'live' && e.config ? normPolicy(obj(e.config).policy, obj(e.person).pace) : policyDefaults()
}

/* ---------- state.engine and state.mentor: the stored shape (docs/ENGINE_PLAN.md section 5) ---------- */

const SOURCES = ['planner', 'mentor', 'review', 'you']
const STATUSES = ['open', 'accepted', 'declined', 'reverted']
const ENGINE_STATUS = ['default', 'rehearsal', 'live']
const RUN_KINDS = ['rehearsal', 'change', 'review']
const DAY_KEY = /^\d{4}-\d\d-\d\d$/
const STEP_ID = /^[a-z][a-z0-9_-]{0,23}$/
export const ENGINE_BOUNDS = {
  changes: 60, ops: 120, runs: 10, chat: 30, tuning: 40, plays: 80,
  text: 4000, title: 120, why: 400, path: 60, value: 24000, config: 60000, sim: 80000,
}
// the older name; the same object
export const MENTOR_BOUNDS = ENGINE_BOUNDS

export function engineDefaults() {
  return {v: 1, person: null, status: 'default', config: null, draft: null, model: modelDefaults(), changes: [], runs: []}
}
// state.engine.plays = {[playId]: 'YYYY-MM-DD'}: the plays started from the playbook that change
// nothing in the definition (a habit to tick), with the day each began. Absent until one is started.
const PLAY_ID = /^[a-z][a-z0-9_-]{0,31}$/
function normPlays(raw) {
  const out = {}
  for (const [id, day] of Object.entries(obj(raw)).slice(0, ENGINE_BOUNDS.plays)) {
    if (PLAY_ID.test(id) && typeof day === 'string' && DAY_KEY.test(day)) out[id] = day
  }
  return out
}
export function modelDefaults() {
  return {n: 0, at: '', adherence: {}, bedDrift: 0, trainRate: null, needAdj: 0}
}
export function mentorDefaults() {
  return {chat: []}
}

const size = v => { try { return JSON.stringify(v).length } catch { return Infinity } }
const stamp = at => (typeof at === 'number' && Number.isFinite(at) ? at : typeof at === 'string' ? at.slice(0, 40) : 0)
const idOf = x => (typeof x === 'string' && x && x.length <= 60 ? x : typeof x === 'number' && Number.isFinite(x) ? String(x) : '')
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)

// [{path, to}] or [{path, from}]: a short string path and a JSON value of bounded size
function normOps(x, field) {
  return (Array.isArray(x) ? x : [])
    .filter(c => c && typeof c === 'object' && typeof c.path === 'string' && c.path.length <= ENGINE_BOUNDS.path && c[field] !== undefined && size(c[field]) <= ENGINE_BOUNDS.value)
    .slice(0, ENGINE_BOUNDS.ops)
    // a `before` entry may also carry the reason the value had (config.why), so a revert restores it
    .map(c => (field === 'from' && typeof c.why === 'string' ? {path: c.path, from: c.from, why: c.why.slice(0, ENGINE_BOUNDS.why)} : {path: c.path, [field]: c[field]}))
}
// a definition is kept when it is a version-1 object of sane size; config.js normConfig() checks
// its values on first use (this module cannot import the schema)
const configOk = c => isObj(c) && c.v === 1 && size(c) <= ENGINE_BOUNDS.config
const jsonOk = (v, max) => isObj(v) && size(v) <= max

function normModel(raw) {
  const d = modelDefaults(), r = obj(raw), adherence = {}
  for (const [id, p] of Object.entries(obj(r.adherence)).slice(0, 60)) {
    if (STEP_ID.test(id) && typeof p === 'number' && p >= 0 && p <= 1) adherence[id] = p
  }
  const out = {
    n: Math.round(numIn(r.n, 0, 4000, d.n)),
    at: typeof r.at === 'string' ? r.at.slice(0, 40) : d.at,
    adherence,
    bedDrift: numIn(r.bedDrift, -720, 720, d.bedDrift),
    trainRate: r.trainRate === null || r.trainRate === undefined ? null : numIn(r.trainRate, 0, 2, null),
    needAdj: numIn(r.needAdj, -1000, 1000, d.needAdj),
  }
  // what calibration learned about the day after a short night (engine/calibrate.js); absent until it has
  const short = normShort(r.short)
  if (short) out.short = short
  return out
}
// {energy?, mood?}: each {short, usual, n, of, clear}: the outcome after a short night and after a
// longer one (1 to 5), the nights behind each, and whether the gap is clear in the person's data
function normShort(raw) {
  const out = {}
  for (const k of ['energy', 'mood']) {
    const x = obj(raw)[k]
    if (!isObj(x) || [x.short, x.usual].some(v => typeof v !== 'number' || !(v >= 0 && v <= 5))) continue
    out[k] = {short: x.short, usual: x.usual, n: Math.round(numIn(x.n, 0, 4000, 0)), of: Math.round(numIn(x.of, 0, 4000, 0)), clear: x.clear === true}
  }
  return Object.keys(out).length ? out : null
}

function normDraft(raw) {
  if (!isObj(raw) || !configOk(raw.config)) return null
  const tuning = (Array.isArray(raw.tuning) ? raw.tuning : [])
    .filter(t => t && typeof t === 'object' && typeof t.path === 'string' && t.path.length <= ENGINE_BOUNDS.path && size(t) <= ENGINE_BOUNDS.value)
    .slice(0, ENGINE_BOUNDS.tuning)
    .map(t => ({path: t.path, from: t.from === undefined ? null : t.from, to: t.to === undefined ? null : t.to, why: cleanText(t.why, ENGINE_BOUNDS.why)}))
  const out = {
    config: raw.config,
    sim: jsonOk(raw.sim, ENGINE_BOUNDS.sim) ? raw.sim : null,
    tuning,
    readiness: typeof raw.readiness === 'number' && raw.readiness >= 0 && raw.readiness <= 100 ? Math.round(raw.readiness) : null,
  }
  if (raw.stale) out.stale = true
  return out
}

function normChange(p) {
  const out = {
    id: idOf(p.id), at: stamp(p.at),
    source: SOURCES.includes(p.source) ? p.source : p.source === 'weekly' ? 'review' : 'mentor',
    title: cleanText(p.title, ENGINE_BOUNDS.title), why: cleanText(p.why, ENGINE_BOUNDS.why),
    ops: normOps(Array.isArray(p.ops) ? p.ops : p.changes, 'to'),
    sim: isObj(p.sim) && size(p.sim) <= ENGINE_BOUNDS.value ? {before: p.sim.before === undefined ? null : p.sim.before, after: p.sim.after === undefined ? null : p.sim.after} : null,
    status: STATUSES.includes(p.status) ? p.status : 'open',
  }
  if (Array.isArray(p.before)) out.before = normOps(p.before, 'from')
  return out
}

function normRun(r) {
  return {
    id: idOf(r.id), at: stamp(r.at),
    kind: RUN_KINDS.includes(r.kind) ? r.kind : 'rehearsal',
    weeks: Math.round(numIn(r.weeks, 0, 520, 0)),
    readiness: typeof r.readiness === 'number' && r.readiness >= 0 && r.readiness <= 100 ? Math.round(r.readiness) : null,
    flags: Math.round(numIn(r.flags, 0, 999, 0)),
  }
}

/** Any stored value → the state.engine shape. The person goes through normProfile; the change
    history and the runs are bounded in count and length and lose entries that are not well formed;
    a definition (live or draft) is kept when it is a version-1 object of sane size; `plays` (the
    habits started from the playbook, id → day) is present only when it holds one. A status the
    rest does not support falls back: 'live' needs a complete person and a definition, 'rehearsal' a draft.
    Never throws. */
export function normEngine(raw) {
  const d = engineDefaults()
  try {
    const r = obj(raw)
    const person = isObj(r.person) ? normProfile(r.person) : null
    const draft = normDraft(r.draft)
    let status = ENGINE_STATUS.includes(r.status) ? r.status : 'default'
    if (status === 'live' && !(person && profileComplete(person) && configOk(r.config))) status = draft ? 'rehearsal' : 'default'
    if (status === 'rehearsal' && !draft) status = 'default'
    const changes = (Array.isArray(r.changes) ? r.changes : [])
      .filter(p => p && typeof p === 'object' && idOf(p.id) && (Array.isArray(p.ops) || Array.isArray(p.changes)))
      .slice(-ENGINE_BOUNDS.changes)
      .map(normChange)
      .filter(p => p.ops.length)
    const runs = (Array.isArray(r.runs) ? r.runs : [])
      .filter(x => x && typeof x === 'object' && idOf(x.id))
      .slice(-ENGINE_BOUNDS.runs)
      .map(normRun)
    const out = {v: 1, person, status, config: status === 'live' ? r.config : null, draft, model: normModel(r.model), changes, runs}
    const plays = normPlays(r.plays)
    if (Object.keys(plays).length) out.plays = plays
    return out
  } catch {
    return d
  }
}

/** state.mentor as stage 1 stored it ({profile, plan, proposals, chat, weekly}) → the raw engine
    value normEngine() takes, or null when there is nothing to carry over. The plan becomes the
    draft (status 'rehearsal'): it was never applied to the rest of the app, so the person starts
    it from the Mentor rather than finding it already running. */
export function engineFromMentor(old) {
  try {
    const m = obj(old)
    const has = isObj(m.profile) || isObj(m.plan) || (Array.isArray(m.proposals) && m.proposals.length > 0) || (typeof m.weekly === 'string' && DAY_KEY.test(m.weekly))
    if (!has) return null
    const plan = isObj(m.plan) && m.plan.v === 1 ? m.plan : null
    return {
      v: 1,
      person: isObj(m.profile) ? m.profile : null,
      status: plan ? 'rehearsal' : 'default',
      config: null,
      draft: plan ? {config: plan, sim: null, tuning: [], readiness: null} : null,
      changes: Array.isArray(m.proposals) ? m.proposals : [],
      runs: typeof m.weekly === 'string' && DAY_KEY.test(m.weekly) ? [{id: 'review-' + m.weekly, at: m.weekly, kind: 'review', weeks: 0, readiness: null, flags: 0}] : [],
    }
  } catch {
    return null
  }
}

const CITE_URL = /^https:\/\/[^\s<>"'`\\]{4,490}$/
/** Any stored value → the state.mentor shape: the conversation, last 30 turns, each
    {role, text, at, changes?: [ids], cites?: [{url, title}]}. Never throws.
    (The older fields of state.mentor move to state.engine: see engineFromMentor.) */
export function normMentor(raw) {
  try {
    const r = obj(raw)
    const chat = (Array.isArray(r.chat) ? r.chat : [])
      .filter(c => c && typeof c === 'object' && (c.role === 'you' || c.role === 'mentor') && typeof c.text === 'string')
      .slice(-ENGINE_BOUNDS.chat)
      .map(c => {
        const out = {role: c.role, text: c.text.slice(0, ENGINE_BOUNDS.text), at: stamp(c.at)}
        const ids = Array.isArray(c.changes) ? c.changes : c.proposals
        if (Array.isArray(ids)) out.changes = ids.map(idOf).filter(Boolean).slice(0, 10)
        // where a looked-up fact came from (mentor/chat.js): https pages only, a few, short
        if (c.role === 'mentor' && Array.isArray(c.cites)) {
          const cites = c.cites.filter(x => isObj(x) && typeof x.url === 'string' && CITE_URL.test(x.url)).slice(0, 5)
            .map(x => ({url: x.url, title: cleanText(x.title, 120) || x.url.slice(8, 60)}))
          if (cites.length) out.cites = cites
        }
        return out
      })
    return {chat}
  } catch {
    return mentorDefaults()
  }
}

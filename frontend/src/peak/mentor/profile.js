// The Mentor's profile: the intake answers, their vocabulary and their bounds.
//
//   state.mentor.profile = normProfile(answers)      (null until the intake is saved)
//
// Everything here is pure: no state, no DOM. The module imports util.js only, which is what lets
// store.js call normMentor() from normalize() without an import cycle. Keep it that way: nothing
// in this file may import store.js, core.js or any module that does.
//
// The profile is body data and personal answers. It is never part of a shared plan, and it goes to
// Claude only when the person uses the Mentor.
import { TIME, days, key, pad } from '../util.js'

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
    free text capped. Never throws: this runs on synced and imported data. */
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
    return {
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

/* ---------- state.mentor: the stored shape (contract 11.1) ---------- */

const SOURCES = ['planner', 'mentor', 'weekly', 'you']
const STATUSES = ['open', 'accepted', 'declined', 'reverted']
const DAY_KEY = /^\d{4}-\d\d-\d\d$/
export const MENTOR_BOUNDS = {proposals: 60, changes: 30, chat: 30, text: 4000, title: 120, why: 400, value: 6000, plan: 40000}

export function mentorDefaults() {
  return {profile: null, plan: null, proposals: [], chat: [], weekly: ''}
}

const size = v => { try { return JSON.stringify(v).length } catch { return Infinity } }
const stamp = at => (typeof at === 'number' && Number.isFinite(at) ? at : typeof at === 'string' ? at.slice(0, 40) : 0)
const idOf = x => (typeof x === 'string' && x && x.length <= 60 ? x : typeof x === 'number' && Number.isFinite(x) ? String(x) : '')

// [{path, to}] or [{path, from}]: a short string path and a JSON value of bounded size
function normChanges(x, field) {
  return (Array.isArray(x) ? x : [])
    .filter(c => c && typeof c === 'object' && typeof c.path === 'string' && c.path.length <= 40 && c[field] !== undefined && size(c[field]) <= MENTOR_BOUNDS.value)
    .slice(0, MENTOR_BOUNDS.changes)
    .map(c => ({path: c.path, [field]: c[field]}))
}

/** Any stored value → the state.mentor shape. The profile goes through normProfile; proposals and
    chat are bounded in count and length and lose entries that are not well formed; the plan is
    kept when it is a version-1 plan object of sane size (planner.js normPlan() checks its values:
    this module cannot import the planner). Never throws. */
export function normMentor(raw) {
  const d = mentorDefaults()
  try {
    const r = obj(raw)
    const plan = r.plan && typeof r.plan === 'object' && !Array.isArray(r.plan) && r.plan.v === 1 && size(r.plan) <= MENTOR_BOUNDS.plan ? r.plan : null
    const proposals = (Array.isArray(r.proposals) ? r.proposals : [])
      .filter(p => p && typeof p === 'object' && idOf(p.id) && Array.isArray(p.changes))
      .slice(-MENTOR_BOUNDS.proposals)
      .map(p => {
        const out = {
          id: idOf(p.id), at: stamp(p.at),
          source: SOURCES.includes(p.source) ? p.source : 'mentor',
          title: cleanText(p.title, MENTOR_BOUNDS.title), why: cleanText(p.why, MENTOR_BOUNDS.why),
          changes: normChanges(p.changes, 'to'),
          status: STATUSES.includes(p.status) ? p.status : 'open',
        }
        if (Array.isArray(p.before)) out.before = normChanges(p.before, 'from')
        return out
      })
      .filter(p => p.changes.length)
    const chat = (Array.isArray(r.chat) ? r.chat : [])
      .filter(c => c && typeof c === 'object' && (c.role === 'you' || c.role === 'mentor') && typeof c.text === 'string')
      .slice(-MENTOR_BOUNDS.chat)
      .map(c => {
        const out = {role: c.role, text: c.text.slice(0, MENTOR_BOUNDS.text), at: stamp(c.at)}
        if (Array.isArray(c.proposals)) out.proposals = c.proposals.map(idOf).filter(Boolean).slice(0, 10)
        return out
      })
    return {
      profile: r.profile && typeof r.profile === 'object' && !Array.isArray(r.profile) ? normProfile(r.profile) : null,
      plan, proposals, chat,
      weekly: typeof r.weekly === 'string' && DAY_KEY.test(r.weekly) ? r.weekly : '',
    }
  } catch {
    return d
  }
}

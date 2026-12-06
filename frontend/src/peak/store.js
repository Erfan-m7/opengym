// Peak state: one module-level object, mutated in place, persisted to localStorage by save().
// React reads it through usePeak(); every save()/touch()/replaceState() bumps a revision that re-renders.
//
// This module and util.js sit below every other engine module (they import nothing from them), so
// the names here are always initialised before any other module's top-level code runs. That is why
// the state-shape tables (FIELDS, SLOTS, character defaults) and the raw data readers live here.
// The two exceptions are engine/person.js (the person model and the bounds of state.engine and
// state.mentor), which imports util.js and areas/base.js only, and engine/areas/base.js (the area
// registry), which imports nothing. They must stay that way, or normalize() would run before
// their tables exist.
import { useSyncExternalStore } from 'react'
import { TIME, key, addDays, fromKey, avg, days, clock } from './util.js'
import { engineDefaults, normEngine, engineFromMentor, mentorDefaults, normMentor, policyOf } from './engine/person.js'
import { AREA_FIELDS, AREAS as REGISTRY, areasOnIn, shownFields } from './engine/areas/base.js'

export const LS = 'peak-system-v1'

/* ---------- check-in fields ---------- */
// The eighteen fields below are the table's own keys. Fields an area declares (its `fieldDefs`,
// engine/areas/base.js) are reached through the prototype: FIELDS[id] finds them as soon as the
// area has registered, whatever loaded first, while Object.keys(FIELDS) stays these eighteen.
// areaFieldIds() lists the declared ones.
export const FIELDS = Object.assign(Object.create(AREA_FIELDS), {
  mood:    {t: 'Mood', o: [[1, 'Low'], [2, 'Flat'], [3, 'OK'], [4, 'Good'], [5, 'Great']]},
  energy:  {t: 'Energy', o: [[1, 'Drained'], [2, 'Low'], [3, 'OK'], [4, 'Good'], [5, 'Sharp']]},
  phone:   {t: 'Phone down by {phone}', o: [[1, 'Yes'], [0, 'No']]},
  train:   {t: 'Training', o: [['rest', 'Rest'], ['lift', 'Lifted'], ['cardio', 'Cardio'], ['sport', 'Sport']]},
  steps:   {t: 'Steps', o: [[1, 'Under 5k'], [2, '5–7k'], [3, '7–10k'], [4, '10k+']]},
  protein: {t: 'Protein, about {p} g', o: [[0, 'Missed'], [1, 'Close'], [2, 'Hit']]},
  veg:     {t: 'Veg and fruit serves', o: [[0, '0–1'], [1, '2–3'], [2, '4–5'], [3, '6+']]},
  crea:    {t: 'Creatine', o: [[1, 'Taken'], [0, 'Not today']]},
  caf:     {t: 'Last caffeine', o: [[0, 'None'], [1, 'By {coffee}'], [2, 'After {coffee}']]},
  out:     {t: 'Daylight outdoors', o: [[0, 'None'], [1, 'Under 30 min'], [2, '30 min+']]},
  social:  {t: 'Time with people', o: [[0, 'None'], [1, 'Message or call'], [2, 'In person']]},
  stress:  {t: 'Stress', o: [[1, 'Low'], [2, 'Some'], [3, 'High']]},
  drinks:  {t: 'Standard drinks', step: 1, unit: 'drink'},
  water:   {t: 'Water, glasses', step: 1, unit: 'glass'},
  vice:    {t: 'Nicotine, cannabis or betting', multi: 1, o: [[0, 'None'], [1, 'Nicotine'], [4, 'Cannabis'], [2, 'Betting']]},
  blocks:  {t: 'Focus blocks', o: [[0, 'None'], [1, 'One'], [2, 'Two+']]},
  sun:     {t: 'Sunscreen', o: [[0, 'UV under 3'], [1, 'SPF on'], [2, 'Skipped']]},
  skin:    {t: 'Cleanse and moisturise', o: [[1, 'Done'], [0, 'Skipped']]}
})
/** The ids of the check-in fields areas have declared, in the order they registered. */
export function areaFieldIds() { return Object.keys(AREA_FIELDS) }

// Life-area ids in display order. core.js builds LIFE/AREA from the same list (a test keeps them in step).
export const AREA_IDS = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks']
// habit id (the first, habit-list version of the state) -> life area
export const HAB_AREA = {sleep: 'sleep', phone: 'sleep', lift: 'train', move: 'train', eat: 'fuel', food: 'fuel', creatine: 'fuel', caffeine: 'focus', limit: 'limits', protect: 'looks'}
// lift slots: [id, label, exercise options]
export const SLOTS = [
  ['squat', 'Squat', ['Back squat', 'Leg press', 'Goblet squat']],
  ['hinge', 'Hinge', ['Romanian deadlift', 'Deadlift', 'Hip thrust']],
  ['push', 'Push', ['Bench press', 'Dumbbell press', 'Push-up']],
  ['pull', 'Pull', ['Barbell row', 'Pull-up', 'Lat pulldown']],
  ['press', 'Press', ['Overhead press', 'Dumbbell shoulder press']]
]

/* ---------- character: defaults and repair of the stored shape ---------- */
export function charDefaults() {
  return {
    who: '', trainAt: '17:30', trainDays: [1, 3, 5],
    rules: [
      {t: 'Same wake time every day.', m: 'wake'},
      {t: 'Train three times a week.', m: 'train3'},
      {t: 'Protein target most days.', m: 'protein'},
      {t: 'Daylight every day.', m: 'out'},
      {t: 'Plans with people every week.', m: 'social'},
      {t: 'Judge the weekly average.', m: 'none'},
      {t: 'Low for two weeks: see a GP.', m: 'none'},
      {t: 'Evidence before supplements.', m: 'none'}],
    wont: [
      {t: 'No phone in bed.', m: 'phone'},
      {t: 'No caffeine after {coffee}.', m: 'caf'},
      {t: 'No more than 4 drinks.', m: 'drinks4'},
      {t: 'No vaping or betting.', m: 'vice'},
      {t: 'No skipping sunscreen.', m: 'sun'},
      {t: 'No driving tired or drunk.', m: 'none'},
      {t: 'No training through injury.', m: 'none'},
      {t: 'No crash diets.', m: 'none'}]
  }
}
// earlier, longer wordings of the default lines -> the current ones
export function charRename() {
  return {
    'Same wake time every day, weekends too.': 'Same wake time every day.',
    'Train three times a week, whatever the week looks like.': 'Train three times a week.',
    'Protein target most days.': 'Protein target most days.',
    'Outside in daylight every day.': 'Daylight every day.',
    'Make plans with people every week.': 'Plans with people every week.',
    'Judge the weekly average, not one weigh-in.': 'Judge the weekly average.',
    'Two weeks of low mood means a GP visit, not pushing through.': 'Low for two weeks: see a GP.',
    'Check the evidence before buying any supplement.': 'Evidence before supplements.',
    'No more than 4 drinks in a night.': 'No more than 4 drinks.',
    'No vaping, no betting apps.': 'No vaping or betting.',
    'No skipping sunscreen when UV is 3 or above.': 'No skipping sunscreen.',
    'No driving tired or after drinking.': 'No driving tired or drunk.',
    'No training through injury or illness to hit a number.': 'No training through injury.',
    'No fasting or crash diets while building muscle.': 'No crash diets.'
  }
}
// measure keys a character line can be tracked by (char.js holds what each one measures, in CM)
export function CMKEYS_() {
  return ['none', 'wake', 'bed', 'sleep7', 'phone', 'caf', 'drinks4', 'dry', 'vice', 'protein', 'veg', 'crea', 'out', 'social', 'steps', 'blocks', 'sun', 'skin', 'train3']
}
export function normChar(c) {
  const d = charDefaults()
  if (!c || typeof c !== 'object') return d
  const list = x => Array.isArray(x)
    ? x.filter(r => r && typeof r.t === 'string').map(r => ({
      t: (charRename()[r.t] || r.t).slice(0, 120),
      m: CMKEYS_().includes(r.m) ? r.m : 'none',
      own: r.own ? 1 : 0
    }))
    : null
  return {
    who: typeof c.who === 'string' ? c.who.slice(0, 160) : '',
    trainAt: TIME.test(c.trainAt || '') ? c.trainAt : d.trainAt,
    trainDays: Array.isArray(c.trainDays) ? c.trainDays.filter(n => n >= 0 && n <= 6) : d.trainDays,
    rules: list(c.rules) || d.rules,
    wont: list(c.wont) || d.wont
  }
}

/* ---------- state ---------- */
const EXP_IDS = ['cafnoon', 'phoneout', 'earlybed', 'morninglight', 'weekdaydry', 'inperson']
const PREFS = {theme: 'dark', accent: 'lime', body: 'male'}

export function fresh() {
  return {
    v: 3, updated: 0, setup: false, started: key(new Date()),
    profile: {kg: 70, cm: 180, bed: '23:00', wake: '07:00'}, char: charDefaults(),
    areas: ['sleep'], goals: {}, plans: {}, log: {}, once: [], w: {}, waist: {}, sleep: {}, lifts: {}, ex: {},
    done: {}, moved: {}, dismiss: {}, week: {}, goal: '', reviewed: '',
    prefs: {...PREFS}, gym: {},
    // the engine (docs/ENGINE_PLAN.md section 5): the person, the definition and its history; the
    // Mentor's conversation; and the targets and layout engine/project.js writes from the definition.
    // null targets = derive from body weight (nums()); null layout = the default (engine/layout.js).
    engine: engineDefaults(), mentor: mentorDefaults(), targets: null, layout: null
  }
}

/* ---------- the engine's projections: bounded here, read through their own modules ---------- */
// [field, lowest, highest]. Wide sanity limits only: the planner's real bounds are PLAN_BOUNDS in engine/plan.js.
const TARGET_FIELDS = [['kcal', 800, 6000], ['protein', 30, 450], ['fat', 15, 350], ['carbs', 0, 1000], ['water', 4, 20], ['steps', 1000, 30000], ['meals', 2, 5]]
// state.targets: the numbers engine/project.js writes from the definition. A field that is not a number in range
// is dropped (nums() then falls back for it); nothing usable gives null.
export function normTargets(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null
  const out = {}
  for (const [f, lo, hi] of TARGET_FIELDS) {
    if (typeof t[f] === 'number' && Number.isFinite(t[f]) && t[f] >= lo && t[f] <= hi) out[f] = Math.round(t[f])
  }
  return Object.keys(out).length ? out : null
}
// state.layout: four lists of short ids. Which ids exist is layout.js's business (normLayout drops
// unknown ones on every read); this module cannot import it, so only the shape is bounded here.
function normLayoutShape(l) {
  if (!l || typeof l !== 'object' || Array.isArray(l)) return null
  const list = x => [...new Set((Array.isArray(x) ? x : []).filter(id => typeof id === 'string' && /^[a-z][a-z0-9_-]{0,23}$/.test(id)))].slice(0, 40)
  return {today: list(l.today), system: list(l.system), nav: list(l.nav), hidden: list(l.hidden)}
}
// state.gym.program passes through when it has the version-1 shape (gym.js reads it); anything else is removed
function programOk(p) {
  return !!p && typeof p === 'object' && p.v === 1 && Array.isArray(p.sessions) && p.sessions.length > 0 && p.sessions.length <= 14
    && p.sessions.every(x => x && typeof x === 'object' && typeof x.id === 'string' && Array.isArray(x.main))
    && Array.isArray(p.order) && p.order.length > 0 && p.order.length <= 28 && p.order.every(id => p.sessions.some(x => x.id === id))
}

export function normalize(s) {
  const b = fresh()
  if (!s || typeof s !== 'object') return b
  const o = Object.assign(b, s), obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}
  o.profile = Object.assign(fresh().profile, obj(s.profile))
  for (const k of ['goals', 'plans', 'log', 'w', 'waist', 'sleep', 'lifts', 'ex', 'done', 'moved', 'dismiss', 'week']) o[k] = obj(s[k])
  o.prefs = Object.assign({...PREFS}, obj(s.prefs))
  o.gym = obj(s.gym)
  if (o.gym.program !== undefined && !programOk(o.gym.program)) {
    o.gym = {...o.gym}
    delete o.gym.program
  }
  // state.engine; a state saved by stage 1 kept the person, the plan and its proposals in state.mentor
  o.engine = normEngine(s.engine !== undefined ? s.engine : engineFromMentor(s.mentor))
  o.mentor = normMentor(s.mentor)
  o.targets = normTargets(s.targets)
  o.layout = normLayoutShape(s.layout)
  o.xf = Array.isArray(s.xf) ? s.xf.filter(x => FIELDS[x]) : []
  o.once = Array.isArray(s.once) ? s.once : []
  o.exps = Array.isArray(s.exps) ? s.exps.filter(x => x && EXP_IDS.includes(x.id) && typeof x.start === 'string') : []
  o.char = normChar(s.char)
  if (o.goals.mood === 'people') {
    o.goals.people = o.goals.people || 'people'
    delete o.goals.mood
    if (o.areas && o.areas.includes('mood') && !o.areas.includes('people') && o.areas.length < 3) o.areas = o.areas.concat('people')
  }
  if (!TIME.test(o.profile.wake || '')) o.profile.wake = '07:00'
  if (!Array.isArray(s.areas)) {          // from the habit-list version
    o.areas = [...new Set((Array.isArray(s.focus) ? s.focus : []).map(h => HAB_AREA[h]).filter(Boolean))]
    if (!o.areas.length) o.areas = ['sleep']
    const old = obj(s.plans)
    o.plans = {}
    for (const [h, a] of Object.entries(HAB_AREA)) if (old[h] && !o.plans[a]) o.plans[a] = old[h]
    for (const [k, ids] of Object.entries(obj(s.days))) if (Array.isArray(ids) && ids.includes('lift')) (o.log[k] = o.log[k] || {}).train = 'lift'
  }
  o.areas = o.areas.filter(a => AREA_IDS.includes(a))
  delete o.focus
  delete o.days
  if (s.updated && s.setup === undefined) o.setup = true
  return o
}

// No localStorage under node (tests, SSR) or when the browser blocks it: the state then lives in memory only.
function storage() {
  try { return typeof localStorage !== 'undefined' && localStorage ? localStorage : null } catch { return null }
}
function write() {
  try { const ls = storage(); if (ls) ls.setItem(LS, JSON.stringify(state)) } catch { /* quota or private mode: keep going in memory */ }
}

export let state = fresh()
try {
  const ls = storage(), raw = ls && ls.getItem(LS)
  if (raw) state = normalize(JSON.parse(raw))
} catch { /* unreadable or corrupt: start fresh */ }

// Transient UI state the engine reads. Never persisted.
export const ui = {day: key(new Date()), route: 'today', q: '', fv: '', fc: -1, acc: null, all: false, allf: false, to: null}

/* ---------- change notification ---------- */
let rev = 0
const subs = new Set(), saveHooks = new Set()
function bump() {
  rev++
  for (const fn of [...subs]) fn()
}
export function subscribe(fn) {
  subs.add(fn)
  return () => { subs.delete(fn) }
}
export function getRev() { return rev }
export function usePeak() {
  useSyncExternalStore(subscribe, getRev, getRev)
  return state
}
// re-render without saving, after a ui.* change
export function touch() { bump() }
// fn(state) runs after every save(); the session store uses it to schedule a server push
export function onSave(fn) {
  saveHooks.add(fn)
  return () => { saveHooks.delete(fn) }
}

export function save() {
  state.updated = Date.now()
  const cut = key(addDays(new Date(), -400))
  for (const m of ['log', 'w', 'sleep', 'lifts']) for (const k of Object.keys(state[m])) if (k < cut) delete state[m][k]
  for (const k of Object.keys(state.log)) if (!Object.keys(state.log[k]).length) delete state.log[k]
  write()
  bump()
  for (const fn of [...saveHooks]) fn(state)
}

// Swap in a whole state (sync pull, backup import, tests). `updated` is kept as given and the
// onSave hooks do not run, so a pulled state is not pushed straight back.
export function replaceState(raw, {persist = true} = {}) {
  state = normalize(raw)
  if (persist) write()
  bump()
  return state
}
export function exportState() { return JSON.parse(JSON.stringify(state)) }
// Back to a blank state, persisted locally. Like replaceState it leaves `updated` at 0 and skips the
// onSave hooks; call save() afterwards if the reset should also win the next sync.
export function resetState() {
  state = fresh()
  write()
  bump()
  return state
}

/* ---------- toast ---------- */
let toastFn = null
// the shell registers the real toast: fn(msg, opts)
export function setToast(fn) { toastFn = fn }
// opts.undo: () => void adds an Undo action
export function toast(msg, opts) { if (toastFn) toastFn(msg, opts) }

/* ---------- data helpers ---------- */
export function L(k) { return state.log[k] || {} }
export function setL(k, f, v) {
  const o = state.log[k] || (state.log[k] = {})
  if (v === undefined) delete o[f]
  else o[f] = v
}
export function prevL(k) { return L(key(addDays(fromKey(k), -1))) }
// logged values of field f over the n days ending at e, newest first
export function series(e, n, f) { return days(e, n).map(k => L(k)[f]).filter(v => v !== undefined) }
// goal progress from a 7-day count: null until 3 days are logged
export function cnt(e, f, pred, target, fmt) {
  const a = series(e, 7, f)
  if (a.length < 3) return null
  const c = a.filter(pred).length
  return {p: Math.min(1, c / (target || a.length)), now: fmt(c, a.length)}
}
export function wStats(e, span = 7) {
  const a = days(e, span).map(k => +state.w[k]).filter(Boolean)
  return {avg: avg(a), n: a.length}
}
// hours slept on the night logged under k (0 when either time is missing)
export function slept(k) {
  const s = state.sleep[k]
  if (!s || !TIME.test(s.b || '') || !TIME.test(s.w || '')) return 0
  const m = t => +t.slice(0, 2) * 60 + +t.slice(3)
  return ((m(s.w) - m(s.b) + 1440) % 1440) / 60
}
export function sleepStats(e, n = 7) {
  const hs = [], beds = []
  for (const k of days(e, n)) {
    const h = slept(k)
    if (h) hs.push(h)
    const s = state.sleep[k]
    // shifted by 12 h so bedtimes either side of midnight compare in order
    if (s && TIME.test(s.b || '')) beds.push((+s.b.slice(0, 2) * 60 + +s.b.slice(3) + 720) % 1440)
  }
  return {n: hs.length, avg: avg(hs), nb: beds.length, spread: beds.length > 1 ? Math.max(...beds) - Math.min(...beds) : null}
}
// c: training days (lifting only when kind === "lift"), n: days with any training answer
export function trainDays(e, kind, n = 7) {
  let c = 0, m = 0
  for (const k of days(e, n)) {
    const t = L(k).train, lifted = !!state.lifts[k]
    if (t !== undefined || lifted) m++
    if (kind === 'lift' ? t === 'lift' || lifted : lifted || (t && t !== 'rest')) c++
  }
  return {c, n: m}
}
export function liftHist(id) {
  return Object.keys(state.lifts).sort()
    .filter(k => state.lifts[k][id] && !state.lifts[k][id].nokg)
    .map(k => Object.assign({k}, state.lifts[k][id]))
}
// the numbers every view derives from the profile: targets and clock cut-offs
export function nums() {
  const p = state.profile, kg = wStats(key(new Date())).avg || +p.kg || 70, cm = +p.cm || 180, bed = TIME.test(p.bed) ? p.bed : '23:00'
  const n = {
    kg, cm, bed, bedTxt: clock(bed, 0).txt,
    protein: Math.round(kg * 1.6), proteinMax: Math.round(kg * 2.2), meal: Math.round(kg * 1.6 / 4),
    gainLo: Math.round(kg * 2.5), gainHi: Math.round(kg * 5),
    coffee: clock(bed, 540), pre: clock(bed, 780), phone: clock(bed, 30), train: clock(bed, 60)
  }
  // The engine's targets win over the body-weight rule. With none, the object above is returned as it always was.
  const t = normTargets(state.targets)
  if (!t) return n
  const E = state.engine, cfg = E && E.status === 'live' && E.config, pm = cfg && cfg.food && cfg.food.meals
  n.meals = t.meals || (Number.isInteger(pm) && pm >= 2 && pm <= 5 ? pm : 4)
  if (t.protein) n.protein = t.protein
  n.meal = Math.round(n.protein / n.meals)
  for (const f of ['kcal', 'fat', 'carbs', 'steps']) if (t[f] !== undefined) n[f] = t[f]
  if (t.water) n.waterGlasses = t.water
  return n
}
/** True while a definition is live: the engine owns the fields engine/project.js writes. */
export function engineLive() { return !!state.engine && state.engine.status === 'live' && !!state.engine.config }
/** The areas beyond the core eight that the live definition works on (registry entries, in
    display order); [] while the engine is not live. The core eight are state.areas, as ever. */
export function liveAreas() { return engineLive() ? areasOnIn(state.engine.config) : [] }
/** The plays started from the playbook that changed nothing in the definition: {[playId]: day}. */
export function startedPlays() {
  const p = state.engine && state.engine.plays
  return p && typeof p === 'object' && !Array.isArray(p) ? p : {}
}
/** Check-in fields asked for beyond the ones the core areas' LIFE entries list: with a live
    definition the registry's fields for every area that is on (which adds the fields of the ten
    newer areas), and at any time the field of each play started from the playbook. Known fields
    only, once each. */
export function extraFields() {
  const out = [], add = f => { if (typeof f === 'string' && FIELDS[f] && !out.includes(f)) out.push(f) }
  if (engineLive()) {
    const on = liveAreas(), today = key(new Date())
    // a field its area asks for weekly or monthly (`fieldEvery`) comes back once the last answer
    // is that old: it stays out while one of the days before today in that span holds an answer
    const due = (a, f) => {
      const every = a.fieldEvery && typeof a.fieldEvery === 'object' ? a.fieldEvery[f] : '', span = every === 'week' ? 6 : every === 'month' ? 29 : 0
      for (let i = 1; i <= span; i++) if ((state.log[key(addDays(fromKey(today), -i))] || {})[f] !== undefined) return false
      return true
    }
    // (a core area by the fields shown under it, so the phone rule is asked while Limits is on even with Sleep off)
    for (const a of REGISTRY) if (a.core ? state.areas.includes(a.id) : on.includes(a)) (a.core ? shownFields(a.id) : a.fields).filter(f => due(a, f)).forEach(add)
  }
  const started = startedPlays()
  for (const a of REGISTRY) for (const p of a.plays) if (p && started[p.id] && p.field) add(p.field)
  return out
}
/** The engine's policy values (deload size, stall length, …): the live definition's, else the defaults. */
export function policy() { return policyOf(state.engine) }
export function fill(s, n) {
  return s.replace(/\{train\}/g, state.char ? clock(state.char.trainAt, 0).txt : '')
    .replace('{p}', n.protein)
    .replace(/\{coffee\}/g, n.coffee.txt)
    .replace(/\{phone\}/g, n.phone.txt)
}
export function weightTrend(e) {
  const a = wStats(e), b = wStats(key(addDays(fromKey(e), -7)))
  if (a.n < 4 || b.n < 4) return null
  const d = a.avg - b.avg
  return d < a.avg * .00125 ? 'flat' : 'ok'
}
export function weekNo() {
  return Math.max(1, Math.floor((fromKey(key(new Date())) - fromKey(state.started)) / 6048e5) + 1)
}
export function creaRecent() {
  const k = Object.keys(state.log).filter(x => state.log[x].crea === 1).sort()[0]
  return !!k && (fromKey(key(new Date())) - fromKey(k)) / 864e5 < 28
}
// Mean of val(k) over the last 28 days, split by split(k) true/false. null until both sides have `min` days.
export function compare(e, split, val, min = 6) {
  const A = [], B = []
  for (const k of days(e, 28)) {
    const s = split(k), v = val(k)
    if (s == null || v == null) continue
    ;(s ? A : B).push(v)
  }
  return A.length >= min && B.length >= min ? {a: avg(A), b: avg(B), n: A.length + B.length} : null
}

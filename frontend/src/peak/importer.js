/* Training history from another app → Peak's state.

   lib/import-csv.js reads the file into `parsed` (workouts in Peak's shape, or body weights in kg)
   and touches nothing. This module says what importing it would do (previewImport) and does it
   (applyImport):

     state.gym.workouts   every new session, oldest first. A session that is already there
                          (same day, same source, same exercises) is skipped, so importing the
                          same file twice changes nothing.
     state.lifts[day]     through workoutToLifts(…, {overwrite: false}): one row per Peak slot the
                          session trained (squat, hinge, push, pull, press). A row that exists stays.
     state.log[day].train 'lift' (or 'cardio' for a session with no rep sets), only where unset.
     state.w[day]         body weight in kg, one value per day, only where the day has none.

   save() keeps 400 days of log, w, sleep and lifts. Sessions older than that still go into
   state.gym.workouts (the Gym history), but they cannot feed the lift log, and older weigh-ins
   have nowhere to go: both are counted as `older` so the confirm screen can say so.

   No DOM and no exercise dataset here. */
import { state, save, L, setL, key, addDays } from './core.js'
import { workoutToLifts, liftRows } from './workout.js'

/** How many days of log, w, sleep and lifts save() keeps. */
export const KEEP_DAYS = 400
/** The first day Peak's own logs keep (today minus KEEP_DAYS). */
export function keepFrom(now = new Date()) { return key(addDays(now, -KEEP_DAYS)) }

const DAY = /^\d{4}-\d\d-\d\d$/
const lower = s => String(s || '').trim().toLowerCase()

/** What makes two imported sessions the same one: the day, the source and the set of exercises. */
export function sessionSig(w) {
  const ex = ((w && w.entries) || []).map(e => (e.id ? String(e.id) : 'n:' + lower(e.name))).sort().join(',')
  return `${w.d}|${w.imported || ''}|${ex}`
}

// warm-up sets are history, not the working sets the lift log is about
function working(w) {
  return Object.assign({}, w, {
    entries: w.entries
      .map(e => Object.assign({}, e, {sets: e.sets.filter(s => !s.warm)}))
      .filter(e => e.sets.length),
  })
}
const hasReps = w => w.entries.some(e => e.sets.some(s => +s.r > 0))
const setCount = ws => ws.reduce((n, w) => n + w.entries.reduce((m, e) => m + e.sets.length, 0), 0)

// the parsed sessions that are not in state.gym.workouts yet (and not twice in the file)
function freshSessions(parsed) {
  const have = new Set(((state.gym && state.gym.workouts) || []).filter(w => w && w.imported).map(sessionSig))
  const fresh = []
  for (const w of parsed.workouts || []) {
    if (!w || !DAY.test(w.d || '') || !Array.isArray(w.entries) || !w.entries.length) continue
    const sig = sessionSig(w)
    if (have.has(sig)) continue
    have.add(sig)
    fresh.push(w)
  }
  return fresh
}

function previewWorkouts(parsed) {
  const all = parsed.workouts || [], fresh = freshSessions(parsed), cut = keepFrom()
  let liftDays = 0, liftRowsN = 0, trainDays = 0, older = 0
  const days = new Set(), tdays = new Set()
  for (const w of fresh) {
    if (w.d < cut) { older++; continue }
    const open = liftRows(working(w)).filter(r => !(state.lifts[w.d] && state.lifts[w.d][r.slot]))
    liftRowsN += open.length
    if (open.length) days.add(w.d)
    if (L(w.d).train === undefined) tdays.add(w.d)
  }
  liftDays = days.size
  trainDays = tdays.size
  return {
    kind: 'workouts', source: parsed.source || null,
    from: parsed.from || null, to: parsed.to || null,
    sessions: all.length, sets: setCount(all),
    newSessions: fresh.length, newSets: setCount(fresh), duplicates: all.length - fresh.length,
    matched: parsed.matched || 0,
    unmatched: (parsed.unmatchedNames || []).slice(),
    liftDays, liftRows: liftRowsN, trainDays,
    weighIns: 0, newWeighIns: 0,
    older, keepFrom: cut, keepDays: KEEP_DAYS,
    nothing: !fresh.length,
  }
}

// the parsed weigh-ins a day of state.w can take
function freshWeights(parsed) {
  const cut = keepFrom(), fresh = [], seen = new Set()
  let older = 0, dup = 0
  for (const x of parsed.weights || []) {
    if (!x || !DAY.test(x.d || '') || !(+x.kg > 0) || seen.has(x.d)) continue
    seen.add(x.d)
    if (x.d < cut) older++
    else if (state.w[x.d]) dup++
    else fresh.push({d: x.d, kg: Math.round(+x.kg * 10) / 10})
  }
  return {fresh, older, dup}
}

function previewWeights(parsed) {
  const {fresh, older, dup} = freshWeights(parsed)
  return {
    kind: 'bodyweight', source: parsed.source || null,
    from: parsed.from || null, to: parsed.to || null,
    sessions: 0, sets: 0, newSessions: 0, newSets: 0,
    matched: 0, unmatched: [], liftDays: 0, liftRows: 0, trainDays: 0,
    weighIns: (parsed.weights || []).length, newWeighIns: fresh.length, duplicates: dup,
    older, keepFrom: keepFrom(), keepDays: KEEP_DAYS,
    nothing: !fresh.length,
  }
}

/**
 * What importing `parsed` would do, without doing it. Counts for the confirm screen:
 *   sessions, sets            in the file
 *   newSessions, newSets      not here yet;  duplicates: already here, will be skipped
 *   matched, unmatched[]      library exercises found / names kept as written
 *   liftDays, liftRows        days (and rows) that will be added to Peak's lift log
 *   trainDays                 days whose Training answer will be filled in
 *   weighIns, newWeighIns     body weights in the file / days that will get one
 *   older, keepFrom, keepDays sessions (or weigh-ins) before the first day Peak's own logs keep
 *   nothing                   true when there is nothing new to import
 */
export function previewImport(parsed) {
  if (!parsed || parsed.error) return null
  return parsed.kind === 'bodyweight' ? previewWeights(parsed) : previewWorkouts(parsed)
}

/**
 * Merge `parsed` into the state and save once. Returns the same counts as previewImport(), measured:
 * newSessions is what was added, liftDays / liftRows / trainDays / newWeighIns what was written.
 */
export function applyImport(parsed) {
  const out = previewImport(parsed)
  if (!out) return null

  if (parsed.kind === 'bodyweight') {
    const {fresh} = freshWeights(parsed)
    for (const x of fresh) state.w[x.d] = x.kg
    out.newWeighIns = fresh.length
    if (fresh.length) save()
    return out
  }

  const fresh = freshSessions(parsed)
  if (!fresh.length) return out
  const g = state.gym && typeof state.gym === 'object' ? state.gym : (state.gym = {})
  g.workouts = (Array.isArray(g.workouts) ? g.workouts : []).concat(fresh)
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.start || 0) - (b.start || 0)))

  const cut = keepFrom(), days = new Set(), tdays = new Set()
  let rows = 0
  // oldest first, so the slot's remembered exercise ends on the newest session
  for (const w of fresh.slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))) {
    if (w.d < cut) continue          // save() would prune it straight away
    const unset = L(w.d).train === undefined
    // a session of time and distance only is cardio; workoutToLifts would call it lifting
    if (unset && !hasReps(w)) setL(w.d, 'train', 'cardio')
    const written = workoutToLifts(working(w), {overwrite: false})
    rows += written.length
    if (written.length) days.add(w.d)
    if (L(w.d).train === undefined) setL(w.d, 'train', 'lift')
    if (unset) tdays.add(w.d)
  }
  out.newSessions = fresh.length
  out.liftDays = days.size
  out.liftRows = rows
  out.trainDays = tdays.size
  save()
  return out
}

/** One line for the toast after applyImport(). */
export function importSummary(r) {
  if (!r) return 'Nothing was imported'
  const n = (c, w) => c + ' ' + w + (c === 1 ? '' : 's')
  if (r.kind === 'bodyweight') return r.newWeighIns ? `${n(r.newWeighIns, 'weigh-in')} imported` : 'No new weigh-ins in that file'
  if (!r.newSessions) return 'Nothing new in that file'
  return `${n(r.newSessions, 'session')} imported` + (r.liftDays ? `, ${n(r.liftDays, 'day')} added to your lift log` : '')
}

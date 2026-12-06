/* The guided workout: Peak's program walked through set by set, and the one-way bridge from a
   finished (or imported) workout to the lift log the rest of the engine reads.

   Shapes (state.gym; see docs/ARCHITECTURE.md)
     set       {w, r, done}                     weight in kg (added kg for bodyweight lifts), reps
               {sec, done}                      a timed hold, seconds
     entry     {id, kind, sets, target,         id: library exercise id, or null
                slot?, ex?,                     Peak slot + lift name: this entry feeds state.lifts
                lift?,                          a program lift without a slot (its id in the session):
                                                its history is this entry, found again by library id
                label?, timed?, note?}          kind: 'main' | 'acc' | 'pick' | 'extra'
     active    {id, d, k, start, name, session, mode, cur, entries}     session: a program session id
     finished  {id, d, start, end, name, session, entries}   only entries with a done set are kept

   No React and no DOM here, and no exercise dataset: the importer loads this module in the first chunk. */
import {
  state, ui, save, L, setL,
  SLOTS, key, addDays, fromKey, liftTxt,
} from './core.js'
import {
  DEFAULT_PROGRAM, program, sessionOf, sessionFor, sessionTargets, exTarget, tgtTxt, tgtListModel,
  liftLast, workSet, rxTxt, accRx, unlogPlanned,
} from './gym.js'
import { capacity, MODES } from './cap.js'
import { runKey } from './run.js'
import { exIdOf, nameOfEx, slotOfName } from './gymmap.js'

export const REST_DEFAULT = 90
const REST_MIN = 15, REST_MAX = 600

// lifts logged as reps, with kg meaning weight added on top of body weight
// (and any program lift that starts without weight: bw 0)
const BODYWEIGHT = /Pull-up|Push-up/
// First-session estimate (× body weight) for a slot option the program does not prescribe.
// Dumbbell lifts are per hand: half the barbell estimate. Lat pulldown is the engine's own
// "about 40% of body weight". Anything not listed starts from its slot's program lift.
const SWAP_BW = {
  'Push-up': 0, 'Pull-up': 0, 'Lat pulldown': .4,
  'Dumbbell press': .2, 'Dumbbell shoulder press': .125, 'Goblet squat': .25,
}
const ACC_NOTE = {Plank: 'The demo shows a plate on the back. Hold the same position without it.'}
// exercises that are held for time, not counted in reps (for ones added from the library by name)
const HOLD = /\b(plank|hold|hang|l-sit|wall sit)\b/i

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const int = v => Math.max(0, Math.round(+v || 0))
const kgOf = v => Math.max(0, Math.round((+v || 0) * 100) / 100)
// A set counts unless it is explicitly not done: imported sets may leave `done` out.
const isDone = s => !!s && s.done !== false
const doneSets = e => (e.sets || []).filter(isDone)
const slotIds = () => SLOTS.map(s => s[0])

/* ---------- state access ---------- */

function G() {
  const g = state.gym && typeof state.gym === 'object' ? state.gym : (state.gym = {})
  if (!Array.isArray(g.workouts)) g.workouts = []
  return g
}
const workouts = () => (state.gym && Array.isArray(state.gym.workouts) ? state.gym.workouts : [])

/** The workout in progress, or null. */
export function activeWorkout() { return (state.gym && state.gym.active) || null }

/** Seconds of rest the timer starts with after a set. */
export function restSec() {
  const v = +(state.gym || {}).restSec
  return v >= REST_MIN && v <= REST_MAX ? v : REST_DEFAULT
}
export function setRestSec(sec) {
  G().restSec = Math.min(REST_MAX, Math.max(REST_MIN, Math.round(+sec || 0)))
  save()
  return state.gym.restSec
}

/** True for an exercise name that is held for time ("front plank", "dead hang"). */
export function isHold(name) { return HOLD.test(String(name || '')) }

/* ---------- prescriptions ---------- */

/** "2 × 12–15" | "3 × 30–45 s" | "2 × 8–12 each leg" → {sets, lo, hi, timed, each}, or null. */
export function parseRx(sr) {
  const m = /^\s*(\d+)\s*[×x]\s*(\d+)(?:\s*[–-]\s*(\d+))?\s*(.*)$/i.exec(String(sr || ''))
  if (!m) return null
  const tail = m[4].trim(), timed = /^(s|sec|secs|seconds)\b/i.test(tail)
  const lo = +m[2], hi = Math.max(lo, +(m[3] || m[2]))
  return {sets: Math.max(1, +m[1]), lo, hi, timed, each: timed ? tail.replace(/^\S+\s*/, '') : tail}
}

// every main lift of the program that is logged under `slot`
const slotLifts = slot => program().sessions.flatMap(S => S.main).filter(m => m.slot === slot)

/** The program parameters ({id, slot, ex, exId, sets, lo, hi, inc, bw}) for lift `ex` in `slot`: the
    program's own row when it prescribes that lift, else the session's lift for the slot (or the
    program's, or the default program's) with the name swapped in. */
export function liftSpec(slot, ex, session) {
  const all = slotLifts(slot)
  const exact = all.find(m => m.ex === ex)
  if (exact) return exact
  const S = sessionOf(session)
  const base = (S && S.main.find(m => m.slot === slot)) || all[0]
    || DEFAULT_PROGRAM.sessions.flatMap(x => x.main).find(m => m.slot === slot)
  if (!base) return null
  const bw = Object.hasOwn(SWAP_BW, ex) ? SWAP_BW[ex] : base.bw || (all.find(m => m.bw) || {bw: .3}).bw
  const spec = Object.assign({}, base, {ex, exId: exIdOf(ex), bw, inc: base.inc || (slot === 'squat' || slot === 'hinge' ? 5 : 2.5)})
  delete spec.min   // the lightest start belongs to the base lift (a dumbbell's is not a barbell's)
  return spec
}

/* Why the target is what it is, in the program's own words.
   kind: start (no history) | deload (10% lighter) | up (more weight) | rep (one more rep) | same */
function whyOf(t, m, last) {
  if (t.adj) return {kind: 'deload', text: t.adj}
  if (t.start) return {kind: 'start', text: t.note || ''}
  if (t.up) return {kind: 'up', text: t.note || `Every set at the top of the range last time, so ${m.inc} kg more and back to ${m.lo} reps.`}
  if (last && +last.reps + 1 === t.reps) return {kind: 'rep', text: 'Same weight, one more rep.'}
  return {kind: 'same', text: `Same weight. First get to ${m.lo} reps on every set.`}
}

// an engine target (exTarget / sessionTargets row) → the target an entry carries
// (`base` is the target before a Push day's extra rep: the reason is about the progression, not the day)
function mainTarget(t, m, k, cap, base) {
  const last = liftLast(m, k)
  return {
    sets: t.sets, reps: t.reps, kg: t.kg || 0, lo: t.lo, hi: t.hi,
    start: !!t.start, up: !!t.up, adj: t.adj || '', note: t.note || '',
    txt: tgtTxt(t), range: `${t.lo}–${t.hi} reps`, bw: BODYWEIGHT.test(m.ex) || m.bw === 0,
    why: whyOf(base || t, m, last), cap: cap || '',
    last: last ? {k: last.k, kg: +last.kg || 0, reps: +last.reps, sets: +last.sets || 0, txt: liftTxt(last)} : null,
  }
}

const repSets = (n, w, r) => Array.from({length: n}, () => ({w: kgOf(w), r: int(r), done: false}))
const holdSets = (n, sec) => Array.from({length: n}, () => ({sec: int(sec), done: false}))

function mainEntry(t, m, k, cap, base) {
  return Object.assign(
    {id: m.exId || exIdOf(m.ex), kind: 'main'},
    m.slot ? {slot: m.slot} : {lift: m.id},
    {ex: m.ex, target: mainTarget(t, m, k, cap, base), sets: repSets(t.sets, t.kg || 0, t.reps)},
  )
}

/* What was done the last time exercise `id` shows up in a finished workout:
   {w: working weight, r: lowest reps at it, sec: longest hold}, or null. */
export function lastDone(id) {
  if (!id) return null
  const ws = workouts()
  for (let i = ws.length - 1; i >= 0; i--) {
    for (const e of ws[i].entries || []) {
      if (e.id !== id) continue
      const s = workSet(e.sets)
      if (s) return {d: ws[i].d, w: s.kg, r: s.reps, sec: s.sec}
    }
  }
  return null
}

// an exercise outside the program's main lifts: an accessory, a pick or one added mid-session
function plainEntry(id, kind, rx, k, taken, more) {
  const ex = nameOfEx(id), slot = ex ? slotOfName(ex) : null
  const last = lastDone(id), clamp = v => Math.min(rx.hi, Math.max(rx.lo, v))
  const e = Object.assign({id, kind}, more)
  if (rx.timed) {
    e.timed = true
    e.target = {sets: rx.sets, lo: rx.lo, hi: rx.hi, sec: rx.lo, txt: rxTxt(rx)}
    e.sets = holdSets(rx.sets, last && last.sec ? clamp(last.sec) : rx.lo)
    return e
  }
  let w = last ? last.w : 0
  // a Peak lift done outside its session still lands in the lift log, under its slot
  if (slot && !(taken && taken[slot])) {
    e.slot = slot
    e.ex = ex
    if (taken) taken[slot] = 1
    const row = liftLast({slot, ex}, k)
    if (!last && row) w = +row.kg || 0
  }
  e.target = {sets: rx.sets, lo: rx.lo, hi: rx.hi, reps: rx.lo, txt: rxTxt(rx), bw: !!ex && BODYWEIGHT.test(ex)}
  e.sets = repSets(rx.sets, w, last && last.r ? clamp(last.r) : rx.lo)
  return e
}

// state.gym.picks rows are {id, sets, reps, sec?, rx} (gymrec.js pickOf): reps is "8–12", "30–45 s",
// "30 s each side" or a plain number
function pickRx(p) {
  const sets = int(p.sets) || 3
  if (typeof p.reps === 'number') {
    const lo = int(p.reps) || 10
    return {sets, lo, hi: Math.max(lo, int(p.hi)), timed: false, each: ''}
  }
  return parseRx(`${sets} × ${p.reps || 10}`) || parseRx(`${sets} × 10`)
}

/* ---------- the session ---------- */

function capNote(k) {
  const c = capacity(k)
  if (c.mode !== 'recover' && c.mode !== 'push') return null
  const because = c.why.slice(0, 2).join(', ')
  return c.mode === 'recover'
    ? {mode: c.mode, c: MODES.recover.c, title: MODES.recover.t,
      text: 'Easy session: same weights, one set fewer on each lift, nothing to failure.',
      why: `${because ? `Because of ${because}. ` : ''}Training still helps; grinding does not.`}
    : {mode: c.mode, c: MODES.push.c, title: MODES.push.t,
      text: 'The first lift aims one rep higher today.',
      why: `Because of ${because || 'a good night and good energy'}. Use it on the lift that matters most.`}
}

/** Day k's session as workout entries: the main lifts with their targets, the accessories, the user's picks. */
export function buildSession(k = runKey()) {
  const session = sessionFor(k), S = sessionOf(session), mode = capacity(k).mode
  const targets = sessionTargets(k), taken = {}, seen = new Set()
  const entries = S.main.map((m, i) => {
    const t = targets[i], base = exTarget(m, k, mode)
    const cap = t.reps > base.reps ? 'Push day: one rep higher on this lift.'
      : mode === 'recover' && t.sets < m.sets ? 'Recover day: one set fewer.' : ''
    if (m.slot) taken[m.slot] = 1
    return mainEntry(t, m, k, cap, base)
  })
  entries.forEach(e => { if (e.id) seen.add(e.id) })
  for (const a of S.acc) {
    const rx = accRx(a), ids = a.exIds, name = a.name
    const more = Object.assign({acc: name}, ids.length === 1 ? {label: name} : null, ACC_NOTE[name] ? {note: ACC_NOTE[name]} : null)
    if (!ids.length) entries.push(plainEntry(null, 'acc', rx, k, taken, Object.assign(more, {label: name, name})))
    for (const id of ids) {
      if (seen.has(id)) continue
      seen.add(id)
      entries.push(plainEntry(id, 'acc', rx, k, taken, more))
    }
  }
  const picks = ((state.gym || {}).picks || {})[session]
  for (const p of Array.isArray(picks) ? picks : []) {
    if (!p || !p.id || seen.has(p.id)) continue
    seen.add(p.id)
    entries.push(plainEntry(p.id, 'pick', pickRx(p), k, taken))
  }
  return {k, session, name: S.t, sub: S.sub, mode, entries}
}

/* The time model, in minutes and unrounded: 8 for the warm-up, 2 per exercise to change over, and for
   every set its work (45 s, or the seconds of a hold) plus the rest after it. An entry may carry its
   own `rest` in seconds (the program generator's heavy lifts do); otherwise `rest` applies. */
export function rawMinutes(entries, rest = restSec()) {
  let min = 8
  for (const e of entries || []) {
    min += 2
    for (const s of e.sets || []) min += ((e.timed ? +s.sec || 30 : 45) + (+e.rest || rest)) / 60
  }
  return min
}

/** Rough length of a session in minutes, to the nearest 5: warm-up, sets with rest, changeovers. */
export function estMinutes(entries, rest = restSec()) {
  return Math.max(5, Math.round(rawMinutes(entries, rest) / 5) * 5)
}

/** Sets and exercises ticked off in a workout (the active one by default). */
export function workoutProgress(w = activeWorkout()) {
  const entries = (w && w.entries) || []
  const sets = entries.reduce((n, e) => n + (e.sets || []).length, 0)
  const done = entries.reduce((n, e) => n + (e.sets || []).filter(s => s.done).length, 0)
  const entriesDone = entries.filter(e => (e.sets || []).length && e.sets.every(s => s.done)).length
  return {sets, done, left: sets - done, entries: entries.length, entriesDone, all: entries.length > 0 && entriesDone === entries.length}
}

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/* What the Workout page shows before a workout starts: today's session (or, once today is logged,
   the next one), whether today is a rest day, and how the day's capacity changes the targets. */
export function workoutStartModel(now) {
  const k = runKey(now), dow = fromKey(k).getDay()
  const logged = !!state.lifts[k]
  const td = (state.char && state.char.trainDays) || []
  const rest = !logged && !(td.includes(dow) || !!(state.moved || {})[k])
  const pk = logged ? key(addDays(fromKey(k), 1)) : k
  const s = buildSession(pk)
  let nextDay = ''
  for (let i = 1; i <= 7 && !nextDay; i++) if (td.includes((dow + i) % 7)) nextDay = DN[(dow + i) % 7]
  const minutes = estMinutes(s.entries)
  return {
    k, logged, rest,
    restLine: nextDay ? `Rest day. Next: ${nextDay}` : 'Pick your training days',
    today: logged ? SLOTS.filter(([id]) => state.lifts[k][id]).map(([id, label]) => {
      const r = state.lifts[k][id]
      return {slot: id, ex: r.ex || label, txt: liftTxt(r)}
    }) : [],
    todaySession: sessionFor(k), todayName: sessionOf(sessionFor(k)).t,
    session: s.session, name: s.name, sub: s.sub, entries: s.entries,
    minutes, about: `about ${minutes} minutes`,
    sets: s.entries.reduce((n, e) => n + e.sets.length, 0),
    cap: logged ? null : capNote(k),
    warm: tgtListModel(pk).warm,
    restSec: restSec(),
  }
}

/* ---------- lifecycle ---------- */

/** Start day k's session. A workout already in progress is returned as it is. */
export function beginWorkout(k = runKey()) {
  const g = G()
  if (g.active) return g.active
  const s = buildSession(k)
  g.active = {id: uid(), d: k, k, start: Date.now(), name: s.name, session: s.session, mode: s.mode, cur: 0, entries: s.entries}
  save()
  return g.active
}

const entryAt = ei => { const A = activeWorkout(); return (A && A.entries[ei]) || null }
const setAt = (ei, si) => { const e = entryAt(ei); return (e && e.sets[si]) || null }

/** Change a set's weight, reps or seconds: patch = {w?, r?, sec?}. */
export function updateSet(ei, si, patch = {}) {
  const s = setAt(ei, si)
  if (!s) return null
  if (patch.w !== undefined) s.w = kgOf(patch.w)
  if (patch.r !== undefined) s.r = int(patch.r)
  if (patch.sec !== undefined) s.sec = int(patch.sec)
  save()
  return s
}

// what ticking a set means for the flow: rest, move on, or finish
function after(ei, s) {
  const e = entryAt(ei)
  return {done: !!s.done, entryDone: e.sets.every(x => x.done), allDone: workoutProgress().all}
}

/** Tick or untick a set. → {done, entryDone, allDone}, or null when there is no such set. */
export function toggleSet(ei, si, on) {
  const s = setAt(ei, si)
  if (!s) return null
  s.done = on === undefined ? !s.done : !!on
  save()
  return after(ei, s)
}

/** A timed set that was held for `sec` seconds: logs the time and ticks the set. */
export function logHold(ei, si, sec) {
  const s = setAt(ei, si)
  if (!s) return null
  s.sec = Math.max(1, int(sec))
  s.done = true
  save()
  return after(ei, s)
}

/** One more set, copied from the last one. */
export function addSet(ei) {
  const e = entryAt(ei)
  if (!e) return null
  const l = e.sets[e.sets.length - 1], t = e.target || {}
  e.sets.push(e.timed
    ? {sec: l ? l.sec : t.sec || 30, done: false}
    : {w: l ? l.w : t.kg || 0, r: l ? l.r : t.reps || 0, done: false})
  save()
  return e
}

/** Drop set `si` (the last one when left out). An entry keeps at least one set. */
export function removeSet(ei, si) {
  const e = entryAt(ei)
  if (!e || e.sets.length <= 1) return null
  e.sets.splice(si === undefined ? e.sets.length - 1 : si, 1)
  save()
  return e
}

/** Show exercise `i`. */
export function setCur(i) {
  const A = activeWorkout()
  if (!A) return null
  A.cur = Math.min(Math.max(0, int(i)), Math.max(0, A.entries.length - 1))
  save()
  return A.cur
}

// slots that already have an entry feeding the lift log
function takenSlots(A, skip) {
  const t = {}
  A.entries.forEach((e, i) => { if (i !== skip && e.slot) t[e.slot] = 1 })
  return t
}

/** Add a library exercise to the workout and show it. opts = {sets, reps, sec, timed}. */
export function addExercise(id, opts = {}) {
  const A = activeWorkout()
  if (!A || !id) return null
  const at = A.entries.findIndex(e => e.id === id)
  if (at >= 0) {   // already in the session: go there instead of adding it twice
    A.cur = at
    save()
    return A.entries[at]
  }
  const timed = !!opts.timed
  const n = timed ? int(opts.sec) || 30 : int(opts.reps) || 10
  const rx = {sets: int(opts.sets) || 3, lo: n, hi: n, timed, each: ''}
  const e = plainEntry(id, 'extra', rx, A.k || A.d, takenSlots(A))
  A.entries.push(e)
  A.cur = A.entries.length - 1
  save()
  return e
}

export function removeEntry(ei) {
  const A = activeWorkout()
  if (!A || !A.entries[ei]) return null
  A.entries.splice(ei, 1)
  if (A.cur > ei || A.cur >= A.entries.length) A.cur = Math.max(0, A.cur - 1)
  save()
  return A
}

// the names a slot's entry can hold: Peak's options for the slot, and before them any lift the
// program itself logs under that slot (a dumbbell or bodyweight program has its own)
function swapNames(slot) {
  const std = (SLOTS.find(s => s[0] === slot) || [0, 0, []])[2]
  const own = slotLifts(slot).map(m => m.ex).filter(n => !std.includes(n))
  return [...new Set([...own, ...std])]
}

/** The lifts entry `ei` can be swapped for: the options of its slot, with the target each would get. */
export function swapOptions(ei) {
  const A = activeWorkout(), e = entryAt(ei)
  if (!e || !e.slot) return []
  return swapNames(e.slot).map(name => {
    const m = liftSpec(e.slot, name, A.session), t = exTarget(m, A.k || A.d, A.mode)
    return {name, id: m.exId || exIdOf(name), on: name === e.ex, txt: tgtTxt(t), start: !!t.start}
  })
}

/** Swap a slot's lift for another option of the same slot. Its sets start over from the new target. */
export function swapExercise(ei, name) {
  const A = activeWorkout(), e = entryAt(ei)
  if (!e || !e.slot || !swapNames(e.slot).includes(name)) return null
  if (name === e.ex) return e
  const m = liftSpec(e.slot, name, A.session), k = A.k || A.d
  const t = exTarget(m, k, A.mode)
  const fresh = mainEntry(t, m, k, t.sets < m.sets ? 'Recover day: one set fewer.' : '')
  fresh.kind = e.kind
  A.entries[ei] = fresh
  save()
  return fresh
}

export function discardWorkout() {
  const g = G()
  if (!g.active) return false
  g.active = null
  save()
  return true
}

/* ---------- the bridge to the lift log ---------- */

// the lift-log row an entry stands for, as {slot, ex}, or null. A program lift carries its slot and
// name itself (the name need not be one of Peak's: "Split squat" can be a home program's squat);
// anything else counts when it is one of Peak's lifts, by name or by library id.
function liftOf(e) {
  if (e.slot && e.ex && slotIds().includes(e.slot)) return {slot: e.slot, ex: e.ex}
  // a program lift without a slot keeps its history in the workouts, and only there
  if (e.lift) return null
  const ex = e.ex && slotOfName(e.ex) ? e.ex : nameOfEx(e.id) || (e.name && slotOfName(e.name) ? e.name : null)
  return ex ? {slot: slotOfName(ex), ex} : null
}

/* The lift-log rows a workout stands for, one per slot (the first entry of a slot wins):
   kg = the working weight (heaviest done set), reps = the lowest reps reached at that weight,
   sets = done sets. Pure: reads the workout only. */
export function liftRows(workout) {
  const out = [], seen = {}
  for (const e of (workout && workout.entries) || []) {
    if (e.timed) continue
    const l = liftOf(e)
    if (!l || seen[l.slot]) continue
    const s = workSet(e.sets)
    if (!s || !s.sets) continue
    seen[l.slot] = 1
    // a session done at a 10%-lighter target is a deload: the stall check skips it, as on Today
    const dl = e.target && e.target.adj && /lighter/.test(e.target.adj)
    out.push(Object.assign({slot: l.slot, ex: l.ex, kg: s.kg, reps: s.reps, sets: s.sets}, dl ? {dl: 1} : null))
  }
  return out
}

/* Write a workout into the lift log: state.lifts[day][slot] = {ex, kg, reps, sets}, the slot's
   remembered exercise (state.ex) and the day's training answer, as the lift form does. Mutates
   state; does not save and does not toast. With overwrite: false a slot that already has a row
   for that day is left alone and an existing training answer is kept. Returns the rows written,
   [{d, slot, ex, kg, reps, sets}]. */
export function workoutToLifts(workout, {overwrite = false} = {}) {
  const day = workout && workout.d
  if (!day) return []
  const rows = liftRows(workout), written = []
  const D = (state.done || {})[day], auto = !!(D && D.trainAuto)
  // "Done, as planned" on Today filled the day with its targets; a real session replaces all of it
  let cur = overwrite && auto && rows.length ? null : state.lifts[day]
  for (const r of rows) {
    if (!overwrite && cur && cur[r.slot]) continue
    cur = cur || {}
    const row = Object.assign({ex: r.ex, kg: r.kg, reps: r.reps, sets: r.sets}, r.dl ? {dl: 1} : null)
    cur[r.slot] = row
    // the slot remembers its exercise, unless a later day already says otherwise (old imports)
    if (!Object.keys(state.lifts).some(d => d > day && state.lifts[d] && state.lifts[d][r.slot])) state.ex[r.slot] = r.ex
    written.push(Object.assign({d: day, slot: r.slot}, row))
  }
  if (written.length) {
    state.lifts[day] = cur
    if (auto && overwrite) delete D.trainAuto
    ui.liftEdit = false
  }
  const trained = ((workout && workout.entries) || []).some(e => doneSets(e).length)
  if (trained && (overwrite || L(day).train === undefined)) setL(day, 'train', 'lift')
  return written
}

// the program lift a slot-less main entry stands for: this session's first, else any session's
function liftOfEntry(e, session) {
  const S = sessionOf(session), is = m => !m.slot && m.exId === e.id
  return (S && S.main.find(m => is(m) && m.id === e.lift)) || program().sessions.flatMap(x => x.main).find(is) || null
}

/* Peak's next target for each lift just done. Lift-log rows are read from the lift log as it stands
   (the rows must be in it); the program's lifts without a slot are read from the workout itself
   (it must be in state.gym.workouts). `key` tells the rows apart in a list. */
function nextTargets(workout, rows) {
  const nk = key(addDays(fromKey(workout.d), 1))
  const out = rows.map(r => {
    const m = liftSpec(r.slot, r.ex, workout.session), t = exTarget(m, nk, null)
    return {
      key: r.slot, slot: r.slot, ex: r.ex, id: m.exId || exIdOf(r.ex), logged: liftTxt(r),
      target: t, txt: tgtTxt(t), why: whyOf(t, m, r),
    }
  })
  for (const e of workout.entries || []) {
    if (e.kind !== 'main' || !e.lift || e.slot || e.timed) continue
    const m = liftOfEntry(e, workout.session), s = workSet(e.sets)
    if (!m || !s || !s.sets || out.some(x => x.key === 'x-' + m.id)) continue
    const r = {ex: m.ex, kg: s.kg, reps: s.reps, sets: s.sets}, t = exTarget(m, nk, null)
    out.push({key: 'x-' + m.id, lift: m.id, ex: m.ex, id: m.exId, logged: liftTxt(r), target: t, txt: tgtTxt(t), why: whyOf(t, m, r)})
  }
  return out
}

// the finished form of a workout in progress
function finished(A, end) {
  const entries = A.entries.filter(e => e.sets.some(s => s.done)).map(e => {
    const o = {id: e.id, kind: e.kind}
    for (const f of ['slot', 'lift', 'ex', 'label', 'name', 'timed']) if (e[f]) o[f] = e[f]
    if (e.target) {
      const t = e.target
      o.target = Object.assign({sets: t.sets, lo: t.lo, hi: t.hi}, t.sec ? {sec: t.sec} : {reps: t.reps}, t.kg ? {kg: t.kg} : null, t.adj ? {adj: t.adj} : null)
    }
    o.sets = e.sets.map(s => Object.assign({}, s))
    return o
  })
  return {id: A.id, d: A.d, start: A.start, end, name: A.name, session: A.session, entries}
}

function summary(w, lifts, next) {
  const p = workoutProgress(w)
  return {workout: w, lifts, next, stats: {sets: p.done, exercises: w.entries.length, ms: Math.max(0, w.end - w.start)}}
}

/* What finishing now would save, without saving it: the same {workout, lifts, next, stats} that
   finishWorkout() returns, plus what is still open and the heading for the list of next targets.
   null when there is no workout. */
export function finishPreview(now = Date.now()) {
  const A = activeWorkout()
  if (!A) return null
  const w = finished(A, now), rows = liftRows(w), p = workoutProgress(A)
  // next targets come from the lift log and the workout history, so the rows and the workout go in
  // for the length of this call
  const had = Object.hasOwn(state.lifts, w.d), old = state.lifts[w.d], ws = G().workouts
  let next = []
  try {
    state.lifts[w.d] = Object.assign({}, old, Object.fromEntries(rows.map(r => [r.slot, r])))
    ws.push(w)
    next = nextTargets(w, rows)
  } finally {
    if (ws[ws.length - 1] === w) ws.pop()
    if (had) state.lifts[w.d] = old
    else delete state.lifts[w.d]
  }
  return Object.assign(summary(w, rows.map(r => Object.assign({d: w.d}, r)), next), {
    left: p.left, empty: !p.done, all: p.all,
    // a program lift without a slot is in the workout history, not in the lift log
    nextTitle: next.some(n => n.lift) ? 'What you logged, and what comes next' : 'Goes into your lift log, and what comes next',
  })
}

/* Finish the workout in progress: file it under state.gym.workouts, write the lift log, save.
   → {workout, lifts, next, stats}; next = Peak's next target for every lift just logged.
   A workout with no set ticked is dropped ({workout: null, lifts: [], next: []}). */
export function finishWorkout() {
  const g = G(), A = g.active
  if (!A) return null
  const w = finished(A, Date.now())
  g.active = null
  if (!w.entries.length) {
    save()
    return {workout: null, lifts: [], next: [], stats: {sets: 0, exercises: 0, ms: 0}}
  }
  // what really happened replaces a "Done, as planned" session filed for the day
  unlogPlanned(w.d, {keepLifts: true})
  g.workouts.push(w)
  const lifts = workoutToLifts(w, {overwrite: true})
  // a session whose lifts all keep their history in the workout still counts as a lifting day:
  // the rotation (sessionFor) and "logged today" read the lift log
  if (!state.lifts[w.d] && w.entries.some(e => e.kind === 'main' && e.lift && (workSet(e.sets) || {}).sets)) state.lifts[w.d] = {}
  const next = nextTargets(w, lifts)
  save()
  return summary(w, lifts, next)
}

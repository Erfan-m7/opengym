/* The gym program as data, and double progression on every main lift.

   A program is a list of sessions done in a rotation (docs/ARCHITECTURE.md, "state.gym"):
     program  {v: 1, split, name, sessions: [session], order: [sessionId]}
     session  {id, t, sub, min?, main: [lift], acc: [acc]}        min: its estimated length in minutes
     lift     {id, slot?, ex, exId, sets, lo, hi, inc, bw, min?}  id: unique within the session
              slot   one of Peak's five lift slots: the lift is logged in state.lifts[day][slot] and
                     reads its history there. Without a slot the history is state.gym.workouts, by exId.
              inc    kg added at the top of the range; 0 = it cannot be loaded (bands, bodyweight moves)
              bw     first-session estimate as a fraction of body weight; 0 = bodyweight, no weight
              min    the lightest first-session estimate in kg (left out: 20, an empty bar)
     acc      {name, exIds: [libraryId], sets, lo, hi, sec?, each?}   sec: lo..hi are seconds
   DEFAULT_PROGRAM is the fixed A/B the app started with. The engine's generator
   (peak/engine/program.js) builds others in the same shape; engine/project.js puts the live
   definition's program in force with setProgram(). */
import {
  state, ui, save, toast, L, setL,
  key, addDays, fromKey, nice,
  nums, liftHist, liftStalled, liftTxt, policy, engineLive,
} from './core.js'
// SLOTS is read at module level below, so it comes straight from store.js (see the import-cycle rule)
import { SLOTS } from './store.js'
import { capacity, applyCapacity, MODES } from './cap.js'
import { runKey } from './run.js'
import { exIdOf, accIds } from './gymmap.js'
import { edit } from './engine/commands.js'

/* ---------- the program ---------- */

// main lifts: rep range lo..hi, weight step inc (kg), first-session estimate bw × body weight
const lift = (slot, ex, sets, lo, hi, inc, bw) => ({id: slot, slot, ex, exId: exIdOf(ex), sets, lo, hi, inc, bw})
const acc = (name, sets, lo, hi, more) => Object.assign({name, exIds: accIds(name), sets, lo, hi}, more)

export const DEFAULT_PROGRAM = {
  v: 1, split: 'full2', name: 'Full body, A and B',
  sessions: [
    {
      id: 'A', t: 'Session A', sub: 'Squat, bench, row', min: 50,
      main: [
        lift('squat', 'Back squat', 3, 5, 8, 5, .5),
        lift('push', 'Bench press', 3, 6, 10, 2.5, .4),
        lift('pull', 'Barbell row', 3, 8, 12, 2.5, .35),
      ],
      acc: [acc('Lateral raise', 2, 12, 15), acc('Plank', 3, 30, 45, {sec: 1})],
    },
    {
      id: 'B', t: 'Session B', sub: 'Deadlift, press, pull-up', min: 50,
      main: [
        lift('hinge', 'Romanian deadlift', 3, 6, 10, 5, .5),
        lift('press', 'Overhead press', 3, 6, 10, 2.5, .25),
        lift('pull', 'Pull-up', 3, 5, 10, 2.5, 0),
      ],
      acc: [acc('Split squat', 2, 8, 12, {each: 'each leg'}), acc('Curl, then triceps pushdown', 2, 10, 15)],
    },
  ],
  order: ['A', 'B'],
}

const SLOT_IDS = SLOTS.map(s => s[0])
const SPLIT_IDS = ['full2', 'full3', 'ul4', 'ulf5', 'ppl6']
const MAX_SESSIONS = 8, MAX_LIFTS = 8, MAX_ACC = 8, MAX_ORDER = 14
const EX_ID = /^[A-Za-z0-9_-]{1,16}$/, KEY_ID = /^[A-Za-z0-9_-]{1,12}$/
// one line of plain text: no control characters, single spaces, at most `max` characters
const CTRL = /[\u0000-\u001f\u007f\u2028\u2029]+/g
const str = (v, max) => (typeof v === 'string' ? v.replace(CTRL, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const num = (v, lo, hi, dflt) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt)
const int = (v, lo, hi, dflt) => Math.round(num(v, lo, hi, dflt))
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const arr = x => (Array.isArray(x) ? x : [])

function normLift(raw, i, taken, ids, known) {
  const r = obj(raw), ex = str(r.ex, 40)
  if (!ex) return null
  let exId = typeof r.exId === 'string' && EX_ID.test(r.exId) ? r.exId : exIdOf(ex)
  if (exId && known && !known(exId)) exId = null
  const slot = SLOT_IDS.includes(r.slot) && !taken[r.slot] ? r.slot : null
  // a lift needs somewhere to keep its history: a slot in the lift log, or a library id
  if (!slot && !exId) return null
  let id = typeof r.id === 'string' && KEY_ID.test(r.id) ? r.id : slot || 'lift' + (i + 1)
  for (let n = 2, base = id.slice(0, 10); ids[id]; n++) id = base + n
  ids[id] = 1
  if (slot) taken[slot] = 1
  const lo = int(r.lo, 1, 50, 8), min = num(r.min, 0, 200, null)
  return Object.assign(
    {id}, slot ? {slot} : null,
    {ex, exId, sets: int(r.sets, 1, 10, 3), lo, hi: int(r.hi, lo, 100, Math.max(lo, 12)), inc: num(r.inc, 0, 20, 2.5), bw: num(r.bw, 0, 3, 0)},
    min === null ? null : {min},
  )
}

function normAcc(raw, known) {
  const r = obj(raw), name = str(r.name, 60)
  if (!name) return null
  const given = arr(r.exIds).filter(id => typeof id === 'string' && EX_ID.test(id)).slice(0, 4)
  const exIds = [...new Set(known ? given.filter(id => known(id)) : given)]
  // every exercise it named is gone: nothing left to show or do
  if (given.length && !exIds.length) return null
  const timed = !!r.sec, lo = int(r.lo, 1, timed ? 3600 : 100, timed ? 30 : 10)
  const each = r.each === true ? 'each side' : str(r.each, 20)
  return Object.assign(
    {name, exIds, sets: int(r.sets, 1, 10, 2), lo, hi: int(r.hi, lo, timed ? 3600 : 200, lo)},
    timed ? {sec: 1} : null, each ? {each} : null,
  )
}

function norm(raw, known) {
  const p = obj(raw), sessions = [], seen = {}
  for (const x of arr(p.sessions)) {
    if (sessions.length >= MAX_SESSIONS) break
    const s = obj(x), id = typeof s.id === 'string' && KEY_ID.test(s.id) ? s.id : ''
    if (!id || seen[id]) continue
    const taken = {}, ids = {}
    const main = arr(s.main).slice(0, MAX_LIFTS * 2).map((m, i) => normLift(m, i, taken, ids, known)).filter(Boolean).slice(0, MAX_LIFTS)
    const acc = arr(s.acc).slice(0, MAX_ACC * 2).map(a => normAcc(a, known)).filter(Boolean).slice(0, MAX_ACC)
    if (!main.length && !acc.length) continue
    seen[id] = 1
    const min = num(s.min, 10, 240, null)
    sessions.push(Object.assign({id, t: str(s.t, 40) || 'Session ' + id, sub: str(s.sub, 80)}, min === null ? null : {min: Math.round(min)}, {main, acc}))
  }
  if (!sessions.length) return null
  const order = arr(p.order).filter(id => seen[id]).slice(0, MAX_ORDER)
  return {
    v: 1,
    split: SPLIT_IDS.includes(p.split) ? p.split : 'custom',
    name: str(p.name, 60) || 'Your program',
    sessions,
    order: order.length ? order : sessions.map(s => s.id),
  }
}

/* A program with every field present and inside its bounds, whatever came in; null when nothing
   usable is left. Never throws. opts.known(id) says whether an exercise id is in the library
   (the dataset is not loaded here): lifts and accessories it does not know are dropped. Without
   it an id only has to look like one, and the views show a placeholder for a stranger. */
export function normProgram(raw, {known} = {}) {
  try {
    return norm(raw, typeof known === 'function' ? known : null)
  } catch {
    return null
  }
}

// state.gym.program is validated once per stored object, not on every read
const checked = new WeakMap()

/** The program in force: the stored one when it is usable, else the default A/B. */
export function program() {
  const raw = state.gym && state.gym.program
  if (!raw || typeof raw !== 'object') return DEFAULT_PROGRAM
  if (!checked.has(raw)) checked.set(raw, normProgram(raw))
  return checked.get(raw) || DEFAULT_PROGRAM
}

/** True while the program is one the person (or the Mentor) set, not the default. */
export function programIsOwn() { return program() !== DEFAULT_PROGRAM }

/** A session of the program by id, or null. */
export function sessionOf(id) { return program().sessions.find(s => s.id === id) || null }

/** Session ids in the program's own order (each once). */
export function sessionIds() { return program().sessions.map(s => s.id) }

// which session a day gets: the rotation moves on with every lifting day before it
export function sessionFor(k) {
  const order = program().order
  const n = Object.keys(state.lifts).filter(d => d < k && state.lifts[d]).length
  return order[n % order.length]
}

// "Session A" → "A"; any other title as it is
const shortOf = S => (/^Session \S+$/.test(S.t) ? S.t.slice(8) : S.t)

/** How the sessions follow each other, in a few words ("A and B alternate"). */
export function rotationTxt() {
  const S = program().sessions
  if (S.length === 1) return `${S[0].t} every time`
  if (S.length === 2) return `${shortOf(S[0])} and ${shortOf(S[1])} alternate`
  return `${S.length} sessions in turn`
}

/* ---------- prescriptions as text ---------- */

export function r25(v) { return Math.max(2.5, Math.round(v / 2.5) * 2.5) }

/** {sets, lo, hi, timed, each} → "2 × 12–15" | "3 × 30–45 s" | "2 × 8–12 each leg" | "1 × 20 min". */
export function rxTxt(rx) {
  // long timed work (steady cardio) reads in minutes
  const min = rx.timed && rx.lo >= 120 && rx.lo % 60 === 0 && rx.hi % 60 === 0
  const n = v => (min ? v / 60 : v)
  return `${rx.sets} × ${n(rx.lo)}${rx.hi > rx.lo ? '–' + n(rx.hi) : ''}${min ? ' min' : rx.timed ? ' s' : ''}${rx.each ? ' ' + rx.each : ''}`
}

/** A program accessory as the prescription the workout builder reads: {sets, lo, hi, timed, each}. */
export function accRx(a) { return {sets: a.sets, lo: a.lo, hi: a.hi, timed: !!a.sec, each: a.each || ''} }

/** A program accessory's sets and reps as text. */
export function accTxt(a) { return rxTxt(accRx(a)) }

const accRow = a => ({name: a.name, sr: accTxt(a), ids: a.exIds.slice()})

/* ---------- history ---------- */

const done = s => !!s && s.done !== false
const kgOf = v => Math.max(0, Math.round((+v || 0) * 100) / 100)

/* What a list of logged sets amounts to, in the convention double progression reads: the working
   weight is the heaviest done set, reps the lowest reached at that weight, sets the done sets
   with reps. A set counts unless it is explicitly not done (imports may leave `done` out).
   → {kg, reps, sets, sec: longest hold}, or null when nothing was done. */
export function workSet(sets) {
  const all = (sets || []).filter(done)
  if (!all.length) return null
  const reps = all.filter(s => +s.r > 0)
  const kg = Math.max(0, ...(reps.length ? reps : all).map(s => kgOf(s.w)))
  const at = reps.filter(s => kgOf(s.w) === kg).map(s => Math.round(+s.r))
  return {kg, reps: at.length ? Math.min(...at) : 0, sets: reps.length, sec: Math.max(0, ...all.map(s => +s.sec || 0))}
}

// the slot a lift keeps its history under; a bare {id: <slot>} row from before programs were data counts too
const slotOf = m => m.slot || (!m.exId && SLOT_IDS.includes(m.id) ? m.id : null)

/* A lift's logged sessions, oldest first, as lift-log rows {k, ex, kg, reps, sets, dl?}.
   With a slot: the lift log, rows of this exact exercise. Without: finished and imported
   workouts, by library id (one row per day; a session done at a 10%-lighter target is a deload). */
export function liftRowsOf(m) {
  const slot = slotOf(m)
  if (slot) return liftHist(slot).filter(r => (r.ex || '') === m.ex)
  if (!m.exId) return []
  const byDay = {}
  for (const w of (state.gym && state.gym.workouts) || []) {
    if (!w || !w.d) continue
    for (const e of w.entries || []) {
      if (!e || e.id !== m.exId || e.timed) continue
      const s = workSet(e.sets)
      if (!s || !s.sets) continue
      const dl = e.target && e.target.adj && /lighter/.test(e.target.adj)
      byDay[w.d] = Object.assign({k: w.d, ex: m.ex, kg: s.kg, reps: s.reps, sets: s.sets}, dl ? {dl: 1} : null)
    }
  }
  return Object.keys(byDay).sort().map(d => byDay[d])
}

/** The last logged row of this lift before day k, or null. */
export function liftLast(m, k) {
  const h = liftRowsOf(m).filter(r => r.k < k)
  return h[h.length - 1] || null
}

/* ---------- double progression ---------- */

const HARDER = 'Top of the range. Make it harder: a slower lowering, a pause, or a harder variation.'
// the first session of a lift that starts without weight
const startNote = m => (m.ex === 'Pull-up'
  ? `Can't do ${m.lo}? Use a band, or lat pulldown at about 40% of body weight.`
  : `Can't do ${m.lo}? Use an easier variation and build up.`)

/* The target for one main lift on day k, from its last logged set of the same exercise:
   no history -> a starting estimate; below the range twice or stalled 3 sessions -> 10% lighter;
   top of the range -> more weight, back to the bottom; otherwise the same weight, one more rep.
   The 3 sessions and the 10% are the engine's policy (policy.stallSessions, policy.deloadPct):
   those values unless a live definition sets others. */
export function exTarget(m, k, mode) {
  const h = liftRowsOf(m).filter(r => r.k < k), r = h[h.length - 1], P = policy()
  const kg0 = state.profile.kg || nums().kg || 70
  let t
  if (!r) {
    t = m.bw
      ? {kg: Math.max(m.min ?? 20, r25(kg0 * m.bw)), reps: m.lo, start: 1, note: m.inc ? `Starting estimate. If 3+ reps are left in the tank, add ${m.inc} kg next time.` : 'Starting estimate.'}
      : {kg: 0, reps: m.lo, start: 1, note: startNote(m)}
  } else {
    const fails = h.slice(-2).filter(x => +x.reps < m.lo).length, stall = liftStalled(h, P.stallSessions)
    if (r.kg && (fails >= 2 || stall)) {
      t = {
        kg: r25(r.kg * (1 - P.deloadPct / 100)),   // 1 - 10 / 100 is exactly the .9 this always was
        reps: fails >= 2 ? m.lo : Math.min(m.hi, +r.reps),
        adj: fails >= 2 ? `Below ${m.lo} reps twice, so ${P.deloadPct}% lighter to build back.` : `Stalled ${P.stallSessions} sessions at ${liftTxt(r, 1)}, so ${P.deloadPct}% lighter.`,
      }
    } else if (+r.reps >= m.hi) {
      t = !m.inc ? {kg: +r.kg || 0, reps: m.hi, note: HARDER}
        : r.kg || m.bw ? {kg: +r.kg + m.inc, reps: m.lo, up: 1}
          : {kg: m.inc, reps: m.lo, up: 1, note: `Top of the range: add ${m.inc} kg with a belt or a dumbbell.`}
    } else t = {kg: +r.kg || 0, reps: Math.max(m.lo, +r.reps + 1)}
  }
  let sets = m.sets
  if (mode === 'recover') sets = Math.max(2, sets - 1)
  return Object.assign({id: m.id, ex: m.ex, sets, lo: m.lo, hi: m.hi}, t)
}

export function sessionTargets(k) {
  const S = sessionOf(sessionFor(k)), mode = capacity(k).mode, out = S.main.map(m => exTarget(m, k, mode))
  if (mode === 'push' && out[0] && out[0].reps < out[0].hi) out[0].reps += 1
  return out
}

export function tgtTxt(t) { return `${t.sets} × ${t.reps}${t.kg ? ` @ ${t.kg} kg` : ''}` }

const WARM_UP = 'Warm up: 5 minutes easy, then 2 lighter sets of the first lift. Rest 2–3 minutes between heavy sets. Stop 1–2 reps short of failure.'

/* Day k's session as a list. With `fold`, accessories and notes go behind
   "Warm-up, accessories and notes" (the opened-up Train step on Today).
   Every row carries `ids`, the library exercises behind it, for the tutorial. */
export function tgtListModel(k, fold) {
  const sk = sessionFor(k), S = sessionOf(sk), t = sessionTargets(k)
  return {
    k,
    session: sk,
    title: S.t,
    sub: S.sub,
    about: `about ${S.min || 50} minutes`,
    fold: !!fold,
    foldLabel: 'Warm-up, accessories and notes',
    targets: t.map((y, i) => Object.assign({}, y, {
      ids: S.main[i].exId ? [S.main[i].exId] : [],
      txt: tgtTxt(y),
      range: `${y.lo}–${y.hi} reps${y.start ? ' · start' : ''}`,
      start: !!y.start,
      up: !!y.up,
      adj: y.adj || '',
      note: y.note || '',
    })),
    acc: S.acc.map(accRow),
    adj: t.filter(y => y.adj).map(y => ({ex: y.ex, text: y.adj})),
    notes: t.filter(y => y.note).map(y => ({ex: y.ex, text: y.note})),
    warm: WARM_UP,
  }
}

const PROG_RULES = [
  'Every set at the top of the range: next time add 5 kg on squat and deadlift, 2.5 kg on upper-body lifts.',
  'Otherwise: same weight, one more rep.',
  'Below the bottom of the range twice, or no progress for 3 sessions: 10% lighter, then build back past it.',
  'Recover days drop a set. Push days aim one rep higher on the first lift.',
  'About 10 hard sets per muscle a week comes from the main lifts plus accessories.',
]

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/* The training days from day k on, each with the session the rotation gives it when every one
   before it is done: [{k, dow, day: 'Mon', session, title}], at most `n` of them, inside two weeks.
   Empty when no training days are picked. */
export function sessionWeek(k, n = 7) {
  const P = program(), td = (state.char && state.char.trainDays) || [], out = []
  // the rotation continues from where the lift log left it
  const n0 = Object.keys(state.lifts).filter(d => d < k && state.lifts[d]).length
  for (let i = 0; i < 14 && out.length < n && td.length; i++) {
    const d = addDays(fromKey(k), i)
    if (!td.includes(d.getDay())) continue
    const id = P.order[(n0 + out.length) % P.order.length], S = P.sessions.find(s => s.id === id)
    out.push({k: key(d), dow: d.getDay(), day: DN[d.getDay()], session: id, title: S ? S.t : ''})
  }
  return out
}

/* The whole program, for the Gym page: the next session with targets, then the others in the order
   they come up. Once today's session is logged the targets are for tomorrow, and today's capacity
   mode no longer applies. `next` and `then` are the first two; `sessions` is all of them, and each
   carries `when`, the weekday it is next due on the training days picked. */
export function programCardModel() {
  const P = program()
  const k0 = runKey(), k = state.lifts[k0] ? key(addDays(fromKey(k0), 1)) : k0
  const nextS = sessionFor(k), mode = state.lifts[k0] ? null : capacity(k0).mode
  const week = sessionWeek(k, P.order.length)
  const col = sk => {
    const S = sessionOf(sk), due = week.find(w => w.session === sk)
    return {
      session: sk,
      next: sk === nextS,
      eyebrow: sk === nextS ? 'Next' : 'Then',
      when: due ? due.day : '',
      title: S.t,
      sub: S.sub,
      main: S.main.map(m => {
        const t = exTarget(m, k, mode)
        return {id: m.id, ex: m.ex, ids: m.exId ? [m.exId] : [], txt: tgtTxt(t), target: t}
      }),
      acc: S.acc.map(accRow),
    }
  }
  // the rotation from the next session on, each session once; any left out of `order` come last
  const at = P.order.indexOf(nextS)
  const turn = [...new Set([...P.order.slice(at), ...P.order.slice(0, at), ...P.sessions.map(s => s.id)])]
  const sessions = turn.map(col)
  const td = state.char.trainDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map(d => DN[d]).join(', ')
  return {
    k, mode,
    name: P.name, split: P.split, own: P !== DEFAULT_PROGRAM,
    days: td || 'Pick training days',
    sub: `${td || 'Pick training days'} · ${rotationTxt()}`,
    next: sessions[0],
    then: sessions[1] || null,
    sessions, week,
    rulesTitle: 'How the weights move',
    rules: PROG_RULES,
  }
}

/* The top of the Gym page: today's session, whether it is logged or under way, and what today's
   capacity mode asks of it. `cap` is null on a Steady day, before sleep or energy is logged, and once
   the session is logged; its wording is the Train step's own (applyCapacity). */
export function gymTodayModel() {
  const k = runKey(), logged = !!state.lifts[k], sk = sessionFor(k), c = capacity(k)
  const td = state.char.trainDays, planned = td.includes(fromKey(k).getDay()) || !!(state.moved || {})[k]
  let nextDay = ''
  for (let i = 1; i <= 7 && !nextDay; i++) {
    const d = addDays(fromKey(k), i)
    if (td.includes(d.getDay())) nextDay = nice(key(d), {weekday: 'long'})
  }
  let cap = null
  if (!logged && (c.mode === 'recover' || c.mode === 'push')) {
    const A = {items: {}, notes: []}
    applyCapacity(A, k)
    cap = {mode: c.mode, title: MODES[c.mode].t, c: MODES[c.mode].c, do: A.items.train.do, why: A.items.train.adj}
  }
  const active = !!(state.gym && state.gym.active)
  const nextS = sessionFor(key(addDays(fromKey(k), 1)))
  const title = sessionOf(sk).t
  return {
    k, logged, planned, nextDay, active,
    session: sk,
    title,
    eyebrow: active ? 'Workout in progress' : logged ? 'Logged today' : planned ? 'Today’s session' : 'Next session',
    // a rest day in the plan still shows the session, so training anyway is one tap
    restNote: !logged && !planned ? `Not a training day in your plan.${nextDay ? ` Next one: ${nextDay}.` : ''}` : '',
    doneNote: logged ? `${title} is logged. ${sessionOf(nextS).t} is next${nextDay ? `, on ${nextDay}` : ''}.` : '',
    startLabel: active ? 'Resume workout' : 'Start workout',
    cap,
  }
}

// the best set of a workout entry, as text: heaviest by estimated strength, most reps, or longest hold
function bestSet(e) {
  const sets = (e.sets || []).filter(done)
  if (!sets.length) return ''
  if (sets.some(s => +s.w > 0 && +s.r > 0)) {
    const b = sets.filter(s => +s.w > 0 && +s.r > 0).sort((x, y) => y.w * (1 + y.r / 30) - x.w * (1 + x.r / 30))[0]
    return `${+b.w} kg × ${+b.r}`
  }
  const reps = Math.max(0, ...sets.map(s => +s.r || 0))
  if (reps) return `${reps} reps`
  const sec = Math.max(0, ...sets.map(s => +s.sec || 0))
  if (!sec) return ''
  return sec >= 120 ? `${Math.round(sec / 60)} min` : `${sec} s`
}

/* Finished and imported sessions (state.gym.workouts), newest first, and sets per day for the
   training-day map. The map also counts days that are only in the lift log.
   An entry's name is its Peak lift name, else what the import called it; the view adds the
   library name for the rest (id). */
export function gymHistoryModel() {
  const ws = ((state.gym && state.gym.workouts) || []).filter(w => w && w.d)
  const doneSets = e => (e.sets || []).filter(done).length
  const days = {}
  for (const k of Object.keys(state.lifts)) {
    days[k] = SLOTS.reduce((n, [id]) => n + (state.lifts[k][id] ? +state.lifts[k][id].sets || 1 : 0), 0)
  }
  const sessions = ws.map((w, i) => {
    const entries = (w.entries || []).map(e => ({
      id: e.id || null, name: e.ex || e.name || e.label || '', sets: doneSets(e), best: bestSet(e),
    })).filter(e => e.sets)
    const sets = entries.reduce((n, e) => n + e.sets, 0)
    days[w.d] = Math.max(days[w.d] || 0, sets)
    const min = w.start && w.end > w.start ? Math.round((w.end - w.start) / 60000) : 0
    const S = sessionOf(w.session)
    return {
      key: w.id || w.d + '-' + i, d: w.d, i,
      date: nice(w.d, {weekday: 'long', day: 'numeric', month: 'short'}),
      name: w.name || (S ? S.t : 'Workout'),
      session: w.session || null, imported: w.imported || '',
      sub: [`${sets} ${sets === 1 ? 'set' : 'sets'}`, min ? `${min} min` : '', w.imported ? 'Imported' : '', w.auto ? 'Done as planned' : ''].filter(Boolean).join(' · '),
      entries,
    }
  }).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.i - a.i))
  return {days, sessions, logDays: Object.keys(state.lifts).length}
}

/* ---------- actions ---------- */

function G() { return state.gym && typeof state.gym === 'object' && !Array.isArray(state.gym) ? state.gym : (state.gym = {}) }

// picks are kept per session id: the ones for sessions the program no longer has go with them
function prunePicks(g, P) {
  if (!g.picks || typeof g.picks !== 'object' || Array.isArray(g.picks)) return
  const ids = P.sessions.map(s => s.id)
  for (const id of Object.keys(g.picks)) if (!ids.includes(id)) delete g.picks[id]
}

/* Write a program into the state without saving: validated first (opts.known(id) drops exercises
   the library does not have), the picks of sessions it does not have removed. null puts the
   default A/B back. This is what engine/project.js calls; everything else goes through
   actProgram(). → {ok} or {error}. */
export function setProgram(raw, {known} = {}) {
  const g = G()
  if (raw === null) {
    delete g.program
    prunePicks(g, DEFAULT_PROGRAM)
    return {ok: true}
  }
  const p = normProgram(raw, {known})
  if (!p) return {error: 'That program has no session that can be used.'}
  g.program = p
  checked.set(p, p)
  prunePicks(g, p)
  return {ok: true}
}

/* Put a program in force (a shared plan, a program built elsewhere). → {ok} or {error}.
   While a definition is live the program is the definition's (train.program), so this is an
   engine edit: checked, recorded as a change by you, and written back by the projection. */
export function actProgram(raw, {known} = {}) {
  if (engineLive()) {
    const p = normProgram(raw, {known})
    if (!p) return {error: 'That program has no session that can be used.'}
    const r = edit('train.program', p, {title: `Program: ${p.name}`})
    return r.error ? {error: r.error} : {ok: true}
  }
  const r = setProgram(raw, {known})
  if (r.error) return r
  save()
  return {ok: true}
}

/** Back to the default A/B program; with a live definition, back to the one built from its choices. */
export function actProgramReset() {
  if (engineLive()) {
    const r = edit('train.program', null, {title: 'Program: built from your choices'})
    return r.error ? {error: r.error} : {ok: true}
  }
  setProgram(null)
  save()
  return {ok: true}
}

/* "Done, as planned" on Today: day k's targets become the session. Lifts with a slot go to the
   lift log as before. When the session also has lifts without one, it is filed under
   state.gym.workouts too (marked `auto`), because that is where those lifts keep their history. */
export function logPlanned(k) {
  const S = sessionOf(sessionFor(k)), t = sessionTargets(k)
  const dl = x => (x.adj && /lighter/.test(x.adj) ? {dl: 1} : {})
  state.lifts[k] = {}
  S.main.forEach((m, i) => {
    const x = t[i]
    if (m.slot) state.lifts[k][m.slot] = Object.assign({ex: x.ex, kg: x.kg || 0, reps: x.reps, sets: x.sets}, dl(x))
  })
  if (!S.main.some(m => !m.slot)) return
  const g = G()
  if (!Array.isArray(g.workouts)) g.workouts = []
  g.workouts.push({
    id: 'auto-' + k, d: k, auto: 1, name: S.t, session: S.id,
    entries: S.main.map((m, i) => {
      const x = t[i]
      return Object.assign(
        {id: m.exId || null, kind: 'main'}, m.slot ? {slot: m.slot} : {lift: m.id}, {ex: m.ex},
        {target: Object.assign({sets: x.sets, lo: x.lo, hi: x.hi, reps: x.reps}, x.kg ? {kg: x.kg} : null, x.adj ? {adj: x.adj} : null)},
        {sets: Array.from({length: x.sets}, () => ({w: x.kg || 0, r: x.reps, done: true}))},
      )
    }),
  })
}

/** Undo logPlanned(k), or make room for the session that was really done. `keepLifts` leaves the lift log alone. */
export function unlogPlanned(k, {keepLifts = false} = {}) {
  if (!keepLifts) delete state.lifts[k]
  const ws = state.gym && state.gym.workouts
  if (!Array.isArray(ws)) return
  for (let i = ws.length - 1; i >= 0; i--) if (ws[i] && ws[i].auto && ws[i].d === k) ws.splice(i, 1)
}

/* Save a session for `day`. rows = {<slot>: {ex, kg, reps, sets}}; a slot counts when reps > 0. */
export function actLift(day, rows = {}) {
  const s = {}
  for (const [id] of SLOTS) {
    const r = rows[id]
    if (!r) continue
    const reps = +r.reps
    if (reps > 0) {
      s[id] = {ex: r.ex, kg: +r.kg || 0, reps, sets: +r.sets || 1}
      state.ex[id] = s[id].ex
    }
  }
  if (!Object.keys(s).length) return {error: 'Enter reps for at least one lift.'}
  state.lifts[day] = s
  setL(day, 'train', 'lift')
  ui.liftEdit = false
  save()
  toast('Session saved')
  return {ok: true}
}

export function actDellift(day) {
  delete state.lifts[day]
  if (L(day).train === 'lift') setL(day, 'train', undefined)
  save()
  toast('Session deleted')
}

// the free-text lifting goal that liftGoal() reads
export function actGoal(text) {
  state.goal = String(text || '').trim()
  ui.goalEdit = false
  save()
  toast(state.goal ? 'Goal saved' : 'Goal cleared')
  return {ok: true}
}

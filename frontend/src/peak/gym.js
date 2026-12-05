/* the gym program: two full-body sessions, alternating; double progression */
import {
  state, ui, save, toast, L, setL,
  key, addDays, fromKey, nice,
  SLOTS, nums, liftHist, liftStalled, liftTxt,
} from './core.js'
import { capacity, applyCapacity, MODES } from './cap.js'
import { runKey } from './run.js'

// main lifts: rep range lo..hi, weight step inc (kg), first-session estimate bw × body weight
export const PROG = {
  A: {
    t: 'Session A', sub: 'Squat, bench, row',
    main: [
      {id: 'squat', ex: 'Back squat', sets: 3, lo: 5, hi: 8, inc: 5, bw: .5},
      {id: 'push', ex: 'Bench press', sets: 3, lo: 6, hi: 10, inc: 2.5, bw: .4},
      {id: 'pull', ex: 'Barbell row', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .35},
    ],
    acc: [['Lateral raise', '2 × 12–15'], ['Plank', '3 × 30–45 s']],
  },
  B: {
    t: 'Session B', sub: 'Deadlift, press, pull-up',
    main: [
      {id: 'hinge', ex: 'Romanian deadlift', sets: 3, lo: 6, hi: 10, inc: 5, bw: .5},
      {id: 'press', ex: 'Overhead press', sets: 3, lo: 6, hi: 10, inc: 2.5, bw: .25},
      {id: 'pull', ex: 'Pull-up', sets: 3, lo: 5, hi: 10, inc: 2.5, bw: 0},
    ],
    acc: [['Split squat', '2 × 8–12 each leg'], ['Curl, then triceps pushdown', '2 × 10–15']],
  },
}

export function r25(v) { return Math.max(2.5, Math.round(v / 2.5) * 2.5) }

// which session a day gets: alternate with every lifting day before it
export function sessionFor(k) {
  const n = Object.keys(state.lifts).filter(d => d < k && state.lifts[d]).length
  return n % 2 ? 'B' : 'A'
}

/* The target for one main lift on day k, from its last logged set of the same exercise:
   no history -> a starting estimate; below the range twice or stalled 3 sessions -> 10% lighter;
   top of the range -> more weight, back to the bottom; otherwise the same weight, one more rep. */
export function exTarget(m, k, mode) {
  const h = liftHist(m.id).filter(r => r.k < k && (r.ex || '') === m.ex), r = h[h.length - 1]
  const kg0 = state.profile.kg || nums().kg || 70
  let t
  if (!r) {
    t = m.bw
      ? {kg: Math.max(20, r25(kg0 * m.bw)), reps: m.lo, start: 1, note: `Starting estimate. If 3+ reps are left in the tank, add ${m.inc} kg next time.`}
      : {kg: 0, reps: m.lo, start: 1, note: "Can't do 5? Use a band, or lat pulldown at about 40% of body weight."}
  } else {
    const fails = h.slice(-2).filter(x => +x.reps < m.lo).length, stall = liftStalled(h)
    if (r.kg && (fails >= 2 || stall)) {
      t = {
        kg: r25(r.kg * .9),
        reps: fails >= 2 ? m.lo : Math.min(m.hi, +r.reps),
        adj: fails >= 2 ? `Below ${m.lo} reps twice, so 10% lighter to build back.` : `Stalled 3 sessions at ${liftTxt(r, 1)}, so 10% lighter.`,
      }
    } else if (+r.reps >= m.hi) {
      t = r.kg || m.bw
        ? {kg: +r.kg + m.inc, reps: m.lo, up: 1}
        : {kg: 2.5, reps: m.lo, up: 1, note: 'Top of the range: add 2.5 kg with a belt or a dumbbell.'}
    } else t = {kg: +r.kg || 0, reps: Math.max(m.lo, +r.reps + 1)}
  }
  let sets = m.sets
  if (mode === 'recover') sets = Math.max(2, sets - 1)
  return Object.assign({id: m.id, ex: m.ex, sets, lo: m.lo, hi: m.hi}, t)
}

export function sessionTargets(k) {
  const S = PROG[sessionFor(k)], mode = capacity(k).mode, out = S.main.map(m => exTarget(m, k, mode))
  if (mode === 'push' && out[0] && out[0].reps < out[0].hi) out[0].reps += 1
  return out
}

export function tgtTxt(t) { return `${t.sets} × ${t.reps}${t.kg ? ` @ ${t.kg} kg` : ''}` }

const WARM_UP = 'Warm up: 5 minutes easy, then 2 lighter sets of the first lift. Rest 2–3 minutes between heavy sets. Stop 1–2 reps short of failure.'

/* Day k's session as a list. With `fold`, accessories and notes go behind
   "Warm-up, accessories and notes" (the opened-up Train step on Today). */
export function tgtListModel(k, fold) {
  const sk = sessionFor(k), S = PROG[sk], t = sessionTargets(k)
  return {
    k,
    session: sk,
    title: S.t,
    sub: S.sub,
    about: 'about 50 minutes',
    fold: !!fold,
    foldLabel: 'Warm-up, accessories and notes',
    targets: t.map(y => Object.assign({}, y, {
      txt: tgtTxt(y),
      range: `${y.lo}–${y.hi} reps${y.start ? ' · start' : ''}`,
      start: !!y.start,
      up: !!y.up,
      adj: y.adj || '',
      note: y.note || '',
    })),
    acc: S.acc.map(([name, sr]) => ({name, sr})),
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

/* The whole program, for the Gym page: the next session with targets, then the other one. Once
   today's session is logged the targets are for tomorrow, and today's capacity mode no longer applies. */
export function programCardModel() {
  const k0 = runKey(), k = state.lifts[k0] ? key(addDays(fromKey(k0), 1)) : k0
  const nextS = sessionFor(k), mode = state.lifts[k0] ? null : capacity(k0).mode
  const col = sk => {
    const S = PROG[sk]
    return {
      session: sk,
      next: sk === nextS,
      eyebrow: sk === nextS ? 'Next' : 'Then',
      title: S.t,
      sub: S.sub,
      main: S.main.map(m => {
        const t = exTarget(m, k, mode)
        return {id: m.id, ex: m.ex, txt: tgtTxt(t), target: t}
      }),
      acc: S.acc.map(([name, sr]) => ({name, sr})),
    }
  }
  const td = state.char.trainDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')
  return {
    k, mode,
    days: td || 'Pick training days',
    sub: `${td || 'Pick training days'} · A and B alternate`,
    next: col(nextS),
    then: col(nextS === 'A' ? 'B' : 'A'),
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
  return {
    k, logged, planned, nextDay, active,
    session: sk,
    title: PROG[sk].t,
    eyebrow: active ? 'Workout in progress' : logged ? 'Logged today' : planned ? 'Today’s session' : 'Next session',
    // a rest day in the plan still shows the session, so training anyway is one tap
    restNote: !logged && !planned ? `Not a training day in your plan.${nextDay ? ` Next one: ${nextDay}.` : ''}` : '',
    doneNote: logged ? `${PROG[sk].t} is logged. ${PROG[nextS].t} is next${nextDay ? `, on ${nextDay}` : ''}.` : '',
    startLabel: active ? 'Resume workout' : 'Start workout',
    cap,
  }
}

// the best set of a workout entry, as text: heaviest by estimated strength, most reps, or longest hold
function bestSet(e) {
  const sets = (e.sets || []).filter(s => s && s.done !== false)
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
  const doneSets = e => (e.sets || []).filter(s => s && s.done !== false).length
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
    return {
      key: w.id || w.d + '-' + i, d: w.d, i,
      date: nice(w.d, {weekday: 'long', day: 'numeric', month: 'short'}),
      name: w.name || (PROG[w.session] ? PROG[w.session].t : 'Workout'),
      session: w.session || null, imported: w.imported || '',
      sub: [`${sets} ${sets === 1 ? 'set' : 'sets'}`, min ? `${min} min` : '', w.imported ? 'Imported' : ''].filter(Boolean).join(' · '),
      entries,
    }
  }).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.i - a.i))
  return {days, sessions, logDays: Object.keys(state.lifts).length}
}

/* ---------- actions ---------- */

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

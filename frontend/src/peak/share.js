/* Share your plan: the whole system's intentions as one small file, and as data for a printable page.

   A plan bundle carries what the person intends to do, and nothing that records what they did
   or who they are. Every key of the state, and where it goes:

   state key              in the bundle as        why
   ---------------------  ----------------------  ------------------------------------------------
   char.who               plan.who                the who-statement
   char.rules, char.wont  plan.rules, plan.wont   his rules and what he won't do ({t, m, own})
   profile.wake, .bed     plan.day.wake, .bed     the shape of the day
   char.trainAt           plan.day.trainAt        training time
   char.trainDays         plan.day.trainDays      training days (0 = Sunday)
   areas                  plan.areas              the areas being worked on
   goals                  plan.goals              the goal chosen per area (goal ids)
   plans                  plan.plans              if-then plans per area
   season.name, .prio     plan.season             the season and its three priorities
   week[this Monday].pri  plan.priority           this week's one priority
   money                  plan.money              the Sunday money check, when it is on
   goal                   plan.lifting            the lifting goal text
   exps[].kept            plan.kept               ids of experiments kept as a rule (the rule lines
                                                  themselves are already in rules / wont)
   gym.goal, .equip,      plan.gym                the Gym plan: goal, equipment, level, the exercises
     .level, .picks,                              added to each session, and the program itself
     .program                                     (sessions, lifts, sets and rep ranges; no weights)
                                                  when it is not the default A/B

   left out               why
   ---------------------  ---------------------------------------------------------------------
   log, w, waist, sleep,  logs and measurements: what was done, eaten, slept, weighed, lifted
     lifts, notes, done,
     moved
   gym.workouts, .active  workout history and the workout in progress
   profile.kg, .cm        body data
   twin, twinRuns         the AI twin and its runs
   skin                   skin checks (photos, findings)
   people, pplAI          real people's names and what was said about them
   claims                 claims history
   exps (the rest)        experiment dates, adherence and results
   season.start,          dates that say when he did something
     week[*].ok, older
     weeks, reviewed,
     started, startedAt,
     cal, ack, ksPrev
   dismiss, once, failed  dismissals and one-off flags
   prefs, gym.restSec,    preferences and form defaults (theme, accent, body diagram, sound,
     ex, xf                rest timer, last exercise per slot, extra check-in fields)
   v, updated, setup      bookkeeping

   Importing merges by default (mergePlan): nothing the person already has is changed. Text in a
   shared file is never trusted: parsePlanBundle() runs every string and list through the bounds
   normalize() and the forms apply (cleanPlan below).

   No DOM and no exercise dataset here: exercise names for picks come from the caller (`nameOf`). */
import {
  state, save,
  key, addDays, fromKey, monday, clock, pad,
  AREA_IDS, CMKEYS_, charRename, nums, fill,
  LIFE, AREA, goalOf,
} from './core.js'
import { runKey } from './run.js'
import { dayPlan, cfill } from './char.js'
import { DEFAULT_PROGRAM, normProgram, program, programIsOwn, sessionOf, rotationTxt, programCardModel } from './gym.js'
import { EXP } from './exp.js'
import { GOALS, EQUIPS, LEVELS } from './gymrec.js'
import { nameOfEx } from './gymmap.js'

export const PLAN_FMT = 1
export const PLAN_KIND = 'peak-plan'
/** The largest file parsePlanBundle() reads. A real plan is a few KB. */
export const PLAN_MAX_BYTES = 200 * 1024

const MAX_LINES = 40, MAX_PICKS = 30
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEK = [1, 2, 3, 4, 5, 6, 0]            // Monday first

/* ---------- bounds ---------- */

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const arr = x => (Array.isArray(x) ? x : [])
// one line of plain text: no control characters, single spaces, at most `max` characters
const CTRL = /[\u0000-\u001f\u007f\u2028\u2029]+/g
const str = (v, max) => (typeof v === 'string' ? v.replace(CTRL, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const clockOk = t => typeof t === 'string' && /^\d\d:\d\d$/.test(t) && +t.slice(0, 2) < 24 && +t.slice(3) < 60
const int = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null)
const pickOne = (list, v) => (typeof v === 'string' && list.some(x => x[0] === v) ? v : null)
const labelOf = (list, v) => (list.find(x => x[0] === v) || [])[1] || ''
// how two rule lines are compared: text only, case and spacing ignored
const same = t => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase()

function cleanLines(list) {
  const keys = CMKEYS_(), ren = charRename(), seen = new Set(), out = []
  for (const x of arr(list)) {
    if (out.length >= MAX_LINES) break
    const r = obj(x), raw = str(r.t, 200), t = (ren[raw] || raw).slice(0, 120)
    if (!t || seen.has(same(t))) continue
    seen.add(same(t))
    out.push({t, m: keys.includes(r.m) ? r.m : 'none', own: r.own ? 1 : 0})
  }
  return out
}

function cleanPick(p) {
  p = obj(p)
  const id = typeof p.id === 'string' && /^[A-Za-z0-9_-]{1,16}$/.test(p.id) ? p.id : null
  if (!id) return null
  const o = {id, sets: int(p.sets, 1, 10) || 3}
  // reps: a number (the bottom of the range, 0 for timed work) or a short text such as "8–12"
  o.reps = typeof p.reps === 'string' ? str(p.reps, 20) : int(p.reps, 0, 200) || 0
  const hi = int(p.hi, 0, 200), sec = int(p.sec, 0, 7200), rx = str(p.rx, 40)
  if (hi) o.hi = hi
  if (sec) o.sec = sec
  if (rx) o.rx = rx
  return o
}

function cleanPicks(list, known) {
  const out = [], seen = new Set()
  let dropped = 0
  for (const p of arr(list)) {
    if (out.length >= MAX_PICKS) break
    const c = cleanPick(p)
    if (!c || seen.has(c.id)) continue
    if (known && !known(c.id)) { dropped++; continue }
    seen.add(c.id)
    out.push(c)
  }
  return {list: out, dropped}
}

// the program a plan's Gym part is about: its own, or the default A/B
const progOf = gymPart => gymPart.program || DEFAULT_PROGRAM
const sessionsOf = gymPart => progOf(gymPart).sessions
const exCount = prog => (prog ? prog.sessions.reduce((n, s) => n + s.main.length + s.acc.reduce((m, a) => m + a.exIds.length, 0), 0) : 0)

/* A plan with every field present and inside its bounds, whatever came in. `known(id)` (optional)
   says whether an exercise id is in the library; picks and program exercises it does not know are
   left out and counted. Picks are kept for the sessions of the plan's own program only. */
function cleanPlan(raw, known) {
  const p = obj(raw), day = obj(p.day), gym = obj(p.gym), sea = obj(p.season), picksIn = obj(gym.picks)
  const prog = gym.program ? normProgram(gym.program, {known}) : null
  let dropped = prog && known ? Math.max(0, exCount(normProgram(gym.program)) - exCount(prog)) : 0
  const picks = {}
  for (const S of sessionsOf({program: prog})) {
    const c = cleanPicks(picksIn[S.id], known)
    picks[S.id] = c.list
    dropped += c.dropped
  }
  const areas = AREA_IDS.filter(id => arr(p.areas).includes(id))
  const goals = {}, plans = {}
  for (const a of LIFE) {
    const g = obj(p.goals)[a.id]
    if (typeof g === 'string' && a.goals.some(x => x[0] === g)) goals[a.id] = g
    const t = str(obj(p.plans)[a.id], 160)
    if (t) plans[a.id] = t
  }
  const prio = [0, 1, 2].map(i => str(arr(sea.prio)[i], 60)), name = str(sea.name, 40)
  const plan = {
    who: str(p.who, 160),
    rules: cleanLines(p.rules),
    wont: cleanLines(p.wont),
    day: {
      wake: clockOk(day.wake) ? day.wake : null,
      bed: clockOk(day.bed) ? day.bed : null,
      trainAt: clockOk(day.trainAt) ? day.trainAt : null,
      trainDays: Array.isArray(day.trainDays) ? WEEK.filter(d => day.trainDays.includes(d)).sort() : null,
    },
    areas, goals, plans,
    season: name || prio.some(Boolean) ? {name: name || 'Build momentum', prio} : null,
    priority: str(p.priority, 60),
    money: p.money === true,
    lifting: str(p.lifting, 80),
    kept: [...new Set(arr(p.kept).filter(id => typeof id === 'string' && Object.hasOwn(EXP, id)))],
    gym: {
      goal: pickOne(GOALS, gym.goal), equip: pickOne(EQUIPS, gym.equip), level: pickOne(LEVELS, gym.level),
      picks,
    },
  }
  // the default A/B is not written out: a plan without `program` means it
  if (prog) plan.gym.program = prog
  return {plan, dropped}
}

/* ---------- build ---------- */

const weekKey = () => key(monday(fromKey(runKey())))

// the plan as the state holds it now, in the bundle's shape
function currentPlan() {
  const C = state.char || {}, P = state.profile || {}, g = obj(state.gym), s = obj(state.season)
  const kept = arr(state.exps).filter(x => x && x.kept && EXP[x.id]).map(x => x.id)
  return cleanPlan({
    who: C.who, rules: C.rules, wont: C.wont,
    day: {wake: P.wake, bed: P.bed, trainAt: C.trainAt, trainDays: C.trainDays},
    areas: state.areas, goals: state.goals, plans: state.plans,
    season: {name: s.name, prio: s.prio},
    priority: obj(obj(state.week)[weekKey()]).pri,
    money: !!state.money,
    lifting: state.goal,
    kept,
    gym: {goal: g.goal, equip: g.equip, level: g.level, picks: g.picks, program: programIsOwn() ? program() : null},
  }).plan
}

/** The shareable file: {fmt, kind, app, created, plan}. Holds the plan only (see the table above). */
export function buildPlanBundle() {
  return {fmt: PLAN_FMT, kind: PLAN_KIND, app: 'Peak System', created: key(new Date()), plan: currentPlan()}
}

/** File name for a bundle made today: peak-plan-YYYY-MM-DD.json */
export function planFileName(now = new Date()) { return `peak-plan-${key(now)}.json` }

/* ---------- parse ---------- */

/**
 * Read a shared file. → {ok: true, bundle, dropped} or {error: 'a sentence for the person'}.
 * Strict about `kind` and `fmt`, tolerant of extra fields (they are ignored), and every string
 * and list is cut to the app's own bounds. opts.known(id) → false drops a pick whose exercise
 * this library does not have; `dropped` counts them.
 */
export function parsePlanBundle(text, {known} = {}) {
  if (typeof text !== 'string' || !text.trim()) return {error: 'That file is empty.'}
  if (text.length > PLAN_MAX_BYTES) return {error: 'That file is too large to be a plan.'}
  let data = null
  try { data = JSON.parse(text) } catch { return {error: 'That file is not a Peak System plan: it is not readable JSON.'} }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {error: 'That file is not a Peak System plan.'}
  if (data.kind !== PLAN_KIND) {
    if (data.opengym_plan) return {error: 'That is an openGym routine file. Peak System plans are a different format.'}
    if (typeof data.profile === 'object' || typeof data.log === 'object') return {error: 'That is a full backup, not a plan. Restore it with “Restore a backup” on Settings.'}
    return {error: 'That file is not a Peak System plan.'}
  }
  if (!Number.isInteger(data.fmt) || data.fmt < 1) return {error: 'That plan file is damaged: it has no format number.'}
  if (data.fmt > PLAN_FMT) return {error: 'That plan was made by a newer version of Peak System. Update this app, then import it again.'}
  if (!data.plan || typeof data.plan !== 'object' || Array.isArray(data.plan)) return {error: 'That plan file is damaged: there is no plan inside.'}
  const {plan, dropped} = cleanPlan(data.plan, known)
  const created = typeof data.created === 'string' && /^\d{4}-\d\d-\d\d$/.test(data.created) ? data.created : ''
  return {ok: true, bundle: {fmt: PLAN_FMT, kind: PLAN_KIND, app: 'Peak System', created, plan}, dropped}
}

/* ---------- merge ---------- */

const linesIn = (list, t) => list.some(r => same(r.t) === same(t))
const pickTxt = p => p.rx || `${p.sets} × ${p.reps || (p.sec ? p.sec + ' s' : 10)}${p.hi ? '–' + p.hi : ''}`
const daysTxt = td => WEEK.filter(d => td.includes(d)).map(d => DN[d]).join(', ') || 'none'

/* What the plan becomes when `inc` is merged into (or replaces) `cur`. Pure.
   Merge: lists grow, single values are taken only where there is none; the day shape (times and
   training days always have a value) is taken only before setup. Replace: the shared plan as it is. */
function nextPlan(cur, inc, replace, fresh) {
  if (replace) {
    const n = JSON.parse(JSON.stringify(inc))
    for (const f of ['wake', 'bed', 'trainAt', 'trainDays']) if (n.day[f] == null) n.day[f] = cur.day[f]
    if (!n.areas.length) n.areas = cur.areas.slice()
    n.kept = cur.kept
    return n
  }
  const n = JSON.parse(JSON.stringify(cur))
  for (const kind of ['rules', 'wont']) for (const r of inc[kind]) if (!linesIn(n[kind], r.t) && n[kind].length < MAX_LINES) n[kind].push({...r})
  n.areas = AREA_IDS.filter(id => cur.areas.includes(id) || inc.areas.includes(id))
  if (!n.who) n.who = inc.who
  if (fresh) for (const f of ['wake', 'bed', 'trainAt', 'trainDays']) if (inc.day[f] != null) n.day[f] = inc.day[f]
  for (const a of AREA_IDS) {
    if (!n.goals[a] && inc.goals[a]) n.goals[a] = inc.goals[a]
    if (!n.plans[a] && inc.plans[a]) n.plans[a] = inc.plans[a]
  }
  if (!n.season && inc.season) n.season = inc.season
  if (!n.priority) n.priority = inc.priority
  if (inc.money) n.money = true
  if (!n.lifting) n.lifting = inc.lifting
  for (const f of ['goal', 'equip', 'level']) if (!n.gym[f]) n.gym[f] = inc.gym[f]
  // a program is taken only by someone still on the default A/B; their picks for sessions it does not have go
  if (!n.gym.program && inc.gym.program) n.gym.program = JSON.parse(JSON.stringify(inc.gym.program))
  const mine = n.gym.picks
  n.gym.picks = {}
  for (const {id} of sessionsOf(n.gym)) {
    const list = n.gym.picks[id] = arr(mine[id])
    for (const p of arr(inc.gym.picks[id])) if (!list.some(x => x.id === p.id) && list.length < MAX_PICKS) list.push({...p})
  }
  return n
}

/* The difference between two plans as rows for a confirm screen:
   {k, label, add: [text], drop: n}  (add: what arrives or changes, drop: lines of yours that go). */
function planRows(cur, next, nameOf) {
  const n = nums(), rows = []
  const row = (k, label, add, drop = 0) => { if (add.length || drop) rows.push({k, label, add, drop}) }
  const name = id => (nameOf && nameOf(id)) || nameOfEx(id) || `Exercise ${id}`
  for (const [kind, label] of [['rules', 'His rules'], ['wont', 'What he won’t do']]) {
    row(kind, label,
      next[kind].filter(r => !linesIn(cur[kind], r.t)).map(r => cfill(r.t, n)),
      cur[kind].filter(r => !linesIn(next[kind], r.t)).length)
  }
  row('areas', 'Areas',
    next.areas.filter(a => !cur.areas.includes(a)).map(a => AREA[a].t),
    cur.areas.filter(a => !next.areas.includes(a)).length)
  if (next.who !== cur.who) row('who', 'Who you’re becoming', next.who ? [next.who] : [], next.who ? 0 : 1)
  const d = []
  if (next.day.wake && next.day.wake !== cur.day.wake) d.push(`Wake up ${clock(next.day.wake, 0).txt}`)
  if (next.day.bed && next.day.bed !== cur.day.bed) d.push(`In bed ${clock(next.day.bed, 0).txt}`)
  if (next.day.trainAt && next.day.trainAt !== cur.day.trainAt) d.push(`Train at ${clock(next.day.trainAt, 0).txt}`)
  if (next.day.trainDays && String(next.day.trainDays) !== String(cur.day.trainDays)) d.push(`Training days: ${daysTxt(next.day.trainDays)}`)
  row('day', 'His day', d)
  const goals = [], plans = []
  let gDrop = 0, pDrop = 0
  for (const a of LIFE) {
    const g = next.goals[a.id], t = next.plans[a.id]
    if (g !== cur.goals[a.id]) { if (g) goals.push(`${a.t}: ${fill(a.goals.find(x => x[0] === g)[1], n)}`); else gDrop++ }
    if (t !== cur.plans[a.id]) { if (t) plans.push(`${a.t}: ${t}`); else pDrop++ }
  }
  row('goals', 'Goals', goals, gDrop)
  row('plans', 'If-then plans', plans, pDrop)
  if (JSON.stringify(next.season) !== JSON.stringify(cur.season)) {
    row('season', 'Season', next.season ? [[next.season.name].concat(next.season.prio.filter(Boolean)).join(' · ')] : [], next.season ? 0 : 1)
  }
  if (next.priority !== cur.priority) row('priority', 'This week’s priority', next.priority ? [next.priority] : [], next.priority ? 0 : 1)
  if (next.money !== cur.money) row('money', 'Week', next.money ? ['Money check on Sunday evening'] : [], next.money ? 0 : 1)
  if (next.lifting !== cur.lifting) row('lifting', 'Lifting goal', next.lifting ? [next.lifting] : [], next.lifting ? 0 : 1)
  const gy = []
  let gyDrop = 0
  for (const [f, list, label] of [['goal', GOALS, 'Goal'], ['equip', EQUIPS, 'Equipment'], ['level', LEVELS, 'Level']]) {
    if (next.gym[f] === cur.gym[f]) continue
    if (next.gym[f]) gy.push(`${label}: ${labelOf(list, next.gym[f])}`)
    else gyDrop++
  }
  row('gym', 'Gym', gy, gyDrop)
  if (JSON.stringify(next.gym.program || null) !== JSON.stringify(cur.gym.program || null)) {
    const P = progOf(next.gym)
    row('program', 'Program', [`${P.name}: ${P.sessions.map(S => S.t).join(', ')}`])
  }
  // extras per session, for the sessions of the program that will be in force, then for those that go with the old one
  const gone = sessionsOf(cur.gym).filter(S => !sessionsOf(next.gym).some(x => x.id === S.id))
  for (const S of [...sessionsOf(next.gym), ...gone]) {
    const c = arr(cur.gym.picks[S.id]), x = arr(next.gym.picks[S.id])
    row('picks' + S.id, `${S.t} extras`,
      x.filter(p => !c.some(q => q.id === p.id)).map(p => `${name(p.id)}, ${pickTxt(p)}`),
      c.filter(p => !x.some(q => q.id === p.id)).length)
  }
  const changes = rows.reduce((t, r) => t + r.add.length + r.drop, 0)
  return {rows, changes, nothing: !changes}
}

const planOf = bundle => cleanPlan(bundle && bundle.plan).plan

/**
 * What importing `bundle` would add or change, without doing it.
 * → {rows: [{k, label, add: [text], drop: n}], changes, nothing, replace}
 * opts.replace: preview "Replace my plan" instead of a merge. opts.nameOf(id): exercise names for picks.
 */
export function previewPlanMerge(bundle, {replace = false, nameOf} = {}) {
  const cur = currentPlan(), next = nextPlan(cur, planOf(bundle), replace, !state.setup)
  return Object.assign(planRows(cur, next, nameOf), {replace: !!replace})
}

/**
 * Merge a shared plan into the state and save. By default nothing the person has is changed:
 * rules and won'ts they do not have yet are added (text compared without case), areas are added,
 * goals, if-then plans, the who-statement, season, week priority, lifting goal and Gym choices are
 * taken only where they have none, the day's times and training days only before setup, a program
 * only while theirs is the default A/B, and picks are merged per session without duplicates. With {replace: true} the shared plan replaces theirs
 * (logs, measurements and everything else outside the plan stay as they are).
 * → the same summary as previewPlanMerge(), for what was changed.
 */
export function mergePlan(bundle, {replace = false, nameOf} = {}) {
  const cur = currentPlan(), next = nextPlan(cur, planOf(bundle), replace, !state.setup)
  const out = Object.assign(planRows(cur, next, nameOf), {replace: !!replace})
  if (out.nothing) return out
  const changed = k => out.rows.some(r => r.k === k)

  const C = state.char
  for (const kind of ['rules', 'wont']) {
    if (!changed(kind)) continue
    if (replace) C[kind] = next[kind].map(r => ({...r}))
    else for (const r of next[kind]) if (!linesIn(C[kind], r.t)) C[kind].push({...r})
  }
  if (changed('areas')) state.areas = next.areas.slice()
  if (changed('who')) C.who = next.who
  if (changed('day')) {
    if (next.day.wake) state.profile.wake = next.day.wake
    if (next.day.bed) state.profile.bed = next.day.bed
    if (next.day.trainAt) C.trainAt = next.day.trainAt
    if (next.day.trainDays) C.trainDays = next.day.trainDays.slice()
  }
  for (const [k, f] of [['goals', 'goals'], ['plans', 'plans']]) {
    if (!changed(k)) continue
    state[f] = obj(state[f])
    for (const a of AREA_IDS) {
      if (next[f][a] === cur[f][a]) continue
      if (next[f][a]) state[f][a] = next[f][a]
      else delete state[f][a]
    }
  }
  if (changed('season')) {
    if (next.season) {
      state.season = Object.assign(state.season || {}, {
        name: next.season.name,
        start: (state.season && state.season.start) || key(monday(new Date())),
        prio: next.season.prio.slice(),
      })
    } else delete state.season
  }
  if (changed('priority')) {
    const mk = weekKey()
    state.week = obj(state.week)
    state.week[mk] = Object.assign(state.week[mk] || {}, {pri: next.priority})
  }
  if (changed('money')) state.money = next.money
  if (changed('lifting')) state.goal = next.lifting
  const picks = out.rows.some(r => /^picks/.test(r.k))
  if (changed('gym') || changed('program') || picks) {
    const g = state.gym && typeof state.gym === 'object' && !Array.isArray(state.gym) ? state.gym : (state.gym = {})
    for (const f of ['goal', 'equip', 'level']) {
      if (next.gym[f] === cur.gym[f]) continue
      if (next.gym[f]) g[f] = next.gym[f]
      else delete g[f]
    }
    if (changed('program')) {
      if (next.gym.program) g.program = JSON.parse(JSON.stringify(next.gym.program))
      else delete g.program
    }
    if (picks || changed('program')) {
      // rows the person already has keep every field they carry; only new ids are appended
      const old = obj(g.picks)
      g.picks = {}
      for (const s of Object.keys(next.gym.picks)) {
        const have = arr(old[s])
        g.picks[s] = next.gym.picks[s].map(p => have.find(x => x && x.id === p.id) || {...p})
      }
    }
  }
  save()
  return out
}

/* ---------- print ---------- */

// The plan's own day, without what the last weeks changed about it: a date far enough ahead that
// adapt() sees no logs, no experiment and no moved session (it looks back four weeks at most).
function templateDay(train) {
  const td = state.char.trainDays || [], on = state.areas.includes('train')
  for (let i = 35; i < 42; i++) {
    const k = key(addDays(new Date(), i)), is = on && td.includes(fromKey(k).getDay())
    if (is === train) return k
  }
  return null
}

function timeline(k, n) {
  const p = dayPlan(n, k)
  return p.items.map(x => {
    // the people step can name a person, and the meals carry grams worked out from body weight
    const social = x.id === 'social', meal = ['breakfast', 'lunch', 'dinner'].includes(x.id)
    return {
      id: x.id, area: x.area, m: x.m,
      time: clock(pad(Math.floor(x.m / 60)) + ':' + pad(x.m % 60), 0).txt,
      label: social ? 'Reach out to one person' : x.label,
      do: social ? 'Message, call or see a friend.' : meal ? '' : x.do,
    }
  })
}

/**
 * Plain data for the printable page. Weights are personal, so lifts are printed as sets × rep
 * range, never kg. opts.nameOf(id) gives exercise names for the picks (the library is not loaded here).
 */
export function planPrintModel({nameOf} = {}) {
  const n = nums(), C = state.char, cur = currentPlan(), prog = programCardModel()
  const name = id => (nameOf && nameOf(id)) || nameOfEx(id) || `Exercise ${id}`
  const trains = state.areas.includes('train') && C.trainDays.length > 0
  const tk = trains ? templateDay(true) : null, rk = templateDay(false)
  const days = []
  if (tk) days.push({k: 'train', title: 'Training day', sub: daysTxt(C.trainDays), items: timeline(tk, n)})
  if (rk) days.push({k: 'rest', title: tk ? 'Rest day' : 'Every day', sub: tk ? daysTxt(WEEK.filter(d => !C.trainDays.includes(d))) : '', items: timeline(rk, n)})
  // the sessions in the program's own order, not the order they come up in
  const cols = program().sessions.map(S => prog.sessions.find(c => c.session === S.id))
  return {
    title: 'The plan',
    app: 'Peak System',
    created: key(new Date()),
    who: cur.who,
    days,
    week: {
      days: WEEK.map(d => ({d, label: DN[d], train: trains && C.trainDays.includes(d)})),
      daysTxt: trains ? daysTxt(C.trainDays) : '',
      trainAt: trains ? clock(C.trainAt, 0).txt : '',
      sub: trains ? `${daysTxt(C.trainDays)} at ${clock(C.trainAt, 0).txt} · ${rotationTxt()}` : rotationTxt(),
      program: prog.own ? prog.name : '',
      sessions: cols.map(c => ({
        session: c.session, title: c.title, sub: c.sub,
        // the program's own sets and range, not today's capacity-adjusted target, and no kg
        main: c.main.map(m => {
          const p = sessionOf(c.session).main.find(x => x.id === m.id) || m.target
          return {slot: m.id, ex: m.ex, rx: `${p.sets} × ${p.lo}–${p.hi}`}
        }),
        acc: c.acc.map(a => ({name: a.name, rx: a.sr})),
        picks: arr(cur.gym.picks[c.session]).map(p => ({id: p.id, name: name(p.id), rx: pickTxt(p)})),
      })),
      rulesTitle: prog.rulesTitle,
      rules: prog.rules,
    },
    rules: cur.rules.map(r => cfill(r.t, n)),
    wont: cur.wont.map(r => cfill(r.t, n)),
    areas: LIFE.filter(a => cur.areas.includes(a.id)).map(a => ({
      id: a.id, title: a.t,
      goal: fill(goalOf(a)[1], n),
      plan: cur.plans[a.id] || '',
    })),
    season: cur.season ? {name: cur.season.name, prio: cur.season.prio.filter(Boolean)} : null,
    priority: cur.priority,
    money: cur.money,
    lifting: cur.lifting,
    gym: cur.gym.goal || cur.gym.equip || cur.gym.level ? {
      goal: labelOf(GOALS, cur.gym.goal), equip: labelOf(EQUIPS, cur.gym.equip), level: labelOf(LEVELS, cur.gym.level),
    } : null,
  }
}

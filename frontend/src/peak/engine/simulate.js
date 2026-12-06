// Simulation: a definition run forward before it guides anyone (docs/ENGINE_PLAN.md section 6).
//
//   simulate(config, person, model, {weeks = 12, from = today, base, loadOf, plays})
//     → {weeks, from, week1, budget, series, returns, outcomes, firstBenefits, flags, readiness, …}
//
// Pure and deterministic: everything it uses is passed in, nothing reads or writes the state, so
// rehearsal (engine/tune.js), the weekly review and the Mentor's tools can all call it on any
// definition, real or hypothetical. The caller that has a state passes what the person's logs say
// (engine/calibrate.js observed()): `base`, the baselines of peak/sim.js simBase().
//
// Where every number comes from
//   the week          engine/schedule.js weekSchedule() and weekBudget(): the 168 hours
//   training fit      engine/plan.js trainClash(): work hours, and two hours before bed
//   recovery          peak/cap.js sleepPoints() and CAP_RULES: the app's own Recover rule
//   hard sets         the program in force (engine/program.js buildProgram); per muscle only with
//                     the exercise dataset's loadOf passed in (it stays out of the first chunk)
//   energy            kcal − need, 7,700 kcal per kg (PLAN_BOUNDS.kcalPerKg); need is Mifflin-St
//                     Jeor × activity (engine/plan.js energy()), plus model.needAdj once calibrated
//   weight range      the need estimate may be off by SIM_RULES.needRange kcal a day either way
//                     (the same ±300 calibration allows itself; half that once this person's own
//                     weight trend has been used), so the range is point ± range × 7 / 7,700 kg a
//                     week and widens linearly. An assumption about the estimate, stated as one.
//   adherence         prior(w) = clamp(policy.adherence − 0.05 × over(w), 0.3, 0.95), where
//                     over(w) = max(0, extra − policy.newPerWeek × w) and extra is the number of
//                     areas started beyond the three a plan begins with (PLAN_BOUNDS.areas.start)
//                     that the person is not known to keep already. 0.05 is one notch of the
//                     follow-through setting (POLICY_BOUNDS.adherence.step). Once calibrated, a
//                     step's own rate (model.adherence[stepId]) replaces the prior.
//   outcomes          the curves of peak/sim.js simAt(), for the levers the definition turns on,
//                     each scaled by expected follow-through ÷ 0.8 (that model's own assumption)
//   first benefits    a play's `first` (areas' plays); for the levers, the day the curve's low
//                     estimate reaches one time constant (63% of its plateau)
//   sleep trades      hours bought = (usual − traded) × nights; the cost is the guide's own
//                     sentences (peak/data.js), then the person's own days (model.short)
//   readiness         readinessOf() below
//   goals             never judged. A goal the person set (isGoalPath) is no flag's to fix, and a gap
//                     between a goal and where the plan's arithmetic lands is reported as the area
//                     gave it (`gaps`), at most as a note: rehearsal judges the week, not the goal
//   KPIs              the chosen lead measures (areas.direction.kpis, each an area's `kpis` entry):
//                     the expected hit rate a week is the adherence of the step behind each
import { key, addDays, fromKey, toMin, hm, clock } from '../util.js'
import { HABITS, AREAS as GUIDE_AREAS } from '../data.js'
import { SIM, SIM_FOLLOW, SIM_ASSUMED, simAt } from '../sim.js'
import { sleepPoints, CAP_RULES } from '../cap.js'
import { MAJOR } from '../gymrec.js'
import { M2S } from '../run.js'
import { AREAS, area } from './areas/index.js'
import { STEP_DONE } from './areas/base.js'
import { normProfile, normPolicy, isTime } from './person.js'
import { PLAN_BOUNDS } from './bounds.js'
import { energy, trainClash, geo } from './plan.js'
import { PATHS, getPath, checkChanges } from './config.js'
import { weekSchedule, weekBudget, areaOrder } from './schedule.js'
import { nightOf, tradeOn, mealsOf, relTo, hhmm } from './clock.js'
import { buildProgram } from './program.js'

/** Every constant the simulation adds to what the rest of the app already defines. */
export const SIM_RULES = {
  weeks: 12,                    // the default horizon
  changeWeeks: 4,               // a change is simulated over four weeks
  earlyDays: 14,                // a first benefit inside this many days is an early win
  calibratedAt: 14,             // logged days before the person's own rates replace the priors
  needRange: 300,               // kcal a day the need estimate may be off, before calibration
  needRangeCal: 150,            // and once the person's own weight trend has been used
  adherence: {lo: .3, hi: .95, perExtra: .05},
  lateBed: 30,                  // minutes late to bed, on the median, before it is flagged
  setsTarget: 10,               // hard sets per muscle a week: the guide's working target
  readiness: {warn: 8, noFree: 10, slow: 10, keptRef: .8, blockCap: 40},
}

/** The line every projection is shown with. */
export const NOTE = 'Estimates, not promises: research averages and arithmetic on your own numbers, at the follow-through shown.'

const PB = PLAN_BOUNDS
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const fin = v => typeof v === 'number' && Number.isFinite(v)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const r1 = v => Math.round(v * 10) / 10 + 0
const r2 = v => Math.round(v * 100) / 100 + 0
const rTo = (v, s) => Math.round(v / s) * s
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b)
const at12 = t => clock(t, 0).txt
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const STEP_ID = /^[a-z][a-z0-9_-]{0,23}$/
const LEVELS = ['block', 'warn', 'note']
const plain = s => String(s).replace(/<[^>]+>/g, '')
const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const dayList = ds => {
  const u = [...new Set(ds)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DN[d])
  return u.length === 7 ? 'every day' : u.length < 2 ? u.join('') : u.slice(0, -1).join(', ') + ' and ' + u[u.length - 1]
}
const isOn = (cfg, id) => obj(obj(cfg.areas)[id]).on === true
const calibrated = model => fin(obj(model).n) && model.n >= SIM_RULES.calibratedAt

/* ---------- goals: what rehearsal never touches ---------- */

const GOAL_PATHS = ['areas.direction.mission', 'areas.direction.goals', 'areas.direction.kpis', 'areas.direction.paths', 'areas.career.shots']
const GOAL_KEY = /^(mission|goals?|shots|kpis|stretch|target|ambition)/i
/** True for a value that is the person's aim rather than the way there: Direction's mission,
    goals, KPIs and paths, the weekly number of shots, and any value whose own name starts with
    goal, target, mission, shots, stretch or ambition. No remedy of rehearsal changes one, in
    either direction, and a flag on one is never more than a note. */
export function isGoalPath(path) {
  if (typeof path !== 'string') return false
  return GOAL_PATHS.includes(path) || GOAL_KEY.test(path.split('.').pop())
}

/* ---------- KPIs ---------- */

// the step whose follow-through stands behind a check-in field
const FIELD_STEP = {out: 'out', train: 'train', blocks: 'focus', caf: 'caf', phone: 'phone', skin: 'skin', social: 'social', protein: 'dinner', crea: 'breakfast', drinks: 'drinks'}

/** The KPIs a definition tracks, by the rule engine/kpi.js uses for the running plan (chosen()):
    the ids in areas.direction.kpis that the areas which are on offer; with none chosen, the first
    KPI of each area in the order the week is paid out; five at most. A KPI whose target the
    definition cannot give is not offered. → [{id, t, area, unit, from}]. Pure, so a draft can be
    asked too; pass opts.kpis to simulate() to use another list. */
export function kpisOf(config, person) {
  const cfg = obj(config), offered = []
  for (const a of AREAS) {
    if (!a.built || !isOn(cfg, a.id)) continue
    for (const k of Array.isArray(a.kpis) ? a.kpis : []) {
      let t = null
      try { t = k.target(cfg) } catch { /* no target: not offered */ }
      if ((t === true || (fin(t) && t >= 0)) && !offered.some(x => x.id === k.id)) offered.push({id: k.id, t: k.t, area: a.id, unit: k.unit || '', from: k.from})
    }
  }
  const ids = getPath(cfg, 'areas.direction.kpis')
  const own = (Array.isArray(ids) ? ids : []).map(id => offered.find(k => k.id === id)).filter(Boolean).slice(0, 5)
  if (own.length) return own
  const out = []
  for (const id of areaOrder(cfg, normProfile(person))) {
    const first = offered.find(k => k.area === id)
    if (first && out.length < 5) out.push(first)
  }
  return out
}
// the planned step whose adherence is a KPI's expected hit rate, or '' (then: the plan as a whole)
function kpiStep(k, steps) {
  const f = obj(k.from), has = id => typeof id === 'string' && steps.some(x => x.id === id)
  if (has(f.step)) return f.step
  if (typeof f.measure === 'string' && has(M2S[f.measure])) return M2S[f.measure]
  if (typeof f.field === 'string') {
    if (has(FIELD_STEP[f.field])) return FIELD_STEP[f.field]
    const own = Object.keys(STEP_DONE).find(id => STEP_DONE[id].field === f.field && has(id))
    if (own) return own
  }
  return ''
}

/* ---------- the baselines ---------- */

/** The baselines the outcome curves start from: what the caller observed (peak/sim.js simBase()),
    with what that module assumes wherever nothing was logged. `assumed` lists what was assumed. */
export function baseOf(person, given) {
  const p = normProfile(person), g = obj(given), assumed = []
  const pick = (k, n, def) => {
    if (fin(g[k]) && (n === null || g[n] > 0 || g[n] === undefined)) return g[k]
    assumed.push(k)
    return def
  }
  const regular = p.training.level === 'regular'
  return {
    sleep: pick('sleep', 'sleepN', SIM_ASSUMED.sleep), sleepN: fin(g.sleepN) ? g.sleepN : 0,
    energy: pick('energy', 'enN', SIM_ASSUMED.energy), enN: fin(g.enN) ? g.enN : 0,
    mood: pick('mood', 'moN', SIM_ASSUMED.mood), moN: fin(g.moN) ? g.moN : 0,
    drinksWk: fin(g.drinksWk) ? g.drinksWk : SIM_ASSUMED.drinksWk,
    lateCaf: fin(g.lateCaf) ? g.lateCaf : SIM_ASSUMED.lateCaf,
    kg: fin(g.kg) && g.kg > 0 ? g.kg : fin(p.body.kg) ? p.body.kg : SIM_ASSUMED.kg,
    // someone who says they train regularly is taken to be doing their planned days already
    sessions: fin(g.sessions) ? g.sessions : regular ? p.training.daysPerWeek : 0,
    novice: typeof g.novice === 'boolean' ? g.novice : !regular,
    assumed,
  }
}

/* ---------- steps and adherence ---------- */

/** What the definition asks for in its first week: [{id, area, n}], n = times that week. The core
    steps are the ones Today's day plan has (peak/char.js dayPlan); every other area adds its own
    through its steps() face. `week` is weekSchedule()'s seven days. */
export function plannedSteps(config, person, week) {
  const cfg = obj(config), p = normProfile(person), steps = new Map()
  const add = (id, areaId) => {
    const s = steps.get(id) || {id, area: areaId, n: 0}
    s.n++
    steps.set(id, s)
  }
  for (const d of Array.isArray(week) ? week : []) {
    const night = nightOf(cfg, d.day)
    for (const id of ['wake', 'out', 'caf']) add(id, id === 'wake' ? 'sleep' : 'focus')
    for (const b of d.blocks) {
      if (b.kind === 'meal') add(b.id, 'fuel')
      else if (b.kind === 'train' && b.area === 'train') add(b.id, 'train')
      else if (b.kind === 'focus' && b.area === 'focus') add(b.id, 'focus')
      else if (b.kind === 'read') add('read', b.area)
    }
    if (isOn(cfg, 'looks')) add('skin', 'looks')
    if (isOn(cfg, 'people')) add('social', 'people')
    if (isOn(cfg, 'limits')) add('drinks', 'limits')
    for (const id of ['wind', 'phone', 'bed']) add(id, 'sleep')
    for (const a of AREAS) {
      if (a.core || !isOn(cfg, a.id)) continue
      let list = []
      try { list = a.steps(cfg, d.day, {person: p, dow: d.dow, wake: night ? night.wake : '07:00', bed: night ? night.bed : '23:00'}) } catch { /* a faulty area asks for nothing */ }
      for (const s of Array.isArray(list) ? list : []) if (s && typeof s.id === 'string' && STEP_ID.test(s.id)) add(s.id, a.id)
    }
  }
  return [...steps.values()]
}

/** The prior chance a step is done in week w (1-based), before the person's own rate is known:
    clamp(adherence − 0.05 × max(0, extra − newPerWeek × w), 0.3, 0.95). Never rises with `extra`,
    never falls with `w` or `newPerWeek`. */
export function priorAdherence(policy, extra, w = 1) {
  const pol = normPolicy(policy), A = SIM_RULES.adherence
  const over = Math.max(0, (fin(extra) ? extra : 0) - pol.newPerWeek * Math.max(1, w))
  return clamp(Math.round((pol.adherence - A.perExtra * over) * 1000) / 1000, A.lo, A.hi)
}

// the areas a definition works on, in the order the week is paid out, and how many start beyond
// the plan's base that the person is not already keeping
function starts(cfg, p, model, steps) {
  const order = areaOrder(cfg, p).filter(id => isOn(cfg, id)), cal = calibrated(model), rates = obj(obj(model).adherence)
  const kept = id => cal && steps.some(s => s.area === id && fin(rates[s.id]))
  const news = order.filter(id => !kept(id))
  return {on: order, news, extra: Math.max(0, news.length - PB.areas.start)}
}

/* ---------- training ---------- */

/** The nearest start time to the one planned at which a session fits: outside fixed or shift work
    hours and the commute (the work hours alone when nothing else fits), ending two hours before
    bed. With mealAfter, a meal must also start after it. → 'HH:MM' or null when no time fits. */
export function trainSlot(config, person, {minutes, mealAfter = false} = {}) {
  const cfg = obj(config), p = normProfile(person), t = obj(cfg.train), s = obj(cfg.sleep)
  if (!isTime(s.wake) || !isTime(s.bed) || !Array.isArray(t.days)) return null
  const len = fin(minutes) ? minutes : t.minutes
  if (!fin(len)) return null
  const g = geo(s), cur = isTime(t.at) ? g.rel(toMin(t.at)) : 0
  const fed = at => !mealAfter || t.days.every(dow => {
    const end = relTo(s.wake, at) + len
    return mealsOf(Object.assign({}, cfg, {train: Object.assign({}, t, {at, minutes: len})}), dow).some(m => relTo(s.wake, m.at) >= end)
  })
  for (const commute of [true, false]) {
    let best = null
    for (let m = 0; m + len <= g.awake; m += 15) {
      const at = hhmm(g.wake + m)
      if (trainClash(at, len, t.days, s, p, {commute}) || !fed(at)) continue
      const d = Math.abs(m - cur)
      if (!best || d < best.d || (d === best.d && m > best.m)) best = {at, d, m}
    }
    if (best) return best.at
  }
  return null
}

// the program in force, its sets a week and, with loadOf, its sets per major muscle
function loadOf_(cfg, weeks, loadOf) {
  const t = obj(cfg.train), n = Array.isArray(t.days) ? t.days.length : 0
  let prog = null
  try { prog = isObj(t.program) ? t.program : buildProgram(t) } catch { /* no program: no load */ }
  const order = prog && Array.isArray(prog.order) ? prog.order : [], byId = Object.fromEntries(((prog && prog.sessions) || []).map(s => [s.id, s]))
  const hard = s => (s.main || []).reduce((a, m) => a + (+m.sets || 0), 0) + (s.acc || []).filter(a => !a.sec).reduce((a, x) => a + (+x.sets || 0), 0)
  const series = []
  let i = 0
  for (let w = 1; w <= weeks; w++) {
    let sets = 0
    for (let k = 0; k < n && order.length; k++) sets += hard(byId[order[i++ % order.length]] || {})
    series.push({w, sets, sessions: n})
  }
  const out = {series, perSession: order.length ? Math.round(order.reduce((a, id) => a + hard(byId[id] || {}), 0) / order.length) : 0, muscles: null, name: prog ? prog.name : ''}
  if (typeof loadOf === 'function' && order.length && n) {
    const items = []
    for (const id of order) {
      const s = byId[id] || {}
      for (const m of s.main || []) if (m.exId) items.push({id: m.exId, sets: +m.sets || 0})
      for (const a of s.acc || []) if (!a.sec && Array.isArray(a.exIds) && a.exIds[0]) items.push({id: a.exIds[0], sets: +a.sets || 0})
    }
    try {
      const l = loadOf(items), k = n / order.length
      out.muscles = Object.fromEntries(MAJOR.map(m => [m, r1((l[m] || 0) * k)]))
    } catch { /* the dataset could not answer: sets per session only */ }
  }
  return out
}

/* ---------- the levers the definition turns on ---------- */

/** Which scenarios of peak/sim.js a definition turns on, and how fully: [{id, dose}].
      train3    training days ÷ 3, at most 1
      sleep8    the share of the gap from the person's usual sleep to 8 hours that the planned night closes
      protein   the Food area is on
      cafnoon   the definition has a caffeine cut-off
      light     the morning daylight step every day has
      steps     the step target is 8,000 or more
      creatine  a rule of the identity is measured by creatine */
export function leversOf(config, base) {
  const cfg = obj(config), t = obj(cfg.train), s = obj(cfg.sleep), out = []
  const n = Array.isArray(t.days) ? t.days.length : 0
  if (n) out.push({id: 'train3', dose: Math.min(1, n / 3)})
  const hours = fin(s.hours) ? s.hours : 0
  if (base.sleep < 8 && hours > base.sleep) out.push({id: 'sleep8', dose: clamp((Math.min(hours, 8) - base.sleep) / (8 - base.sleep), 0, 1)})
  if (isOn(cfg, 'fuel')) out.push({id: 'protein', dose: 1})
  if (isTime(s.caffeine)) out.push({id: 'cafnoon', dose: 1})
  out.push({id: 'light', dose: 1})
  if (fin(t.steps) && t.steps >= 8000) out.push({id: 'steps', dose: 1})
  if ((Array.isArray(obj(cfg.identity).rules) ? cfg.identity.rules : []).some(r => r && r.m === 'crea')) out.push({id: 'creatine', dose: 1})
  return out
}
// the steps whose follow-through carries each lever
const LEVER_STEPS = {train3: ['train'], sleep8: ['bed'], protein: ['breakfast', 'lunch', 'dinner'], cafnoon: ['caf'], light: ['out'], creatine: ['breakfast']}
const METRICS = ['sleep', 'energy', 'mood', 'strength']

// the first day a lever's low estimate reaches one time constant of its plateau on any metric a
// person feels, or null when its low estimate is nothing for this person
function leverFirst(id, sel, B, opts) {
  const without = new Set([...sel].filter(x => x !== id))
  const lo = t => { const a = simAt(sel, B, t, opts), b = simAt(without, B, t, opts); return METRICS.map(m => a[m][0] - b[m][0]) }
  const top = lo(3650)
  let first = null
  top.forEach((v, i) => {
    if (!(v > 1e-9)) return
    for (let t = 1; t <= 400; t++) {
      if (lo(t)[i] >= v * (1 - 1 / Math.E) - 1e-9) {
        if (first === null || t < first) first = t
        break
      }
    }
  })
  return first
}

/* ---------- plays ---------- */

/** The plays in place in a definition: the plays of the areas that are on which are already
    running. A play recorded as started (opts.started: {[playId]: day}, the playbook's record) is;
    otherwise the play's own on(def, state) test decides, asked of a state whose areas are the
    definition's own (so a draft is judged as if it were running; opts.state supplies the logs,
    and with none the logs are empty); a play without a test is in place when its start() has ops
    and each already holds. Pure when no state is passed. */
export function playsInPlace(config, person, {state = null, started = null} = {}) {
  const cfg = obj(config), out = [], rec = obj(started)
  const view = Object.assign({log: {}, done: {}}, obj(state), {areas: AREAS.filter(a => a.core && isOn(cfg, a.id)).map(a => a.id)})
  for (const a of AREAS) {
    if (!isOn(cfg, a.id)) continue
    let list = a.plays
    // an area whose plays depend on the definition says so through playsFor (a course being weighed)
    if (typeof a.playsFor === 'function') { try { list = a.playsFor(cfg, person) } catch { /* its fixed plays will do */ } }
    for (const pl of Array.isArray(list) ? list : []) {
      if (!isObj(pl) || typeof pl.start !== 'function') continue
      let inPlace = !!rec[pl.id]
      if (!inPlace && typeof pl.on === 'function') {
        try { inPlace = !!pl.on(cfg, view) } catch { /* a test that cannot answer: not in place */ }
      } else if (!inPlace) {
        let ops = []
        try { ops = pl.start(cfg, person) } catch { /* a play that cannot say what it starts is not in place */ }
        inPlace = Array.isArray(ops) && ops.length > 0 && ops.every(o => o && same(getPath(cfg, o.path), o.to))
      }
      if (inPlace) out.push(pl)
    }
  }
  return out
}
const PER_WEEK = {day: 7, week: 1, month: 12 / 52}

/* ---------- sleep trades ---------- */

// the guide's own sentences about short sleep, as it prints them (peak/data.js), without markup
function guideOnShortSleep() {
  const sleep = HABITS.find(h => h.id === 'sleep'), out = []
  const take = (list, re) => { const s = (list || []).find(x => re.test(x)); if (s) out.push(plain(s)) }
  take(sleep && sleep.pts, /at 6 hours/)
  take(sleep && sleep.pts, /after short sleep/)
  take((GUIDE_AREAS.find(a => /^Immunity/.test(a.t)) || {}).pts, /under 6 hours/)
  return out
}

function tradeOf(cfg, from, weeks, model) {
  const t = tradeOn(cfg, from), s = obj(cfg.sleep)
  if (!t || !isTime(s.wake) || !isTime(s.bed)) return null
  const usual = geo(s).awake ? (1440 - geo(s).awake) / 60 : s.hours
  const last = key(addDays(fromKey(from), weeks * 7 - 1)), end = t.until < last ? t.until : last
  const nights = Math.max(0, Math.round((fromKey(end) - fromKey(from)) / 864e5) + 1)
  const perNight = Math.max(0, usual - t.hours), short = obj(model).short
  const own = []
  // the person's own days: nights under 7 hours against longer ones (links.js), never as a cause
  if (t.hours < 7) {
    for (const k of ['energy', 'mood']) {
      const x = obj(short)[k]
      if (x && fin(x.short) && fin(x.usual)) own.push({k, short: x.short, usual: x.usual, n: x.n, of: x.of, clear: !!x.clear, text: `In your own days, ${k} the day after a night under 7 hours averaged ${x.short.toFixed(1)} of 5, against ${x.usual.toFixed(1)} after a longer one (${x.n} and ${x.of} days). A pattern in your logs, not proof of cause.`})
    }
  }
  return {hours: t.hours, usual: r2(usual), until: t.until, play: t.play, why: t.why || '', nights, perNight: r2(perNight), bought: r1(perNight * nights), cost: guideOnShortSleep(), own}
}

/* ---------- readiness ---------- */

/** Readiness, 0 to 100, from a simulation's own flags and numbers:
      100 − 8 for each warning − 10 when a day has no free time − 10 when nothing pays inside two
      weeks − one point for each point the expected share of the plan kept is under 80%;
      a definition with a blocking flag scores at most 40.
    → {score, parts: [{id, t, minus}]} with the largest deductions first. */
export function readinessOf({flags = [], kept = SIM_RULES.readiness.keptRef} = {}) {
  const R = SIM_RULES.readiness, parts = []
  const warns = flags.filter(f => f.level === 'warn'), blocks = flags.filter(f => f.level === 'block')
  if (warns.length) parts.push({id: 'warn', t: warns.length === 1 ? 'One warning' : `${warns.length} warnings`, minus: R.warn * warns.length})
  if (flags.some(f => f.id === 'no-free')) parts.push({id: 'no-free', t: 'A day with no free time', minus: R.noFree})
  if (flags.some(f => f.id === 'slow-pay')) parts.push({id: 'slow-pay', t: 'Nothing pays inside two weeks', minus: R.slow})
  const low = Math.max(0, Math.round((R.keptRef - kept) * 100))
  if (low) parts.push({id: 'kept', t: `About ${Math.round(kept * 100)}% of the plan expected to be kept`, minus: low})
  let score = clamp(100 - parts.reduce((a, x) => a + x.minus, 0), 0, 100)
  if (blocks.length && score > R.blockCap) {
    parts.push({id: 'block', t: blocks.length === 1 ? 'One thing has to be fixed first' : `${blocks.length} things have to be fixed first`, minus: score - R.blockCap})
    score = R.blockCap
  }
  return {score, parts: parts.sort((a, b) => b.minus - a.minus)}
}

/* ---------- the simulation ---------- */

// the definition path a block of the week comes from
function pathOf(b) {
  if (!b) return ''
  if (b.kind === 'sleep') return 'sleep.bed'
  if (b.kind === 'work' || b.kind === 'commute') return 'day.work'
  if (b.id === 'cardio') return 'train.cardio'
  if (b.kind === 'train' && b.area === 'train') return 'train.at'
  if (b.kind === 'meal') return 'food.meals'
  if (b.kind === 'focus' && b.area === 'focus') return 'day.focus'
  if (b.kind === 'read') return 'day.read'
  return `areas.${b.area}.on`
}
const fixedBlock = b => !!b && (b.kind === 'sleep' || b.kind === 'work' || b.kind === 'commute' || !!b.fixed)

// an area's flag, outcome or series made safe to store and show
function cleanFlag(f, a, i) {
  if (!isObj(f) || typeof f.text !== 'string' || !f.text.trim()) return null
  // a flag about a goal, or one the area marks as a gap, is never more than a note
  const soft = f.gap === true || f.kind === 'gap' || isGoalPath(f.path)
  const out = {id: typeof f.id === 'string' && f.id ? f.id.slice(0, 40) : `${a.id}-${i + 1}`, level: soft ? 'note' : LEVELS.includes(f.level) ? f.level : 'note', path: typeof f.path === 'string' ? f.path.slice(0, 60) : `areas.${a.id}.on`, area: a.id, text: plain(f.text).slice(0, 300)}
  const fix = (Array.isArray(f.fix) ? f.fix : []).filter(o => isObj(o) && typeof o.path === 'string' && o.to !== undefined).slice(0, 4).map(o => ({path: o.path, to: o.to}))
  if (fix.length) out.fix = fix
  return out
}
// an area gives a figure either as a range ({lo, hi}, with `now`) or as one number ({value})
function cleanOutcome(o, a) {
  if (!isObj(o) || typeof o.id !== 'string') return null
  const one = fin(o.value), range = fin(o.lo) && fin(o.hi)
  if (!one && !range) return null
  const out = {
    id: (o.id.startsWith(a.id + '.') ? o.id : `${a.id}.${o.id}`).slice(0, 50), area: a.id, label: plain(o.label || o.id).slice(0, 90),
    now: fin(o.now) ? o.now : null, lo: range ? o.lo : o.value, hi: range ? o.hi : o.value, unit: typeof o.unit === 'string' ? o.unit.slice(0, 24) : '',
  }
  if (typeof o.text === 'string' && o.text) out.text = plain(o.text).slice(0, 300)
  if (o.estimate) out.estimate = true
  return out
}
// a series is [{w, v}] or a plain list of numbers, one a week from the first
function cleanSeries(s, weeks) {
  if (!Array.isArray(s)) return null
  const rows = s.every(fin) ? s.map((v, i) => ({w: i + 1, v})) : s
  const out = rows.filter(x => isObj(x) && fin(x.w) && fin(x.v)).slice(0, weeks + 1).map(x => Object.assign({w: x.w, v: x.v}, fin(x.lo) && fin(x.hi) ? {lo: x.lo, hi: x.hi} : null))
  return out.length ? out : null
}
// A gap between a goal and where the plan's arithmetic lands, as the area reported it. Nothing is
// computed here: goal, lands (a text, or a number with its unit) and the changes that would shorten
// it are the area's own. → {id, area, goal, lands, changes: [text], text} | null
function cleanGap(g, a, i) {
  if (!isObj(g)) return null
  const str = (v, n) => (typeof v === 'string' ? plain(v).trim().slice(0, n) : '')
  const goal = str(g.goal, 160) || str(g.t, 160) || str(g.label, 160)
  const at = g.lands !== undefined ? g.lands : g.at !== undefined ? g.at : g.value
  const lands = fin(at) ? `${at}${typeof g.unit === 'string' && g.unit ? ' ' + g.unit.slice(0, 24) : ''}` : str(at, 120)
  const text = str(g.text, 300)
  if (!goal || (!lands && !text)) return null
  const list = Array.isArray(g.changes) ? g.changes : Array.isArray(g.shorten) ? g.shorten : []
  const changes = list.map(c => (typeof c === 'string' ? str(c, 160) : isObj(c) ? str(c.t, 160) || str(c.text, 160) || str(c.title, 160) : '')).filter(Boolean).slice(0, 4)
  return {id: (typeof g.id === 'string' && g.id ? g.id : `${a.id}-gap-${i + 1}`).slice(0, 50), area: a.id, goal, lands, changes, text}
}
// one accumulating quantity → a row of `returns`
function returnRow(areaId, id, t, unit, perWeek, weeks, extra) {
  let u = unit, pw = perWeek
  if (u === 'minutes') { u = 'hours'; pw = perWeek / 60 }
  return Object.assign({
    area: areaId, id, t, unit: u, perWeek: r1(pw), atHorizon: r1(pw * weeks), atYear: r1(pw * 52),
    // the total on the horizon's own date for someone who starts a year from now
    ifStartedAYearLater: r1(pw * Math.max(0, weeks - 52)),
  }, extra)
}

/**
 * Run a definition forward.
 *   config   the definition (engine/config.js); person: the person model; model: state.engine.model or null
 *   opts.weeks  the horizon (12); opts.from: the first date, 'YYYY-MM-DD' (today)
 *   opts.base   the person's baselines from their logs (peak/sim.js simBase()); assumed when left out
 *   opts.loadOf lib/muscles.js loadOf, for sets per muscle (left out: sets per session only)
 *   opts.plays  the plays in place, from the playbook; or opts.playsFor(config) → the same, for a
 *               caller that simulates more than one definition (left out: playsInPlace())
 * → {weeks, from,
 *    week1: [{dow, day, blocks: [{id, area, kind, t, start: 'HH:MM' | null, minutes, fixed?}], free}],
 *    budget,                                   weekBudget(config, person, {from})
 *    series: {weight: [{w, v, lo, hi}], kept: [{w, v}], sleep: [{w, v, plan}], load: [{w, sets, sessions}], …areas'},
 *    returns: [{area, id, t, unit, perWeek, atHorizon, atYear, ifStartedAYearLater}],
 *    outcomes: [{id, label, now, lo, hi, unit, area?}],
 *    firstBenefits: [{id, t, day, area?}],     first benefit inside 14 days, soonest first
 *    gaps: [{id, area, goal, lands, changes, text}],   a goal and where the arithmetic lands, as its area gave it
 *    kpis: [{id, t, area, step, p}],           the chosen KPIs and their expected hit rate (series['kpi.<id>'] by week)
 *    flags: [{id, level: 'block' | 'warn' | 'note', path, area?, text, fix?: [{path, to}]}],
 *    readiness, readinessParts: [{id, t, minus}],
 *    energy: {need, needAdj, kcal, perWeek, lo, hi, range, calibrated},
 *    adherence: {prior, extra, on, calibrated, steps: [{id, area, n, p}]},
 *    load: {perSession, muscles: {[muscle]: sets a week} | null, name}, recovery: {nights, recover, of},
 *    levers: [{id, t, dose, follow}], trade: {…} | null, assumed: [baseline names], note}
 * Never throws: with no usable definition it returns an empty simulation with one blocking flag.
 */
export function simulate(config, person, model, opts = {}) {
  const cfg = obj(config), p = normProfile(person), m = obj(model)
  const weeks = Number.isInteger(opts.weeks) && opts.weeks > 0 && opts.weeks <= 104 ? opts.weeks : SIM_RULES.weeks
  const from = typeof opts.from === 'string' && /^\d{4}-\d\d-\d\d$/.test(opts.from) ? opts.from : key(new Date())
  const flags = []
  const flag = (id, level, path, text, more) => flags.push(Object.assign({id, level, path, text}, more))
  const s = obj(cfg.sleep), t = obj(cfg.train), f = obj(cfg.food), d = obj(cfg.day)
  if (!isTime(s.wake) || !isTime(s.bed) || !isObj(cfg.train) || !isObj(cfg.food)) {
    flag('no-definition', 'block', '', 'There is no complete plan to rehearse yet.')
    return {weeks, from, week1: [], budget: null, series: {weight: [], kept: [], sleep: [], load: []}, returns: [], outcomes: [], firstBenefits: [], flags, gaps: [], kpis: [], readiness: 0, readinessParts: [], note: NOTE}
  }
  const pol = normPolicy(cfg.policy, p.pace), cal = calibrated(m), g = geo(s)
  const B = baseOf(p, opts.base)

  /* the week */
  const budget = weekBudget(cfg, p, {from}), sched = weekSchedule(cfg, p, {from})
  const freeOf = Object.fromEntries(budget.days.map(x => [x.dow, x.free]))
  const week1 = sched.map(x => ({
    dow: x.dow, day: x.day, free: freeOf[x.dow],
    blocks: x.blocks.map(b => Object.assign({id: b.id, area: b.area, kind: b.kind, t: b.t, start: b.at, minutes: b.minutes}, b.fixed ? {fixed: true} : null)),
  }))
  const blockOf = (dow, id) => (sched.find(x => x.dow === dow) || {blocks: []}).blocks.find(b => b.id === id)

  /* feasibility */
  const days = Array.isArray(t.days) ? t.days : []
  const clash = isTime(t.at) && fin(t.minutes) && days.length ? trainClash(t.at, t.minutes, days, s, p) : ''
  if (clash) {
    const to = trainSlot(cfg, p)
    flag(clash === 'work' ? 'train-work' : 'train-bed', 'block', 'train.at',
      clash === 'work' ? `Training at ${at12(t.at)} falls inside your work hours on a work day.` : `Training at ${at12(t.at)} for ${t.minutes} minutes ends within 2 hours of bed, or during sleep.`,
      to && to !== t.at ? {area: 'train', fix: [{path: 'train.at', to}]} : {area: 'train'})
  }
  // overlaps the budget found, a pair at a time
  const pairs = new Map()
  for (const c of budget.clashes) {
    const k = c.a + '|' + c.b, x = pairs.get(k) || {a: c.a, b: c.b, days: [], minutes: 0, A: blockOf(c.dow, c.a), B: blockOf(c.dow, c.b)}
    x.days.push(c.dow)
    x.minutes = Math.max(x.minutes, c.minutes)
    pairs.set(k, x)
  }
  let clashMin = 0
  for (const c of budget.clashes) clashMin += c.minutes
  for (const x of pairs.values()) {
    const A = x.A, Bk = x.B
    if (!A || !Bk) continue
    const train = [A, Bk].find(b => b.id === 'train' && b.area === 'train'), other = train === A ? Bk : A
    if (train && clash && fixedBlock(other)) continue                       // said above, with its fix
    const names = `${A.t} and ${Bk.t.toLowerCase()}`, on = dayList(x.days), len = x.minutes < 60 ? `${x.minutes} minutes` : hm(x.minutes / 60)
    if (A.kind === 'sleep' && fixedBlock(Bk)) {
      flag('night-cut', 'block', 'sleep.bed', `${Bk.t} runs into the night on ${on}: ${len} of the ${hm(A.minutes / 60)} of sleep planned are not there.`, {area: 'sleep'})
    } else if (fixedBlock(A) && fixedBlock(Bk)) {
      flag('clash-fixed', 'block', pathOf(Bk), `${names} overlap by ${len} on ${on}. Neither can move.`, {area: Bk.area})
    } else {
      const read = [A, Bk].find(b => b.kind === 'read')
      flag('clash', 'warn', pathOf(read || Bk), `${names} overlap by ${len} on ${on}.`, {area: (read || Bk).area})
    }
  }
  // time to find somewhere in the day that the day does not have
  const unplaced = Math.round(budget.over * 60) - clashMin
  if (unplaced > 0) {
    const order = areaOrder(cfg, p)
    let culprit = null
    for (const x of sched) {
      if (freeOf[x.dow] > 0) continue
      for (const b of x.blocks) if (b.at === null && (!culprit || order.indexOf(b.area) >= order.indexOf(culprit.area))) culprit = b
    }
    const opt = culprit && !area(culprit.area).core && isOn(cfg, culprit.area)
    flag('over', 'block', culprit ? pathOf(culprit) : '', `The week as planned asks for ${hm(unplaced / 60)} more than its 168 hours${culprit ? `: there is no room left for ${culprit.t.toLowerCase()}` : ''}.`,
      culprit ? Object.assign({area: culprit.area}, opt ? {fix: [{path: `areas.${culprit.area}.on`, to: false}]} : culprit.id === 'cardio' ? {fix: [{path: 'train.cardio', to: null}]} : null) : null)
  }
  // the night against what the person said they need
  const window = (1440 - g.awake) / 60, need = p.body.age != null && p.body.age < PB.minAgeDeficit ? Math.max(PB.sleep.teen, p.sleep.hours) : p.sleep.hours
  if (fin(need) && window < need - 1e-9) {
    const to = hhmm(g.wake - Math.round(need * 60))
    flag('short-night', 'warn', 'sleep.bed', `The night is ${hm(window)}, and you said you need ${hm(need)}.`, {area: 'sleep', fix: [{path: 'sleep.bed', to}]})
  }
  const lateMin = cal && fin(m.bedDrift) && m.bedDrift > 0 ? m.bedDrift : 0
  if (lateMin > SIM_RULES.lateBed) flag('late-bed', 'note', 'sleep.bed', `You are usually in bed about ${Math.round(lateMin)} minutes after the planned time, so the nights are simulated at ${hm(Math.max(0, window - lateMin / 60))}, not ${hm(window)}.`, {area: 'sleep'})
  // a meal after training
  if (!clash && isTime(t.at) && fin(t.minutes)) {
    const end = g.rel(toMin(t.at)) + t.minutes
    const bare = sched.filter(x => x.blocks.some(b => b.id === 'train' && b.area === 'train') && !x.blocks.some(b => b.kind === 'meal' && b.at && g.rel(toMin(b.at)) >= end)).map(x => x.dow)
    if (bare.length) {
      const to = trainSlot(cfg, p, {mealAfter: true})
      flag('no-meal-after', 'warn', 'train.at', `No meal is planned after training on ${dayList(bare)}: the session ends at ${at12(hhmm(g.wake + end))}.`, Object.assign({area: 'fuel'}, to && to !== t.at ? {fix: [{path: 'train.at', to}]} : null))
    }
  }
  // reading against the phone-down window
  const rd = d.read
  if (rd && isTime(rd.at) && fin(rd.minutes) && g.rel(toMin(rd.at)) + rd.minutes > g.awake - PB.sleep.phone) {
    const room = g.awake - PB.sleep.phone, mins = Math.max(PB.read.lo, Math.min(rd.minutes, rTo(room, PB.read.step)))
    flag('read-phone', 'warn', 'day.read', `Reading at ${at12(rd.at)} runs past the time the phone goes down, 30 minutes before bed.`, {area: 'learning', fix: [{path: 'day.read', to: {at: hhmm(g.bed - PB.sleep.phone - mins), minutes: mins}}]})
  }
  // free time
  const noFree = budget.days.filter(x => x.free <= 0).map(x => x.dow)
  if (noFree.length) flag('no-free', 'warn', 'areas.leisure.on', `No free time is left on ${dayList(noFree)}.`, {area: 'leisure'})

  /* the guardrails, in the schema's own words (it refuses these; this is the second look) */
  for (const path of ['food.kcal', 'food.protein', 'food.fat', 'sleep.trade', 'policy.sleepFloor']) {
    const v = getPath(cfg, path)
    if (v === undefined || !Object.hasOwn(PATHS, path) || (path === 'sleep.trade' && !tradeOn(cfg, from))) continue
    const r = PATHS[path].check(v, cfg, p)
    if (r.ok) continue
    let fix = null
    if (path === 'food.kcal' && fin(v)) {
      const en = energy(p, {days: days.length || undefined, steps: fin(t.steps) ? t.steps : undefined}), goal = en ? rTo(en.need, PB.kcalStep) : null
      for (let x = rTo(v, PB.kcalStep), i = 0; goal !== null && i < 400 && x !== goal; i++) {
        x += x < goal ? PB.kcalStep : -PB.kcalStep
        if (PATHS[path].check(x, cfg, p).ok) { fix = [{path, to: x}]; break }
      }
    } else if (path === 'sleep.trade') {
      const up = Object.assign({}, v, {hours: pol.sleepFloor.week})
      fix = [{path, to: fin(v.hours) && v.hours < pol.sleepFloor.week && PATHS[path].check(up, cfg, p).ok ? up : null}]
    }
    flag('guard-' + path, 'block', path, r.why, Object.assign({area: path.startsWith('food') ? 'fuel' : 'sleep'}, fix ? {fix} : null))
  }

  /* energy */
  const en = energy(p, {days: days.length || undefined, steps: fin(t.steps) ? t.steps : undefined})
  const needAdj = cal && fin(m.needAdj) ? m.needAdj : 0, needKcal = (en ? en.need : fin(f.need) ? f.need : 0) + needAdj
  const range = needAdj ? SIM_RULES.needRangeCal : SIM_RULES.needRange
  const perKg = 7 / PB.kcalPerKg, rate = (f.kcal - needKcal) * perKg, spread = range * perKg
  const weight = []
  for (let w = 0; w <= weeks; w++) weight.push({w, v: r2(B.kg + rate * w), lo: r2(B.kg + (rate - spread) * w), hi: r2(B.kg + (rate + spread) * w)})

  /* adherence */
  const steps = plannedSteps(cfg, p, sched), st = starts(cfg, p, m, steps), rates = obj(m.adherence)
  const pOf = (id, w) => (cal && fin(rates[id]) ? clamp(rates[id], 0, 1) : priorAdherence(pol, st.extra, w))
  const total = steps.reduce((a, x) => a + x.n, 0) || 1
  const kept = []
  for (let w = 1; w <= weeks; w++) kept.push({w, v: r2(steps.reduce((a, x) => a + x.n * pOf(x.id, w), 0) / total)})
  const keptAvg = kept.reduce((a, x) => a + x.v, 0) / kept.length
  const pAvg = id => { let a = 0; for (let w = 1; w <= weeks; w++) a += pOf(id, w); return a / weeks }
  const over1 = Math.max(0, st.extra - pol.newPerWeek)
  if (over1 > 0) {
    // the lowest-priority areas beyond the base start later: optional ones first
    // (Direction holds the mission and the goals: it is never the one put off)
    const later = st.news.slice(PB.areas.start).filter(id => id !== 'direction').reverse().sort((a, b) => (area(a).core ? 1 : 0) - (area(b).core ? 1 : 0)).slice(0, over1)
    flag('too-many-new', 'warn', 'policy.newPerWeek',
      `${st.news.length} areas start at once. A plan begins with ${PB.areas.start}, and your pace adds ${pol.newPerWeek} a week, so ${over1 === 1 ? 'one starts' : over1 + ' start'} later${later.length ? ': ' + later.map(id => area(id).t).join(', ') : ''}.`,
      later.length ? {fix: later.map(id => ({path: `areas.${id}.on`, to: false}))} : null)
  }

  /* sleep, load and recovery */
  const sleep = []
  for (let w = 1; w <= weeks; w++) {
    let sum = 0
    for (let i = 0; i < 7; i++) sum += nightOf(cfg, key(addDays(fromKey(from), (w - 1) * 7 + i))).hours
    sleep.push({w, v: r2(Math.max(0, sum / 7 - lateMin / 60)), plan: r2(sum / 7)})
  }
  const load = loadOf_(cfg, weeks, opts.loadOf)
  if (load.muscles) {
    const low = MAJOR.filter(mu => load.muscles[mu] < SIM_RULES.setsTarget)
    if (low.length) flag('sets-low', 'note', 'train.split', `Under ${SIM_RULES.setsTarget} hard sets a week for ${low.map(x => x.replace('-', ' ')).join(', ')}. Your guide's working target is 10 or more per muscle; fewer still builds, more slowly.`, {area: 'train'})
  }
  const trains = dow => days.includes(dow)
  const rec = {nights: [], recover: 0, of: 0}
  for (const x of sched) {
    if (!trains(x.dow)) continue
    const h = Math.max(0, nightOf(cfg, key(addDays(fromKey(x.day), -1))).hours - lateMin / 60)
    const b2b = trains((x.dow + 6) % 7) && trains((x.dow + 5) % 7)
    const score = sleepPoints(h) + (b2b ? CAP_RULES.backToBack : 0)
    rec.of++
    rec.nights.push({dow: x.dow, hours: r2(h), score})
    if (score <= CAP_RULES.recoverAt) rec.recover++
  }
  const trade = tradeOf(cfg, from, weeks, m)
  if (rec.recover) {
    const h = Math.min(...rec.nights.filter(x => x.score <= CAP_RULES.recoverAt).map(x => x.hours))
    flag('recover', 'warn', trade ? 'sleep.trade' : 'sleep.bed', `${rec.recover} of ${rec.of} training days in the first week follow a night of about ${hm(h)}. By the app's own capacity rule that makes them Recover days: the easy version of the session.`, {area: 'train'})
  }

  /* outcomes: the curves of peak/sim.js for the levers this definition turns on */
  const levers = leversOf(cfg, B).map(l => {
    const ids = (LEVER_STEPS[l.id] || []).filter(id => steps.some(x => x.id === id))
    const follow = ids.length ? ids.reduce((a, id) => a + pAvg(id), 0) / ids.length : keptAvg
    return {id: l.id, t: (SIM[l.id] || {}).t || l.id, dose: r2(l.dose), follow: r2(follow), k: l.dose * follow / SIM_FOLLOW}
  })
  const sel = new Set(levers.map(l => l.id)), kOf = Object.fromEntries(levers.map(l => [l.id, l.k]))
  const own = obj(obj(m.short).energy), link = cal && fin(own.usual) && fin(own.short) && own.usual > own.short ? {diff: own.usual - own.short} : null
  const simOpts = {personal: (lv, oc) => (lv === 'sleep' && oc === 'energy' ? link : null), k: id => (fin(kOf[id]) ? kOf[id] : 1)}
  const D = simAt(sel, B, weeks * 7, simOpts)
  const outcomes = [
    {id: 'strength', label: 'Strength', now: 0, lo: Math.round(D.strength[0] * 100), hi: Math.round(D.strength[1] * 100), unit: '%'},
    {id: 'energy', label: 'Energy', now: r1(B.energy), lo: r1(Math.min(5, B.energy + D.energy[0])), hi: r1(Math.min(5, B.energy + D.energy[1])), unit: 'of 5'},
    {id: 'mood', label: 'Mood', now: r1(B.mood), lo: r1(Math.min(5, B.mood + D.mood[0])), hi: r1(Math.min(5, B.mood + D.mood[1])), unit: 'of 5'},
    {id: 'sleep', label: 'Sleep', now: r2(B.sleep), lo: r2(B.sleep + D.sleep[0]), hi: r2(B.sleep + D.sleep[1]), unit: 'h'},
    {id: 'weight', label: 'Body weight', now: r1(B.kg), lo: r1(weight[weeks].lo), hi: r1(weight[weeks].hi), unit: 'kg'},
  ]

  /* return over time, and early wins */
  const returns = [], firstBenefits = []
  const focusMin = sched.reduce((a, x) => a + x.blocks.filter(b => b.kind === 'focus' && b.area === 'focus').reduce((c, b) => c + b.minutes, 0), 0)
  if (focusMin) returns.push(returnRow('focus', 'focus', 'Focus blocks', 'minutes', focusMin * pAvg('focus'), weeks))
  if (rd && fin(rd.minutes)) returns.push(returnRow(isOn(cfg, 'learning') ? 'learning' : 'focus', 'read', 'Reading', 'minutes', rd.minutes * 7 * pAvg('read'), weeks))
  if (days.length) returns.push(returnRow('train', 'sessions', 'Training sessions', 'sessions', days.length * pAvg('train'), weeks))
  // a trade is finite: what it buys is the hours a night × the nights it runs, whenever it starts
  if (trade) returns.push(returnRow('sleep', 'trade', trade.play, 'hours', trade.perNight * 7, weeks, {atHorizon: trade.bought, atYear: trade.bought, ifStartedAYearLater: null, weeksRunning: r1(trade.nights / 7)}))
  const plays = Array.isArray(opts.plays) ? opts.plays : typeof opts.playsFor === 'function' ? opts.playsFor(cfg) || [] : playsInPlace(cfg, p)
  for (const pl of plays) {
    if (!isObj(pl) || typeof pl.id !== 'string') continue
    if (fin(pl.first) && pl.first <= SIM_RULES.earlyDays) firstBenefits.push({id: pl.id, t: String(pl.t || pl.id).slice(0, 80), day: Math.max(1, Math.round(pl.first)), area: pl.area})
    let acc = null
    try { acc = typeof pl.accrues === 'function' ? pl.accrues(cfg, p) : null } catch { /* nothing accumulates */ }
    if (isObj(acc) && fin(acc.amount) && acc.amount > 0 && PER_WEEK[acc.per] && typeof acc.unit === 'string') {
      returns.push(returnRow(pl.area, pl.id, String(pl.t || pl.id).slice(0, 80), acc.unit.slice(0, 16), acc.amount * PER_WEEK[acc.per] * keptAvg, weeks))
    }
  }
  // the three rows above are the seam for areas without plays: where a play of the area counts the
  // same time itself (the sessions, the focus blocks, Learning's reading), the play's row stands
  for (const [own, areaId] of [['sessions', 'train'], ['focus', 'focus'], ['read', 'learning']]) {
    const i = returns.findIndex(x => x.id === own)
    if (i >= 0 && returns.some(x => x.area === areaId && !['sessions', 'focus', 'read', 'trade'].includes(x.id))) returns.splice(i, 1)
  }
  // the seam for a registry without plays: the levers' own curves say when each first pays
  if (!Array.isArray(opts.plays) && !AREAS.some(a => Array.isArray(a.plays) && a.plays.length)) {
    for (const l of levers) {
      const day = leverFirst(l.id, sel, B, simOpts)
      if (day !== null && day <= SIM_RULES.earlyDays) firstBenefits.push({id: l.id, t: l.t, day})
    }
  }

  /* the areas' own simulations */
  const series = {weight, kept, sleep, load: load.series}, gaps = []
  /* the chosen KPIs: the share of weeks' days each is expected to be hit, from the step behind it */
  const chosen = (Array.isArray(opts.kpis) ? opts.kpis : kpisOf(cfg, p)).filter(k => isObj(k) && typeof k.id === 'string').slice(0, 5)
  const kpis = chosen.map(k => {
    const step = kpiStep(k, steps), row = []
    for (let w = 1; w <= weeks; w++) row.push({w, v: r2(step ? pOf(step, w) : kept[w - 1].v)})
    series[`kpi.${k.id}`.slice(0, 50)] = row
    return {id: k.id, t: String(k.t || k.id).slice(0, 60), area: k.area || null, step, p: r2(row.reduce((a, x) => a + x.v, 0) / weeks)}
  })
  const ctx = {weeks, from, today: from, day: from, person: p, config: cfg, budget, model: m}
  for (const a of AREAS) {
    if (!isOn(cfg, a.id)) continue
    let out = null
    try { out = a.simulate(cfg, ctx) } catch { /* a faulty area projects nothing */ }
    if (!isObj(out)) continue
    ;(Array.isArray(out.flags) ? out.flags : []).slice(0, 6).forEach((x, i) => { const c = cleanFlag(x, a, i); if (c) flags.push(c) })
    for (const o of (Array.isArray(out.outcomes) ? out.outcomes : []).slice(0, 8)) { const c = cleanOutcome(o, a); if (c) outcomes.push(c) }
    // a goal and where the arithmetic lands: the area's `gaps`, or an outcome that names its `goal`
    const reported = (Array.isArray(out.gaps) ? out.gaps : []).concat((Array.isArray(out.outcomes) ? out.outcomes : []).filter(o => isObj(o) && (typeof o.goal === 'string' || o.gap === true)))
    reported.slice(0, 4).forEach((x, i) => { const c = cleanGap(x, a, i); if (c && !gaps.some(y => y.id === c.id)) gaps.push(c) })
    for (const [name, list] of Object.entries(obj(out.series)).slice(0, 4)) {
      const c = /^[a-zA-Z][a-zA-Z0-9]{0,23}$/.test(name) ? cleanSeries(list, weeks) : null
      if (c) series[`${a.id}.${name}`] = c
    }
    for (const r of (Array.isArray(out.returns) ? out.returns : []).slice(0, 4)) {
      if (isObj(r) && typeof r.id === 'string' && fin(r.perWeek) && r.perWeek > 0 && !returns.some(x => x.id === r.id)) returns.push(returnRow(a.id, r.id.slice(0, 40), plain(r.t || r.id).slice(0, 80), typeof r.unit === 'string' ? r.unit.slice(0, 16) : '', r.perWeek, weeks))
    }
    for (const b of (Array.isArray(out.firstBenefits) ? out.firstBenefits : []).slice(0, 4)) {
      if (isObj(b) && typeof b.id === 'string' && fin(b.day) && b.day <= SIM_RULES.earlyDays && !firstBenefits.some(x => x.id === b.id)) firstBenefits.push({id: b.id.slice(0, 40), t: plain(b.t || b.id).slice(0, 80), day: Math.max(1, Math.round(b.day)), area: a.id})
    }
  }
  firstBenefits.sort((a, b) => a.day - b.day)
  if (!firstBenefits.length) flag('slow-pay', 'warn', 'identity.areas', 'Slow to pay: nothing in this plan has a first benefit you would notice inside the first two weeks.')

  /* the sleep trade, priced */
  if (trade) {
    flag('trade', 'note', 'sleep.trade',
      `Sleep is planned at ${hm(trade.hours)} instead of ${hm(trade.usual)} until ${trade.until}: about ${trade.bought} hours over ${trade.nights} nights, for ${trade.play}.` + (trade.cost[0] ? ` What it may cost, in your guide's words: ${trade.cost[0]}` : ''),
      {area: 'sleep'})
    const clear = trade.own.filter(x => x.clear)
    if (clear.length) flag('trade-own', 'warn', 'sleep.trade', clear.map(x => x.text).join(' ') + ` This trade plans ${trade.nights} such nights.`, {area: 'sleep'})
  }

  flags.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
  const ready = readinessOf({flags, kept: keptAvg})
  return {
    weeks, from, week1, budget, series, returns, outcomes, firstBenefits, flags,
    gaps, kpis,
    readiness: ready.score, readinessParts: ready.parts,
    energy: {need: Math.round(needKcal), needAdj, kcal: f.kcal, perWeek: r2(rate), lo: r2(rate - spread), hi: r2(rate + spread), range, calibrated: !!needAdj},
    adherence: {prior: priorAdherence(pol, st.extra, 1), extra: st.extra, on: st.on, calibrated: cal, kept: r2(keptAvg), steps: steps.map(x => ({id: x.id, area: x.area, n: x.n, p: r2(pAvg(x.id))}))},
    load: {perSession: load.perSession, muscles: load.muscles, name: load.name},
    recovery: rec,
    levers: levers.map(l => ({id: l.id, t: l.t, dose: l.dose, follow: l.follow})),
    trade, assumed: B.assumed, note: NOTE,
  }
}

/* ---------- a change, before and after ---------- */

// the handful of numbers a change can move
function digest(sim) {
  const l = sim.series.load[0] || {sets: 0, sessions: 0}
  return {
    readiness: sim.readiness, kept: sim.adherence ? sim.adherence.kept : null, kgPerWeek: sim.energy ? sim.energy.perWeek : null,
    free: sim.budget ? sim.budget.free : null, sets: l.sets, sessions: l.sessions, sleep: sim.series.sleep[0] ? sim.series.sleep[0].v : null,
    flags: sim.flags.filter(x => x.level !== 'note').map(x => ({id: x.id, level: x.level, text: x.text})),
  }
}
const MOVES = [
  ['readiness', 'Readiness', v => String(v)], ['kept', 'Plan kept', v => Math.round(v * 100) + '%'],
  ['kgPerWeek', 'Weight a week', v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + ' kg'],
  ['free', 'Free hours a week', v => hm(v)], ['sets', 'Hard sets a week', v => String(v)], ['sessions', 'Sessions a week', v => String(v)], ['sleep', 'Sleep a night', v => hm(v)],
]

/** A change simulated over four weeks, before and after, on any definition:
      changeSim(config, person, model, ops, opts) →
        {ok, before, after, moved: [{id, t, from, to, fromTxt, toTxt}], appear: [flag texts], gone: [flag texts], dropped: [{path, why}]}
    before / after = {readiness, kept, kgPerWeek, free, sets, sessions, sleep, flags: [{id, level, text}]}.
    The ops go through the schema's check first; the ones refused are listed in `dropped`. Pure. */
export function changeSim(config, person, model, ops, opts = {}) {
  const r = checkChanges(ops, config, person)
  const o = Object.assign({}, opts, {weeks: opts.weeks || SIM_RULES.changeWeeks})
  const before = digest(simulate(config, person, model, o)), after = digest(simulate(r.config, person, model, o))
  const moved = MOVES.filter(([k]) => before[k] !== after[k] && before[k] !== null && after[k] !== null)
    .map(([k, label, fmt]) => ({id: k, t: label, from: before[k], to: after[k], fromTxt: fmt(before[k]), toTxt: fmt(after[k])}))
  const has = (list, x) => list.some(y => y.id === x.id && y.text === x.text)
  return {
    ok: r.changes.length > 0, before, after, moved,
    appear: after.flags.filter(x => !has(before.flags, x)).map(x => x.text),
    gone: before.flags.filter(x => !has(after.flags, x)).map(x => x.text),
    dropped: r.dropped,
  }
}
/** Calories as text, for the sentences of the page models. */
export const kcalTxt = v => `${n3(Math.round(v))} kcal`

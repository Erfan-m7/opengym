// Rehearsal: the engine corrects a draft before it guides anyone (docs/ENGINE_PLAN.md section 6).
//
//   tuneStep(config, person, model, sim, opts) → the next adjustment, or null       pure
//   tune(config, person, model, opts)          → {config, sim, tuning, rounds, blocked}   pure
//   rehearse({weeks, now})                     → the command: tune the draft and store the result
//   rehearsalModel(which)                      → everything the Rehearsal page shows
//   simulateChange(id | {ops})                 → a change's before and after, stored on an open one
//
// How a round goes. The simulation's flags are taken in order (what blocks first, then the
// warnings). For each, the remedies below are tried in this order, and the first one that passes
// the schema's check (config.js checkChanges: nothing here can step outside the bounds) AND makes
// the next simulation better is applied: fewer blocking flags, or as many and a higher readiness.
// One adjustment a round; rehearsal stops when no remedy helps, or after eight rounds. Because
// every round is a strict improvement, it cannot loop.
//
// The remedies, in the order they are tried
//   1 move         the session moves to the nearest time that fits (the flag's own fix)
//   2 shorten      the longest shorter session for which a time exists
//   3 drop-day     the training days that fall on work days are dropped, with the split that fits
//   4 raise-kcal   calories move toward need until the schema accepts them (the flag's own fix)
//   5 widen-sleep  bedtime moves earlier until the night is what the person needs (the flag's own fix)
//   6 read         the reading block moves to end as the phone goes down, shortened if it must be
//   7 area-off     the lowest-priority optional area that holds time is switched off
//   8 phase        the areas beyond the pace's allowance start later (nothing is raised: the
//                  policy's newPerWeek stays as it is)
//   and any other fix a flag carries (an area's own, the end of a sleep trade the schema refuses).
//
// What no remedy touches. Rehearsal judges the week, never the size of a goal: a remedy whose ops
// include a goal (simulate.js isGoalPath: Direction's mission, goals, KPIs and paths, the number of
// shots, anything named as a goal or a target) is not tried, whichever way it would move it, and
// Direction itself is never the area switched off. A gap between a goal and the plan is shown as
// arithmetic on the page; it is not something to tune away.
import { state } from '../store.js'
import { hm, clock, toMin, nice } from '../util.js'
import { simChartModel } from '../sim.js'
import { area } from './areas/index.js'
import { PATHS, checkChanges, getPath, setPath } from './config.js'
import { SPLIT_FOR, SPLITS, PLAN_BOUNDS } from './plan.js'
import { areaOrder } from './schedule.js'
import { draftOf, config, person, setDraftSim, goLiveBlock, setChangeSim } from './commands.js'
import { simulate, changeSim, trainSlot, isGoalPath, SIM_RULES, NOTE } from './simulate.js'
import { observed, modelNow, learn } from './calibrate.js'

export const TUNE_ROUNDS = 8
export const REMEDIES = ['move', 'shorten', 'drop-day', 'raise-kcal', 'widen-sleep', 'read', 'area-off', 'phase', 'fix']

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const fin = v => typeof v === 'number' && Number.isFinite(v)
const at12 = t => clock(t, 0).txt
const DN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const blocksOf = sim => sim.flags.filter(f => f.level === 'block')
const labelOf = path => (Object.hasOwn(PATHS, path) ? PATHS[path].label : path)
const fmtOf = (path, v) => (Object.hasOwn(PATHS, path) && v !== null && v !== undefined ? PATHS[path].fmt(v) : v === null ? 'None' : '')
const isOn = (cfg, id) => obj(obj(cfg.areas)[id]).on === true
const optsFor = opts => ({weeks: opts.weeks, from: opts.from, base: opts.base, loadOf: opts.loadOf, plays: opts.plays, playsFor: opts.playsFor})

/* ---------- the remedies ---------- */

const KIND_OF = {'train-work': 'move', 'train-bed': 'move', 'no-meal-after': 'move', 'guard-food.kcal': 'raise-kcal', 'short-night': 'widen-sleep', 'read-phone': 'read', over: 'area-off', 'too-many-new': 'phase'}

// what to try for one flag, in order: [{kind, ops, say}]
function remediesFor(flag, cfg, p, sim) {
  const out = [], t = obj(cfg.train)
  if (Array.isArray(flag.fix) && flag.fix.length) {
    const kind = KIND_OF[flag.id] || (flag.id === 'clash' && flag.path === 'day.read' ? 'read' : 'fix'), o = flag.fix[0]
    const say = {
      move: () => `Training moved from ${at12(t.at)} to ${at12(o.to)}, the nearest time that fits.`,
      'raise-kcal': () => `Calories moved from ${fmtOf('food.kcal', obj(cfg.food).kcal)} to ${fmtOf('food.kcal', o.to)}, the nearest the plan allows.`,
      'widen-sleep': () => `Bedtime moved from ${at12(cfg.sleep.bed)} to ${at12(o.to)}.`,
      read: () => `Reading moved to ${at12(o.to.at)}, ${o.to.minutes} minutes, so it ends as the phone goes down.`,
      'area-off': () => `${labelOf(o.path)} switched off for now.`,
      phase: () => `${flag.fix.map(x => labelOf(x.path)).join(' and ')} ${flag.fix.length === 1 ? 'starts' : 'start'} later, once the first habits hold.`,
      fix: () => `${labelOf(o.path)} set to ${fmtOf(o.path, o.to)}.`,
    }[kind]
    out.push({kind, ops: flag.fix, say: say()})
  }
  if (flag.id === 'train-work' || flag.id === 'train-bed') {
    // 2: the longest shorter session that has a time
    for (let m = t.minutes - PLAN_BOUNDS.minutes.step; fin(t.minutes) && m >= PLAN_BOUNDS.minutes.lo; m -= PLAN_BOUNDS.minutes.step) {
      const at = trainSlot(cfg, p, {minutes: m})
      if (!at) continue
      out.push({kind: 'shorten', ops: [{path: 'train.minutes', to: m}, {path: 'train.at', to: at}], say: `Session shortened from ${t.minutes} to ${m} minutes, at ${at12(at)}: the longest that fits.`})
      break
    }
    // 3: no training on work days, and the split for the days that are left
    const work = obj(obj(cfg.day).work), days = Array.isArray(t.days) ? t.days : []
    const keep = days.filter(d => !(Array.isArray(work.days) && work.days.includes(d)))
    if (flag.id === 'train-work' && keep.length < days.length && keep.length >= PLAN_BOUNDS.trainDays.lo) {
      const split = SPLIT_FOR[keep.length], gone = days.filter(d => !keep.includes(d))
      out.push({
        kind: 'drop-day',
        ops: [{path: 'train.days', to: keep}].concat(split !== t.split ? [{path: 'train.split', to: split}] : []),
        say: `Training cut from ${days.length} days to ${keep.length}: ${gone.map(d => DN[d]).join(', ')} left out, with ${SPLITS[split].t.toLowerCase()}.`,
      })
    }
  }
  if (flag.id === 'over' || flag.id === 'no-free') {
    // 7: the lowest-priority optional area that holds time
    const order = areaOrder(cfg, p), held = obj(obj(sim.budget).byArea)
    const id = order.filter(x => isOn(cfg, x) && !area(x).core && x !== 'direction' && held[x] > 0).pop()
    if (id && !out.some(c => c.ops.some(o => o.path === `areas.${id}.on`))) out.push({kind: 'area-off', ops: [{path: `areas.${id}.on`, to: false}], say: `${area(id).t} switched off for now.`})
  }
  return out.filter(c => !c.ops.some(o => isGoalPath(o.path) || o.path === 'areas.direction.on'))
    .sort((a, b) => REMEDIES.indexOf(a.kind) - REMEDIES.indexOf(b.kind))
}

// The schema's check for a set of ops. checkChanges() judges them one at a time, which is right
// for a definition that already holds; a remedy for one that does not (a session that fits
// nowhere at its length) can need two values to move together, each wrong without the other. So
// when ops are dropped, the set is applied to a copy and every op must pass its own check against
// the definition that results. Nothing gets through that the schema would refuse in that definition.
function checked(ops, config, person) {
  const r = checkChanges(ops, config, person)
  if (!r.dropped.length || ops.length < 2 || ops.some(o => !Object.hasOwn(PATHS, o.path))) return r
  const next = JSON.parse(JSON.stringify(config))
  for (const o of ops) setPath(next, o.path, o.to)
  const out = []
  for (const o of ops) {
    const c = PATHS[o.path].check(o.to, next, person)
    if (!c.ok || JSON.stringify(c.value) !== JSON.stringify(getPath(next, o.path))) return r
    out.push({path: o.path, to: c.value})
  }
  return {ok: true, config: next, plan: next, changes: out, ops: out, dropped: []}
}

const better = (a, b) => blocksOf(a).length < blocksOf(b).length || (blocksOf(a).length === blocksOf(b).length && a.readiness > b.readiness)

/** The next adjustment for a simulated definition, or null when no remedy helps.
    → {config, sim, kind, flag: {id, path, text}, adjustments: [{path, from, to, why}]}
    Pure: the definition given is not touched. `tried` (a Set, optional) collects what was refused. */
export function tuneStep(config, person, model, sim, opts = {}) {
  for (const flag of sim.flags.filter(f => f.level === 'block').concat(sim.flags.filter(f => f.level === 'warn'))) {
    for (const c of remediesFor(flag, config, person, sim)) {
      const r = checked(c.ops, config, person)
      if (!r.changes.length) continue
      const next = simulate(r.config, person, model, optsFor(opts))
      if (!better(next, sim)) continue
      const why = `${c.say} ${flag.text}`
      return {
        config: r.config, sim: next, kind: c.kind, flag: {id: flag.id, path: flag.path, text: flag.text},
        adjustments: r.changes.map(o => ({path: o.path, from: getPath(config, o.path) === undefined ? null : getPath(config, o.path), to: o.to, why})),
      }
    }
  }
  return null
}

/** Rehearse a definition: simulate, adjust, simulate again, for at most eight rounds.
    → {config, sim, tuning: [{path, from, to, why}], rounds, blocked: [{id, path, text}]}
    `blocked` lists what still blocks: a definition tuning cannot fix keeps its blocking flags and
    cannot go live. Pure and deterministic; never throws (on a fault it returns what it had).
    opts: {weeks, from, base, loadOf, plays | playsFor}, as simulate() takes them. */
export function tune(config, person, model, opts = {}) {
  let cfg = config, sim = simulate(cfg, person, model, optsFor(opts)), rounds = 0
  const tuning = []
  try {
    while (rounds < TUNE_ROUNDS) {
      const step = tuneStep(cfg, person, model, sim, opts)
      if (!step) break
      rounds++
      cfg = step.config
      sim = step.sim
      tuning.push(...step.adjustments)
    }
  } catch { /* a remedy that faulted: keep the last definition that simulated */ }
  return {config: cfg, sim, tuning, rounds, blocked: blocksOf(sim).map(f => ({id: f.id, path: f.path, text: f.text}))}
}

/* ---------- the command ---------- */

/** Rehearse the draft: learn from the logs (calibrate.js), tune the draft and store the simulation, what was
    adjusted and the readiness on it (commands.js setDraftSim). The same draft and logs give the
    same result. → {ok: true, readiness, tuning, rounds, flags: n, blocked: [{id, path, text}],
    canStart, why: '' | the sentence that stops it} | {error}
    opts.loadOf: lib/muscles.js loadOf, for sets per muscle (a caller inside the Gym chunk has it). */
export function rehearse({weeks = SIM_RULES.weeks, now = new Date(), loadOf} = {}) {
  const d = draftOf()
  if (!d) return {error: 'There is no plan to rehearse. Build one first.'}
  if (d.stale) return {error: 'Your answers changed since this plan was built. Build it again first.'}
  learn({now})                                         // the person's own rates first, where the logs have them
  const t = tune(d.config, person(), modelNow(), Object.assign({weeks, loadOf}, observed({now})))
  const tuning = d.tuning.concat(t.tuning)
  const r = setDraftSim(t.sim, tuning, t.sim.readiness, t.tuning.length ? {config: t.config} : {})
  if (r.error) return r
  const why = goLiveBlock()
  return {ok: true, readiness: t.sim.readiness, tuning, rounds: t.rounds, flags: t.sim.flags.length, blocked: t.blocked, canStart: !why, why}
}

/* ---------- changes ---------- */

/** A change simulated over four weeks against the live definition: the handful of numbers it
    would move. Takes the id of a change in the history, or {ops: [{path, to}]} for a change not
    filed yet. For an open change the result is stored on it (commands.js setChangeSim), so every
    proposal shows its before and after.
    → {ok: true, before, after, moved: [{id, t, from, to, fromTxt, toTxt}], appear, gone, dropped} | {error}
    before / after = {readiness, kept, kgPerWeek, free, sets, sessions, sleep, flags}; the stored
    `after` also carries moved, appear and gone. {onlyOpen: true} skips a change that was decided
    meanwhile (the hook after propose() uses it: an edit is proposed and accepted in one step). */
export function simulateChange(change, {now = new Date(), onlyOpen = false} = {}) {
  const cfg = config()
  if (!cfg) return {error: 'No plan is running yet. Start one from the Mentor first.'}
  const list = Array.isArray(obj(state.engine).changes) ? state.engine.changes : []
  const c = typeof change === 'string' ? list.find(x => x.id === change) : null
  if (typeof change === 'string' && !c) return {error: 'That change is not in the history.'}
  if (c && onlyOpen && c.status !== 'open') return {ok: true, skipped: true}
  const ops = c ? c.ops : obj(change).ops
  if (!Array.isArray(ops) || !ops.length) return {error: 'A change needs at least one value to set.'}
  const r = changeSim(cfg, person(), modelNow(), ops, observed({now}))
  if (c && c.status === 'open') setChangeSim(c.id, {before: r.before, after: Object.assign({}, r.after, {moved: r.moved, appear: r.appear, gone: r.gone})})
  return Object.assign({ok: true}, r)
}

/* ---------- the page ---------- */

// hours as the page writes them: "56 h", "7 h 20", "6 h"
const hTxt = h => { const m = Math.round(h * 60); return m > 0 && m < 60 ? m + ' min' : h >= 10 || m % 60 === 0 ? Math.round(h) + ' h' : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` }
const CORE_T = {strength: 'Strength', energy: 'Energy', mood: 'Mood', sleep: 'Sleep', weight: 'Body weight'}
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '')

function projection(o, sim) {
  const assumed = (sim.assumed || []).includes(o.id === 'weight' ? 'kg' : o.id)
  const f = o.id === 'strength' ? v => sgn(v) + Math.abs(v) + '%' : o.id === 'sleep' ? v => hm(v) : o.id === 'weight' || o.id === 'energy' || o.id === 'mood' ? v => v.toFixed(1) : v => (Number.isInteger(v) ? String(v) : v.toFixed(1))
  const unit = o.id === 'strength' || o.id === 'sleep' ? '' : o.unit ? ' ' + o.unit : ''
  return {
    id: o.id, area: o.area || null, label: o.label || CORE_T[o.id] || o.id, now: o.now, lo: o.lo, hi: o.hi,
    txt: o.lo === o.hi ? f(o.lo) + unit : `${f(o.lo)} to ${f(o.hi)}${unit}`,
    sub: o.now === null || o.id === 'strength' ? 'against today' : `${f(o.now)}${unit} now${assumed ? ' (assumed)' : ''}`,
  }
}

// one figure of an area's own simulation, as text
function figure(o) {
  const n = v => (o.unit === 'money' ? String(Math.round(v * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10))
  const unit = o.unit && o.unit !== 'money' ? ' ' + o.unit : ''
  return o.lo === o.hi ? n(o.lo) + unit : `${n(o.lo)} to ${n(o.hi)}${unit}`
}

// the weight series as the chart model the slice's SimChart draws (peak/sim.js simChartModel)
function weightChart(sim) {
  const w = sim.series.weight
  if (!w || w.length < 2) return null
  const T = sim.weeks * 7, at = t => {
    const x = Math.min(w.length - 1, t / 7), i = Math.min(w.length - 2, Math.floor(x)), k = x - i
    const mix = f => w[i][f] + (w[i + 1][f] - w[i][f]) * k
    return {kg: [mix('lo') - w[0].v, mix('hi') - w[0].v]}
  }
  return simChartModel({B: {kg: w[0].v}, at}, 'kg', T)
}

const cache = new WeakMap()
// the live definition's simulation, computed once per saved state
function liveSim(cfg, now) {
  const hit = cache.get(cfg)
  if (hit && hit.at === state.updated) return hit.sim
  const sim = simulate(cfg, person(), modelNow(), Object.assign({weeks: SIM_RULES.weeks}, observed({now})))
  cache.set(cfg, {at: state.updated, sim})
  return sim
}

/** Everything the Rehearsal page shows for the draft ('draft'), or the same view of the live
    definition simulated now ('live'). null when there is no such definition.
    → {which, simulated, stale, weeks,
       week: [{dow, name, date, free, freeTxt, blocks: [{id, t, area, kind, startTxt, minutes, left, width}], loose: [{id, t, minutes}]}],
       budget: {total, free, freeTxt, over, rows: [{area, t, hours, txt, pct}]},
       projections: [{id, label, now, lo, hi, txt, sub}], kept: {v, txt}, chart: weight chart model | null,
       figures: [{id, area, areaT, label, txt, text}]          what the areas' own simulations report
       gaps: [{id, area, areaT, goal, txt}]                    a goal and where the arithmetic lands: never a refusal
       kpis: [{id, t, areaT, v, txt}]                          the chosen KPIs and their expected hit rate
       energy: sentence, returns: [{id, t, txt, wait}], firstBenefits: [{id, t, txt}],
       flags: {block: [row], warn: [row], note: [row], n}      row = {id, text, area, areaT, path, label, fix}
       tuning: [{path, label, fromTxt, toTxt, why}],
       readiness: {score, c, txt, parts: [{id, t, minus}]},
       trade: {txt, cost: [sentence], own: [sentence]} | null,
       canStart, blocked: sentence, note}
    left / width place a block on a 24-hour bar that starts at wake-up, in percent. */
export function rehearsalModel(which = 'draft', {now = new Date()} = {}) {
  const d = which === 'draft' ? draftOf() : null, cfg = which === 'draft' ? d && d.config : config()
  if (!cfg) return null
  const sim = which === 'draft' ? d.sim : liveSim(cfg, now)
  const blocked = which === 'draft' ? goLiveBlock() : ''
  if (!sim || !Array.isArray(sim.week1)) return {which, simulated: false, stale: !!(d && d.stale), week: [], budget: null, projections: [], figures: [], gaps: [], kpis: [], kept: null, chart: null, energy: '', returns: [], firstBenefits: [], flags: {block: [], warn: [], note: [], n: 0}, tuning: [], readiness: null, trade: null, canStart: which === 'draft' && !blocked, blocked, note: NOTE}
  const wake = toMin(cfg.sleep.wake)
  const week = sim.week1.map(x => {
    return {
      dow: x.dow, name: DS[x.dow], date: nice(x.day, {day: 'numeric', month: 'short'}), free: x.free, freeTxt: hTxt(Math.max(0, x.free)),
      blocks: x.blocks.filter(b => b.start).map(b => {
        const rel = (toMin(b.start) - wake + 1440) % 1440
        return {id: b.id, t: b.t, area: b.area, kind: b.kind, startTxt: at12(b.start), minutes: b.minutes, left: +(rel / 14.4).toFixed(2), width: +Math.max(.7, Math.min(1440 - rel, b.minutes) / 14.4).toFixed(2)}
      }),
      loose: x.blocks.filter(b => !b.start).map(b => ({id: b.id, t: b.t, minutes: b.minutes})),
    }
  })
  const B = sim.budget || {byArea: {}, free: 0, over: 0}
  const rows = Object.entries(B.byArea).map(([id, h]) => ({area: id, t: (area(id) || {t: id}).t, hours: h, txt: hTxt(h), pct: +(h / 1.68).toFixed(1)}))
    .sort((a, b) => b.hours - a.hours).concat({area: 'free', t: 'Free', hours: B.free, txt: hTxt(B.free), pct: +(B.free / 1.68).toFixed(1)})
  const E = sim.energy, kept = sim.adherence ? sim.adherence.kept : null
  const energy = !E ? '' : Math.abs(E.perWeek) < .005 && E.kcal === E.need
    ? `Calories match the estimated need of ${E.need} kcal, so weight should hold, give or take ${Math.abs(E.hi).toFixed(2)} kg a week.`
    : `${E.kcal} kcal against an estimated need of ${E.need} kcal: about ${sgn(E.perWeek)}${Math.abs(E.perWeek).toFixed(2)} kg a week (${sgn(E.lo)}${Math.abs(E.lo).toFixed(2)} to ${sgn(E.hi)}${Math.abs(E.hi).toFixed(2)}). The range is the need estimate being off by up to ${E.range} kcal a day${E.calibrated ? ', after adjusting for your own weight trend' : ''}.`
  const unit = (v, u) => (u === 'hours' ? hTxt(v) : `${Number.isInteger(v) ? v : v.toFixed(1)}${u ? ' ' + u : ''}`)
  const flagRow = f => ({
    id: f.id, text: f.text, area: f.area || null, areaT: f.area && area(f.area) ? area(f.area).t : '', path: f.path, label: f.path ? labelOf(f.path) : '',
    fix: Array.isArray(f.fix) && f.fix.length ? f.fix.map(o => `${labelOf(o.path)}: ${fmtOf(o.path, o.to)}`).join('; ') : '',
  })
  const tr = sim.trade
  return {
    which, simulated: true, stale: !!(d && d.stale), weeks: sim.weeks, week,
    budget: {total: 168, free: B.free, freeTxt: hTxt(B.free), over: B.over, rows},
    projections: (sim.outcomes || []).filter(o => !o.area).map(o => projection(o, sim)),
    figures: (sim.outcomes || []).filter(o => o.area).map(o => ({id: o.id, area: o.area, areaT: (area(o.area) || {t: ''}).t, label: o.label, txt: figure(o), text: o.text || ''})),
    gaps: (sim.gaps || []).map(g => ({
      id: g.id, area: g.area, areaT: (area(g.area) || {t: ''}).t, goal: g.goal,
      txt: [g.lands ? `At this rate, about ${g.lands}.` : '', g.text, g.changes.length ? `${g.changes.length === 1 ? 'This change' : 'These changes'} would shorten it: ${g.changes.join('; ')}.` : ''].filter(Boolean).join(' '),
    })),
    kpis: (sim.kpis || []).map(k => ({id: k.id, t: k.t, areaT: k.area && area(k.area) ? area(k.area).t : '', v: k.p, txt: `expected on about ${Math.round(k.p * 10)} days in 10`})),
    kept: kept === null ? null : {v: kept, txt: `About ${Math.round(kept * 100)}% of the plan kept`},
    chart: weightChart(sim), energy,
    returns: (sim.returns || []).map(r => ({
      id: r.id, t: r.t, area: r.area,
      txt: r.id === 'trade' ? `${unit(r.atHorizon, r.unit)} bought over ${r.weeksRunning} ${r.weeksRunning === 1 ? 'week' : 'weeks'}` : `${unit(r.perWeek, r.unit)} a week: ${unit(r.atHorizon, r.unit)} in ${sim.weeks} weeks, ${unit(r.atYear, r.unit)} in a year`,
      wait: r.id === 'trade' ? '' : `Start a year from now and that year's ${unit(r.atYear, r.unit)} are not there.`,
    })),
    firstBenefits: (sim.firstBenefits || []).map(b => ({id: b.id, t: b.t, txt: b.day <= 1 ? 'from the first day' : `in about ${b.day} days`})),
    flags: Object.assign(Object.fromEntries(['block', 'warn', 'note'].map(l => [l, sim.flags.filter(f => f.level === l).map(flagRow)])), {n: sim.flags.length}),
    tuning: (d ? d.tuning : []).map(t => ({path: t.path, label: labelOf(t.path), fromTxt: fmtOf(t.path, t.from), toTxt: fmtOf(t.path, t.to), why: t.why})),
    readiness: {
      score: sim.readiness, c: sim.readiness >= 80 ? 'w' : sim.readiness > SIM_RULES.readiness.blockCap ? 'l' : 'a',
      txt: sim.readiness >= 80 ? 'Ready' : sim.readiness > SIM_RULES.readiness.blockCap ? 'Workable' : 'Not ready',
      parts: (sim.readinessParts || []).slice(0, 3),
    },
    trade: tr ? {txt: `${hm(tr.hours)} a night instead of ${hm(tr.usual)} until ${tr.until}: about ${tr.bought} hours for ${tr.play}.`, cost: tr.cost, own: tr.own.map(x => x.text)} : null,
    canStart: which === 'draft' && !blocked, blocked, note: NOTE,
  }
}

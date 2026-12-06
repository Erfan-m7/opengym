// The daily KPI tracker (docs/research/high-performer.md section 7; docs/ENGINE_PLAN.md section 4).
//
// A KPI is a lead measure: a number the person controls today (in bed on time, minutes studied,
// protein hit), never an outcome they hope for. Each area that is on offers its own (the `kpis`
// face, areas/base.js); the person keeps up to five (`areas.direction.kpis` in the definition) and
// Today shows them as one tracker.
//
//   kpiList()          every KPI the areas that are on offer
//   chosenKpis()       the ids being tracked: the person's choice, else the first KPI of each of
//                      their top areas, up to five
//   kpiModel(day)      each chosen KPI today (value against target, done or not) and its last 14 days
//   kpiWeekModel()     the last seven days' count per KPI, and the longest run still going
//   kpiChooseModel(areaId?)   the list to choose from, for the area pages
//   actKpis(ids) / actKpiToggle(id)   the choice, as an edit of the live definition
//
// A day reads as 'hit', 'miss' or 'none' (not logged: no answer, a step neither ticked nor
// skipped, or a step the day did not ask for). 'none' neither counts nor breaks a run.
import { state, toast, engineLive, liveAreas, L, FIELDS } from '../store.js'
import { key, addDays, fromKey } from '../util.js'
import { nums } from '../core.js'
import { CM, dayPlan } from '../char.js'
import { runKey, stepState } from '../run.js'
import { AREAS, area } from './areas/index.js'
import { normProfile } from './person.js'
import { config, person, edit } from './commands.js'
import { getPath, PATHS } from './config.js'
import { areaOrder } from './schedule.js'

export const KPI_MAX = 5
export const KPI_PATH = 'areas.direction.kpis'
const RUN_DAYS = 14, LOOK_BACK = 90

const fin = v => typeof v === 'number' && Number.isFinite(v)
const isOn = a => (a.core ? state.areas.includes(a.id) : liveAreas().includes(a))
// the definition a target is read from: the live one, else nothing (targets that need one are then not offered)
const defNow = () => (engineLive() ? config() : null)

// a KPI's target for a definition: a positive number, true, or null (not offered)
function targetOf(k, def) {
  let t = null
  try { t = k.target(def || {}) } catch { return null }
  return t === true || (fin(t) && t >= 0) ? t : null
}

/** Every KPI the areas that are on offer, in area order:
    [{id, t, unit, area, areaT, target: number | true, yesNo: shown as done or not, atMost, targetTxt}] */
export function kpiList() {
  const def = defNow(), out = []
  for (const a of AREAS) {
    if (!a.built || !isOn(a)) continue
    for (const k of a.kpis) {
      const target = targetOf(k, def)
      if (target === null || out.some(x => x.id === k.id)) continue
      // a measure with no unit reads as done or not, whatever its field counts in
      out.push({id: k.id, t: k.t, unit: k.unit, area: a.id, areaT: a.t, target, yesNo: target === true || !k.unit, atMost: !!k.atMost, targetTxt: targetTxt(k, target), kpi: k})
    }
  }
  return out
}

const units = (n, unit) => (unit ? ` ${unit}${n === 1 ? '' : 's'}` : '')
function targetTxt(k, target) {
  if (target === true) return 'Every day it is asked for'
  if (!k.unit) {
    // the answer that counts, in the check-in's own words ("Whole block")
    const F = k.from.field ? FIELDS[k.from.field] : null, o = F && Array.isArray(F.o) ? F.o.find(x => x[0] === target) : null
    return o ? (k.atMost ? `${o[1]} or less` : o[1]) : 'Every day it is asked for'
  }
  return k.atMost ? `${target}${units(target, k.unit)} at most` : `${target}${units(target, k.unit)} or more`
}

// the ids the definition holds, when it holds a list
function stored() {
  const v = engineLive() ? getPath(config(), KPI_PATH) : undefined
  return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []
}

/** The ids being tracked, at most five. The person's own choice (`areas.direction.kpis`) where
    it names KPIs that are on offer; otherwise the first KPI of each of their top areas, in the
    order the week is paid out (schedule.js areaOrder). → {ids, own: the person chose them} */
export function chosen() {
  const list = kpiList(), have = stored().filter(id => list.some(k => k.id === id)).slice(0, KPI_MAX)
  if (have.length) return {ids: have, own: true}
  const who = person(), order = areaOrder(defNow() || {}, who ? normProfile(who) : null), ids = []
  for (const id of order) {
    const first = list.find(k => k.area === id)
    if (first && ids.length < KPI_MAX) ids.push(first.id)
  }
  return {ids, own: false}
}
/** The ids being tracked. */
export function chosenKpis() { return chosen().ids }

/* ---------- reading a day ---------- */

// the step ids a day asks for, worked out once per day per model
function planIds(cache, day) {
  if (!cache.has(day)) {
    let ids = []
    try { ids = dayPlan(nums(), day).items.map(x => x.id) } catch { ids = [] }
    cache.set(day, ids)
  }
  return cache.get(day)
}

// one KPI on one day → {st: 'hit' | 'miss' | 'none', value: number | null}
function read(x, day, cache) {
  const f = x.kpi.from, none = {st: 'none', value: null}
  if (f.measure) {
    const m = Object.hasOwn(CM, f.measure) ? CM[f.measure] : null
    if (!m || typeof m[1] !== 'function') return none
    const r = m[1](day)
    return r === null || r === undefined ? none : {st: r ? 'hit' : 'miss', value: null}
  }
  if (f.step) {
    if (!planIds(cache, day).includes(f.step)) return none
    const st = stepState(day, f.step)
    return st === 'd' ? {st: 'hit', value: null} : st === 's' ? {st: 'miss', value: null} : none
  }
  const v = L(day)[f.field]
  if (v === undefined) return none
  if (x.target === true) return {st: (fin(v) && v >= 1) || (typeof v === 'string' && v !== '') ? 'hit' : 'miss', value: fin(v) ? v : null}
  if (!fin(v)) return none
  return {st: (x.atMost ? v <= x.target : v >= x.target) ? 'hit' : 'miss', value: v}
}

// the run still going on a day: hits counted back from it, days not logged skipped, a miss ends it
function runAt(x, day, cache) {
  let n = 0, gap = 0
  for (let i = 0; i < LOOK_BACK && gap < RUN_DAYS; i++) {
    const r = read(x, key(addDays(fromKey(day), -i)), cache)
    if (r.st === 'miss') break
    if (r.st === 'hit') { n++; gap = 0 } else gap++
  }
  return n
}

function todayTxt(x, r) {
  if (x.yesNo) return r.st === 'hit' ? 'Done' : r.st === 'miss' ? 'Missed' : 'Not yet'
  if (r.value === null) return `Not logged · ${x.atMost ? 'at most ' : ''}${x.target}${units(x.target, x.unit)}`
  return x.atMost ? `${r.value} of ${x.target}${units(x.target, x.unit)} at most` : `${r.value} of ${x.target}${units(x.target, x.unit)}`
}

/** The tracker for a day (default: the day being lived).
    → {show: the engine is live and at least one KPI is tracked, live, day, own, max: 5,
       rows: [{id, t, area, areaT, yesNo, value, target, valueTxt, state: 'hit' | 'miss' | 'none', done,
               run: [{k, st}] the 14 days ending that day, oldest first, hits, logged, runTxt, runAria, streak}],
       done: how many are hit, line: '2 of 4 done today', choose: {v, to, label}} */
export function kpiModel(day) {
  const d = day || runKey(), live = engineLive(), {ids, own} = chosen(), list = kpiList(), cache = new Map()
  const rows = ids.map(id => list.find(k => k.id === id)).filter(Boolean).map(x => {
    const r = read(x, d, cache)
    const run = Array.from({length: RUN_DAYS}, (_, i) => { const k = key(addDays(fromKey(d), i - (RUN_DAYS - 1))); return {k, st: read(x, k, cache).st} })
    const hits = run.filter(c => c.st === 'hit').length, logged = run.filter(c => c.st !== 'none').length
    return {
      id: x.id, t: x.t, area: x.area, areaT: x.areaT, yesNo: x.yesNo, value: r.value, target: x.target,
      valueTxt: todayTxt(x, r), state: r.st, done: r.st === 'hit',
      run, hits, logged, runTxt: `${hits}/${logged}`,
      runAria: logged ? `${x.t}: hit on ${hits} of the last ${logged} days it was logged` : `${x.t}: nothing logged in the last ${RUN_DAYS} days`,
      streak: runAt(x, d, cache),
    }
  })
  const done = rows.filter(r => r.done).length
  return {
    show: live && rows.length > 0, live, day: d, own, max: KPI_MAX, rows, done,
    line: rows.length ? `${done} of ${rows.length} done today` : '',
    choose: {v: 'direction', to: 'kpis', label: own ? 'Change' : 'Choose yours'},
    note: own ? '' : 'The engine picked these from your areas. Keep up to five of your own.',
  }
}

/** The last seven days per tracked KPI, and the longest run still going.
    → {show: the engine is live and at least one KPI is tracked, days: [day keys, oldest first], own,
       rows: [{id, t, areaT, hits, logged, countTxt: '5 of 7 days', cells: [{k, st}], streak, streakTxt, aria}],
       longest: {id, t, days} | null, line, choose: {v, to, label}} */
export function kpiWeekModel({now = new Date()} = {}) {
  const d = runKey(now), {ids, own} = chosen(), list = kpiList(), cache = new Map()
  const days = Array.from({length: 7}, (_, i) => key(addDays(fromKey(d), i - 6)))
  const rows = ids.map(id => list.find(k => k.id === id)).filter(Boolean).map(x => {
    const cells = days.map(k => ({k, st: read(x, k, cache).st}))
    const hits = cells.filter(c => c.st === 'hit').length, logged = cells.filter(c => c.st !== 'none').length, streak = runAt(x, d, cache)
    return {
      id: x.id, t: x.t, areaT: x.areaT, hits, logged, cells, streak,
      countTxt: logged ? `${hits} of ${logged} ${logged === 1 ? 'day' : 'days'}` : 'Nothing logged',
      streakTxt: streak ? `${streak} in a row` : '',
      aria: logged ? `${x.t}: hit on ${hits} of the ${logged} ${logged === 1 ? 'day' : 'days'} logged this week${streak ? `, ${streak} in a row` : ''}` : `${x.t}: nothing logged this week`,
    }
  })
  const best = rows.filter(r => r.streak > 0).sort((a, b) => b.streak - a.streak)[0] || null
  return {
    show: engineLive() && rows.length > 0, days, own, rows,
    choose: {v: 'direction', to: 'kpis', label: own ? 'Change' : 'Choose yours'},
    longest: best ? {id: best.id, t: best.t, days: best.streak} : null,
    line: !rows.length ? '' : best ? `Longest run going: ${best.t}, ${best.streak} in a row.` : 'No run going yet. One hit starts one.',
  }
}

/* ---------- choosing ---------- */

/** The KPIs to choose from: every one on offer, or with an area id that area's only.
    → {can: the choice can be saved, why: sentence when it cannot, max: 5, count: how many are tracked, own,
       rows: [{id, t, areaT, targetTxt, chosen, full: not chosen and five already are}]} */
export function kpiChooseModel(areaId) {
  const {ids, own} = chosen(), live = engineLive(), has = Object.hasOwn(PATHS, KPI_PATH)
  const list = kpiList().filter(k => !areaId || k.area === areaId)
  return {
    can: live && has,
    why: !live ? 'The tracker runs on a plan. Start one with your Mentor, then choose what it follows.' : !has ? 'Direction does not hold the list yet, so the engine picks them for now.' : '',
    max: KPI_MAX, count: ids.length, own,
    rows: list.map(k => ({id: k.id, t: k.t, areaT: k.areaT, targetTxt: k.targetTxt, chosen: ids.includes(k.id), full: !ids.includes(k.id) && ids.length >= KPI_MAX})),
    note: own ? `You track ${ids.length} of ${KPI_MAX}. They are on Today every day.` : `The engine picked ${ids.length} from your areas. Tick one to make the list your own: up to ${KPI_MAX}.`,
  }
}

/** Set the tracked KPIs: `areas.direction.kpis` on the live definition, as your own change.
    Unknown ids are dropped; five at most. → {ok: true, ids} | {error} (also shown as a toast) */
export function actKpis(ids) {
  const fail = error => { toast(error); return {error} }
  if (!engineLive()) return fail('The tracker runs on a plan. Start one with your Mentor first.')
  if (!Object.hasOwn(PATHS, KPI_PATH)) return fail('Direction does not hold the list of KPIs yet.')
  const offered = kpiList().map(k => k.id)
  const next = [...new Set((Array.isArray(ids) ? ids : []).filter(id => offered.includes(id)))]
  if (next.length > KPI_MAX) return fail(`Five at most. Drop one before adding another.`)
  const r = edit(KPI_PATH, next)
  if (r.error) return fail(r.error)
  toast(next.length ? `Tracking ${next.length} of ${KPI_MAX} on Today.` : 'Back to the engine’s pick.')
  return {ok: true, ids: next}
}

/** Track a KPI, or stop. The first tick turns the engine's pick into the person's own list. */
export function actKpiToggle(id) {
  const {ids, own} = chosen()
  // ticking one of the engine's picks off keeps the rest; ticking a new one on starts from them
  const base = own ? ids : ids.slice()
  return actKpis(base.includes(id) ? base.filter(x => x !== id) : base.concat(id))
}

/** The KPIs an area offers, whether or not it is on: [{id, t, areaT, targetTxt}] (for its page). */
export function areaKpis(areaId) {
  const a = area(areaId), def = defNow()
  if (!a) return []
  return a.kpis.map(k => ({k, target: targetOf(k, def)})).filter(x => x.target !== null).map(({k, target}) => ({id: k.id, t: k.t, areaT: a.t, targetTxt: targetTxt(k, target)}))
}

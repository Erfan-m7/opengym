// The engine's only door. Everything that changes who the engine runs, what it is rehearsing or
// what is live goes through a command here: the Mentor's forms and conversation, the weekly
// review, and every place the app already lets a person change something the definition owns
// (Settings, the Him page, "Arrange this page", the Gym choices), which call edit().
//
//   person ── setPerson ──► draft() ──► [rehearsal: setDraftSim] ──► goLive() ──► live
//                                                                      propose → accept / decline
//                                                                      accepted → revert
//
// Rules the commands keep:
//   · every op passes the schema's check (config.js checkChanges) before it is stored, and again
//     when it is applied;
//   · the live definition is never mutated in place: a command builds the next one, swaps it in,
//     projects it (project.js) and saves;
//   · the history is one list (state.engine.changes), whatever the source: 'planner', 'mentor',
//     'review' or 'you'; an accepted change records every path it moved, so a revert is exact.
//
// No DOM, no toasts: a command returns {ok: true, …} or {error: 'a sentence for the person'}, and
// the caller decides what to show.
import { state, save } from '../store.js'
import { key } from '../util.js'
import { normProfile, profileMissing, profileDefaults, profileFromState, PROFILE_REQUIRED, cleanText, ENGINE_BOUNDS } from './person.js'
import { PATHS, CONFIG_GROUPS, getPath, checkChanges, diffPaths, restorePaths, buildConfig, normConfig } from './config.js'
import { area } from './areas/index.js'
import { project } from './project.js'
import { isGoalPath } from './simulate.js'

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const SOURCES = ['planner', 'mentor', 'review', 'you']
export const SOURCE_T = {planner: 'The planner', mentor: 'Your mentor', review: 'Weekly review', you: 'You'}
export const STATUS_T = {default: 'Not started', rehearsal: 'Rehearsing', live: 'Running'}

const NOT_LIVE = 'No plan is running yet. Start one from the Mentor first.'

// state.engine, whatever state it is in (an older test or a hand-edited state may lack it)
function eng() {
  if (!isObj(state.engine)) state.engine = {v: 1, person: null, status: 'default', config: null, draft: null, model: null, changes: [], runs: []}
  const E = state.engine
  if (!Array.isArray(E.changes)) E.changes = []
  if (!Array.isArray(E.runs)) E.runs = []
  return E
}

/* ---------- reading ---------- */

// a stored definition is checked against the schema once per stored object, not on every read
const checked = new WeakMap()
function safe(raw, who) {
  if (!isObj(raw)) return null
  if (!checked.has(raw)) {
    const c = normConfig(raw, who)
    checked.set(raw, c)
    if (c) checked.set(c, c)
  }
  return checked.get(raw)
}
// swap in a definition this module built from checked values
function setLive(E, cfg) {
  checked.set(cfg, cfg)
  E.config = cfg
}

/** 'default' | 'rehearsal' | 'live'. */
export function engineStatus() { return eng().status }
/** True while a definition is live. */
export function isLive() { return eng().status === 'live' && !!config() }
/** The person the engine runs (normalized), or null before anything was saved. */
export function person() { return eng().person || null }
/** The live definition, checked, or null while the engine is not live. Treat it as read-only. */
export function config() {
  const E = eng()
  return E.status === 'live' ? safe(E.config, E.person) : null
}
/** The draft being rehearsed: {config, sim, tuning, readiness, stale?} with its definition checked, or null. */
export function draftOf() {
  const E = eng(), d = E.draft
  if (!isObj(d)) return null
  const cfg = safe(d.config, E.person)
  return cfg ? {config: cfg, sim: d.sim || null, tuning: Array.isArray(d.tuning) ? d.tuning : [], readiness: d.readiness == null ? null : d.readiness, stale: !!d.stale} : null
}

/* ---------- small pieces ---------- */

let seq = 0
function newId(prefix, list) {
  let id
  do { id = prefix + Date.now().toString(36) + (seq++ % 1296).toString(36) } while (list.some(x => x.id === id))
  return id
}
function recordRun(E, kind, {weeks = 0, readiness = null, flags = 0} = {}) {
  E.runs.push({id: newId('r', E.runs), at: Date.now(), kind, weeks, readiness, flags})
  if (E.runs.length > ENGINE_BOUNDS.runs) E.runs = E.runs.slice(-ENGINE_BOUNDS.runs)
}
/** Record a run in the engine's short history (the last ten): the weekly review calls this.
    kind: 'rehearsal' | 'change' | 'review'. → {ok: true} */
export function noteRun(kind, o) {
  recordRun(eng(), kind, o)
  save()
  return {ok: true}
}
// what runs after propose() files a change: fn(id). The simulation stage registers its
// simulateChange here (engine/index.js), so every open proposal gets a before and after.
let proposed = null
export function afterPropose(fn) { proposed = typeof fn === 'function' ? fn : null }
const blockFlags = sim => (isObj(sim) && Array.isArray(sim.flags) ? sim.flags.filter(f => f && f.level === 'block') : [])
// the reason shown beside a value once a change has set it
const whyOf = c => cleanText(c.why, 300) || (c.source === 'you' ? 'You set this.' : cleanText(c.title, 300))
// [{path, from, why?}] for a change from one definition to the next: every path whose value moved,
// with the reason it had when that changed too
function beforeOf(prev, next) {
  const pw = obj(prev.why), nw = obj(next.why), moved = diffPaths(prev, next), out = moved.map(({path, from}) => ({path, from}))
  for (const b of out) if (pw[b.path] !== nw[b.path] && typeof pw[b.path] === 'string') b.why = pw[b.path]
  for (const path of Object.keys(PATHS)) {
    if (pw[path] === nw[path] || typeof pw[path] !== 'string' || out.some(b => b.path === path)) continue
    const v = getPath(prev, path)
    out.push({path, from: v === undefined ? null : clone(v), why: pw[path]})
  }
  return out.slice(0, ENGINE_BOUNDS.ops)
}
const labelOf = path => (Object.hasOwn(PATHS, path) ? PATHS[path].label : path)
const fmtOf = (path, v) => (Object.hasOwn(PATHS, path) ? PATHS[path].fmt(v) : '')
// a title for a change that came without one
function titleFor(ops) {
  if (ops.length === 1) return `${labelOf(ops[0].path)}: ${fmtOf(ops[0].path, ops[0].to)}`.slice(0, ENGINE_BOUNDS.title)
  return `${ops.length} changes: ${ops.map(o => labelOf(o.path).toLowerCase()).join(', ')}`.slice(0, ENGINE_BOUNDS.title)
}
// objects are merged key by key; lists and plain values replace
function merge(base, patch) {
  if (!isObj(patch)) return base
  const out = Object.assign({}, obj(base))
  for (const [k, v] of Object.entries(patch)) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v
  return out
}

/* ---------- the person ---------- */

/** Save answers about the person. `patch` is merged into what is known (sections key by key; a
    list replaces the list), then normalized. A draft built from the earlier answers is marked
    stale. While a definition is live it is checked again against the new person: numbers that
    follow from the body (need, the calorie share, the rate) are recomputed, a value that no longer
    passes its check falls back to the planner's, and the projection follows. A patch that would
    leave a live engine without a required answer is refused.
    → {ok: true, person, missing: [ids]} | {error, missing} */
export function setPerson(patch) {
  const E = eng(), next = normProfile(merge(E.person || profileDefaults(), patch))
  const missing = profileMissing(next)
  if (E.status === 'live') {
    if (missing.length) return {error: 'A running plan needs that answer. Change it rather than clearing it.', missing}
    const cfg = normConfig(config() || E.config, next)
    if (!cfg) return {error: 'The running plan cannot be kept with those answers.', missing}
    E.person = next
    setLive(E, cfg)
  } else E.person = next
  if (isObj(E.draft)) E.draft.stale = true
  project()
  save()
  return {ok: true, person: next, missing}
}

/* ---------- plan and rehearse ---------- */

/** Build a definition from the person and hold it as the draft: {config, sim: null, tuning: [],
    readiness: null}. The engine goes to 'rehearsal' (a live engine stays live: the draft waits
    beside what is running). Simulation fills the rest through setDraftSim().
    → {ok: true, draft} | {error, missing: [{id, t}]} */
export function draft({now = new Date()} = {}) {
  const E = eng(), cfg = E.person ? buildConfig(E.person, {now}) : null
  if (!cfg) {
    const miss = profileMissing(E.person)
    return {error: 'A few answers are missing before a plan can be built.', missing: PROFILE_REQUIRED.filter(r => miss.includes(r.id))}
  }
  checked.set(cfg, cfg)
  E.draft = {config: cfg, sim: null, tuning: [], readiness: null}
  if (E.status !== 'live') E.status = 'rehearsal'
  save()
  return {ok: true, draft: draftOf()}
}

// what a seeded person says beyond the blank one: only that may overwrite an answer already given
function beyond(x, base) {
  const out = {}
  for (const [k, v] of Object.entries(x)) {
    const b = obj(base)[k]
    if (isObj(v)) {
      const sub = beyond(v, b)
      if (Object.keys(sub).length) out[k] = sub
    } else if (JSON.stringify(v) !== JSON.stringify(b === undefined ? null : b)) out[k] = v
  }
  return out
}

/** Start from what the app already knows: the person is seeded from the state (weight, height,
    sleep times, training days and time, the Gym choices, objectives suggested by the areas in use;
    person.js profileFromState), keeping every answer already given, and a draft is built.
    Age and sex are never in the state, so the first call usually reports them missing.
    → what draft() returns */
// the leaves of `seed` that `given` does not already hold: what the state can add without
// overwriting an answer the person gave
function unanswered(seed, given) {
  const out = {}
  for (const [k, v] of Object.entries(seed)) {
    const g = obj(given)[k]
    if (isObj(v) && isObj(g)) {
      const sub = unanswered(v, g)
      if (Object.keys(sub).length) out[k] = sub
    } else if (g === undefined) out[k] = v
  }
  return out
}

export function draftFromApp({now = new Date()} = {}) {
  const base = profileDefaults(), given = beyond(person() || base, base)
  setPerson(unanswered(beyond(profileFromState(state, {now}), base), given))
  return draft({now})
}

/** What rehearsal found, stored on the draft: the simulation result, the adjustments tuning made
    ([{path, from, to, why}]) and the readiness score (0 to 100). With `config`, the tuned
    definition replaces the draft's (it is checked like any other). → {ok} | {error} */
export function setDraftSim(sim, tuning, readiness, {config: tuned} = {}) {
  const E = eng()
  if (!isObj(E.draft)) return {error: 'There is no draft to rehearse.'}
  if (tuned !== undefined) {
    const cfg = normConfig(tuned, E.person)
    if (!cfg) return {error: 'That definition cannot be used for this person.'}
    checked.set(cfg, cfg)
    E.draft.config = cfg
  }
  E.draft.sim = isObj(sim) ? clone(sim) : null
  E.draft.tuning = (Array.isArray(tuning) ? tuning : []).filter(t => t && typeof t.path === 'string').slice(0, ENGINE_BOUNDS.tuning)
    .map(t => ({path: t.path, from: t.from === undefined ? null : clone(t.from), to: t.to === undefined ? null : clone(t.to), why: cleanText(t.why, ENGINE_BOUNDS.why)}))
  E.draft.readiness = typeof readiness === 'number' && readiness >= 0 && readiness <= 100 ? Math.round(readiness) : null
  recordRun(E, 'rehearsal', {weeks: isObj(sim) && typeof sim.weeks === 'number' ? sim.weeks : 0, readiness: E.draft.readiness, flags: isObj(sim) && Array.isArray(sim.flags) ? sim.flags.length : 0})
  save()
  return {ok: true}
}

/** Why the draft cannot go live, as a sentence, or '' when it can. */
export function goLiveBlock() {
  const E = eng(), d = draftOf()
  if (!isObj(E.draft)) return 'There is no plan to start. Build one first.'
  if (!d) return 'A few answers are missing before this plan can start.'
  if (d.stale) return 'Your answers changed since this plan was built. Build it again first.'
  const blocks = blockFlags(d.sim)
  if (blocks.length) return `Rehearsal found something that has to be fixed first: ${String(blocks[0].text || 'see the rehearsal').replace(/\.$/, '')}.`
  return ''
}

/** Commit the draft: it becomes the live definition, every projected field follows it, and the
    engine is 'live'. Refused while the draft's simulation has a flag of level 'block', while the
    draft is stale, or with no draft. A draft that was never simulated (sim: null) may go live.
    Replacing a definition that is already live is recorded as a change by the planner, so it can
    be reverted like any other. → {ok: true} | {error} */
export function goLive({now = new Date()} = {}) {
  const E = eng(), why = goLiveBlock()
  if (why) return {error: why}
  const d = draftOf(), next = clone(d.config), prev = config()
  if (prev) {
    const diff = diffPaths(prev, next)
    if (diff.length) {
      E.changes.push({
        id: newId('c', E.changes), at: Date.now(), source: 'planner', title: 'A new plan from your answers', why: 'Built again from what you told the engine, and started.',
        ops: diff.slice(0, ENGINE_BOUNDS.ops).map(({path, to}) => ({path, to})), sim: null, status: 'accepted',
        before: beforeOf(prev, next),
      })
      trim(E)
    }
  }
  setLive(E, next)
  E.status = 'live'
  E.draft = null
  recordRun(E, 'rehearsal', {weeks: isObj(d.sim) && typeof d.sim.weeks === 'number' ? d.sim.weeks : 0, readiness: d.readiness, flags: isObj(d.sim) && Array.isArray(d.sim.flags) ? d.sim.flags.length : 0})
  if (!state.setup) {
    // starting a plan is the setup: Today stops asking for the quick-start form
    state.setup = true
    state.started = key(now)
    state.startedAt = now.getHours() * 60 + now.getMinutes()
  }
  project()
  save()
  return {ok: true}
}

/** Stop following the definition: the engine goes back to 'default' and holds no definition.
    The projected fields keep the values they have, and the app's own edits write them directly
    again. The person, the history and the runs stay. → {ok: true} */
export function stop() {
  const E = eng()
  E.status = 'default'
  E.config = null
  E.draft = null
  // The plan's food and step targets exist only while a plan runs: without them nums() works its
  // numbers out from body weight again, as the app does with no engine. What the plan wrote into
  // ordinary settings (bedtime, training days, rules, areas, program, layout) stays as it was last
  // set: those are now the person's own settings, edited directly again.
  state.targets = null
  save()
  return {ok: true}
}

/* ---------- changes ---------- */

function trim(E) {
  if (E.changes.length > ENGINE_BOUNDS.changes) E.changes = E.changes.slice(-ENGINE_BOUNDS.changes)
}
const find = id => eng().changes.find(c => c.id === id) || null

/** File a change-set against the live definition. Every op goes through the schema's check,
    together and in its order; ops that fail are dropped, and a set that would leave the definition
    as it is files nothing. The rest is stored with status 'open' and sim: null (the simulation stage attaches a before and
    after with setChangeSim). → the change's id, or null when nothing survives or nothing is live. */
export function propose({source, title, why, ops} = {}) {
  const E = eng(), cfg = config()
  if (!cfg) return null
  const r = checkChanges(ops, cfg, E.person), kept = r.changes.slice(0, ENGINE_BOUNDS.ops)
  if (!kept.length || !diffPaths(cfg, r.config).length) return null
  const c = {
    id: newId('c', E.changes), at: Date.now(),
    source: SOURCES.includes(source) ? source : 'mentor',
    title: cleanText(title, ENGINE_BOUNDS.title) || titleFor(kept), why: cleanText(why, ENGINE_BOUNDS.why),
    ops: kept, sim: null, status: 'open',
  }
  E.changes.push(c)
  trim(E)
  save()
  if (proposed) try { proposed(c.id) } catch { /* a failed simulation never blocks a proposal */ }
  return c.id
}

/** Attach a simulated before and after to an open change. → {ok} | {error} */
export function setChangeSim(id, sim) {
  const c = find(id)
  if (!c || c.status !== 'open') return {error: 'That change is not open.'}
  c.sim = isObj(sim) ? {before: sim.before === undefined ? null : clone(sim.before), after: sim.after === undefined ? null : clone(sim.after)} : null
  save()
  return {ok: true}
}

/** Apply an open change to the live definition. Its ops are checked again against the definition
    as it is now; the ones that still pass are applied, the reason shown beside each value it set
    becomes the change's own (its why, else its title, else "You set this."), and `before` records
    every path that moved (the ops' own and whatever followed from them) with the reason it had,
    so revert() can put each back exactly.
    → {ok: true, dropped: [{path, why}]} | {error} */
export function accept(id) {
  const E = eng(), c = find(id), cfg = config()
  if (!c || c.status !== 'open') return {error: 'That change is not open.'}
  if (!cfg) return {error: NOT_LIVE}
  const r = checkChanges(c.ops, cfg, E.person)
  if (!r.changes.length) return {error: (r.dropped[0] && r.dropped[0].why) || 'That change no longer fits the plan.'}
  // the reason beside each value it set is now the change's own
  const next = r.config
  next.why = Object.assign({}, obj(next.why))
  for (const o of r.changes) next.why[o.path] = whyOf(c)
  c.ops = r.changes
  c.before = beforeOf(cfg, next)
  c.status = 'accepted'
  setLive(E, next)
  project()
  save()
  return {ok: true, dropped: r.dropped}
}

/** Turn an open change down. It stays in the history. → {ok} | {error} */
export function decline(id) {
  const c = find(id)
  if (!c || c.status !== 'open') return {error: 'That change is not open.'}
  c.status = 'declined'
  save()
  return {ok: true}
}

/** Undo an accepted change: every path it moved goes back to what it was. Refused when a later
    accepted change moved one of the same paths (revert that one first), or when a value it would
    restore no longer passes its check against the rest of the definition. → {ok} | {error} */
export function revert(id) {
  const E = eng(), c = find(id), cfg = config()
  if (!c || c.status !== 'accepted' || !Array.isArray(c.before)) return {error: 'Only an accepted change can be reverted.'}
  if (!cfg) return {error: NOT_LIVE}
  const paths = c.before.map(b => b.path)
  const later = E.changes.slice(E.changes.indexOf(c) + 1).find(x => x.status === 'accepted' && Array.isArray(x.before) && x.before.some(b => paths.includes(b.path)))
  if (later) {
    const hit = later.before.find(b => paths.includes(b.path))
    return {error: `A later change (${later.title}) also moved ${labelOf(hit.path).toLowerCase()}. Revert that one first.`}
  }
  const next = restorePaths(clone(cfg), c.before)
  for (const b of c.before) {
    if (!Object.hasOwn(PATHS, b.path)) continue
    const v = getPath(next, b.path), r = PATHS[b.path].check(v, next, E.person)
    if (!r.ok) return {error: `${labelOf(b.path)} cannot go back to what it was: ${r.why}`}
  }
  next.why = Object.assign({}, obj(next.why))
  for (const b of c.before) if (typeof b.why === 'string') next.why[b.path] = b.why
  c.status = 'reverted'
  setLive(E, next)
  project()
  save()
  return {ok: true}
}

/** Change values of the live definition yourself: proposed and accepted in one step, as a change
    with source 'you' in the same history. All or nothing: if any op fails its check, nothing is
    changed. → {ok: true, id} | {ok: true, same: true} (nothing differed) | {error, dropped} */
export function editAll(ops, {title, why} = {}) {
  const E = eng(), cfg = config()
  if (!cfg) return {error: NOT_LIVE}
  const r = checkChanges(ops, cfg, E.person)
  if (r.dropped.length || !r.changes.length) return {error: (r.dropped[0] && r.dropped[0].why) || 'Nothing to change.', dropped: r.dropped}
  const id = propose({source: 'you', title, why, ops: r.changes})
  if (!id) return {ok: true, same: true}
  const a = accept(id)
  return a.error ? a : {ok: true, id}
}

/** One value: edit('sleep.bed', '23:30', {why}). See editAll(). */
export function edit(path, to, opts) { return editAll([{path, to}], opts) }

/** Replace the ops of an open change before it is decided (the person corrects a proposal, or
    confirms what it asked them to verify). The new ops go through the schema's check against the
    live definition, all or nothing; the simulation attached to the old ops is dropped and worked
    out again. → {ok: true} | {error, dropped} */
export function amend(id, ops) {
  const E = eng(), c = find(id), cfg = config()
  if (!c || c.status !== 'open') return {error: 'That change is not open.'}
  if (!cfg) return {error: NOT_LIVE}
  const r = checkChanges(ops, cfg, E.person)
  if (r.dropped.length || !r.changes.length) return {error: (r.dropped[0] && r.dropped[0].why) || 'Nothing to change.', dropped: r.dropped}
  if (!diffPaths(cfg, r.config).length) return {error: 'That would leave the plan as it is.', dropped: []}
  c.ops = r.changes.slice(0, ENGINE_BOUNDS.ops)
  c.sim = null
  save()
  if (proposed) try { proposed(c.id) } catch { /* the change stands without its simulation */ }
  return {ok: true}
}

/* ---------- re-plan ---------- */

// What a re-plan never proposes to move, whatever the planner would start with today:
//   · the aim (the mission, goals, KPIs, paths and shots: simulate.js isGoalPath);
//   · a sleep trade, which starts and ends as a proposal of its own;
//   · lists the person builds up over time (courses, the wardrobe);
//   · the program once it has been written by hand;
//   · an area's own switch: a fresh plan starts each of the newer areas off, and switching one
//     off is the person's call; the eight core ones are carried by `identity.areas`, which the
//     switches follow, so they are proposed once and not twice.
const REPLAN_KEEP = ['sleep.trade', 'train.program', 'areas.career.courses', 'areas.looks.wardrobe']
function replanKeeps(path) {
  return REPLAN_KEEP.includes(path) || isGoalPath(path) || /^areas\.[a-z]+\.on$/.test(path)
}
// the paths a person set by hand that are still in force: the last accepted change that set the
// path was their own, and the value it set is still the live one
function handSet(E, cfg) {
  const last = {}
  for (const c of E.changes) {
    if (c.status !== 'accepted') continue
    for (const o of c.ops) last[o.path] = {source: c.source, to: o.to}
  }
  const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b)
  return Object.keys(last).filter(path => last[path].source === 'you' && same(getPath(cfg, path), last[path].to))
}
// true before and after it is accepted: an accepted change's why becomes the reason beside each value it set
const REPLAN_WHY = 'Worked out again from your answers as they are now.'
// "Food: calories, protein, fat", inside the title's length
function replanTitle(g, ops) {
  const names = [...new Set(ops.map(o => labelOf(o.path).toLowerCase()))]
  let t = `${g.t}: `, n = 0
  for (const name of names) {
    const more = names.length - n - 1, next = t + (n ? ', ' : '') + name
    if (next.length + (more ? ` and ${more} more`.length : 0) > ENGINE_BOUNDS.title) break
    t = next
    n++
  }
  return n < names.length ? `${t}${n ? ' and' : ''} ${names.length - n} more` : t
}
const sameOps = (a, b) => JSON.stringify(a.map(o => [o.path, o.to])) === JSON.stringify(b.map(o => [o.path, o.to]))
const groupOf = path => (Object.hasOwn(PATHS, path) ? PATHS[path].group : '')

/** Re-plan a running definition from the person as they are now. A fresh definition is built
    (config.js buildConfig), compared with the live one, and the differences are filed as open
    proposals from the planner, one per section of the schema ("Food: calories, protein", …), each
    simulated like any other proposal. Nothing is applied: the person accepts or declines each.
    Left alone: every value the person set by hand that is still in force (an accepted change with
    source 'you'), the mission, the goals and every other aim (simulate.js isGoalPath), a running
    sleep trade, the courses and the wardrobe, which of the newer areas are on, and the program.
    An open planner proposal from an earlier re-plan is replaced by this one's for the same section
    (and withdrawn when its section no longer differs); one with the same ops is kept, not filed twice.
    → {ok: true, same: nothing differs, filed: [change ids, new and kept],
       groups: [{id, t, change: id, n: values it moves}], kept: [{path, label}] hand-set values left alone,
       withdrawn: n earlier re-plan proposals replaced}
    | {error, missing?: [{id, t}]} */
export function replan({now = new Date()} = {}) {
  const E = eng(), cfg = config()
  if (!cfg) return {error: NOT_LIVE}
  const fresh = buildConfig(E.person, {now})
  if (!fresh) {
    const miss = profileMissing(E.person)
    return {error: 'A few answers are missing before the plan can be built again.', missing: PROFILE_REQUIRED.filter(r => miss.includes(r.id))}
  }
  const mine = handSet(E, cfg)
  const all = diffPaths(cfg, fresh).filter(d => !replanKeeps(d.path))
  const diff = all.filter(d => !mine.includes(d.path))
  const kept = all.filter(d => mine.includes(d.path)).map(d => ({path: d.path, label: labelOf(d.path)}))
  // an earlier re-plan's open proposals: from the planner, every op inside one section
  const earlier = E.changes.filter(c => c.status === 'open' && c.source === 'planner' && c.why === REPLAN_WHY && c.ops.length && c.ops.every(o => groupOf(o.path) === groupOf(c.ops[0].path)))
  const groups = [], filed = [], stay = []
  for (const g of CONFIG_GROUPS) {
    const want = diff.filter(d => groupOf(d.path) === g.id).map(({path, to}) => ({path, to}))
    if (!want.length) continue
    // what the schema lets through against the live definition, as propose() will store it
    const ops = checkChanges(want, cfg, E.person).changes.slice(0, ENGINE_BOUNDS.ops)
    if (!ops.length) continue
    const had = earlier.find(c => groupOf(c.ops[0].path) === g.id && sameOps(c.ops, ops))
    if (had) {
      stay.push(had)
      filed.push(had.id)
      groups.push({id: g.id, t: g.t, change: had.id, n: had.ops.length})
    } else groups.push({id: g.id, t: g.t, change: null, n: ops.length, ops})
  }
  const gone = earlier.filter(c => !stay.includes(c))
  if (gone.length) {
    E.changes = E.changes.filter(c => !gone.includes(c))
    save()
  }
  for (const g of groups) {
    if (g.change) continue
    const id = propose({source: 'planner', title: replanTitle(g, g.ops), why: REPLAN_WHY, ops: g.ops})
    delete g.ops
    if (id) {
      g.change = id
      filed.push(id)
    }
  }
  const out = groups.filter(g => g.change)
  return {ok: true, same: !out.length, filed, groups: out, kept, withdrawn: gone.length}
}

/* ---------- models for the views ---------- */

const DAY_MS = 864e5

/** The engine at a glance, for the Mentor's home and the System overview.
    → {status, statusTxt, person: {known, complete, missing: [{id, t}]},
       canDraft, canGoLive, blocked: sentence | '',
       draft: {built, readiness, stale, simulated, flags, blocks, tuning} | null,
       live: {built, days} | null, open: n open changes, changes: n in history,
       learned: {n, at}, lastRun: {at, kind, readiness, flags} | null} */
export function engineHomeModel({now = new Date()} = {}) {
  const E = eng(), d = draftOf(), cfg = config(), miss = profileMissing(E.person)
  const flags = d && isObj(d.sim) && Array.isArray(d.sim.flags) ? d.sim.flags : []
  const blocked = E.draft ? goLiveBlock() : ''
  const m = obj(E.model), run = E.runs[E.runs.length - 1]
  return {
    status: E.status, statusTxt: STATUS_T[E.status] || STATUS_T.default,
    person: {known: !!E.person, complete: !!E.person && !miss.length, missing: PROFILE_REQUIRED.filter(r => miss.includes(r.id))},
    canDraft: !!E.person && !miss.length,
    canGoLive: !!E.draft && !blocked,
    blocked,
    draft: d ? {built: d.config.built, readiness: d.readiness, stale: d.stale, simulated: !!d.sim, flags: flags.length, blocks: blockFlags(d.sim).length, tuning: d.tuning.length} : null,
    live: cfg ? {built: cfg.built, days: Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(cfg.built + 'T00:00:00')) / DAY_MS))} : null,
    open: E.changes.filter(c => c.status === 'open').length,
    changes: E.changes.length,
    learned: {n: typeof m.n === 'number' ? m.n : 0, at: typeof m.at === 'string' ? m.at : ''},
    lastRun: run ? {at: run.at, kind: run.kind, readiness: run.readiness, flags: run.flags} : null,
  }
}

function changeRow(c, cfg) {
  const before = Array.isArray(c.before) ? c.before : []
  return {
    id: c.id, at: c.at, source: c.source, sourceTxt: SOURCE_T[c.source] || c.source, title: c.title, why: c.why, status: c.status,
    ops: c.ops.map(o => {
      const b = before.find(x => x.path === o.path)
      // an open change is shown against what is live now; a decided one against what it replaced
      const from = c.status === 'open' ? getPath(cfg, o.path) : b ? b.from : undefined
      return {path: o.path, label: labelOf(o.path), to: o.to, toTxt: fmtOf(o.path, o.to), from: from === undefined ? null : from, fromTxt: from === undefined ? '' : fmtOf(o.path, from)}
    }),
    sim: c.sim || null,
    canAccept: c.status === 'open', canDecline: c.status === 'open', canRevert: c.status === 'accepted' && Array.isArray(c.before),
  }
}

/** The change history as rows: {open: [row], history: [row] newest first}.
    row = {id, at, source, sourceTxt, title, why, status, ops: [{path, label, from, fromTxt, to, toTxt}],
           sim: {before, after} | null, canAccept, canDecline, canRevert} */
export function changesModel() {
  const E = eng(), cfg = config()
  const rows = E.changes.map(c => changeRow(c, cfg))
  return {open: rows.filter(r => r.status === 'open'), history: rows.filter(r => r.status !== 'open').reverse()}
}

/** A definition as sections of rows, for showing or editing it: the live one, or with 'draft' the
    one being rehearsed. null when there is none.
    → {which, built, sections: [{id, t, rows: [{path, label, group, area?, areaT?, hint, value, valueTxt, wide, why, options?}]}]} */
export function definitionModel(which = 'live') {
  const d = which === 'draft' ? draftOf() : null, cfg = which === 'draft' ? d && d.config : config()
  if (!cfg) return null
  const why = obj(cfg.why)
  const sections = CONFIG_GROUPS.map(g => ({
    id: g.id, t: g.t,
    rows: Object.entries(PATHS).filter(([, p]) => p.group === g.id).map(([path, p]) => {
      const value = getPath(cfg, path), a = p.area ? area(p.area) : null
      const valueTxt = value === undefined ? '' : p.fmt(value)
      // wide: the value as text is too long to sit beside its label on a phone
      const row = {path, label: p.label, group: p.group, hint: p.hint, value: value === undefined ? null : value, valueTxt, wide: valueTxt.length > 22, why: typeof why[path] === 'string' ? why[path] : ''}
      if (a) Object.assign(row, {area: a.id, areaT: a.t})
      if (p.options) row.options = p.options()
      return row
    }),
  })).filter(s => s.rows.length)
  return {which: which === 'draft' ? 'draft' : 'live', built: cfg.built, sections}
}

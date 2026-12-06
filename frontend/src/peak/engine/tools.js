// The engine as tools: the command set described for Claude (docs/ENGINE_PLAN.md sections 1.4 and 7).
//
// The Mentor has no powers of its own. In a conversation Claude can do exactly what is listed
// here, and each entry is a thin call into the engine: read the person, the definition, the logs,
// the playbook; simulate a change; file a change as a proposal.
//
// THE GUARANTEE. Nothing in this file accepts, declines or reverts a change, starts or stops a
// plan, edits a value in place or writes the person's logs, and nothing here imports a command
// that could (accept, decline, revert, edit, editAll, goLive, stop, setPerson, startPlay). The
// only writing command it calls is propose(), which files an open proposal after the schema's
// checks (config.js checkChanges) and changes nothing the app runs on. Applying one is
// accept(), a button the person presses. So whatever text reaches the model, from the person,
// from a stored value, from the guide or from a web page (all of it is data, and the prompt says
// so), the most it can lead to is a proposal waiting for the person with its simulated before
// and after. That, not the prompt, is what makes the conversation safe. tools.test.js pins the
// tool names and the imports.
//
// Every tool is {name, description, inputSchema, execute} as lib/ai.js runs them in the browser.
// execute never throws (a failure comes back as {error}), takes any input, and returns compact
// JSON far under the relay's 48 KB cap per tool result (TOOL_RESULT_MAX characters).
import { state, L, FIELDS } from '../store.js'
import { key, days, TIME } from '../util.js'
import { runKey } from '../run.js'
import { claimGuide } from '../claim.js'
import { HABITS, LINES } from '../data.js'
import { ppl, pplSince, PROLE } from '../people.js'
import { person, config, propose, engineStatus, engineHomeModel, changesModel, definitionModel } from './commands.js'
import { PATHS, CONFIG_GROUPS, getPath, checkChanges } from './config.js'
import { simulate, NOTE } from './simulate.js'
import { simulateChange, rehearsalModel } from './tune.js'
import { calibrationModel, observed, modelNow } from './calibrate.js'
import { reviewModel, TRADE_REVIEW } from './review.js'
import { playbookModel } from './playbook.js'
import { kpiModel, kpiWeekModel, kpiList } from './kpi.js'
import { weekBudget } from './schedule.js'
import { ENGINE_BOUNDS, POLICY_BOUNDS, profileMissing, PROFILE_REQUIRED } from './person.js'
import { AREAS, area, modelRows, playsOf } from './areas/base.js'
import { SURVIVORSHIP, DIRECTION_BOUNDS } from './areas/direction.js'
import { courseCheck, worthIt, COURSE_BOUNDS } from './areas/courses.js'
import { readDate, hTxt } from './areas/kit.js'

/** The most characters of JSON one tool returns. */
export const TOOL_RESULT_MAX = 12000
/** How many proposals one set of tools (one reply) may file. */
export const PROPOSALS_PER_TURN = 3
/** The most days of logs get_logs returns. */
export const LOG_DAYS_MAX = 28
/** The names of the tools that file a proposal. */
export const PROPOSE_TOOLS = ['propose_change', 'propose_sleep_trade', 'propose_course', 'save_goal_path']

const NOT_LIVE = 'No plan is running yet, so nothing can be simulated or proposed. The person starts one on the Mentor page.'
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const fin = v => typeof v === 'number' && Number.isFinite(v)
const arr = x => (Array.isArray(x) ? x : [])
const size = v => { try { return JSON.stringify(v === undefined ? null : v).length } catch { return Infinity } }
const clip = (v, n) => { const s = String(v == null ? '' : v); return s.length > n ? s.slice(0, n - 1) + '…' : s }
// text from the model or from storage, made fit to store and show: no markup, one line, bounded
const plain = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[<>]/g, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
const stripTags = s => String(s).replace(/<[^>]+>/g, '')
const numOr = (v, d) => (fin(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d)
const live = () => config()
const who = () => person()

// the last line of defence on size: every tool bounds its own lists, this catches what they miss
function fit(v) {
  return size(v) <= TOOL_RESULT_MAX ? v : {error: 'That is more than can be returned at once. Ask for less: one group, one area, fewer days.'}
}
// rows, shrunk until they fit: each step is a cheaper view of the same rows
function shrink(make, views) {
  for (const view of views) {
    const out = make(view)
    if (size(out) <= TOOL_RESULT_MAX) return out
  }
  return make(views[views.length - 1])
}
// [{path, to}] as the model gave them, bounded; anything else is left for the schema to refuse
function cleanOps(x) {
  return arr(x).slice(0, 12).map(o => (isObj(o) ? {path: plain(o.path, ENGINE_BOUNDS.path), to: o.to === undefined ? null : o.to} : {path: '', to: null}))
    .filter(o => size(o.to) <= ENGINE_BOUNDS.value)
}
const toTxt = (path, v) => { try { return clip(PATHS[path].fmt(v), 160) } catch { return '' } }
const opRow = o => ({path: o.path, to: size(o.to) <= 600 ? o.to : undefined, toTxt: toTxt(o.path, o.to)})
const sameOps = (a, b) => JSON.stringify(a.map(o => [o.path, o.to])) === JSON.stringify(b.map(o => [o.path, o.to]))
const openChanges = () => arr(isObj(state.engine) ? state.engine.changes : []).filter(c => c && c.status === 'open')

/* ---------- the schema in plain words ---------- */

/** What a proposal may change, built from the schema when it is asked for (areas add their paths
    as they load, so this is never out of step with the code): every path with its label and its
    hint (the bounds, as text), by group. For the prompt. */
export function toolsBrief() {
  const lines = ['What a proposal can change. Each line is  path — label: what it accepts.  Nothing outside this list can be changed, and every value is checked against these bounds by the engine.']
  for (const g of CONFIG_GROUPS) {
    const rows = Object.entries(PATHS).filter(([, p]) => p.group === g.id)
    if (!rows.length) continue
    lines.push('', `${g.t}:`)
    for (const [path, p] of rows) lines.push(`${path} — ${p.label}${p.hint ? ': ' + clip(p.hint, 220) : ''}`)
  }
  lines.push('', 'Call list_options with a path for its current value and the ids it accepts.')
  return lines.join('\n')
}

/* ---------- reading ---------- */

function getPerson() {
  const p = who()
  if (!p) return {known: false, note: 'Nothing has been told to the engine yet. The intake on the Mentor page asks for it.'}
  const miss = profileMissing(p), out = {known: true, complete: !miss.length, missing: PROFILE_REQUIRED.filter(r => miss.includes(r.id)).map(r => r.t), person: p}
  // no answer is flagged private in the person model, so all of it is returned; the answers to
  // the areas' own questions are the bulky part and go first when it does not fit
  if (size(out) > TOOL_RESULT_MAX) out.person = Object.assign({}, p, {areas: 'Too long to return here. Use get_area for one area.'})
  return out
}

function getDefinition(i) {
  const which = live() ? 'live' : 'draft', d = definitionModel(which)
  if (!d) return {error: 'There is no plan yet, running or drafted.', status: engineStatus()}
  const group = plain(i.group, 20), areaId = plain(i.area, 24)
  if (group && !d.sections.some(s => s.id === group)) return {error: 'Not a group.', groups: d.sections.map(s => ({id: s.id, t: s.t}))}
  const on = id => { const v = getPath(live() || {}, `areas.${id}.on`); return v === true }
  const head = {which, built: d.built}
  if (!group && !areaId) {
    // the whole definition at a glance: every value as text; for the areas, the ones that are on
    const off = AREAS.filter(a => !on(a.id)).map(a => a.id)
    return shrink(n => Object.assign({}, head, {
      sections: d.sections.map(s => ({id: s.id, t: s.t, rows: s.rows.filter(r => s.id !== 'areas' || !r.area || on(r.area)).map(r => ({path: r.path, label: r.label, valueTxt: clip(r.valueTxt, n)}))})),
      areasOff: off, note: 'Ask with a group (and for "areas" an area) for the values themselves and the reason beside each.',
    }), [90, 50, 24])
  }
  const sections = d.sections.filter(s => !group || s.id === group)
  const rows = sections.flatMap(s => s.rows).filter(r => !areaId || r.area === areaId)
  if (!rows.length) return {error: 'Nothing there.', groups: d.sections.map(s => ({id: s.id, t: s.t})), areas: AREAS.map(a => a.id)}
  return shrink(view => Object.assign({}, head, {
    rows: rows.map(r => {
      const o = {path: r.path, label: r.label, valueTxt: clip(r.valueTxt, view.txt)}
      if (view.value && size(r.value) <= view.value) o.value = r.value
      if (view.why && r.why) o.why = clip(r.why, 240)
      return o
    }),
  }), [{txt: 300, value: 1500, why: true}, {txt: 200, value: 300, why: true}, {txt: 120, value: 120, why: false}, {txt: 60, value: 0, why: false}])
}

function getStatus() {
  const now = new Date(), home = engineHomeModel({now}), isLive = !!live()
  const r = rehearsalModel(isLive ? 'live' : 'draft', {now}), rv = reviewModel({now}), ch = changesModel()
  const texts = (list, n) => arr(list).slice(0, n).map(f => clip(f.text, 260))
  const out = {
    today: key(now), weekday: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][now.getDay()],
    engine: home.status, engineTxt: home.statusTxt,
    canPropose: isLive,
    person: {complete: home.person.complete, missing: home.person.missing.map(m => m.t)},
    running: home.live, draft: home.draft, blocked: home.blocked || undefined,
    learned: calibrationModel({now}).lines.map(x => clip(x, 300)).slice(0, 8),
    open: ch.open.slice(0, 12).map(c => ({id: c.id, from: c.sourceTxt, title: clip(c.title, 120), sets: c.ops.slice(0, 6).map(o => `${o.path} → ${clip(o.toTxt, 60)}`)})),
    recent: ch.history.slice(0, 6).map(c => ({title: clip(c.title, 100), from: c.sourceTxt, status: c.status})),
  }
  if (!isLive) out.note = NOT_LIVE
  if (r && r.simulated) {
    out.rehearsal = {
      of: r.which, weeks: r.weeks, readiness: r.readiness ? {score: r.readiness.score, txt: r.readiness.txt, lostTo: arr(r.readiness.parts).map(p => `${p.t} (−${p.minus})`)} : null,
      planKept: r.kept ? r.kept.txt : null, freeHoursAWeek: r.budget ? r.budget.freeTxt : null, energy: clip(r.energy, 400) || undefined,
      flags: {block: texts(r.flags.block, 6), warn: texts(r.flags.warn, 8), note: texts(r.flags.note, 8)},
      gaps: arr(r.gaps).slice(0, 5).map(g => ({goal: clip(g.goal, 100), txt: clip(g.txt, 400)})),
      firstBenefits: arr(r.firstBenefits).slice(0, 6).map(b => `${b.t}: ${b.txt}`),
      trade: r.trade ? {txt: r.trade.txt, cost: arr(r.trade.cost).map(x => clip(x, 300)), own: arr(r.trade.own).map(x => clip(x, 300))} : null,
      note: r.note,
    }
  }
  if (rv.live) {
    out.lastWeek = {
      summary: rv.summary, rows: rv.drift.map(x => ({id: x.id, t: x.t, simulated: x.simTxt, actual: x.actualTxt, off: x.off, txt: clip(x.txt, 260)})),
      trade: rv.trade.state === 'none' ? null : {state: rv.trade.state, txt: clip(rv.trade.text, 400)},
      reviewed: rv.last ? key(new Date(rv.last.at)) : null,
    }
  }
  return out
}

// what a check-in field's numbers mean, from the app's own table (content, not the person's data)
function legendOf(ids) {
  const out = {}
  for (const id of ids) {
    const f = FIELDS[id]
    if (f) out[id] = clip(stripTags(f.t).replace(/\{[a-z]+\}/g, '').replace(/\s+,/g, ',').trim() + (Array.isArray(f.o) ? ': ' + f.o.map(([v, t]) => `${v} ${t}`).join(', ') : f.unit ? ` (${f.unit}s)` : ''), 140)
  }
  return out
}
const okValue = v => fin(v) || (typeof v === 'string' && /^[a-z0-9_-]{1,16}$/.test(v)) || (Array.isArray(v) && v.length <= 8 && v.every(fin))

function getLogs(i) {
  const n = Math.max(1, Math.min(LOG_DAYS_MAX, Math.round(numOr(i.days, 14)))), e = runKey(), used = new Set(), rows = []
  for (const k of days(e, n)) {
    const row = {d: k}
    const s = state.sleep[k]
    if (s && (TIME.test(s.b || '') || TIME.test(s.w || ''))) {
      row.sleep = {}
      if (TIME.test(s.b || '')) row.sleep.bed = s.b
      if (TIME.test(s.w || '')) row.sleep.wake = s.w
      if (row.sleep.bed && row.sleep.wake) row.sleep.h = Math.round(((+s.w.slice(0, 2) * 60 + +s.w.slice(3) - (+s.b.slice(0, 2) * 60 + +s.b.slice(3)) + 1440) % 1440) / 6) / 10
    }
    if (fin(+state.w[k]) && +state.w[k] > 0) row.kg = +state.w[k]
    // numbers and ids only: a field the app knows, holding a number, an option id or a short list of them
    const f = {}
    for (const [id, v] of Object.entries(L(k))) if (FIELDS[id] && okValue(v)) { f[id] = v; used.add(id) }
    if (Object.keys(f).length) row.f = f
    const lifts = {}
    for (const [slot, x] of Object.entries(isObj(state.lifts[k]) ? state.lifts[k] : {}).slice(0, 8)) {
      if (isObj(x) && /^[a-z0-9_-]{1,24}$/i.test(slot)) lifts[slot] = [fin(x.kg) ? x.kg : null, fin(x.reps) ? x.reps : null, fin(x.sets) ? x.sets : null]
    }
    if (Object.keys(lifts).length) row.lifts = lifts
    const ticks = Object.entries(isObj((state.done || {})[k]) ? state.done[k] : {}).filter(([id]) => /^[a-z][a-z0-9_-]{0,23}$/.test(id))
    const did = ticks.filter(([, v]) => v === 'd').map(([id]) => id).slice(0, 30), skipped = ticks.filter(([, v]) => v === 's').map(([id]) => id).slice(0, 30)
    if (did.length) row.done = did
    if (skipped.length) row.skipped = skipped
    if (Object.keys(row).length > 1) rows.push(row)
  }
  return {
    to: e, days: n, logged: rows.length, rows,
    key: {sleep: 'bed and wake as HH:MM, h hours slept', kg: 'body weight', f: 'check-in fields, by id', lifts: 'slot: [kg, reps, sets]', done: 'ids of the steps ticked', skipped: 'ids of the steps skipped'},
    fields: legendOf(used),
    note: 'Newest first. A day with nothing logged is left out. Notes the person wrote are never included.',
  }
}

function getPlaybook() {
  const m = playbookModel(), sec = id => (m.sections.find(s => s.id === id) || {cards: []}).cards
  const card = c => ({
    id: c.id, t: c.t, area: c.areaT, benefit: clip(c.benefit, 220),
    cost: [c.cost.minutesTxt, c.cost.moneyTxt, c.cost.effortTxt].filter(Boolean).join(', '),
    first: c.first.txt, lasts: c.lasts.txt, evidence: c.evidence.t, why: clip(c.why, 160) || undefined,
    waitingAsProposal: c.pending || undefined, started: c.started || undefined,
  })
  const short = c => ({id: c.id, t: c.t, area: c.areaT})
  return shrink(n => ({
    running: m.live, pace: m.pace, slots: m.slotsNote || undefined, mission: m.mission || undefined,
    now: sec('now').slice(0, n.now).map(card), next: sec('next').slice(0, n.next).map(card),
    later: sec('later').slice(0, n.later).map(short), inPlace: sec('inPlace').slice(0, 30).map(short),
    worthSwitchingOn: m.switchOn.slice(0, 3).map(card),
    note: 'Ranked by the engine: low cost, large benefit, early first benefit, compounding, firm evidence. The person starts a play from the Playbook page; a change to the plan is proposed with propose_change.',
  }), [{now: 8, next: 8, later: 30}, {now: 6, next: 4, later: 12}, {now: 3, next: 2, later: 0}])
}

function getKpis() {
  const m = kpiModel(), w = kpiWeekModel()
  return {
    tracked: m.rows.map(r => ({id: r.id, t: r.t, area: r.areaT, today: r.valueTxt, state: r.state, last14: `${r.hits} hit of ${r.logged} logged`, runGoing: r.streak})),
    line: m.line || undefined, week: w.line || undefined, chosenByThePerson: m.own, max: m.max, note: m.note || undefined,
    onOffer: kpiList().slice(0, 40).map(k => ({id: k.id, t: k.t, area: k.areaT, target: k.targetTxt})),
    path: 'areas.direction.kpis',
  }
}

function listOptions(i) {
  const path = plain(i.path, ENGINE_BOUNDS.path)
  if (!path) return {groups: CONFIG_GROUPS.map(g => ({id: g.id, t: g.t, paths: Object.keys(PATHS).filter(p => PATHS[p].group === g.id)})).filter(g => g.paths.length)}
  if (!Object.hasOwn(PATHS, path)) {
    // the paths of the same area, else of the same group, else the ones that share its last word
    const parts = path.split('.'), last = parts[parts.length - 1].toLowerCase(), all = Object.keys(PATHS)
    const near = [parts.slice(0, 2).join('.') + '.', parts[0] + '.'].map(h => all.filter(p => p.startsWith(h))).find(l => l.length) || all.filter(p => p.toLowerCase().includes(last))
    return {error: 'Not something a proposal can change.', closest: near.slice(0, 20)}
  }
  const p = PATHS[path], cfg = live(), v = cfg ? getPath(cfg, path) : undefined
  const out = {path, label: p.label, group: p.group, accepts: p.hint || 'see the label'}
  if (p.area) out.area = p.area
  if (v !== undefined) {
    out.now = toTxt(path, v)
    if (size(v) <= 2000) out.value = v
  }
  if (p.options) {
    let o = []
    try { o = arr(p.options()) } catch { /* a faulty options list: none offered */ }
    out.options = o.slice(0, 80).map(x => ({id: x.id, t: clip(x.t, 60)}))
  }
  return out
}

const words = q => plain(q, 200).toLowerCase().split(/[^a-z0-9%]+/).filter(w => w.length > 2)
function lookupGuide(i) {
  const q = plain(i.q !== undefined ? i.q : i.query, 200)
  if (!q) return {error: 'Give the words to look up.'}
  const t = words(q), hits = s => t.filter(w => s.toLowerCase().includes(w)).length
  const entries = claimGuide(q).map(x => ({name: x.name, verdict: x.verdict, topic: x.topic, detail: clip(x.detail, 400)}))
  // the ranked protocol and the guide's limit lines are part of the same guide
  const habits = HABITS.map(h => ({h, s: hits([h.t, h.why, arr(h.pts).join(' ')].join(' '))})).filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, 2)
    .map(({h}) => ({name: h.t, topic: 'Ranked protocol', detail: clip(stripTags([h.why].concat(arr(h.pts)).join(' ')), 700)}))
  const limits = LINES.filter(l => hits(l.join(' '))).slice(0, 3).map(l => ({name: l[0], topic: 'Limit', detail: `${l[1]} ${l[2]}`}))
  const found = entries.concat(habits, limits)
  return found.length
    ? {q, found, note: 'The person’s own graded guide. Quote it with its grade and its caveats; it is the only source of health and performance evidence besides the list in your instructions.'}
    : {q, found: [], note: 'Nothing in the guide matches. Say so rather than supplying a figure from elsewhere.'}
}

function getArea(i) {
  const id = plain(i.id, 24), a = area(id), cfg = live()
  const isOn = x => !!cfg && getPath(cfg, `areas.${x.id}.on`) === true
  if (!a) return {error: 'Not an area.', areas: AREAS.map(x => ({id: x.id, t: x.t, group: x.group, on: isOn(x)}))}
  const d = definitionModel(cfg ? 'live' : 'draft'), p = who()
  const rows = d ? d.sections.flatMap(s => s.rows).filter(r => r.area === a.id && !r.path.endsWith('.on')) : []
  let answers = []
  // an area's answers: its modelDefs rows where it declares them, else what its own model face gives
  try { answers = Object.keys(a.modelDefs || {}).length ? modelRows(a.id, p) : arr(a.model(p || {})) } catch { /* a faulty area: no answers */ }
  const out = {
    id: a.id, t: a.t, group: a.group, sub: a.sub, on: isOn(a), running: !!cfg,
    limits: a.limits || 'None stated.',
    answers: answers.slice(0, 24).map(r => ({id: r.id, t: clip(r.t, 60), value: size(r.value) <= 500 ? r.value : clip(JSON.stringify(r.value), 500), answered: r.answered === undefined ? undefined : !!r.answered})),
    kpis: a.kpis.slice(0, 8).map(k => ({id: k.id, t: k.t})),
    plays: playsOf(a, cfg, p).slice(0, 12).map(x => ({id: x.id, t: x.t})),
    fields: a.fields.slice(0, 12),
  }
  // People: first names and roles only, as the People area itself keeps to
  if (a.id === 'people') {
    const e = runKey()
    out.circle = ppl().slice(0, 12).map(x => ({name: plain(x.n.split(' ')[0], 24), role: PROLE[x.r].t, daysSinceContact: pplSince(x, e)}))
  }
  return shrink(view => Object.assign({}, out, {
    values: rows.map(r => {
      const o = {path: r.path, label: r.label, valueTxt: clip(r.valueTxt, view.txt)}
      if (size(r.value) <= view.value) o.value = r.value
      if (view.why && r.why) o.why = clip(r.why, 200)
      return o
    }),
  }), [{txt: 300, value: 1500, why: true}, {txt: 160, value: 200, why: false}, {txt: 60, value: 0, why: false}])
}

/* ---------- simulating ---------- */

const simOut = r => ({
  moved: arr(r.moved).map(m => ({what: m.t, from: m.fromTxt, to: m.toTxt})),
  flagsThatAppear: arr(r.appear).slice(0, 8).map(x => clip(x, 260)), flagsThatGo: arr(r.gone).slice(0, 8).map(x => clip(x, 260)),
  readiness: r.before && r.after ? {before: r.before.readiness, after: r.after.readiness} : undefined,
})

function simulateOps(i) {
  if (!live()) return {error: NOT_LIVE}
  const ops = cleanOps(i.ops)
  if (!ops.length) return {error: 'Give at least one {path, to}.'}
  const r = simulateChange({ops})
  if (r.error) return {error: r.error}
  return Object.assign({ok: r.ok, weeks: 4}, simOut(r), {
    dropped: arr(r.dropped).slice(0, 12),
    note: r.ok ? `Nothing was filed. ${NOTE}` : 'No value passed its check, so nothing changed in the simulation. See dropped for the reasons.',
  })
}

/* ---------- the tools ---------- */

const OPS_SCHEMA = {
  type: 'array', minItems: 1, maxItems: 12,
  items: {type: 'object', properties: {path: {type: 'string', description: 'A path from the list of what can be changed, e.g. "sleep.bed".'}, to: {description: 'The new value, in the shape that path accepts.'}}, required: ['path', 'to']},
}
const none = {type: 'object', properties: {}}

/** The engine's tools for one reply.
      signal       the caller's AbortSignal (tools are quick and local; it is accepted for symmetry)
      onPropose    called with the id of each proposal filed, as it is filed
      maxProposals how many this set may file (default PROPOSALS_PER_TURN)
    → [{name, description, inputSchema, execute}] in the shape lib/ai.js expects. */
export function engineTools({onPropose, maxProposals = PROPOSALS_PER_TURN} = {}) {
  let filed = 0

  // The one place a proposal is filed. Through propose(), so through the schema's checks, as
  // source 'mentor'. Never twice for the same change, and at most maxProposals in one reply.
  function file({title, why, ops}) {
    const cfg = live()
    if (!cfg) return {error: NOT_LIVE}
    const r = checkChanges(ops, cfg, who()), dropped = arr(r.dropped).slice(0, 12)
    if (!r.changes.length) return {id: null, accepted_ops: [], dropped, error: 'Nothing was filed: no value passed its check.'}
    const dup = openChanges().find(c => sameOps(arr(c.ops), r.changes))
    if (dup) return {id: dup.id, duplicate: true, accepted_ops: r.changes.map(opRow), dropped, note: 'The same change is already waiting for the person. Nothing new was filed.'}
    if (filed >= maxProposals) return {id: null, accepted_ops: [], dropped, error: `${maxProposals} proposals in one reply is the limit: a few at a time. Tell the person what else you would look at next.`}
    const id = propose({source: 'mentor', title: plain(title, ENGINE_BOUNDS.title), why: plain(why, ENGINE_BOUNDS.why), ops: r.changes})
    if (!id) return {id: null, accepted_ops: [], dropped, error: 'Nothing was filed: the plan already has those values.'}
    filed++
    if (typeof onPropose === 'function') try { onPropose(id) } catch { /* the proposal stands */ }
    const out = {id, status: 'open', accepted_ops: r.changes.map(opRow), dropped, note: 'Filed as a proposal. Nothing changes until the person accepts it on the Mentor page.'}
    // its simulated before and after, stored on the proposal for the person and returned to say aloud
    try { const s = simulateChange(id); if (s && !s.error) out.simulated = simOut(s) } catch { /* the proposal stands without it */ }
    return out
  }

  function proposeTrade(i) {
    const cfg = live(), p = who()
    if (!cfg) return {error: NOT_LIVE}
    const floor = isObj(cfg.policy) ? cfg.policy.sleepFloor : null, usual = isObj(cfg.sleep) ? cfg.sleep.hours : null
    const to = {hours: numOr(i.hours, NaN), until: plain(i.until, 10), play: plain(i.play, POLICY_BOUNDS.trade.play), why: plain(i.why, POLICY_BOUNDS.trade.why)}
    const r = checkChanges([{path: 'sleep.trade', to}], cfg, p)
    if (!r.changes.length) return {id: null, error: (r.dropped[0] && r.dropped[0].why) || 'That trade cannot be planned.', floor, usualHours: usual, note: 'Nothing was filed.'}
    // priced before it is filed: the guide on short sleep, and the person's own days where they show it
    const trade = r.changes[0].to
    let priced = null
    try { priced = simulate(r.config, p, modelNow(), Object.assign({}, observed(), {weeks: 4})).trade } catch { /* filed without the figures */ }
    const cost = priced ? arr(priced.cost).map(x => clip(x, 300)) : [], own = priced ? arr(priced.own).map(x => clip(x.text, 300)) : []
    const endsEarly = `The weekly review proposes ending it, with ${TRADE_REVIEW.nights} recovery nights, when ${TRADE_REVIEW.signals} of the person’s own signals (energy, mood, focus blocks, training, illness) have slipped below their usual level on the last ${TRADE_REVIEW.days} logged days.`
    const why = [
      priced ? `About ${priced.bought} hours over ${priced.nights} nights for ${trade.play}.` : `For ${trade.play}.`,
      cost[0] ? `What it may cost, in your guide’s words: ${clip(cost[0], 170)}` : '',
      'It ends early if two of your own signals slip.',
      trade.why,
    ].filter(Boolean).join(' ')
    const out = file({title: `Sleep trade: ${hTxt(trade.hours)} a night until ${trade.until}`, why, ops: r.changes})
    return Object.assign(out, {trade, usualHours: priced ? priced.usual : usual, hoursBought: priced ? priced.bought : undefined, nights: priced ? priced.nights : undefined, cost, inTheirOwnDays: own, endsEarly, floor})
  }

  function proposeCourse(i) {
    const cfg = live(), p = who()
    if (!cfg) return {error: NOT_LIVE}
    const n = (v, d) => { const x = numOr(v, d); return fin(x) ? x : NaN }
    const course = {
      name: plain(i.name, COURSE_BOUNDS.name), provider: plain(i.provider, COURSE_BOUNDS.provider), unlocks: plain(i.unlocks, COURSE_BOUNDS.unlocks),
      cost: n(i.cost, NaN), hoursPerWeek: n(i.hoursPerWeek, NaN), weeks: n(i.weeks, NaN),
      alternatives: arr(i.alternatives).slice(0, COURSE_BOUNDS.alternatives).filter(isObj).map(a => ({name: plain(a.name, COURSE_BOUNDS.name), cost: n(a.cost, 0), hoursPerWeek: n(a.hoursPerWeek, 0), weeks: n(a.weeks, 0)})),
      verify: arr(i.verify).slice(0, COURSE_BOUNDS.verify).map(x => plain(x, COURSE_BOUNDS.verifyText)).filter(Boolean),
      // always weighed, never taken, and never confirmed here: taking it and confirming its price are the person's
      status: 'weighing', confirmed: false, days: [],
    }
    if (i.firstBenefit !== undefined && i.firstBenefit !== null) course.firstBenefit = n(i.firstBenefit, NaN)
    const refuse = why => ({id: null, error: why, note: 'Nothing was filed.'})
    if (fin(course.cost) && course.cost > 0 && !course.verify.length) return refuse('A course with a price lists what to verify before paying: the current price, the dates, and whether it is recognised where the person wants to use it.')
    if (fin(course.cost) && course.cost > 0 && !course.alternatives.length) return refuse('Compare at least one other route to the same thing first, a free one where there is one.')
    const c = courseCheck(course)
    if (!c.ok) return refuse(c.why)
    const have = arr(getPath(cfg, 'areas.career.courses'))
    if (have.some(x => isObj(x) && String(x.name).toLowerCase() === c.value.name.toLowerCase())) return refuse('A course with that name is already in the plan.')
    if (have.length >= COURSE_BOUNDS.max) return refuse(`${COURSE_BOUNDS.max} courses at most. One has to be removed by the person first.`)
    let free
    try { free = weekBudget(cfg, p).free } catch { /* the time is then not checked */ }
    const self = getPath(cfg, 'areas.money.selfInvest'), w = worthIt(c.value, {budget: fin(self) ? self : undefined, freeHoursPerWeek: fin(free) ? free : undefined})
    const why = [
      `To weigh, not yet to take. You would be buying: ${c.value.unlocks.replace(/[.\s]+$/, '')}.`,
      c.value.cost > 0 ? `Before paying, confirm: ${c.value.verify.join('; ')}.` : 'It is free.',
      c.value.alternatives.length ? `Compared with: ${c.value.alternatives.map(a => a.name).join('; ')}.` : '',
    ].filter(Boolean).join(' ')
    const out = file({title: `Weigh a course: ${c.value.name}`, why, ops: [{path: 'areas.career.courses', to: have.concat(c.value)}]})
    return Object.assign(out, {
      course: c.value,
      arithmetic: {fitsTheWeek: w.fitsTime, fitsTheBudget: w.fitsMoney, totalHours: w.totalHours, totalCost: w.totalCost, months: w.months, notes: w.notes.map(x => clip(x, 260)).slice(0, 10)},
      careerOn: getPath(cfg, 'areas.career.on') === true,
    })
  }

  function saveGoalPath(i) {
    const cfg = live()
    if (!cfg) return {error: NOT_LIVE}
    const B = DIRECTION_BOUNDS, goal = plain(i.goal, B.goal)
    const milestones = arr(i.milestones).slice(0, B.milestones).map(m => (isObj(m) ? {t: plain(m.t, B.milestone), by: readDate(m.by)} : {t: plain(m, B.milestone), by: ''})).filter(m => m.t)
    if (!goal) return {id: null, error: 'Say which goal the path is for.', note: 'Nothing was filed.'}
    if (!milestones.length) return {id: null, error: 'A path needs at least one milestone.', note: 'Nothing was filed.'}
    const have = arr(getPath(cfg, 'areas.direction.paths')).filter(x => isObj(x) && String(x.goal).toLowerCase() !== goal.toLowerCase())
    if (have.length >= B.paths) return {id: null, error: `${B.paths} paths at most. The person removes one first, in Direction.`, note: 'Nothing was filed.'}
    const path = {goal, milestones, note: plain(i.note, B.note)}
    // the caveat travels with the proposal itself, whatever the reply says
    const out = file({title: `A path to: ${goal}`, why: SURVIVORSHIP, ops: [{path: 'areas.direction.paths', to: have.concat(path)}]})
    return Object.assign(out, {path, caveat: SURVIVORSHIP, directionOn: getPath(cfg, 'areas.direction.on') === true})
  }

  const tool = (name, description, inputSchema, run) => ({
    name, description, inputSchema,
    execute: async input => {
      try { return fit(await run(isObj(input) ? input : {})) } catch { return {error: 'The engine could not do that.'} }
    },
  })

  return [
    tool('get_person', 'What the engine knows about the person: body, objectives, work and training pattern, sleep need, pace, and their answers to each area’s questions. Read it before tailoring anything.', none, getPerson),
    tool('get_definition', 'The plan the engine runs (or the draft being rehearsed). With no input: every value as text, by section. With group (food, sleep, train, day, identity, areas, policy, layout), and for "areas" an area id: the values themselves and the reason beside each.',
      {type: 'object', properties: {group: {type: 'string'}, area: {type: 'string', description: 'An area id, e.g. "career".'}}}, getDefinition),
    tool('get_status', 'Where the engine stands today: running or not, readiness and the flags of the latest simulation, goal gaps as arithmetic, a running sleep trade, what it has learned from the logs, last week against what was simulated, and the proposals already waiting (never file one of those again).', none, getStatus),
    tool('get_logs', 'The person’s logs, newest first, as numbers and ids: sleep times, weight, check-in fields, lifts, steps ticked. Up to 28 days. Read them before saying anything about how the plan is going.',
      {type: 'object', properties: {days: {type: 'integer', minimum: 1, maximum: LOG_DAYS_MAX, description: 'How many days back, 14 when left out.'}}}, getLogs),
    tool('get_playbook', 'Every area’s plays ranked for this person: what to start now, next and later, and what is in place, each with cost, benefit, time to first benefit, how long it lasts and its evidence grade.', none, getPlaybook),
    tool('get_kpis', 'The daily KPI tracker: the lead measures tracked, today’s values, the last 14 days, and the measures on offer.', none, getKpis),
    tool('list_options', 'For one changeable path: its label, what it accepts (bounds as text), its current value and the option ids it takes. Call it before proposing a value you are not sure is valid. With no path: every path, by group.',
      {type: 'object', properties: {path: {type: 'string'}}}, listOptions),
    tool('lookup_guide', 'Search the person’s graded guide of health and performance evidence: verdicts with their grade, the ranked protocol, the limit lines. The only source for such claims besides the list in your instructions.',
      {type: 'object', properties: {q: {type: 'string', description: 'Key words, e.g. "creatine strength".'}}, required: ['q']}, lookupGuide),
    tool('get_area', 'One life area: whether it is on, what the person answered about it, its values in the plan, its plays and KPIs, and its limits: what the engine must not do there. Read the limits before advising in that area. With no id: the eighteen areas.',
      {type: 'object', properties: {id: {type: 'string', description: 'sleep, train, fuel, health, looks, focus, mood, learning, comms, ai, career, money, home, people, community, direction, leisure or limits.'}}}, getArea),
    tool('simulate_change', 'Simulate a change over four weeks against the running plan without filing anything: what moves (readiness, plan kept, weight a week, free hours, sets, sleep), which flags appear or go, and which values were refused and why. Simulate before you propose.',
      {type: 'object', properties: {ops: OPS_SCHEMA}, required: ['ops']}, simulateOps),
    tool('propose_change', 'File a change as a proposal for the person to accept or decline. Every value passes the engine’s checks; refused ones come back in dropped with the reason. Returns the proposal id and its simulated before and after. It changes nothing by itself, and you cannot accept it.',
      {type: 'object', properties: {title: {type: 'string', description: 'Up to 120 characters: what changes.'}, why: {type: 'string', description: 'Up to 400 characters: the reason, from the person’s own numbers.'}, ops: OPS_SCHEMA}, required: ['title', 'why', 'ops']},
      i => file({title: i.title, why: i.why, ops: cleanOps(i.ops)})),
    tool('propose_sleep_trade', 'The only way to plan less sleep: a proposal to sleep `hours` a night until `until`, with the bought time assigned to one named play. Refused below the sleep floor, at or above the usual night, past 28 days, or under 18. Returns the priced cost and what would end it early: state both to the person.',
      {type: 'object', properties: {hours: {type: 'number', description: 'Planned sleep a night while it runs.'}, until: {type: 'string', description: 'The date it ends, YYYY-MM-DD.'}, play: {type: 'string', description: 'What the bought time is for, up to 80 characters.'}, why: {type: 'string'}}, required: ['hours', 'until', 'play', 'why']}, proposeTrade),
    tool('propose_course', 'File a named course, certificate or qualification for the person to weigh. It is stored as "weighing", never as taken. A priced course is refused without `verify` (what to confirm before paying) and without at least one alternative. Returns the arithmetic against their week and self-investment budget.',
      {type: 'object', properties: {
        name: {type: 'string'}, provider: {type: 'string'}, unlocks: {type: 'string', description: 'The skill their goal needs, or the credential the role asks for.'},
        cost: {type: 'number', description: 'The whole price in their currency, 0 when free. Your best figure; it goes in verify unless looked up.'},
        hoursPerWeek: {type: 'number'}, weeks: {type: 'number'}, firstBenefit: {type: 'number', description: 'Weeks until the first usable benefit.'},
        alternatives: {type: 'array', maxItems: 4, items: {type: 'object', properties: {name: {type: 'string'}, cost: {type: 'number'}, hoursPerWeek: {type: 'number'}, weeks: {type: 'number'}}, required: ['name']}},
        verify: {type: 'array', maxItems: 6, items: {type: 'string'}, description: 'What to confirm before paying: current price, start date, accreditation where they want to use it.'},
      }, required: ['name', 'unlocks', 'cost', 'hoursPerWeek', 'weeks']}, proposeCourse),
    tool('save_goal_path', 'File the path you reverse-engineered for one goal (the usual milestones of people who reached it) as a proposal that stores it in Direction. The survivorship caveat is attached to it by the engine.',
      {type: 'object', properties: {
        goal: {type: 'string', description: 'The goal, in the person’s words.'},
        milestones: {type: 'array', minItems: 1, maxItems: 8, items: {type: 'object', properties: {t: {type: 'string'}, by: {type: 'string', description: 'YYYY-MM-DD or YYYY-MM, optional.'}}, required: ['t']}},
        note: {type: 'string', description: 'Up to 300 characters: roughly how long it took others, what they did early.'},
      }, required: ['goal', 'milestones']}, saveGoalPath),
  ]
}

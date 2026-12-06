// The Mentor's home page as data (views/Mentor.jsx): the mission and the engine's state, the
// proposals waiting for the person, the plan by section, and the history.
//
// Every number and sentence is the engine's: this file only gathers what commands.js, tune.js,
// calibrate.js, simulate.js and the areas already say into the shape one page needs, and turns
// each control into the command that does it. The Mentor has no powers of its own (ENGINE_PLAN
// section 1, rule 4):
//   accept / decline / revert / simulateChange    a proposal's buttons
//   amend + accept                                a priced course, once the person has ticked
//                                                 that they checked the price themselves
//   edit (through areas/page.js actDecide)        a value of "Your plan"
//   actForm / propose (engine/forms.js)           a value with a form; a sleep trade filed by you
//   draftFromApp + rehearse                       "Start from what the app already knows"
//
// Imports the engine; the engine never imports this file. No DOM.
import { state, toast } from '../store.js'
import { key, nice, hm, addDays, fromKey } from '../util.js'
import { nums } from '../core.js'
import { cfill } from '../char.js'
import { POLICY_BOUNDS, profileMissing, PROFILE_REQUIRED } from '../engine/person.js'
import { getPath, checkChanges } from '../engine/config.js'
import {
  engineHomeModel, changesModel, definitionModel, config, person, engineStatus,
  accept, decline, revert, amend, draftFromApp,
} from '../engine/commands.js'
import { simulate } from '../engine/simulate.js'
import { simulateChange, rehearse } from '../engine/tune.js'
import { calibrationModel, modelNow, observed } from '../engine/calibrate.js'
import { TRADE_REVIEW } from '../engine/review.js'
import { weekBudget } from '../engine/schedule.js'
import { area, known } from '../engine/areas/index.js'
import { editKind, actDecide, formRow } from '../engine/areas/page.js'
import { worthIt, COURSE_STATUS, COURSE_CONFIRM } from '../engine/areas/courses.js'
import { formActions } from '../engine/forms.js'

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const fin = v => typeof v === 'number' && Number.isFinite(v)
const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b)
const day = k => nice(k, {day: 'numeric', month: 'short'})
const hTxt = h => (Number.isInteger(h) ? `${h} h` : hm(h))
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
// rules and won'ts carry placeholders ({coffee}, {phone}, {train}): filled from the person's own times
const filled = s => (typeof s === 'string' && s.includes('{') ? cfill(s, nums()) : s)
const COURSES = 'areas.career.courses', TRADE = 'sleep.trade', LINES = ['identity.rules', 'identity.wont']

function whenTxt(at, now) {
  if (!fin(at) || !at) return ''
  const k = key(new Date(at)), today = key(now)
  return k === today ? 'Today' : k === key(addDays(fromKey(today), -1)) ? 'Yesterday' : day(k)
}

/* ---------- one change as the page shows it ---------- */

// one op: "label: from → to". Lists of lines (rules, won'ts) are shown as what is added and what goes.
function opView(o) {
  // known: what it replaced (or would replace) is on record; a declined change never had a "before"
  const out = {path: o.path, label: o.label, fromTxt: filled(o.fromTxt) || 'Not set', toTxt: filled(o.toTxt) || 'Not set', known: o.fromTxt !== ''}
  if (LINES.includes(o.path) && Array.isArray(o.to) && Array.isArray(o.from)) {
    const from = o.from.map(r => r.t), to = o.to.map(r => r.t)
    out.added = to.filter(t => !from.includes(t)).map(filled)
    out.removed = from.filter(t => !to.includes(t)).map(filled)
    out.lines = true
  }
  out.wide = !out.lines && out.fromTxt.length + out.toTxt.length > 40
  return out
}

// the simulated before and after of an open change, or null while it has not been simulated
function simView(sim) {
  const a = sim && isObj(sim.after) ? sim.after : null
  if (!a) return null
  const moved = (Array.isArray(a.moved) ? a.moved : []).filter(m => m && typeof m.t === 'string').map(m => ({id: m.id, t: m.t, fromTxt: String(m.fromTxt), toTxt: String(m.toTxt)}))
  const texts = l => (Array.isArray(l) ? l : []).filter(t => typeof t === 'string' && t)
  const appear = texts(a.appear), gone = texts(a.gone)
  return {
    moved, appear, gone,
    quiet: !moved.length && !appear.length && !gone.length ? 'Simulated over four weeks: none of the numbers the engine tracks would move.' : '',
    note: 'Simulated over four weeks. Estimates, not promises.',
  }
}

/* ---------- a sleep trade ---------- */

const priced = new Map()
// the trade as the simulation prices it, on the definition the change would give
function tradePrice(c, cfg, now) {
  const stamp = `${state.updated}|${key(now)}|${JSON.stringify(c.ops)}`, hit = priced.get(c.id)
  if (hit && hit.stamp === stamp) return hit.trade
  let trade = null
  try {
    const r = checkChanges(c.ops.map(o => ({path: o.path, to: o.to})), cfg, person())
    trade = simulate(r.config, person(), modelNow(), Object.assign({weeks: 4}, observed({now}))).trade || null
  } catch { /* the card then shows the proposal's own numbers only */ }
  if (priced.size > 20) priced.clear()
  priced.set(c.id, {stamp, trade})
  return trade
}

function tradeView(c, cfg, now) {
  const op = c.ops.find(o => o.path === TRADE), t = op && isObj(op.to) ? op.to : null
  if (!t) return null
  const P = tradePrice(c, cfg, now), usual = P ? P.usual : obj(cfg.sleep).hours, T = TRADE_REVIEW
  const floor = obj(obj(cfg.policy).sleepFloor)
  const nights = P ? P.nights : null, bought = P ? P.bought : null
  return {
    play: t.play, why: t.why || '',
    hoursTxt: `${hTxt(t.hours)} a night`, usualTxt: fin(usual) ? `instead of ${hTxt(usual)}` : '',
    untilTxt: day(t.until), until: t.until,
    runsTxt: nights !== null ? `${plural(nights, 'night')}, until ${day(t.until)}` : `Until ${day(t.until)}`,
    boughtTxt: bought !== null ? `About ${bought} hours for ${t.play}` : '',
    cost: P ? P.cost.slice(0, 3) : [],
    own: P ? P.own.map(x => x.text) : [],
    costNote: P && P.own.length ? 'The first lines are what your guide says about short sleep; the last are your own logged days.' : 'Priced from what your guide says about short sleep. Once you have logged enough short nights, your own energy and mood the day after are shown here too.',
    ends: [
      `It ends by itself on ${day(t.until)}. Extending it is a new proposal.`,
      `The engine watches your energy, mood, focus blocks, training and illness against your usual. If ${T.signals} of them slip for ${T.days} logged days running, it proposes ending the trade, with ${T.nights} recovery nights.`,
      'You can end it any day, from Your plan.',
    ],
    floorTxt: fin(floor.week) && fin(floor.night) ? `Never planned under ${hTxt(floor.week)} a night on average, or ${hTxt(floor.night)} on any one night.` : '',
    limits: (area('sleep') || {}).limits || '',
  }
}

/* ---------- a course ---------- */

const statusT = id => (COURSE_STATUS.find(s => s.id === id) || COURSE_STATUS[0]).t
const liveCourses = cfg => { const v = obj(obj(obj(cfg).areas).career).courses; return Array.isArray(v) ? v : [] }
// the courses a change adds or alters, against the ones the plan holds now
function coursesIn(c, cfg) {
  const op = c.ops.find(o => o.path === COURSES), to = op && Array.isArray(op.to) ? op.to : null
  if (!to) return null
  const cur = liveCourses(cfg)
  return {
    op, cur,
    touched: to.filter(x => isObj(x) && !cur.some(y => same(x, y))),
    removed: cur.filter(y => isObj(y) && !to.some(x => isObj(x) && x.name === y.name)).map(y => y.name),
  }
}
const needsConfirm = x => fin(x.cost) && x.cost > 0 && x.confirmed !== true

function courseView(c, cfg) {
  const C = coursesIn(c, cfg)
  if (!C || (!C.touched.length && !C.removed.length)) return null
  const who = person(), self = obj(obj(cfg.areas).money).selfInvest, hasSelf = fin(self) && self >= 0
  let free
  try { free = weekBudget(cfg, who).free } catch { free = undefined }
  const share = x => (x.cost > 0 ? x.cost / Math.max(1, Math.ceil(x.weeks / (52 / 12))) : 0)
  const taken = C.cur.filter(x => isObj(x) && x.status === 'accepted')
  const items = C.touched.map(x => {
    const others = taken.filter(y => y.name !== x.name).reduce((a, y) => a + share(y), 0)
    const was = C.cur.find(y => isObj(y) && y.name === x.name)
    // a course already being taken holds its own hours: give them back before asking whether it fits
    const freeFor = fin(free) ? free + (was && was.status === 'accepted' && fin(was.hoursPerWeek) ? was.hoursPerWeek : 0) : undefined
    const wi = worthIt(x, {budget: hasSelf ? Math.max(0, Math.round((self - others) * 100) / 100) : undefined, freeHoursPerWeek: freeFor})
    const yn = v => (v === true ? 'Yes' : v === false ? 'No' : 'Not checked')
    return {
      name: x.name, provider: x.provider || '', unlocks: x.unlocks || '', status: x.status, statusT: statusT(x.status), takes: x.status === 'accepted',
      facts: [
        {t: 'Price', v: x.cost > 0 ? n3(x.cost) : 'Free'},
        {t: 'Time', v: `${hTxt(x.hoursPerWeek)} a week, ${plural(x.weeks, 'week')}`},
        {t: 'In all', v: `${n3(wi.totalHours)} hours`},
        {t: 'First benefit', v: fin(x.firstBenefit) && x.firstBenefit > 0 ? `about ${plural(x.firstBenefit, 'week')}, as estimated` : 'from the start, as estimated'},
        {t: 'Fits your week', v: yn(wi.fitsTime), c: wi.fitsTime === false ? 'a' : ''},
        {t: 'Fits your budget', v: x.cost > 0 ? yn(wi.fitsMoney) : 'Free', c: wi.fitsMoney === false ? 'a' : ''},
      ],
      // the engine's own sentences; what to confirm has its own list below
      notes: wi.notes.filter(n => !/^Before paying, confirm/.test(n)),
      verify: (Array.isArray(x.verify) ? x.verify : []).filter(v => typeof v === 'string' && v),
      confirmed: x.confirmed === true, needsConfirm: needsConfirm(x),
      effect: x.status === 'accepted' ? `Accepting starts it: ${hTxt(x.hoursPerWeek)} a week go into your week.` : x.status === 'done' ? 'Accepting marks it as finished.' : 'Accepting puts it on your list of courses being weighed. Nothing is scheduled and nothing is paid.',
    }
  })
  const need = items.some(x => x.needsConfirm)
  return {
    items, removed: C.removed,
    confirm: need ? {
      need: true,
      label: COURSE_CONFIRM.label,
      why: COURSE_CONFIRM.why,
    } : null,
    limits: (area('career') || {}).limits || '',
    promise: 'The engine takes no commission and has no preferred providers. It promises nothing about what a course leads to.',
  }
}

/* ---------- the cards ---------- */

function card(c, cfg, now) {
  const trade = cfg ? tradeView(c, cfg, now) : null, course = cfg ? courseView(c, cfg) : null
  const kind = trade ? 'trade' : course ? 'course' : 'change'
  return {
    id: c.id, kind, title: c.title, why: c.why, source: c.source, sourceTxt: c.sourceTxt, whenTxt: whenTxt(c.at, now),
    // a trade and a course are laid out from their own facts; any other value they move is listed
    ops: c.ops.filter(o => !(trade && o.path === TRADE) && !(course && o.path === COURSES)).map(opView),
    sim: simView(c.sim), canSimulate: !c.sim,
    trade, course,
    confirm: course ? course.confirm : null,
    acceptLabel: trade ? 'Start the trade' : course && course.items.some(x => x.takes) ? 'Take it' : 'Accept',
    declineLabel: 'Decline',
    limits: limitsFor(c.ops, trade, course),
  }
}

// the limits text of the areas a change touches where the plan meets health, money, career or mood
const LIMIT_PREFIX = [['food.', 'fuel'], ['sleep.', 'sleep'], ['train.', 'train'], ['areas.health.', 'health'], ['areas.money.', 'money'], ['areas.career.', 'career'], ['areas.mood.', 'mood']]
function limitsFor(ops, trade, course) {
  if (trade || course) return ''
  const ids = [...new Set(ops.map(o => (LIMIT_PREFIX.find(([p]) => o.path.startsWith(p)) || [])[1]).filter(Boolean))]
  return ids.map(id => (area(id) || {}).limits).filter(Boolean).slice(0, 2).join(' ')
}

const STATUS_WORD = {accepted: 'Accepted', declined: 'Declined', reverted: 'Reverted'}
function historyRow(c, now) {
  const short = t => (t.length > 90 ? t.slice(0, 88).replace(/\s+\S*$/, '') + '…' : t)
  const ops = c.ops.map(opView), first = ops.slice(0, 2).map(o => (o.lines ? `${o.label}: ${plural(o.added.length, 'line')} added, ${o.removed.length} removed` : `${o.label}: ${o.known ? short(o.fromTxt) + ' → ' : ''}${short(o.toTxt)}`))
  return {
    id: c.id, title: c.title, sourceTxt: c.sourceTxt, status: c.status, statusTxt: STATUS_WORD[c.status] || c.status,
    whenTxt: whenTxt(c.at, now), summary: first.join('; ') + (ops.length > 2 ? `; and ${ops.length - 2} more` : ''),
    canRevert: c.canRevert,
  }
}

/* ---------- your plan ---------- */

/** What each engine setting does, in one plain line. */
export const POLICY_T = {
  'policy.deloadPct': 'How much lighter a lift goes after a stall, before it builds back up.',
  'policy.stallSessions': 'How many sessions at one weight with no rep gained count as a stall.',
  'policy.adherence': 'The share of planned steps a simulation assumes you do, until your own logs say otherwise.',
  'policy.newPerWeek': 'How many new habits may start in one week. The playbook holds the rest back.',
  'policy.sleepFloor': 'The least sleep the engine will plan. No sleep trade goes under it.',
}
// values edited on another page: path → {v: view id, to?: element id, t: the page's name}.
// A value whose path declares a form (engine/forms.js) is edited right here with it.
const OWNER = {
  'train.program': {v: 'gym', to: 'program', t: 'Gym'},
  'identity.rules': {v: 'character', to: 'c-rule', t: 'Him'},
  'identity.wont': {v: 'character', to: 'c-wont', t: 'Him'},
  'identity.season': {v: 'system', t: 'Overview'},
  'areas.direction.kpis': {v: 'direction', to: 'kpis', t: 'Direction'},
}
const ARRANGE = {'layout.today': ['today'], 'layout.system': ['system', 'nav'], 'layout.nav': ['system', 'nav'], 'layout.hidden': ['today', 'system', 'nav']}
const LONG = ['identity.who', 'areas.direction.mission']
const pct = v => Math.round(v * 100) + '%'

function planRow(r, live) {
  const v = r.value
  const out = {path: r.path, label: r.label, value: v, valueTxt: filled(r.valueTxt) || 'Not set', why: r.why, hint: r.hint, explain: POLICY_T[r.path] || ''}
  out.wide = out.valueTxt.length > 22
  let kind = editKind(r), link = null, arrange = null
  if (r.path === 'policy.sleepFloor') kind = 'floor'
  else if (r.path === TRADE) kind = 'trade'
  else if (r.path === 'policy.adherence') {
    kind = 'choice'
    const A = POLICY_BOUNDS.adherence
    out.options = Array.from({length: Math.round((A.hi - A.lo) / A.step) + 1}, (_, i) => Math.round((A.lo + i * A.step) * 100) / 100).map(x => ({id: x, t: pct(x)}))
  } else if (kind === 'form') Object.assign(out, formRow(r.path, v))
  else if (kind === 'days') { /* weekdays: the day chips */ }
  else if (Object.hasOwn(ARRANGE, r.path)) { kind = 'arrange'; arrange = ARRANGE[r.path] }
  else if (Object.hasOwn(OWNER, r.path)) { kind = 'link'; link = OWNER[r.path] }
  // no editor here: an object, a list of objects, or an empty list whose lines may not be plain text
  else if (kind === 'fixed' || kind === 'wardrobe' || (kind === 'list' && !r.options && !(Array.isArray(v) && v.length))) { kind = r.area ? 'link' : 'fixed'; link = r.area ? {v: r.area, t: r.areaT} : null }
  else if (kind === 'text' && LONG.includes(r.path)) kind = 'long'
  if (r.options && !out.options && (kind === 'choice' || kind === 'list')) out.options = r.options
  if (kind === 'text' || kind === 'long') out.maxLen = r.path === 'areas.direction.mission' ? 200 : kind === 'long' ? 160 : 200
  if (kind === 'trade') {
    out.running = isObj(v)
    out.tradeNote = out.running ? 'Ending it puts your nights back to their usual length from tonight.' : 'A trade starts as a proposal: what the hours are for, what it is expected to cost, and when it ends.'
    Object.assign(out, formRow(TRADE, v))
  }
  if (kind === 'floor') {
    const F = POLICY_BOUNDS.sleepFloor
    out.floor = {week: obj(v).week, night: obj(v).night, weekMin: F.week.hard, weekMax: F.week.hi, nightMin: F.night.hard, step: F.step}
  }
  out.kind = kind
  // only the running plan can be edited; a draft is read, and changed by building it again
  out.can = live && !['fixed', 'link', 'arrange'].includes(kind)
  out.link = link ? Object.assign({}, link, {label: out.can ? '' : `Change it on ${link.t}`}) : null
  out.arrange = live ? arrange : null
  if (kind === 'arrange') out.linkLabel = live ? 'Arrange' : ''
  return out
}

function planModel(live) {
  const m = definitionModel(live ? 'live' : 'draft')
  if (!m) return null
  const sections = m.sections.map(s => {
    const rows = s.rows.map(r => planRow(r, live))
    if (s.id !== 'areas') return {id: s.id, t: s.t, rows, groups: null, note: SECTION_NOTE[s.id] || ''}
    // the areas' own values, one group per area: the ones that are on first
    const ids = [...new Set(s.rows.map(r => r.area))]
    const groups = ids.map(id => {
      const mine = rows.filter((_, i) => s.rows[i].area === id), on = mine.find(r => r.path === `areas.${id}.on`)
      const rest = mine.filter(r => r !== on)
      return {id, t: (area(id) || {t: id}).t, on: !!(on && on.value), onRow: on || null, rows: rest, line: `${on && on.value ? 'On' : 'Off'} · ${plural(rest.length, 'value')}`}
    // a core area has no values of its own here: "Areas to work on" (Identity) switches it
    }).filter(g => g.rows.length).sort((a, b) => (a.on === b.on ? 0 : a.on ? -1 : 1))
    return {id: s.id, t: s.t, rows: [], groups, note: SECTION_NOTE.areas}
  })
  return {
    which: m.which, live, built: m.built, sections,
    note: live ? 'Tap a value to change it. Each change is checked first and kept in your history, where it can be reverted.' : 'This is the plan being rehearsed. It can be changed once it is running; until then, change your answers and build it again.',
  }
}
const SECTION_NOTE = {
  food: 'General information, not medical advice. The calorie floor and the deficit caps are fixed in the engine.',
  sleep: 'A floor the engine will not plan below. Trouble sleeping that goes on for weeks is one for a doctor.',
  train: 'Pain and injury are for a doctor or physio. Nothing is planned through an injury.',
  areas: 'Each area’s own values. An area that is off still takes its time in the week; it is just not coached.',
  policy: 'How the engine itself behaves. These were constants; here you can move them inside their bounds.',
  layout: 'Which cards and pages show, and in what order.',
}

/* ---------- the page ---------- */

/** Has the app been used (set up, or anything logged)? Then it knows things an intake can start from. */
export const hasHistory = () => !!state.setup || Object.keys(obj(state.log)).length > 0 || Object.keys(obj(state.w)).length > 0

/** Everything the Mentor's home shows.
    → {status, statusTxt, live,
       mission: {text, set, prompt, where: 'plan' | 'answers'},
       state: {line, sub, readiness: n | null, rehearsal: show the link, blocked},
       learned: {known, lines: [sentence]} | null,
       first: {lead: [two sentences], seed: bool, gives: sentence} | null      status 'default' only
       open: [card], openNote,
       plan: {which, live, built, note, sections: [{id, t, note, rows: [row], groups: [{id, t, on, line, onRow, rows}] | null}]} | null,
       forms: [{path, t, sub, adding, can}]   what the conversation can file, as forms (engine/forms.js formActions)
       history: {rows: [row], first: [row], rest: [row]},
       links: [{v, t, sub}]}
    card = {id, kind: 'change' | 'trade' | 'course', title, why, source, sourceTxt, whenTxt,
            ops: [{path, label, fromTxt, toTxt, wide, lines?, added?, removed?}],
            sim: {moved: [{id, t, fromTxt, toTxt}], appear, gone, quiet, note} | null, canSimulate,
            trade: {play, why, hoursTxt, usualTxt, runsTxt, boughtTxt, cost, own, costNote, ends, floorTxt, limits} | null,
            course: {items: [{name, provider, unlocks, statusT, takes, facts: [{t, v, c}], notes, verify, confirmed, needsConfirm, effect}], removed, confirm, limits, promise} | null,
            confirm: {need, label, why} | null, acceptLabel, declineLabel, limits}
    plan row = {path, label, value, valueTxt, wide, why, hint, explain, kind, can, options?, link?, arrange?, …}
               kind 'form' (and 'trade') also carry areas/page.js formRow(): {propose, set, action, count, max} */
export function mentorHomeModel({now = new Date()} = {}) {
  const E = engineHomeModel({now}), status = E.status, live = status === 'live', cfg = config()
  const who = person(), ch = changesModel()
  const own = who ? known(who, 'direction').mission || '' : ''
  const planned = cfg ? getPath(cfg, 'areas.direction.mission') : ''
  const mission = live && typeof planned === 'string' ? planned : own
  const d = E.draft
  let line = 'Not started. The app runs on its defaults.', sub = ''
  if (live) {
    line = `Running since ${day(E.live.built)}${E.live.days ? ` (${plural(E.live.days, 'day')})` : ''}.`
    sub = d ? (d.stale ? 'A new plan is drafted beside it, from older answers.' : 'A new plan is drafted beside it. See the Rehearsal.') : ''
  } else if (status === 'rehearsal' && d) {
    line = d.stale ? 'Rehearsing. Your answers changed since this plan was built.' : d.simulated ? `Rehearsing. Readiness ${d.readiness} of 100.` : 'A plan is built and not rehearsed yet.'
    sub = d.stale ? 'Build it again from your profile.' : E.blocked || 'Read the rehearsal, then start it there.'
  }
  const cal = calibrationModel({now})
  const rows = ch.history.map(c => historyRow(c, now))
  const miss = profileMissing(who)
  return {
    status, statusTxt: E.statusTxt, live,
    mission: {
      text: mission, set: !!mission, where: live ? 'plan' : 'answers',
      prompt: 'No mission yet. Say what you want, in one sentence of your own. The engine holds it and ranks by it; it does not supply one.',
    },
    state: {line, sub, readiness: d && d.simulated ? d.readiness : null, rehearsal: status !== 'default', blocked: E.blocked, stale: !!(d && d.stale)},
    learned: status === 'default' ? null : {known: cal.known, lines: cal.lines.slice(0, 5)},
    first: status === 'default' ? {
      lead: [
        'The Mentor is where you tell the engine who you are and what you want, see what it has decided and why, and change it.',
        'It builds a plan from your answers and rehearses it for twelve weeks before anything in the app changes.',
      ],
      seed: hasHistory(),
      known: !!who, missing: PROFILE_REQUIRED.filter(r => miss.includes(r.id)),
    } : null,
    open: ch.open.map(c => card(c, cfg, now)),
    openNote: live ? 'Nothing is waiting. Proposals from the weekly review, your mentor, the playbook and a re-plan land here.' : '',
    plan: status === 'default' ? null : planModel(live),
    forms: formActions(),
    history: {rows, first: rows.slice(0, 5), rest: rows.slice(5)},
    links: [
      {v: 'playbook', t: 'Playbook', sub: 'What to do first across every area, and why'},
      {v: 'simulate', t: 'Rehearsal', sub: live ? 'Your running plan, simulated from today' : 'The plan run forward before it starts'},
      {v: 'profile', t: 'Profile', sub: 'Who you are and what you want'},
      {v: 'week', t: 'Week', sub: 'The scorecard, the review and next week'},
    ],
  }
}

/* ---------- the buttons ---------- */

const fail = error => { toast(error); return {error} }

/** Simulate an open proposal that has no before and after yet (tune.js simulateChange). */
export function actSimulate(id) {
  const r = simulateChange(id)
  return r.error ? fail(r.error) : {ok: true}
}

/** Accept an open proposal. One that brings in a priced course the person has not confirmed is
    refused until `confirmed` is true; then the course is marked confirmed (commands.js amend) and
    the change accepted. → {ok: true, dropped} | {error} */
export function actAccept(id, {confirmed = false} = {}) {
  const cfg = config(), c = changesModel().open.find(x => x.id === id)
  if (!c || !cfg) return fail('That change is not open.')
  const C = coursesIn(c, cfg)
  if (C && C.touched.some(needsConfirm)) {
    if (!confirmed) return fail('Check the price, the dates and the recognition yourself first, then tick the box.')
    const ops = c.ops.map(o => (o.path === COURSES ? {path: o.path, to: o.to.map(x => (C.touched.includes(x) && needsConfirm(x) ? Object.assign({}, x, {confirmed: true}) : x))} : {path: o.path, to: o.to}))
    const a = amend(id, ops)
    if (a.error) return fail(a.error)
  }
  const r = accept(id)
  if (r.error) return fail(r.error)
  toast(r.dropped && r.dropped.length ? `Accepted. ${r.dropped.length === 1 ? 'One value' : r.dropped.length + ' values'} no longer fitted and ${r.dropped.length === 1 ? 'was' : 'were'} left out` : 'Accepted. It is in your history and can be reverted', {undo: () => { revert(id) }})
  return {ok: true, dropped: r.dropped || []}
}

/** Turn an open proposal down. It stays in the history. */
export function actDecline(id) {
  const r = decline(id)
  if (r.error) return fail(r.error)
  toast('Declined. It stays in your history')
  return {ok: true}
}

/** Undo an accepted change. */
export function actRevert(id) {
  const r = revert(id)
  if (r.error) return fail(r.error)
  toast('Reverted. The plan is back to what it was')
  return {ok: true}
}

/** Change one value of the running plan (a row of "Your plan"): edit(), recorded as the person's
    own change. → {ok: true} | {error} (also shown as a toast) */
export function actPlanEdit(path, value) { return actDecide(path, value) }

/** End a running sleep trade today, as the person's own change. */
export function actEndTrade() { return actDecide(TRADE, null) }

/** The sleep floor: both numbers at once (they are one value of the definition). */
export function actFloor(week, night) { return actDecide('policy.sleepFloor', {week, night}) }

/** "Start from what the app already knows", on the first screen: the answers the state can give
    are filled in; when that is enough for a plan it is built and rehearsed.
    → {ok: true, go: 'simulate' | 'profile', text} */
export function actFirstSeed(opts) {
  const d = draftFromApp(opts)
  if (d.error) {
    const t = `Filled in from the app. Still needed: ${(d.missing || []).map(m => m.t.toLowerCase()).join(', ')}.`
    toast(t)
    return {ok: true, go: 'profile', text: t}
  }
  const r = rehearse(opts)
  if (r.error) return Object.assign(fail(r.error), {go: 'profile'})
  return {ok: true, go: 'simulate', text: ''}
}

/** Is a plan running? (for callers that only need the yes or no) */
export const mentorLive = () => engineStatus() === 'live' && !!config()

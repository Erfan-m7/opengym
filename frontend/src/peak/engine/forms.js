// Forms: the values of the definition that hold an object or a list of objects, edited through the
// form their path declares as data (`form` on PATHS[path]; the Form shape is in areas/base.js).
// The same form is the editor on the area page and in the Mentor's "Your plan", so whatever the
// conversation with Claude can file, a person can also do by hand (ENGINE_PLAN section 1, rule 4).
//
//   formOf(path)                 the declared form, worked out for the definition in force
//   newRecord(form)              a new record: the fields' starting values (and the form's own def)
//   newDraft(form)               the same, as the editor holds it
//   formModel(path, {adding})    everything the editor needs: the form, the draft, what saving does
//   formValue(form, draft)       the draft as the value the path's check receives
//   formLive(path, draft)        what the engine works out while the form is filled in
//   actForm(path, draft)         save: an edit (source 'you'), or for a `propose` form a proposal
//   actFormClear(path)           save the form's `empty` value (end a trade, no admin slot)
//   formActions()                the forms the Mentor's home offers as buttons
//
// The form only shapes the input. Every save goes through the path's own check (through edit()
// or propose()), which stays the single source of validation; a refusal comes back with its why.
// Imports the engine; nothing in the engine imports this file. No DOM.
import { toast } from '../store.js'
import { nice } from '../util.js'
import { PATHS, getPath, checkChanges } from './config.js'
import { config, person, engineStatus, propose, changesModel } from './commands.js'
import { simulateChange } from './tune.js'
import { actDecide } from './areas/page.js'
import { area } from './areas/base.js'

const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const fin = v => typeof v === 'number' && Number.isFinite(v)
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const live = () => (engineStatus() === 'live' ? config() : null)
const NOT_LIVE = 'This is part of your plan. Start one with your Mentor, then change it here.'
const fail = error => { toast(error); return {error} }
const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const niceDay = k => nice(k, {day: 'numeric', month: 'short'})

/* ---------- the declared form, worked out ---------- */

// a value that may be (config, person) → value
function val(x, cfg, who) {
  if (typeof x !== 'function') return x
  try { return x(cfg || {}, who) } catch { return undefined }
}
const optList = o => (Array.isArray(o) ? o : []).filter(x => isObj(x) && typeof x.t === 'string')
  .map(x => (typeof x.sub === 'string' && x.sub ? {id: x.id, t: x.t, sub: x.sub} : {id: x.id, t: x.t}))

function fieldOf(f, cfg, who) {
  const out = {id: f.id, t: f.t, kind: f.kind}
  for (const k of ['hint', 'min', 'max', 'step', 'def', 'options']) {
    if (f[k] === undefined) continue
    const v = val(f[k], cfg, who)
    if (v !== undefined) out[k] = k === 'options' ? optList(v) : v
  }
  for (const k of ['required', 'unit', 'maxLen', 'add', 'item']) if (f[k] !== undefined) out[k] = f[k]
  if (f.fields) out.fields = f.fields.map(x => fieldOf(x, cfg, who))
  if (f.kind === 'records' && !Number.isInteger(out.max)) out.max = 1
  // the bounds in words, for numbers and dates that have both ends (a hint worked out for the
  // definition already says them)
  if (typeof f.hint === 'function') return out
  if ((f.kind === 'number' || f.kind === 'money') && fin(out.min) && fin(out.max)) out.bounds = `${n3(out.min)} to ${n3(out.max)}${out.unit ? ' ' + out.unit : ''}`
  if (f.kind === 'date' && typeof out.min === 'string' && typeof out.max === 'string') out.bounds = `${niceDay(out.min)} to ${niceDay(out.max)}`
  return out
}

/** The form a path declares, with every value that depends on the definition worked out for it
    (the live definition unless one is given): {kind, fields, max?, empty, add?, none?, item?,
    propose?, note?, def?, live?, proposal?}, or null when the path has none. */
export function formOf(path, {cfg = config(), who = person()} = {}) {
  const d = typeof path === 'string' && Object.hasOwn(PATHS, path) ? PATHS[path].form : null
  if (!d) return null
  const out = Object.assign({}, d, {fields: d.fields.map(f => fieldOf(f, cfg, who))})
  if (out.empty === undefined) out.empty = out.kind === 'records' ? [] : null
  if (d.def) {
    const v = val(d.def, cfg, who)
    out.base = isObj(v) ? v : {}
  }
  return out
}

/** A field's value for a new record: its def, else empty for its kind (a choice starts on its
    first option, a number on its lowest value when it has none). */
function fieldStart(f) {
  if (f.def !== undefined) return clone(f.def)
  switch (f.kind) {
    case 'number': case 'money': return null
    case 'bool': return false
    case 'days': case 'strings': case 'records': return []
    case 'choice': return f.options && f.options.length ? f.options[0].id : null
    default: return ''
  }
}
/** A new record of a form (or of a 'records' field): each field's starting value, with the form's
    own def(config, person) laid over them. */
export function newRecord(form) {
  const out = {}
  for (const f of form.fields) out[f.id] = fieldStart(f)
  return Object.assign(out, clone(form.base || {}))
}

/* ---------- draft and value ---------- */

/** A new record as the editor holds it (newRecord, with lists of lines as text). */
export function newDraft(form) { return toDraft(form.fields, newRecord(form)) }

// one record of the definition as the form holds it: every key it has (the ones the form does not
// show are kept as they are), lists of lines as text with one line each
function toDraft(fields, rec) {
  const out = Object.assign({}, clone(rec))
  for (const f of fields) {
    const v = out[f.id]
    if (f.kind === 'strings') out[f.id] = Array.isArray(v) ? v.join('\n') : typeof v === 'string' ? v : ''
    else if (f.kind === 'records') out[f.id] = (Array.isArray(v) ? v : []).map(x => toDraft(f.fields, isObj(x) ? x : {}))
    else if (v === undefined) out[f.id] = fieldStart(f)
  }
  return out
}
// one record of the draft as the check receives it
function fromDraft(fields, rec) {
  const out = Object.assign({}, rec)
  for (const f of fields) {
    const v = out[f.id]
    if (f.kind === 'strings') out[f.id] = (typeof v === 'string' ? v.split('\n') : Array.isArray(v) ? v : []).map(x => String(x).trim()).filter(Boolean)
    else if (f.kind === 'records') out[f.id] = (Array.isArray(v) ? v : []).map(x => fromDraft(f.fields, isObj(x) ? x : {}))
    else if ((f.kind === 'number' || f.kind === 'money') && !fin(v)) delete out[f.id]
    else if (f.kind === 'bool') out[f.id] = v === true
    else if (f.kind === 'days') out[f.id] = Array.isArray(v) ? v.slice().sort((a, b) => a - b) : []
  }
  return out
}

/** The draft of a form as the value its path's check receives: for 'records' the list (each record
    with the keys the form does not show kept), for 'record' the object, or the form's `empty` when
    the draft is null. Numbers left empty are left out; lines of text become a list. */
export function formValue(form, draft) {
  if (form.kind === 'records') return (Array.isArray(draft) ? draft : []).map(r => fromDraft(form.fields, isObj(r) ? r : {}))
  return isObj(draft) ? fromDraft(form.fields, draft) : clone(form.empty)
}

/** What the engine works out while the form is filled in (the form's live face), for a draft:
    {lines: [sentence], records: [[sentence]] one list per record}. Empty lists when it has none. */
export function formLive(path, draft) {
  const form = formOf(path), out = {lines: [], records: []}
  if (!form || typeof form.live !== 'function') return out
  try {
    const r = form.live(formValue(form, draft), config() || {}, person())
    if (isObj(r)) {
      out.lines = (Array.isArray(r.lines) ? r.lines : []).filter(t => typeof t === 'string')
      out.records = (Array.isArray(r.records) ? r.records : []).map(l => (Array.isArray(l) ? l.filter(t => typeof t === 'string') : []))
    }
  } catch { /* nothing worked out: the form still saves through the check */ }
  return out
}

/* ---------- the editor's model ---------- */

/** Everything the editor of one path shows, or null when the path declares no form.
    adding: open with a new record added (records) or a new one started (record).
    → {path, label, hint, why: the reason beside the value, valueTxt, form, draft,
       can, blocked: why it cannot be saved ('' when it can), mode: 'edit' | 'propose', title,
       saveLabel, clear: {label} | null, note, running} */
export function formModel(path, {adding = false} = {}) {
  const form = formOf(path)
  if (!form) return null
  const cfg = live(), p = PATHS[path], cur = cfg ? getPath(cfg, path) : undefined
  let draft
  if (form.kind === 'records') {
    draft = (Array.isArray(cur) ? cur : []).filter(isObj).map(r => toDraft(form.fields, r))
    if (adding && (!form.max || draft.length < form.max)) draft.push(newDraft(form))
  } else {
    // a record: the one in force, or a new one; a proposal always starts from a new one
    draft = toDraft(form.fields, isObj(cur) && !form.propose ? cur : newRecord(form))
  }
  const running = isObj(cur) || (Array.isArray(cur) && cur.length > 0)
  const why = cfg && typeof cfg.why === 'object' && typeof cfg.why[path] === 'string' ? cfg.why[path] : ''
  return {
    path, label: p.label, hint: p.hint, why, valueTxt: cur === undefined ? '' : p.fmt(cur),
    form, draft, can: !!cfg, blocked: cfg ? '' : NOT_LIVE,
    mode: form.propose ? 'propose' : 'edit',
    title: form.propose && form.add ? form.add : p.label,
    saveLabel: form.propose ? 'File it as a proposal' : 'Save',
    // the button that saves `empty`: only for a record that is set, and never on a proposal's form
    clear: form.kind === 'record' && form.none && running && !form.propose ? {label: form.none} : null,
    note: form.note || '',
    running,
  }
}

/* ---------- saving ---------- */

/** Save a form: its draft through formValue, then the path's own check. An ordinary form is an
    edit (actDecide: source 'you', in the history, revertable). A `propose` form (a sleep trade)
    is checked, then filed as an open proposal from you and simulated at once, so the Mentor page
    shows its price before anything changes.
    → {ok: true} | {ok: true, proposal: id} | {error} (also shown as a toast) */
export function actForm(path, draft) {
  const form = formOf(path), cfg = live()
  if (!form) return fail('That is not something this page can change.')
  if (!cfg) return fail(NOT_LIVE)
  const value = formValue(form, draft)
  if (!form.propose) return actDecide(path, value)
  const r = checkChanges([{path, to: value}], cfg, person())
  if (r.dropped.length || !r.changes.length) return fail((r.dropped[0] && r.dropped[0].why) || 'That cannot be planned.')
  const to = r.changes[0].to
  let words = {title: '', why: ''}
  try { words = Object.assign(words, form.proposal ? form.proposal(to) : null) } catch { /* the command's own title */ }
  const id = propose({source: 'you', title: words.title, why: words.why, ops: r.changes})
  if (!id) return fail('Nothing would change: the plan already has that.')
  try { simulateChange(id) } catch { /* the card offers to simulate it */ }
  toast('Filed. Its price and what would end it early are on the Mentor page; nothing changes until you start it there.')
  return {ok: true, proposal: id}
}

/** Save a form's `empty` value: no admin slot, nothing coming up, end a running sleep trade.
    An edit like any other (actDecide). → {ok: true} | {error} */
export function actFormClear(path) {
  const form = formOf(path)
  if (!form) return fail('That is not something this page can change.')
  return actDecide(path, clone(form.empty))
}

/* ---------- the Mentor's buttons ---------- */

// what the conversation with Claude can file, as forms: a sleep trade, a course to weigh, a goal path
const ACTIONS = [
  {path: 'sleep.trade', t: 'Trade sleep for a deadline', sub: 'Priced first, then filed for you to start'},
  {path: 'areas.career.courses', t: 'Weigh a course', sub: 'With the worth-it arithmetic as you fill it in'},
  {path: 'areas.direction.paths', t: 'Lay out a path to a goal', sub: 'Milestones others reached, as a map'},
]

/** The forms the Mentor's home offers as buttons, while a plan runs (they work without Claude).
    → [{path, t, sub, adding, can, why}] */
export function formActions() {
  const cfg = live()
  if (!cfg) return []
  const open = changesModel().open
  return ACTIONS.filter(a => Object.hasOwn(PATHS, a.path) && PATHS[a.path].form).map(a => {
    const form = formOf(a.path), cur = getPath(cfg, a.path), full = form.kind === 'records' && form.max && Array.isArray(cur) && cur.length >= form.max
    const trade = a.path === 'sleep.trade', running = trade && isObj(cur)
    const pending = trade && open.some(c => c.ops.some(o => o.path === a.path))
    const why = running ? 'A trade is running. End it from Your plan first.' : pending ? 'A trade is waiting for you below.' : full ? `${form.max} at most. Remove one first.` : ''
    const ar = PATHS[a.path].area ? area(PATHS[a.path].area) : null
    return {path: a.path, t: a.t, sub: why || a.sub, adding: form.kind === 'records', can: !why, area: ar ? ar.id : 'sleep'}
  })
}

// The area registry: the eighteen life areas in six groups, and the one shape every area has.
//
// This module imports nothing, so it is always initialised before anything that uses it. That is
// what lets an area module call registerArea() at its own top level whatever is imported first
// (see the import-cycle rule in docs/ARCHITECTURE.md): the registry starts out complete, with a
// blank entry per area, and registerArea() fills an entry in place.
//
// The eighteen and their one-line descriptions are docs/research/life-areas.md section 2.

/**
 * An area: one part of the engine, always with the same eight faces (life-areas.md section 3).
 *
 * @typedef {Object} Area
 * @property {string}  id      one of AREA_IDS
 * @property {string}  t       title ("Presentation")
 * @property {string}  group   a GROUPS id: body | mind | edge | work | people | self
 * @property {string}  sub     one line
 * @property {boolean} core    one of the eight areas that exist as a LIFE entry in peak/core.js
 * @property {boolean} built   false while the area is a stub (registered with nothing but its texts)
 * @property {(person: object) => Array<{id: string, t: string, kind: string, value: *, options?: Array, unit?: string, hint?: string}>} model
 *           Model: what the engine knows about the person here (the fields an intake asks for).
 *           kind: 'number' | 'text' | 'choice' | 'time' | 'money' | 'bool' | 'list'.
 *           An area that declares `modelDefs` (below) and no `model` gets this face made for it
 *           (modelRows): one row per modelDefs entry, value from person.areas[<area id>].
 * @property {Object<string, ModelDef>} [modelDefs]
 *           The answers this area needs from the person, by field id (see ModelDef below). They are
 *           stored in person.areas[<area id>][<field id>], bounded by person.js from this table,
 *           and edited from the area page and the intake. Read them in blocks/steps/defaults through
 *           the person passed in: `(person.areas && person.areas.money || {}).buffer`, or
 *           `known(person, 'money').buffer` (exported here; gives the defaults when nothing is stored).
 * @property {(person: object) => object} defaults
 *           Definition: this area's part of a new definition, {on, ...values}. `on` says whether the
 *           engine works on (coaches) the area; for the core eight the planner's identity.areas
 *           decides it and the value here is ignored. Each other key must be a key of `paths`.
 * @property {Object<string, {label: string, hint: string, fmt: Function, check: Function, options?: Function, why?: string | Function, form?: Form}>} paths
 *           Its changeable values, by key. config.js registers them as `areas.<id>.<key>`;
 *           check(value, config, person) → {ok: true, value} | {ok: false, why}.
 *           options() → [{id, t}] makes the value a choice on the area page. why is the reason a
 *           new definition shows beside the value: one hedged sentence ending in a full stop, or
 *           (value, person) → that sentence; without it a plain default is used.
 *           The area page edits a value by what it holds: boolean → a switch, number → a number
 *           field, 'HH:MM' → a time, a list of strings → lines, a list of weekdays under a key
 *           ending in "days" → day chips, other text → a text field; give `options` for a choice.
 *           An object or a list of objects needs a `form` (see Form below): the same declared
 *           form is then its editor on the area page and in the Mentor's "Your plan". Without
 *           one it is shown read-only.
 * @property {(def: object, dow: number, person?: object, ctx?: {day?: string}) => Block[]} blocks
 *           Time: the hours it claims on weekday dow (0 = Sunday).
 *           Block = {id, kind, at: 'HH:MM' | null, minutes, fixed?, t?}; schedule.js adds `area`.
 *           at: null means "any free time that day". kind is one of schedule.js KINDS.
 * @property {(def: object, day: string, ctx?: {person: object, dow: number, wake: string, bed: string}) => Array<{id, at, label, do, why}>} steps
 *           Steps: what Today asks for on that date ('YYYY-MM-DD'). Called only while the area is on
 *           and the engine is live. Each step: {id, at: 'HH:MM', label, do, why}.
 *             id     /^[a-z][a-z0-9_-]{0,23}$/, unique in the whole app: start it with the area id
 *                    ('money-check'). A step whose id an earlier step of the day already has is dropped.
 *             at     a clock time. ctx.wake and ctx.bed are that day's wake-up and bedtime ('HH:MM'),
 *                    for steps placed relative to them. A step without a real time sits two hours before bed.
 *             label  two to four words; do: what to do, one sentence; why: one hedged sentence.
 * @property {string[]} fields   Signals: the check-in field ids it logs. Ids of FIELDS in
 *           peak/store.js, or ids this area declares itself in `fieldDefs`.
 * @property {Object<string, FieldDef>} [fieldDefs]
 *           New check-in fields this area brings, by field id (see FieldDef below). They join the
 *           field table (FIELDS[id]) when the area registers; list them in `fields` too. They are asked in the
 *           check-in while the area is on, and stored in state.log[day][<field id>].
 * @property {Object<string, 'day' | 'week' | 'month'>} [fieldEvery]
 *           How often each of its fields is asked: every day (the default), or once a week or a
 *           month. A weekly field leaves the check-in for six days after it is answered, a monthly
 *           one for twenty-nine; on the area's page it can always be answered.
 * @property {Object<string, {field: string, value: *, skip?: *}>} [done]
 *           Step id → the check-in field ticking it sets: Done writes `value` to `field` for that
 *           day, Skip writes `skip` when given, clearing the tick removes the answer. The log then
 *           wins over the tick: a number logged at or above `value` (or a string equal to it)
 *           shows the step done and `skip` shows it skipped. A lower number shows it skipped too
 *           when no `skip` is given; with one, an answer in between leaves the tick to decide.
 *           The mapping applies only while the area is on, and never to a step the core day
 *           already maps (wake, bed, train, focus, caf, phone, skin, social, out, drinks).
 *           A step with no entry here is a plain tick.
 * @property {(def: object, ctx: object) => {series?: object, outcomes?: Array, flags: Array}} simulate
 *           Simulation: its projections and what can go wrong, flags as {level, path, text, fix?}.
 * @property {(def: object, logs: object) => Array<{title, why, ops: Array<{path, to}>}>} review
 *           Its proposals from the person's own data.
 * @property {Play[]} plays
 *           Plays: what can be done here, each with its cost and return (see Play below).
 * @property {Kpi[]} [kpis]
 *           KPIs: its lead measures (see Kpi below). Each is a number the person controls today
 *           (minutes studied, protein hit, in bed on time, shots taken), never an outcome they
 *           hope for. The person keeps up to five across all areas (`areas.direction.kpis`), and
 *           engine/kpi.js shows them as one tracker on Today.
 * @property {(def: object, person?: object) => Play[]} [playsFor]
 *           The plays for one definition, when some depend on it (a course being weighed): the
 *           playbook asks this instead of reading `plays`. Each needs the same facts as any play.
 * @property {string} limits   Limits: where the engine stops, as text shown to the person.
 *
 * The eight core areas also carry what already exists for them, by delegation:
 * @property {() => object|null} [life]   the LIFE entry (goals, fields, coaching rules, charts)
 * @property {() => Array} [goals]        its goals, [[id, label, measure(e)]]
 * @property {(e: string, n: object) => Array} [coach]   its insights for the day e (n = nums())
 *
 * FieldDef: the shape of an entry of FIELDS in peak/store.js. One of
 *   {t: 'Label', o: [[value, 'Option'], …]}            one tap: 2 to 6 options; value is a whole
 *                                                      number 0–99 or a short lower-case string
 *   {t: 'Label', multi: 1, o: [[0, 'None'], [1, 'A'], [2, 'B'], [4, 'C']]}
 *                                                      several at once: the values are bit flags and 0 means none
 *   {t: 'Label', step: 1, unit: 'page', max?: 30}      a stepper counting up from 0 in steps of `step`
 *                                                      (1 to 60) to `max` (30 unless given, at most 999);
 *                                                      unit is a singular noun for the buttons' labels
 * A field id is /^[a-z][a-z0-9]{1,11}$/ and must not be an id FIELDS already has (mood, energy,
 * phone, train, steps, protein, veg, crea, caf, out, social, stress, drinks, water, vice, blocks,
 * sun, skin): a clash is ignored, the existing field stays. Labels are plain text, at most 40
 * characters; option labels at most 24.
 *
 * ModelDef: one answer the engine needs, by kind. `t` is the question's label (required), `hint`
 * one optional line under it, `unit` an optional unit shown after a number.
 *   {t, kind: 'number', min, max, step?, def: number | null, unit?}   null = not answered yet
 *   {t, kind: 'money',  min?, max?, step?, def: number | null}         an amount in the person's own currency;
 *                                                                      min 0 and max 10,000,000 unless given
 *   {t, kind: 'text',   maxLen? (200; at most 400), def: ''}
 *   {t, kind: 'choice', options: [{id, t, sub?}], def: id | ''}        '' = not answered yet
 *   {t, kind: 'time',   def: 'HH:MM' | ''}
 *   {t, kind: 'bool',   def: boolean}
 *   {t, kind: 'list',   maxLen? (80 per item), max? (10 items; at most 20), def: []}   short lines of text
 * A value outside its bounds is pulled inside (numbers) or falls back to `def`. A model field id is
 * /^[a-z][a-zA-Z0-9]{0,23}$/. At most 16 per area. Nothing here is ever part of a shared plan.
 *
 * Form: how a value that holds an object, or a list of objects, is edited (engine/forms.js reads
 * it; components/peak/FormEditor.jsx draws it). It only shapes the input: every save still goes
 * through the path's own check, which stays the single source of validation, so declare exactly
 * the fields the check reads, with the same bounds.
 *   {kind: 'record' | 'records',        one object (null allowed when `empty` is null), or a list of them
 *    fields: [Field],                   in the order shown
 *    max?: n,                           records: the most the check accepts
 *    empty?: value,                     what "none" saves: null for an optional record, [] for a list
 *    add?: 'Add a goal',                records: the add button; record: the button that opens a new one
 *    none?: 'No admin slot',            record: the button that saves `empty` (left out: no such button)
 *    noneNote?: string,                 what saving `empty` does, said before it is done
 *    item?: 'goal',                     what one record is called ("Goal 2")
 *    propose?: true,                    saving files a proposal (source 'you') instead of an edit
 *    proposal?: (value) → {title, why}, the proposal's wording, for a `propose` form
 *    note?: string,                     shown with the form every time (the survivorship line)
 *    def?: (config, person) → object,   a new record's starting values, over the fields' own `def`
 *    live?: (value, config, person) → {lines?: [string], records?: [[string]]}
 *                                       what the engine works out while the form is filled in}
 *   Field: {id, t, kind, hint?, required?, unit?, min?, max?, step?, maxLen?, options?, def?, fields?, add?, item?}
 *     kind     'text' | 'long' (several lines) | 'number' | 'money' | 'date' ('YYYY-MM-DD' or '') |
 *              'time' ('HH:MM'; with `options`, one of those ids instead) | 'choice' (one of
 *              `options`) | 'bool' | 'days' (weekdays 0–6) | 'strings' (short lines, `max` of them,
 *              `maxLen` each) | 'records' (a list inside the record: `fields`, `max`, `add`,
 *              and `item`, what one of them is called)
 *     required the check refuses the record without it (the form marks it)
 *     min, max, def, options and hint may be (config, person) → value, worked out when the form opens;
 *     options are [{id, t, sub?}]. A number left empty is left out of the record.
 *
 * Kpi: one lead measure of an area (high-performer.md section 7; engine/kpi.js reads it).
 *   {id, t, unit, from, target(def) → number | true, atMost?}
 *     id      unique across all areas: start it with the area id ('learning-minutes');
 *             /^[a-z][a-z0-9_-]{0,31}$/
 *     t       its name as the tracker shows it, a few words, plain text: 'Minutes studied'
 *     unit    a singular noun for the number ('minute', 'page', 'shot'); '' for a yes / no measure
 *     from    where the day's value is read, one of
 *               {field: fieldId}  the day's answer to a check-in field (one of the area's `fields`)
 *               {step: stepId}    whether one of the area's steps was done that day (ticked, or
 *                                 logged through its `done` mapping)
 *     target(def) → what counts as hit on a day, from the definition:
 *               a number  the field's value reaches it (at or above; with `atMost: true`, at or below)
 *               true      yes / no: the step was done; for a field, any answer of 1 or more
 *               null      the definition sets no target: the KPI is not offered
 *     atMost  optional, true when the target is a ceiling (drinks, minutes on the phone)
 *   A day reads as hit, missed or not logged: a field with no answer, a step neither ticked nor
 *   skipped, or a step the day did not ask for is not logged (it neither counts nor breaks a run).
 *   (The eight core areas may also read {measure: id}: one of the character measures of
 *   peak/char.js CM, which is how "in bed on time" and "protein hit" are already defined.)
 *
 * Play: one thing that can be done in an area, priced (high-performer.md section 4).
 * @typedef {Object} Play
 * @property {string} id       unique across all areas: start it with the area id ('money-buffer');
 *                             /^[a-z][a-z0-9_-]{0,31}$/
 * @property {string} t        its name, a few words
 * @property {string} [area]   filled in by the registry
 * @property {{minutes: number, money: number, effort: 1 | 2 | 3}} cost
 *           minutes a week it takes once running; money a month in the person's currency (0 when
 *           free); effort 1 easy to keep up, 2 takes planning, 3 hard
 * @property {string} benefit  one hedged sentence, in the guide's or the research's own wording
 * @property {number} first    days to the first benefit a person would notice
 * @property {'fades' | 'holds' | 'compounds'} lasts   what happens to the benefit over time
 * @property {'w' | 'l' | 's'} evidence   the guide's grade (VLABEL in peak/core.js): w holds up,
 *           l partly, s does not hold up (a play graded 's' is never ranked)
 * @property {(def: object, person?: object) => Array<{path, to}>} start
 *           what starting it changes in the definition; [] when it is only a habit to tick
 * @property {(def: object, state: object) => boolean} [on]   already in place? (default: started
 *           from the playbook, or every op of start() already holds)
 * @property {boolean} [multiplier]   it raises energy or attention, so the return on everything
 *           else: the playbook ranks it up by a stated bonus
 * @property {string} [field]  a check-in field that tracks it: starting the play asks for it daily
 * @property {(def: object, person?: object) => {unit: 'minutes' | 'money' | string, per: 'day' | 'week' | 'month', amount: number} | null} [accrues]
 *           the quantity it accumulates, from the person's own numbers (minutes of practice a day,
 *           an amount saved a month): what the playbook's "cost of waiting" is computed from.
 *           Hours and amounts only, never income. Leave it out when nothing accumulates.
 */

export const GROUPS = [
  {id: 'body', t: 'Body'},
  {id: 'mind', t: 'Mind'},
  {id: 'edge', t: 'Edge'},
  {id: 'work', t: 'Work'},
  {id: 'people', t: 'People'},
  {id: 'self', t: 'Self'},
]

// [id, title, group, one line, core?]. `looks` keeps its id and is titled Presentation.
const LIST = [
  ['sleep', 'Sleep', 'body', 'Enough sleep at regular times', 1],
  ['train', 'Training', 'body', 'Strength, conditioning, sport and daily movement', 1],
  ['fuel', 'Food', 'body', 'Enough energy and protein, mostly real food', 1],
  ['health', 'Health', 'body', 'Check-ups, teeth, eyes, injuries and medication routines'],
  ['looks', 'Presentation', 'body', 'Skin, grooming and outfits: how you are received', 1],
  ['focus', 'Focus', 'mind', 'Attention, deep work, energy through the day', 1],
  ['mood', 'Mood', 'mind', 'How you feel, stress, and what to do when it dips', 1],
  ['learning', 'Learning', 'edge', 'What you study and, above all, how'],
  ['comms', 'Communication', 'edge', 'Writing, speaking, presenting, persuading, listening'],
  ['ai', 'AI leverage', 'edge', 'Using AI well on real work, checking it, and building with it'],
  ['career', 'Career', 'work', 'Your job, studies or business, and where it is going'],
  ['money', 'Money', 'work', 'Earning, spending, saving, and the safety margin'],
  ['home', 'Home', 'work', 'Where you live and the admin of a life'],
  ['people', 'People', 'people', 'Friends, family and a partner', 1],
  ['community', 'Community', 'people', 'Belonging to and giving to something beyond your own circle'],
  ['direction', 'Direction', 'self', 'What you are aiming at and who you are becoming'],
  ['leisure', 'Leisure', 'self', 'Play, hobbies, rest that actually restores'],
  ['limits', 'Limits', 'self', 'Alcohol, vices, and the phone', 1],
]

/** The eighteen area ids, in display order. */
export const AREA_IDS = LIST.map(a => a[0])
/** The eight that exist as LIFE entries (the same ids as AREA_IDS in peak/store.js). */
export const CORE_IDS = LIST.filter(a => a[4]).map(a => a[0])

const none = () => []
// an area with every face present and empty
function blank([id, t, group, sub, core]) {
  return {
    id, t, group, sub, core: !!core, built: false,
    model: none,
    modelDefs: {},
    defaults: () => ({on: false}),
    paths: {},
    blocks: none,
    steps: none,
    fields: [],
    fieldDefs: {},
    done: {},
    simulate: () => ({flags: []}),
    review: none,
    plays: [],
    kpis: [],
    limits: '',
  }
}

/** The eighteen areas, in display order. The array and its objects are stable: registerArea()
    fills an entry in place, so a reference taken early stays good. */
export const AREAS = LIST.map(blank)
const BY_ID = Object.fromEntries(AREAS.map(a => [a.id, a]))
const hooks = []

/** One area by id, or null. */
export function area(id) { return (typeof id === 'string' && Object.hasOwn(BY_ID, id) && BY_ID[id]) || null }

/** The areas of one group, in order. */
export function areasIn(group) { return AREAS.filter(a => a.group === group) }

/* ---------- small pure helpers (this module imports nothing) ---------- */

const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const fin = v => typeof v === 'number' && Number.isFinite(v)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const text = (x, max) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const isTime = t => typeof t === 'string' && /^\d\d:\d\d$/.test(t) && +t.slice(0, 2) < 24 && +t.slice(3) < 60
const toNum = x => (fin(x) ? x : typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : NaN)

/* ---------- signals: check-in fields an area declares ---------- */

/** The ids of FIELDS in peak/store.js. Repeated here because this module imports nothing;
    store.test.js keeps the two in step. An area cannot declare a field with one of these ids. */
export const CORE_FIELD_IDS = ['mood', 'energy', 'phone', 'train', 'steps', 'protein', 'veg', 'crea', 'caf', 'out', 'social', 'stress', 'drinks', 'water', 'vice', 'blocks', 'sun', 'skin']
export const FIELD_ID = /^[a-z][a-z0-9]{1,11}$/
export const STEP_ID = /^[a-z][a-z0-9_-]{0,23}$/
export const PLAY_ID = /^[a-z][a-z0-9_-]{0,31}$/
export const MODEL_ID = /^[a-z][a-zA-Z0-9]{0,23}$/
export const AREA_BOUNDS = {fieldLabel: 40, optionLabel: 24, options: 6, fields: 8, model: 16, kpis: 6, text: 200, textMax: 400, item: 80, items: 10, itemsMax: 20, money: 10000000}

/** The fields areas have declared: id → FieldDef, cleaned. FIELDS in peak/store.js has this
    object as its prototype, so FIELDS[id] finds a declared field the moment its area registers. */
export const AREA_FIELDS = {}
/** Field id → the id of the area that declared it. */
export const FIELD_AREA = {}

const optValue = v => (Number.isInteger(v) && v >= 0 && v <= 99) || (typeof v === 'string' && /^[a-z][a-z0-9]{0,11}$/.test(v))

/** A FieldDef made safe, or null when it is not one. */
export function cleanField(d) {
  if (!isObj(d)) return null
  const t = text(d.t, AREA_BOUNDS.fieldLabel)
  if (!t) return null
  if (d.step) {
    const out = {t, step: Number.isInteger(d.step) && d.step >= 1 && d.step <= 60 ? d.step : 1, unit: text(d.unit, 16) || 'time'}
    if (Number.isInteger(d.max) && d.max >= out.step && d.max <= 999) out.max = d.max
    return out
  }
  const o = (Array.isArray(d.o) ? d.o : [])
    .filter(x => Array.isArray(x) && optValue(x[0]) && text(x[1], AREA_BOUNDS.optionLabel))
    .slice(0, AREA_BOUNDS.options)
    .map(x => [x[0], text(x[1], AREA_BOUNDS.optionLabel)])
  if (o.length < 2 || new Set(o.map(x => x[0])).size !== o.length) return null
  if (d.multi) return o.every(x => Number.isInteger(x[0])) ? {t, multi: 1, o} : null
  return {t, o}
}

/* ---------- model: the answers an area needs from the person ---------- */

export const MODEL_KINDS = ['number', 'text', 'choice', 'time', 'money', 'bool', 'list']

/** A ModelDef made safe, or null when it is not one. */
export function cleanModelDef(d) {
  if (!isObj(d) || !MODEL_KINDS.includes(d.kind)) return null
  const t = text(d.t, 60)
  if (!t) return null
  const out = {t, kind: d.kind}
  if (text(d.hint, 160)) out.hint = text(d.hint, 160)
  if (text(d.unit, 16)) out.unit = text(d.unit, 16)
  if (d.kind === 'number' || d.kind === 'money') {
    out.min = fin(d.min) ? d.min : 0
    out.max = fin(d.max) && d.max >= out.min ? d.max : d.kind === 'money' ? AREA_BOUNDS.money : Math.max(out.min, 1000000)
    if (fin(d.step) && d.step > 0) out.step = d.step
    out.def = fin(d.def) ? clamp(d.def, out.min, out.max) : null
  } else if (d.kind === 'text') {
    out.maxLen = Number.isInteger(d.maxLen) && d.maxLen > 0 ? Math.min(d.maxLen, AREA_BOUNDS.textMax) : AREA_BOUNDS.text
    out.def = text(d.def, out.maxLen)
  } else if (d.kind === 'choice') {
    out.options = (Array.isArray(d.options) ? d.options : [])
      .filter(o => isObj(o) && typeof o.id === 'string' && o.id && o.id.length <= 24 && text(o.t, 60))
      .slice(0, 12)
      .map(o => (text(o.sub, 120) ? {id: o.id, t: text(o.t, 60), sub: text(o.sub, 120)} : {id: o.id, t: text(o.t, 60)}))
    if (out.options.length < 2) return null
    out.def = out.options.some(o => o.id === d.def) ? d.def : ''
  } else if (d.kind === 'time') {
    out.def = isTime(d.def) ? d.def : ''
  } else if (d.kind === 'bool') {
    out.def = d.def === true
  } else {
    out.maxLen = Number.isInteger(d.maxLen) && d.maxLen > 0 ? Math.min(d.maxLen, AREA_BOUNDS.text) : AREA_BOUNDS.item
    out.max = Number.isInteger(d.max) && d.max > 0 ? Math.min(d.max, AREA_BOUNDS.itemsMax) : AREA_BOUNDS.items
    out.def = (Array.isArray(d.def) ? d.def : []).map(x => text(x, out.maxLen)).filter(Boolean).slice(0, out.max)
  }
  return out
}

// one answer against its ModelDef: the bounded value, or undefined when it is not an answer
function answer(d, v) {
  if (v === undefined || v === null) return undefined
  if (d.kind === 'number' || d.kind === 'money') {
    const n = toNum(v)
    if (Number.isNaN(n)) return undefined
    const r = d.step ? Math.round(n / d.step) * d.step : n
    return clamp(Math.round(r * 100) / 100, d.min, d.max)
  }
  if (d.kind === 'text') return text(v, d.maxLen) || undefined
  if (d.kind === 'choice') return d.options.some(o => o.id === v) ? v : undefined
  if (d.kind === 'time') return isTime(v) ? v : undefined
  if (d.kind === 'bool') return typeof v === 'boolean' ? v : undefined
  if (!Array.isArray(v)) return undefined
  return [...new Set(v.map(x => text(x, d.maxLen)).filter(Boolean))].slice(0, d.max)
}

// a stored value of an area whose modelDefs are not registered (yet): plain data of bounded size,
// kept so that an early normalize() cannot lose it; checked against the real table on the next read
function plain(v) {
  if (typeof v === 'boolean') return v
  if (fin(v)) return v
  if (typeof v === 'string') return text(v, AREA_BOUNDS.textMax) || undefined
  if (Array.isArray(v)) return v.filter(x => typeof x === 'string').map(x => text(x, AREA_BOUNDS.text)).filter(Boolean).slice(0, AREA_BOUNDS.itemsMax)
  return undefined
}

/** The person's stored answers for one area, bounded by its modelDefs: only real answers are
    kept ({} when there are none). person.js calls it from normPerson for every area. */
export function normAnswers(areaId, raw) {
  const a = area(areaId), out = {}
  if (!a || !isObj(raw)) return out
  const defs = a.modelDefs, ids = Object.keys(defs)
  if (ids.length) {
    for (const id of ids) {
      const v = Object.hasOwn(raw, id) ? answer(defs[id], raw[id]) : undefined
      if (v !== undefined) out[id] = v
    }
    return out
  }
  for (const id of Object.keys(raw).filter(k => MODEL_ID.test(k)).slice(0, AREA_BOUNDS.model)) {
    const v = plain(raw[id])
    if (v !== undefined) out[id] = v
  }
  return out
}

/** person.areas made safe: {[areaId]: {[fieldId]: value}}, known areas only, answers only. */
export function normAreaAnswers(raw) {
  const out = {}
  if (!isObj(raw)) return out
  for (const a of AREAS) {
    if (!Object.hasOwn(raw, a.id)) continue
    const v = normAnswers(a.id, raw[a.id])
    if (Object.keys(v).length) out[a.id] = v
  }
  return out
}

/** What the engine knows about the person in one area: every modelDefs field, the stored answer
    where there is one and the field's default where not. For blocks(), steps() and defaults(). */
export function known(person, areaId) {
  const a = area(areaId), out = {}
  if (!a) return out
  const got = normAnswers(areaId, isObj(person) && isObj(person.areas) ? person.areas[areaId] : null)
  for (const [id, d] of Object.entries(a.modelDefs)) out[id] = Object.hasOwn(got, id) ? got[id] : Array.isArray(d.def) ? d.def.slice() : d.def
  return out
}

/** The model face made from an area's modelDefs: one row per field,
    {id, t, kind, value, answered, options?, unit?, hint?, min?, max?, step?, maxLen?}. */
export function modelRows(areaId, person) {
  const a = area(areaId)
  if (!a) return []
  const got = normAnswers(areaId, isObj(person) && isObj(person.areas) ? person.areas[areaId] : null), all = known(person, areaId)
  return Object.entries(a.modelDefs).map(([id, d]) => {
    const {def, ...rest} = d   // eslint-disable-line no-unused-vars
    return {id, ...rest, value: all[id], answered: Object.hasOwn(got, id)}
  })
}

/* ---------- steps: what ticking one writes ---------- */

/** Step id → {field, value, skip?, area}: the check-in field ticking an area's step sets.
    peak/run.js reads it beside its own table for the core steps. */
export const STEP_DONE = {}

function cleanDone(x, areaId) {
  const out = {}
  if (!isObj(x)) return out
  for (const [id, d] of Object.entries(x)) {
    if (!STEP_ID.test(id) || !isObj(d) || typeof d.field !== 'string' || !FIELD_ID.test(d.field) || !optValue(d.value)) continue
    out[id] = Object.assign({field: d.field, value: d.value, area: areaId}, optValue(d.skip) ? {skip: d.skip} : null)
  }
  return out
}

/* ---------- KPIs: an area's lead measures ---------- */

/** A Kpi made safe, with its `area`; null when it is not one. */
export function cleanKpi(k, areaId) {
  if (!isObj(k) || typeof k.id !== 'string' || !PLAY_ID.test(k.id) || typeof k.target !== 'function' || !isObj(k.from)) return null
  const t = text(k.t, 40), f = k.from
  const from = typeof f.field === 'string' && FIELD_ID.test(f.field) ? {field: f.field}
    : typeof f.step === 'string' && STEP_ID.test(f.step) ? {step: f.step}
      : typeof f.measure === 'string' && /^[a-z][a-z0-9]{0,11}$/.test(f.measure) ? {measure: f.measure} : null
  if (!t || !from) return null
  return Object.assign({id: k.id, t, unit: text(k.unit, 16), from, target: k.target, area: areaId}, k.atMost === true ? {atMost: true} : null)
}
/** Every KPI of every area, in area order. */
export function allKpis() { return AREAS.flatMap(a => a.kpis) }

/* ---------- forms: the editor of an object value, declared as data ---------- */

export const FORM_KINDS = ['record', 'records']
export const FIELD_KINDS = ['text', 'long', 'number', 'money', 'date', 'time', 'choice', 'bool', 'days', 'strings', 'records']
const FORM_ID = /^[a-z][A-Za-z0-9]{0,23}$/
const fnOr = (v, ok) => (typeof v === 'function' || ok(v) ? v : undefined)
const posInt = v => Number.isInteger(v) && v > 0

function cleanFormField(f, depth) {
  if (!isObj(f) || typeof f.id !== 'string' || !FORM_ID.test(f.id) || !FIELD_KINDS.includes(f.kind)) return null
  const t = text(f.t, 60)
  if (!t) return null
  const out = {id: f.id, t, kind: f.kind}
  if (f.required === true) out.required = true
  if (text(f.unit, 24)) out.unit = text(f.unit, 24)
  if (typeof f.hint === 'function' || text(f.hint, 240)) out.hint = typeof f.hint === 'function' ? f.hint : text(f.hint, 240)
  for (const k of ['min', 'max', 'step']) { const v = fnOr(f[k], x => fin(x) || (typeof x === 'string' && x !== '')); if (v !== undefined) out[k] = v }
  if (posInt(f.maxLen)) out.maxLen = Math.min(f.maxLen, AREA_BOUNDS.textMax)
  if (f.options !== undefined) { const o = fnOr(f.options, Array.isArray); if (o !== undefined) out.options = o }
  if (f.def !== undefined) out.def = f.def
  if (f.kind === 'records') {
    if (depth > 0) return null
    const fields = (Array.isArray(f.fields) ? f.fields : []).map(x => cleanFormField(x, depth + 1)).filter(Boolean)
    if (!fields.length) return null
    out.fields = fields
    if (text(f.add, 40)) out.add = text(f.add, 40)
    if (text(f.item, 40)) out.item = text(f.item, 40)
  }
  return out
}

/** A Form (see above) made safe, or null when it is not one. Functions are kept as they are:
    engine/forms.js calls them when the form is opened. */
export function cleanForm(d) {
  if (!isObj(d) || !FORM_KINDS.includes(d.kind)) return null
  const fields = (Array.isArray(d.fields) ? d.fields : []).map(f => cleanFormField(f, 0)).filter(Boolean).slice(0, 16)
  if (!fields.length || new Set(fields.map(f => f.id)).size !== fields.length) return null
  const out = {kind: d.kind, fields}
  if (posInt(d.max)) out.max = d.max
  if (d.empty !== undefined) out.empty = d.empty
  for (const k of ['add', 'none', 'item']) if (text(d[k], 40)) out[k] = text(d[k], 40)
  if (text(d.noneNote, 200)) out.noneNote = text(d.noneNote, 200)
  if (d.propose === true) out.propose = true
  if (text(d.note, 400)) out.note = text(d.note, 400)
  for (const k of ['def', 'live', 'proposal']) if (typeof d[k] === 'function') out[k] = d[k]
  return out
}

/* ---------- registration ---------- */

/** Fill in an area. def = {id, ...faces}: the faces given replace the blank ones; id, group and
    core cannot be changed, and an unknown id is ignored. Returns the registered area, or null.
    Safe to call at a module's top level.
    What is declared as data is cleaned here: fieldDefs join the field table (AREA_FIELDS), modelDefs
    bound person.areas[id] (and make the model face when none is given), done joins STEP_DONE,
    and every play and KPI gets its `area`. */
export function registerArea(def) {
  const a = def && typeof def === 'object' ? area(def.id) : null
  if (!a) return null
  const {id, group, core, ...faces} = def   // eslint-disable-line no-unused-vars
  Object.assign(a, faces, {built: def.built !== false})
  if ('modelDefs' in faces) {
    const defs = {}
    for (const [k, d] of Object.entries(isObj(faces.modelDefs) ? faces.modelDefs : {}).slice(0, AREA_BOUNDS.model)) {
      const c = MODEL_ID.test(k) ? cleanModelDef(d) : null
      if (c) defs[k] = c
    }
    a.modelDefs = defs
    if (!('model' in faces)) a.model = person => modelRows(a.id, person)
  }
  if ('fieldDefs' in faces) {
    const defs = {}
    for (const [k, d] of Object.entries(isObj(faces.fieldDefs) ? faces.fieldDefs : {}).slice(0, AREA_BOUNDS.fields)) {
      const c = FIELD_ID.test(k) && !CORE_FIELD_IDS.includes(k) && (!FIELD_AREA[k] || FIELD_AREA[k] === a.id) ? cleanField(d) : null
      if (!c) continue
      defs[k] = c
      AREA_FIELDS[k] = c
      FIELD_AREA[k] = a.id
    }
    a.fieldDefs = defs
  }
  if ('fields' in faces) a.fields = (Array.isArray(faces.fields) ? faces.fields : []).filter(f => typeof f === 'string')
  if ('done' in faces) {
    for (const k of Object.keys(STEP_DONE)) if (STEP_DONE[k].area === a.id) delete STEP_DONE[k]
    a.done = cleanDone(faces.done, a.id)
    for (const [k, d] of Object.entries(a.done)) if (!STEP_DONE[k]) STEP_DONE[k] = d
  }
  if ('kpis' in faces) a.kpis = (Array.isArray(faces.kpis) ? faces.kpis : []).map(k => cleanKpi(k, a.id)).filter(Boolean).slice(0, AREA_BOUNDS.kpis)
  if ('plays' in faces) {
    a.plays = (Array.isArray(faces.plays) ? faces.plays : [])
      .filter(p => isObj(p) && typeof p.id === 'string' && PLAY_ID.test(p.id))
      .map(p => Object.assign({}, p, {area: a.id}))
  }
  for (const fn of hooks) fn(a)
  return a
}

/* ---------- plays ---------- */

/** An area's plays for a definition: its playsFor(def, person) when it has one, else `plays`.
    Each carries its `area`. A faulty playsFor falls back to the fixed list. */
export function playsOf(a, def, person) {
  let list = a.plays
  if (typeof a.playsFor === 'function') {
    try {
      const got = a.playsFor(def || {}, person)
      if (Array.isArray(got)) list = got.filter(p => isObj(p) && typeof p.id === 'string' && PLAY_ID.test(p.id)).map(p => (p.area === a.id ? p : Object.assign({}, p, {area: a.id})))
    } catch { /* the fixed list */ }
  }
  return list
}
/** Every play of every area, in area order (for a definition, when given). */
export function allPlays(def, person) { return AREAS.flatMap(a => playsOf(a, def, person)) }
/** One play by id (the first area that has it), or null. */
export function playById(id, def, person) { return allPlays(def, person).find(p => p.id === id) || null }

/* ---------- presentation: what is shown under another area than the one that stores it ---------- */

/** The phone rule belongs to Limits (life-areas.md section 2): its step and its check-in field are
    shown there, on the area pages and in the colour of the step on Today. Nothing stored changes:
    the step id, the field id and every log keep the names they have, and the Sleep entry of LIFE
    still lists the field, so older data and the default day read exactly as before. */
export const SHOWN_IN = {step: {phone: 'limits'}, field: {phone: 'limits'}}
/** The area a step is shown under: SHOWN_IN's, else the one given. */
export function stepArea(stepId, areaId) { return SHOWN_IN.step[stepId] || areaId }
/** The check-in fields shown under an area: its own, without the ones shown elsewhere, plus the ones moved here. */
export function shownFields(areaId) {
  const a = area(areaId)
  if (!a) return []
  const own = a.fields.filter(f => !SHOWN_IN.field[f] || SHOWN_IN.field[f] === areaId)
  return own.concat(Object.keys(SHOWN_IN.field).filter(f => SHOWN_IN.field[f] === areaId && !own.includes(f)))
}

/** The non-core areas a definition works on: built, and switched on in `config.areas`. */
export function areasOnIn(config) {
  const on = isObj(config) && isObj(config.areas) ? config.areas : {}
  return AREAS.filter(a => !a.core && a.built && isObj(on[a.id]) && on[a.id].on === true)
}

/** fn(area) now for every area registered so far, and again for each later registration.
    config.js uses it to put each area's `paths` into the schema. */
export function onArea(fn) {
  hooks.push(fn)
  for (const a of AREAS) fn(a)
}

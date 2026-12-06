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
 * @property {Object<string, {label: string, hint: string, fmt: Function, check: Function, options?: Function}>} paths
 *           Its changeable values, by key. config.js registers them as `areas.<id>.<key>`;
 *           check(value, config, person) → {ok: true, value} | {ok: false, why}.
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
 *           field table when the area registers; list them in `fields` too. They are asked in the
 *           check-in while the area is on, and stored in state.log[day][<field id>].
 * @property {Object<string, {field: string, value: *, skip?: *}>} [done]
 *           Step id → the check-in field ticking it sets: Done writes `value` to `field` for that
 *           day, Skip writes `skip` when given, clearing the tick removes the answer. The log then
 *           wins over the tick: a number logged at or above `value` (or a string equal to it)
 *           shows the step done, a lower number (or `skip`) shows it skipped. A step with no entry
 *           here is a plain tick.
 * @property {(def: object, ctx: object) => {series?: object, outcomes?: Array, flags: Array}} simulate
 *           Simulation: its projections and what can go wrong, flags as {level, path, text, fix?}.
 * @property {(def: object, logs: object) => Array<{title, why, ops: Array<{path, to}>}>} review
 *           Its proposals from the person's own data.
 * @property {Play[]} plays
 *           Plays: what can be done here, each with its cost and return (see Play below).
 * @property {string} limits   Limits: where the engine stops, as text shown to the person.
 *
 * FieldDef: the shape of an entry of FIELDS in peak/store.js. One of
 *   {t: 'Label', o: [[value, 'Option'], …]}            one tap: 2 to 6 options; value is a whole
 *                                                      number 0–99 or a short lower-case string
 *   {t: 'Label', multi: 1, o: [[0, 'None'], [1, 'A'], [2, 'B'], [4, 'C']]}
 *                                                      several at once: the values are bit flags and 0 means none
 *   {t: 'Label', step: 1, unit: 'page'}                a stepper counting up from 0 (unit: singular noun)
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
 *
 * The eight core areas also carry what already exists for them, by delegation:
 * @property {() => object|null} [life]   the LIFE entry (goals, fields, coaching rules, charts)
 * @property {() => Array} [goals]        its goals, [[id, label, measure(e)]]
 * @property {(e: string, n: object) => Array} [coach]   its insights for the day e (n = nums())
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
    defaults: () => ({on: false}),
    paths: {},
    blocks: none,
    steps: none,
    fields: [],
    simulate: () => ({flags: []}),
    review: none,
    plays: [],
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

/** Fill in an area. def = {id, ...faces}: the faces given replace the blank ones; id, group and
    core cannot be changed, and an unknown id is ignored. Returns the registered area, or null.
    Safe to call at a module's top level. */
export function registerArea(def) {
  const a = def && typeof def === 'object' ? area(def.id) : null
  if (!a) return null
  const {id, group, core, ...faces} = def   // eslint-disable-line no-unused-vars
  Object.assign(a, faces, {built: def.built !== false})
  for (const fn of hooks) fn(a)
  return a
}

/** fn(area) now for every area registered so far, and again for each later registration.
    config.js uses it to put each area's `paths` into the schema. */
export function onArea(fn) {
  hooks.push(fn)
  for (const a of AREAS) fn(a)
}

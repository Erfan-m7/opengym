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
 * @property {(person: object) => Array<{id: string, t: string, kind: string, value: *}>} model
 *           Model: what the engine knows about the person here (the fields an intake asks for).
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
 * @property {(def: object, day: string, ctx?: object) => Array<{id, at, label, do, why}>} steps
 *           Steps: what Today asks for on that date ('YYYY-MM-DD').
 * @property {string[]} fields   Signals: the check-in field ids it logs (FIELDS in peak/store.js).
 * @property {(def: object, ctx: object) => {series?: object, outcomes?: Array, flags: Array}} simulate
 *           Simulation: its projections and what can go wrong, flags as {level, path, text, fix?}.
 * @property {(def: object, logs: object) => Array<{title, why, ops: Array<{path, to}>}>} review
 *           Its proposals from the person's own data.
 * @property {Array<{id, t, cost: {minutes, money, effort}, benefit, first, lasts: 'fades' | 'holds' | 'compounds', evidence, start: (def: object) => Array<{path, to}>}>} plays
 *           Plays: what can be done here, each with its cost and return (high-performer.md section 4).
 * @property {string} limits   Limits: where the engine stops, as text shown to the person.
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

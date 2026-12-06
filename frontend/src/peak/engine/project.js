// Projection: the live definition written onto the fields the rest of the app reads.
//
//   state.profile.bed / wake / kg / cm      ← sleep.bed, sleep.wake; the person's weight and height
//   state.char.trainDays / trainAt          ← train.days, train.at
//   state.char.who / rules / wont           ← identity.who, identity.rules, identity.wont
//   state.areas                             ← identity.areas (the on areas among the original eight)
//   state.season {name, prio}               ← identity.season (its start date is kept, or set once)
//   state.targets                           ← food.kcal / protein / fat / carbs / water / meals, train.steps
//   state.gym.goal / equip / level          ← train.goal, train.equip, train.level
//   state.gym.program                       ← train.program, else buildProgram(train)
//   state.layout                            ← layout
//
// These fields are projections: while a definition is live nothing else writes them (the app's own
// edits go through engine/commands.js edit(), which ends here). project() is idempotent, writes a
// field only when its value differs, never saves (its caller does), and does nothing at all unless
// the engine is live: a person who never starts a plan keeps exactly the data they have.
import { state, normTargets, AREA_IDS } from '../store.js'
import { key, monday } from '../util.js'
import { setProgram } from '../gym.js'
import { buildProgram } from './program.js'
import { normLayout } from './layout.js'
import { normProfile } from './person.js'

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b)
const line = r => ({t: r.t, m: r.m || 'none', own: r.own ? 1 : 0})

/** What the projected fields should hold for a definition and a person. Pure.
    → {profile: {bed, wake, kg?, cm?}, char: {trainDays, trainAt, who, rules, wont}, areas,
       season: {name, prio}, targets, gym: {goal, equip, level, program}, layout}; a null program means the default A/B. */
export function projection(config, person) {
  const c = obj(config), p = normProfile(person), s = obj(c.sleep), t = obj(c.train), f = obj(c.food), idn = obj(c.identity)
  const profile = {bed: s.bed, wake: s.wake}
  if (p.body.kg != null) profile.kg = p.body.kg
  if (p.body.cm != null) profile.cm = p.body.cm
  const season = obj(idn.season)
  return {
    profile,
    char: {
      trainDays: (Array.isArray(t.days) ? t.days : []).slice(),
      trainAt: t.at,
      who: typeof idn.who === 'string' ? idn.who : '',
      rules: (Array.isArray(idn.rules) ? idn.rules : []).map(line),
      wont: (Array.isArray(idn.wont) ? idn.wont : []).map(line),
    },
    areas: (Array.isArray(idn.areas) ? idn.areas : []).filter(id => AREA_IDS.includes(id)),
    season: {name: season.name || 'Build momentum', prio: [0, 1, 2].map(i => (Array.isArray(season.prio) && season.prio[i]) || '')},
    targets: normTargets({kcal: f.kcal, protein: f.protein, fat: f.fat, carbs: f.carbs, water: f.water, steps: t.steps, meals: f.meals}),
    gym: {goal: t.goal, equip: t.equip, level: t.level, program: t.program || buildProgram(t)},
    layout: normLayout(c.layout),
  }
}

/** Write the live definition onto the projected fields. Called with no arguments it uses
    state.engine's own definition and person. → {written: [field names]}; empty when nothing
    differed, and always empty while the engine is not live. Does not save. */
export function project(config, person) {
  const E = state.engine, written = []
  if (!E || E.status !== 'live') return {written}
  const cfg = config || E.config
  if (!cfg) return {written}
  const P = projection(cfg, person || E.person)
  const put = (o, k, v, name) => {
    if (v === undefined || same(o[k], v)) return
    o[k] = v
    written.push(name)
  }
  state.profile = obj(state.profile)
  for (const k of ['bed', 'wake', 'kg', 'cm']) put(state.profile, k, P.profile[k], 'profile.' + k)
  state.char = obj(state.char)
  for (const k of ['trainDays', 'trainAt', 'who', 'rules', 'wont']) put(state.char, k, P.char[k], 'char.' + k)
  put(state, 'areas', P.areas, 'areas')
  const sea = obj(state.season)
  if (sea.name !== P.season.name || !same(sea.prio, P.season.prio) || !sea.start) {
    state.season = Object.assign(sea, {name: P.season.name, start: sea.start || key(monday(new Date())), prio: P.season.prio})
    written.push('season')
  }
  put(state, 'targets', P.targets, 'targets')
  state.gym = obj(state.gym)
  for (const k of ['goal', 'equip', 'level']) put(state.gym, k, P.gym[k], 'gym.' + k)
  if (!same(state.gym.program || null, P.gym.program)) {
    setProgram(P.gym.program)
    written.push('gym.program')
  }
  put(state, 'layout', P.layout, 'layout')
  return {written}
}

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { state, exportState, onSave, nums } from '../store.js'
import { seed, threeWeeks, startEngine, PERSON } from '../testing/fixture.js'
import { project, projection } from './project.js'
import { setPerson, draft, goLive, edit, config, person, stop } from './commands.js'
import { buildConfig } from './config.js'
import { buildProgram } from './program.js'
import { normProfile } from './person.js'
import { normLayout, layoutFor, DEFAULT_LAYOUT, todayModules } from './layout.js'
import { program, programIsOwn, DEFAULT_PROGRAM } from '../gym.js'

const NOW = new Date(2026, 10, 30, 12)
const snap = () => JSON.stringify(exportState())
const P = normProfile(PERSON)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  seed(threeWeeks())
})
afterEach(() => { vi.useRealTimers() })

describe('projection: what the fields should hold', () => {
  it('is a pure reading of the definition and the person', () => {
    const c = buildConfig(P, {now: NOW}), snapC = JSON.stringify(c), before = snap()
    const p = projection(c, P)
    expect(p).toEqual({
      profile: {bed: '23:30', wake: '07:30', kg: 70, cm: 180},
      char: {trainDays: [1, 3, 5], trainAt: '18:00', who: '', rules: c.identity.rules.map(r => ({t: r.t, m: r.m, own: 0})), wont: c.identity.wont.map(r => ({t: r.t, m: r.m, own: 0}))},
      areas: ['fuel', 'train', 'sleep'],
      season: {name: 'Lean out', prio: ['Hold the calorie target six days in seven.', 'Same wake time, seven days a week.', 'Every planned session, every week.']},
      targets: {kcal: 2030, protein: 140, fat: 56, carbs: 242, water: 8, steps: 9000, meals: 4},
      gym: {goal: 'lean', equip: 'gym', level: 'new', program: buildProgram(c.train)},
      layout: normLayout(layoutFor(P)),
    })
    expect(JSON.stringify(c)).toBe(snapC)
    expect(snap()).toBe(before)
  })
  it('a program the person brought in wins over the generated one', () => {
    const c = buildConfig(P, {now: NOW}), own = buildProgram({...c.train, split: 'full2', days: [1, 4]})
    c.train.program = own
    expect(projection(c, P).gym.program).toEqual(own)
  })
})

describe('project: nothing is written while the engine is not live', () => {
  it('in the default state, with or without arguments', () => {
    const before = snap(), cfg = buildConfig(P, {now: NOW})
    expect(project()).toEqual({written: []})
    expect(project(cfg, P)).toEqual({written: []})
    expect(snap()).toBe(before)
  })
  it('in rehearsal: a person and a draft move nothing', () => {
    const fields = () => JSON.stringify([state.profile, state.char, state.areas, state.season, state.targets, state.gym, state.layout])
    const before = fields()
    setPerson(PERSON)
    draft()
    expect(project()).toEqual({written: []})
    expect(project(buildConfig(P, {now: NOW}), P)).toEqual({written: []})
    expect(fields()).toBe(before)
    expect(nums().kcal).toBeUndefined()                                // the body-weight rule still sets the targets
    expect(program()).toBe(DEFAULT_PROGRAM)
  })
  it('after stop(): the fields keep their values and are not written again', () => {
    startEngine()
    stop()
    state.profile.bed = '22:00'
    expect(project()).toEqual({written: []})
    expect(state.profile.bed).toBe('22:00')
  })
})

describe('project: the live definition onto the fields the app reads', () => {
  it('goLive writes each projected field', () => {
    expect(state.profile).toEqual({kg: 70, cm: 180, bed: '23:00', wake: '07:00'})
    expect(state.areas).toEqual(['sleep', 'train', 'fuel'])
    startEngine({body: {age: 22, sex: 'm', cm: 182, kg: 74}, who: 'Builds things that last', identities: ['strong']})
    const c = config()
    expect(state.profile).toEqual({kg: 74, cm: 182, bed: '23:30', wake: '07:30'})
    expect(state.char.trainDays).toEqual([1, 3, 5])
    expect(state.char.trainAt).toBe('18:00')
    expect(state.char.who).toBe('Lifts heavy. Builds things that last.')
    expect(state.char.rules).toEqual(c.identity.rules.map(r => ({t: r.t, m: r.m, own: 0})))
    expect(state.char.wont).toEqual(c.identity.wont.map(r => ({t: r.t, m: r.m, own: 0})))
    expect(state.char.rules[0]).toEqual({t: 'Same wake time every day.', m: 'wake', own: 0})
    expect(state.areas).toEqual(['fuel', 'train', 'sleep'])
    expect(state.season).toEqual({name: 'Lean out', start: '2026-11-30', prio: c.identity.season.prio})
    expect(state.targets).toEqual({kcal: c.food.kcal, protein: c.food.protein, fat: c.food.fat, carbs: c.food.carbs, water: c.food.water, steps: 9000, meals: 4})
    expect(state.gym).toMatchObject({goal: 'lean', equip: 'gym', level: 'new'})
    expect(state.gym.program).toEqual(buildProgram(c.train))
    expect(programIsOwn()).toBe(true)
    expect(program().name).toBe('Full body, 3 days')
    expect(state.layout).toEqual(normLayout(layoutFor(person())))
    expect(todayModules().slice(0, 3)).toEqual(['timeline', 'targets', 'water'])
    // and the readers follow
    expect(nums()).toMatchObject({kcal: c.food.kcal, protein: c.food.protein, meals: 4, steps: 9000, waterGlasses: c.food.water, bed: '23:30'})
  })
  it('is idempotent: a second run writes nothing and changes nothing', () => {
    startEngine()
    const before = snap()
    expect(project()).toEqual({written: []})
    expect(project(config(), person())).toEqual({written: []})
    expect(snap()).toBe(before)
  })
  it('writes only the fields whose value changed, and never saves', () => {
    startEngine()
    let saves = 0
    const off = onSave(() => saves++)
    const rules = state.char.rules, program0 = state.gym.program, layout = state.layout, targets = state.targets
    state.profile.bed = '21:00'
    state.char.trainAt = '06:00'
    expect(project()).toEqual({written: ['profile.bed', 'char.trainAt']})
    expect(state.profile.bed).toBe('23:30')
    expect(state.char.trainAt).toBe('18:00')
    expect(state.char.rules).toBe(rules)                                // untouched objects are the same objects
    expect(state.gym.program).toBe(program0)
    expect(state.layout).toBe(layout)
    expect(state.targets).toBe(targets)
    expect(saves).toBe(0)
    off()
  })
  it('each field is put back when something else wrote it', () => {
    startEngine()
    const good = snap()
    const cases = {
      'profile.wake': () => { state.profile.wake = '05:00' },
      'profile.kg': () => { state.profile.kg = 99 },
      'profile.cm': () => { state.profile.cm = 150 },
      'char.trainDays': () => { state.char.trainDays = [2] },
      'char.who': () => { state.char.who = 'Someone else' },
      'char.rules': () => { state.char.rules = [] },
      'char.wont': () => { state.char.wont.push({t: 'No x.', m: 'none', own: 1}) },
      areas: () => { state.areas = ['looks'] },
      season: () => { state.season.name = 'Other' },
      targets: () => { state.targets = {kcal: 9} },
      'gym.goal': () => { state.gym.goal = 'muscle' },
      'gym.equip': () => { state.gym.equip = 'home' },
      'gym.level': () => { state.gym.level = 'regular' },
      'gym.program': () => { delete state.gym.program },
      layout: () => { state.layout = normLayout(DEFAULT_LAYOUT) },
    }
    for (const [field, spoil] of Object.entries(cases)) {
      spoil()
      expect(project(), field).toEqual({written: [field]})
      expect(snap(), field).toBe(good)
    }
  })
  it('follows an accepted change: only what the change moved is written', () => {
    startEngine()
    const start = state.season.start, program0 = state.gym.program
    edit('identity.season', {name: 'Hold the line', prio: ['One', 'Two']})
    expect(state.season).toEqual({name: 'Hold the line', start, prio: ['One', 'Two', '']})
    expect(state.gym.program).toBe(program0)
    edit('train.goal', 'strength')
    expect(state.gym.goal).toBe('strength')
    expect(state.gym.program).toEqual(buildProgram(config().train))
    expect(state.gym.program).not.toEqual(program0)                     // the program is rebuilt for the new goal
    edit('identity.areas', ['mood', 'sleep'])
    expect(state.areas).toEqual(['mood', 'sleep'])
    edit('food.meals', 3)
    expect(state.targets.meals).toBe(3)
    expect(nums().meal).toBe(Math.round(140 / 3))
  })
  it('keeps the season’s start date, and the picks of sessions the new program still has', () => {
    const raw = threeWeeks()
    raw.season = {name: 'Old', start: '2026-10-05', prio: ['a', '', '']}
    raw.gym = {picks: {A: [{id: '0001', sets: 3, reps: 10}], Z: [{id: '0002', sets: 3, reps: 10}]}, restSec: 120}
    startEngine({}, raw)
    expect(state.season.start).toBe('2026-10-05')
    expect(state.gym.picks).toEqual({A: [{id: '0001', sets: 3, reps: 10}]})
    expect(state.gym.restSec).toBe(120)
  })
  it('a train section that leaves every movement out falls back to the default program', () => {
    startEngine()
    const cfg = JSON.parse(JSON.stringify(config()))
    cfg.train.avoid = ['squat', 'hinge', 'push', 'pull', 'press', 'quads', 'hams', 'calves', 'side', 'rear', 'chest', 'biceps', 'triceps', 'core', 'glutes', 'lats', 'traps', 'forearms']
    cfg.train.goal = 'strength'
    cfg.train.cardio = {perWeek: 1, minutes: 20, kind: 'steady'}
    if (buildProgram(cfg.train) === null) {
      expect(project(cfg, person()).written).toContain('gym.program')
      expect(program()).toBe(DEFAULT_PROGRAM)
    }
    expect(() => project(cfg, person())).not.toThrow()
  })
})

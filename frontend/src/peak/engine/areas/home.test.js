import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'home', A = area(ID)
const person = (answers, o = {}) => normProfile({...PERSON, ...o, ...(answers ? {areas: {[ID]: answers}} : null)})
const cfg = p => buildConfig(p, {now: NOW})
// the definition with the area on and some values set through their checks
function on(p, set = {}) {
  const r = checkChanges([{path: `areas.${ID}.on`, to: true}].concat(Object.entries(set).map(([k, to]) => ({path: k.includes('.') ? k : `areas.${ID}.${k}`, to}))), cfg(p), p)
  expect(r.dropped).toEqual([])
  return r.config
}
const PLAIN = person()
const check = (k, v) => PATHS[`areas.${ID}.${k}`].check(v, cfg(PLAIN), PLAIN)
const rows = (c, d, p, day) => A.blocks(c, d, p, {day}).map(b => [b.id, b.kind, b.at, b.minutes])
const at = (c, day, p) => A.steps(c, day, {person: p}).map(s => [s.id, s.at])
// the engine live for the fixture's person with three weeks of logs; → their definition with the area on
const live = (answers, set) => { startEngine(answers ? {areas: {[ID]: answers}} : {}); return on(state.engine.person, set) }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

const MINE = {living: 'shared', share: 'me', tasks: ['Laundry', 'Bins']}
const RICH = person(MINE)

describe('home: the definition', () => {
  it('starts off, with the person’s own tasks dealt over the week, or a plain rhythm', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, tasks: [{t: 'Laundry', day: 6, minutes: 30}, {t: 'Clean', day: 6, minutes: 45}, {t: 'Food shop and cook ahead', day: 0, minutes: 90}], admin: {day: 6, minutes: 30}})
    expect(A.defaults(RICH).tasks).toEqual([{t: 'Laundry', day: 6, minutes: 30}, {t: 'Bins', day: 0, minutes: 30}])
    expect(A.defaults(person({share: 'others'})).tasks).toEqual([])
    expect(A.defaults(person({tasks: ['A', 'B', 'C', 'D']})).tasks.map(x => x.day)).toEqual([6, 0, 3, 6])
  })
  it('checks accept, round and refuse', () => {
    expect(check('tasks', [{t: ' Laundry ', day: 6, minutes: 32}])).toEqual({ok: true, value: [{t: 'Laundry', day: 6, minutes: 30}]})
    expect(check('tasks', [])).toEqual({ok: true, value: []})
    for (const x of [{t: 'Laundry', day: 7, minutes: 30}, {t: 'Laundry', day: 6, minutes: 200}, {t: 'Laundry', day: 6, minutes: 0}, {t: '', day: 6, minutes: 30}, {t: '<b>', day: 6, minutes: 30}, 'Laundry']) {
      expect(check('tasks', [x]).ok, JSON.stringify(x)).toBe(false)
    }
    expect(check('tasks', new Array(9).fill({t: 'Laundry', day: 6, minutes: 30})).why).toBe('8 at most.')
    expect(check('admin', null)).toEqual({ok: true, value: null})
    expect(check('admin', {day: 2, minutes: 44})).toEqual({ok: true, value: {day: 2, minutes: 45}})
    expect(check('admin', {day: 2, minutes: 5})).toEqual({ok: false, why: 'Between 10 and 120 minutes.'})
    expect(check('admin', 30).ok).toBe(false)
    expect(PATHS['areas.home.tasks'].fmt([{t: 'Laundry', day: 6, minutes: 30}])).toBe('Laundry (Sat, 30 min)')
    expect(PATHS['areas.home.admin'].fmt({day: 6, minutes: 30})).toBe('Saturday, 30 min')
  })
})

describe('home: time and steps', () => {
  it('each task and the admin slot are time to find on their day', () => {
    const c = on(RICH)
    expect(rows(c, 6, RICH, MON)).toEqual([['home1', 'routine', null, 30], ['admin', 'step', null, 30]])
    expect(rows(c, 0, RICH, MON)).toEqual([['home2', 'routine', null, 30]])
    expect(rows(c, 1, RICH, MON)).toEqual([])
    expect(weekBudget(c, RICH, {from: MON}).byArea.home).toBe(1.5)
    expect(weekBudget(on(PLAIN), PLAIN, {from: MON}).byArea.home).toBe(3.25)
  })
  it('the day’s tasks as one step, and the admin slot after it', () => {
    expect(A.steps(on(RICH), '2026-12-05')).toEqual([
      {id: 'home-task', at: '10:00', label: 'Laundry', do: '30 minutes. Set a timer and stop when it ends.', why: 'It has a day so that it is not a decision. Added by the engine, not from your guide; only the time is counted.'},
      {id: 'home-admin', at: '10:15', label: 'Admin slot', do: '30 minutes for paperwork, bills and errands. Start with the oldest thing.', why: 'One fixed slot keeps admin from interrupting the rest of the week. Added by the engine, not from your guide.'},
    ])
    expect(A.steps(on(PLAIN), '2026-12-05')[0]).toMatchObject({label: 'Home: 2 tasks', do: 'Laundry (30 min), Clean (45 min). 1 h 15 in all.'})
    expect(at(on(RICH), '2026-12-01', RICH)).toEqual([])
    expect(at(on(RICH, {tasks: [{t: 'Bins', day: 2, minutes: 10}], admin: null}), '2026-12-01', RICH)).toEqual([['home-task', '20:15']])     // a work day: in the evening
    expect(A.done).toEqual({'home-task': {field: 'chores', value: 1, skip: 0, area: 'home'}})
  })
})

describe('home: simulate is the time budget only', () => {
  it('hours a week, by day; a note when it holds nothing', () => {
    expect(A.simulate(on(RICH), {})).toEqual({outcomes: [{id: 'home.week', label: 'Home a week', value: 1.5, unit: 'hours', perDay: [30, 0, 0, 0, 0, 0, 60]}], flags: []})
    expect(A.simulate(on(PLAIN, {tasks: [], admin: null}), {}).flags).toEqual([{level: 'note', path: 'areas.home.tasks', text: 'Home is on with no tasks and no admin slot, so it holds no time in your week.'}])
  })
})

describe('home: review', () => {
  it('a task day with nothing ticked three times running moves to the day the person ticks most; an unused admin slot is halved', () => {
    const c = live(MINE)
    expect(A.review(c, state)).toEqual([])                              // no step ticked at all: not ticking is not skipping
    state.done = {'2026-11-25': {wake: 'd', bed: 'd'}, '2026-11-18': {wake: 'd'}, '2026-11-28': {wake: 'd'}, '2026-11-21': {wake: 'd'}, '2026-11-14': {wake: 'd'}}
    expect(A.review(c, state)).toEqual([
      {title: 'Laundry on Wednesday, not Saturday', why: 'Nothing was ticked for Home on the last 3 Saturdays, and you ticked other steps on 3 of them. Wednesday is the day you tick the most steps.', ops: [{path: 'areas.home.tasks', to: [{t: 'Laundry', day: 3, minutes: 30}, {t: 'Bins', day: 0, minutes: 30}]}]},
      {title: 'An admin slot of 15 minutes, not 30', why: 'The admin slot was not ticked on any of the last 4 Saturdays, and you ticked other steps on 3 of them. 15 minutes is easier to start.', ops: [{path: 'areas.home.admin', to: {day: 6, minutes: 15}}]},
    ])
    for (const p of A.review(c, state)) expect(checkChanges(p.ops, c, state.engine.person).ok).toBe(true)
    Object.assign(state.done['2026-11-28'], {'home-task': 'd', 'home-admin': 'd'})
    expect(A.review(c, state)).toEqual([])
  })
})

describe('home: plays', () => {
  it('a fixed day for each chore, cooking ahead, an admin slot: time only, no effect claimed', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence])).toEqual([['home-rhythm', 165, 7, 'holds', 'l'], ['home-cook', 90, 7, 'holds', 'l'], ['home-admin', 30, 14, 'holds', 'l']])
    const [rhythm, cook, admin] = A.plays
    expect(cook.start(cfg(PLAIN))).toEqual([{path: 'areas.home.on', to: true}])                  // the plain rhythm already shops and cooks
    expect(cook.start(on(RICH))).toEqual([{path: 'areas.home.tasks', to: [{t: 'Laundry', day: 6, minutes: 30}, {t: 'Bins', day: 0, minutes: 30}, {t: 'Food shop and cook ahead', day: 0, minutes: 90}]}])
    expect(cook.on(on(RICH))).toBe(false)
    expect(admin.start(on(RICH, {admin: null}))).toEqual([{path: 'areas.home.admin', to: {day: 6, minutes: 30}}])
    expect(rhythm.accrues(on(RICH))).toEqual({unit: 'minutes', per: 'week', amount: 90})
    expect(cook.benefit).toMatch(/the engine’s reasoning, not a finding from your guide\.$/)
  })
})

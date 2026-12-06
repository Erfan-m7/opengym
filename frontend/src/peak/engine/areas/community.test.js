import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'community', A = area(ID)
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

const MINE = {group: 'Run club', kind: 'club', often: 'fortnight'}
const RICH = person(MINE)

describe('community: the definition', () => {
  it('starts off, holding the group and how often the person said', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, name: '', every: 'week', day: 6, at: '', minutes: 90})
    expect(A.defaults(RICH)).toEqual({on: false, name: 'Run club', every: 'fortnight', day: 6, at: '', minutes: 90})
  })
  it('checks accept, round and refuse', () => {
    expect(check('name', ' Run  club ')).toEqual({ok: true, value: 'Run club'})
    expect(check('name', '')).toEqual({ok: true, value: ''})
    expect(check('name', 'x'.repeat(61)).ok).toBe(false)
    expect(check('every', 'month')).toEqual({ok: true, value: 'month'})
    expect(check('every', 'daily')).toEqual({ok: false, why: 'Not a known frequency.'})
    expect(check('day', 7).ok).toBe(false)
    expect(check('at', '18:30')).toEqual({ok: true, value: '18:30'})
    expect(check('at', null)).toEqual({ok: true, value: ''})
    expect(check('at', '18:3').ok).toBe(false)
    expect(check('minutes', 100)).toEqual({ok: true, value: 105})
    expect(check('minutes', 250)).toEqual({ok: false, why: 'Between 30 and 240 minutes.'})
    expect(PATHS['areas.community.every'].fmt('fortnight')).toBe('Twice a month')
    expect(PATHS['areas.community.every'].options()).toEqual([{id: 'week', t: 'Every week'}, {id: 'fortnight', t: 'Twice a month'}, {id: 'month', t: 'Once a month'}])
    expect(PATHS['areas.community.at'].fmt('')).toBe('Any time')
  })
})

describe('community: time and steps', () => {
  it('weekly on its day; twice a month on the first and third; monthly on the first', () => {
    const sats = ['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26']
    const falls = c => sats.map(d => rows(c, 6, RICH, d).length)
    expect(falls(on(RICH))).toEqual([1, 0, 1, 0])
    expect(falls(on(RICH, {every: 'week'}))).toEqual([1, 1, 1, 1])
    expect(falls(on(RICH, {every: 'month'}))).toEqual([1, 0, 0, 0])
    expect(rows(on(RICH), 6, RICH, '2026-12-05')).toEqual([['community', 'step', null, 90]])
    expect(rows(on(RICH, {at: '09:00'}), 6, RICH, '2026-12-05')).toEqual([['community', 'step', '09:00', 90]])
    expect(rows(on(RICH), 5, RICH, '2026-12-04')).toEqual([])
    expect(rows(on(PLAIN), 6, PLAIN, '2026-12-05')).toEqual([])          // nothing named: no time
  })
  it('the commitment on its day', () => {
    expect(A.steps(on(RICH), '2026-12-05')).toEqual([{
      id: 'community-go', at: '14:00', label: 'Run club', do: '1 h 30 with Run club. Turning up is the whole step.',
      why: 'You chose this commitment. The engine keeps its time in the week and counts the times you went; it claims nothing more.',
    }])
    expect(at(on(RICH, {at: '09:00'}), '2026-12-19', RICH)).toEqual([['community-go', '09:00']])
    expect(at(on(RICH), '2026-12-12', RICH)).toEqual([])
    expect(at(on(PLAIN), '2026-12-05', PLAIN)).toEqual([])
    expect(A.done).toEqual({'community-go': {field: 'attended', value: 1, skip: 0, area: 'community'}})
  })
})

describe('community: simulate is time and attendance', () => {
  it('times and hours a year', () => {
    expect(A.simulate(on(RICH), {}).outcomes.map(o => [o.id, o.value])).toEqual([['community.year', 24], ['community.hours', 36], ['community.week', 0.7]])
    expect(A.simulate(on(RICH, {every: 'week', minutes: 120}), {}).outcomes.map(o => o.value)).toEqual([52, 104, 2])
    expect(A.simulate(on(PLAIN), {})).toEqual({flags: [{level: 'note', path: 'areas.community.name', text: 'Community is on with no commitment named, so it holds no time. Name one group, or turn the area off: it is optional.'}]})
  })
})

describe('community: review', () => {
  it('missed twice in three: less often, and never pushed the other way', () => {
    const c = live(MINE, {every: 'week'})
    expect(A.review(c, state)).toEqual([])                              // nothing logged is not a miss
    state.log['2026-11-28'].attended = 0
    state.log['2026-11-21'].attended = 1
    state.done = {'2026-11-14': {'community-go': 's'}}
    expect(A.review(c, state)).toEqual([{
      title: 'Run club twice a month',
      why: 'You logged Run club as missed on 2 of the last 3 times it came round. A commitment you keep twice a month counts for more than one you miss more often. Raise it again when it holds.',
      ops: [{path: 'areas.community.every', to: 'fortnight'}],
    }])
    expect(A.review(on(state.engine.person, {every: 'month'}), state)).toEqual([])
  })
})

describe('community: plays', () => {
  it('one recurring commitment, small on purpose', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence])).toEqual([['community-one', 90, 28, 'holds', 'l']])
    const p = A.plays[0]
    expect(p.start(cfg(PLAIN), PLAIN)).toEqual([{path: 'areas.community.on', to: true}])
    expect(p.start(on(RICH, {name: ''}), RICH)).toEqual([{path: 'areas.community.name', to: 'Run club'}])
    expect(p.on(on(PLAIN))).toBe(false)
    expect(p.on(on(RICH))).toBe(true)
    expect(p.accrues(on(RICH))).toEqual({unit: 'minutes', per: 'week', amount: 42})      // 24 times 90 minutes over 52 weeks
    expect(p.accrues(on(PLAIN))).toBeNull()
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'leisure', A = area(ID)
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

const MINE = {fun: ['Guitar', 'Five-a-side'], rest: ['A long walk', 'Reading in the park', 'Cooking']}
const RICH = person(MINE)

describe('leisure: the definition', () => {
  it('starts off: one hobby block, one rest window, and ten hours of free time to protect', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, hobby: '', hobbyDay: 6, hobbyAt: '', hobbyMinutes: 90, restDay: 0, restMinutes: 180, minFree: 10})
    expect(A.defaults(RICH).hobby).toBe('Guitar')
  })
  it('checks accept, round and refuse', () => {
    expect(check('hobby', ' Guitar ')).toEqual({ok: true, value: 'Guitar'})
    expect(check('hobby', '<b>Guitar</b>').ok).toBe(false)
    expect(check('hobbyMinutes', 100)).toEqual({ok: true, value: 105})
    expect(check('hobbyMinutes', 20)).toEqual({ok: false, why: 'Between 30 and 240 minutes.'})
    expect(check('hobbyAt', '15:00')).toEqual({ok: true, value: '15:00'})
    expect(check('hobbyAt', '')).toEqual({ok: true, value: ''})
    expect(check('hobbyAt', 'afternoon').ok).toBe(false)
    expect(check('restMinutes', 200)).toEqual({ok: true, value: 210})
    expect(check('restMinutes', 30).ok).toBe(false)
    expect(check('restDay', -1).ok).toBe(false)
    expect(check('minFree', 12.4)).toEqual({ok: true, value: 12})
    expect(check('minFree', 61)).toEqual({ok: false, why: 'Between 0 and 60 hours a week.'})
    expect(PATHS['areas.leisure.restMinutes'].fmt(180)).toBe('3 h')
    expect(PATHS['areas.leisure.hobbyMinutes'].fmt(90)).toBe('1 h 30')
    expect(cfg(PLAIN).why['areas.leisure.minFree']).toBe('Ten hours a week is a starting value for you to move. No source sets one.')
  })
})

describe('leisure: time and steps', () => {
  it('the hobby block and the rest window are held on their days', () => {
    const c = on(RICH)
    expect(rows(c, 6, RICH, MON)).toEqual([['hobby', 'step', null, 90]])
    expect(rows(c, 0, RICH, MON)).toEqual([['rest', 'step', null, 180]])
    expect(rows(c, 2, RICH, MON)).toEqual([])
    expect(rows(on(RICH, {hobbyAt: '15:00', restDay: 6}), 6, RICH, MON)).toEqual([['hobby', 'step', '15:00', 90], ['rest', 'step', null, 180]])
    expect(weekBudget(c, RICH, {from: MON}).byArea.leisure).toBe(4.5)
  })
  it('the protected hobby block and the rest window', () => {
    const c = on(RICH)
    expect(A.steps(c, '2026-12-05')).toEqual([{
      id: 'leisure-hobby', at: '15:30', label: 'Guitar', do: '1 h 30 of Guitar. It is in the plan, so it is not taken from anything.',
      why: 'Protected so that work and study do not quietly fill it. Nothing more is claimed.',
    }])
    expect(A.steps(c, '2026-12-06', {person: RICH})).toEqual([{
      id: 'leisure-rest', at: '16:00', label: 'Rest window', do: '3 h with nothing planned: A long walk, Reading in the park, or nothing at all. No catching up.',
      why: 'One window a week that nothing else may book. Afterwards, answer whether it was restoring: your answers are the evidence here.',
    }])
    expect(A.steps(c, '2026-12-06')[0].do).toBe('3 h with nothing planned. No catching up.')
    expect(A.steps(on(PLAIN), '2026-12-05')[0]).toMatchObject({label: 'Hobby time', do: '1 h 30 of something you do for its own sake. It is in the plan, so it is not taken from anything.'})
    expect(at(on(RICH, {hobbyAt: '10:00'}), '2026-12-05', RICH)).toEqual([['leisure-hobby', '10:00']])
    expect(at(c, '2026-12-02', RICH)).toEqual([])
    expect(A.done).toEqual({'leisure-hobby': {field: 'fun', value: 1, skip: 0, area: 'leisure'}})
  })
})

describe('leisure: simulate is the free time left', () => {
  it('what nothing claims, what is held for the hobby and rest, and the minimum', () => {
    expect(A.simulate(on(RICH), {person: RICH, today: MON})).toEqual({
      outcomes: [
        {id: 'leisure.free', label: 'Free time a week that nothing claims', value: 48.83, unit: 'hours'},     // the 53.33 of an office week, less these 4.5
        {id: 'leisure.own', label: 'Hobby and rest window', value: 4.5, unit: 'hours'},
        {id: 'leisure.yours', label: 'Time that is yours, in all', value: 53.33, unit: 'hours'},
        {id: 'leisure.min', label: 'The minimum you set', value: 10, unit: 'hours'},
      ],
      flags: [],
    })
  })
  it('warns when the definition leaves less than the protected minimum, or none at all', () => {
    expect(A.simulate(on(RICH, {minFree: 60}), {person: RICH, today: MON}).flags).toEqual([{
      level: 'warn', path: 'areas.leisure.minFree',
      text: 'This definition leaves 53 h 20 a week that is yours, under the 60 h you set as the minimum. Something has to come out, and the engine does not choose what.',
    }])
    // a week with nothing left, as the budget would report it
    expect(A.simulate(on(RICH), {person: RICH, budget: {free: 0, byArea: {}, asked: {leisure: 4.5}}}).flags).toEqual([
      {level: 'warn', path: 'areas.leisure.restMinutes', text: 'Your hobby and rest window ask for 4 h 30 a week and the week has room for none of it.'},
      {level: 'warn', path: 'areas.leisure.minFree', text: 'This definition leaves no free time at all in the week; you set a minimum of 10 h. Something has to come out, and the engine does not choose what.'},
    ])
    expect(A.simulate(on(RICH), {person: RICH, budget: {free: 2, byArea: {leisure: 3}, asked: {leisure: 4.5}}}).flags.map(f => f.text)).toEqual([
      'Your hobby and rest window ask for 4 h 30 a week and the week has room for 3 h.',
      'This definition leaves 5 h a week that is yours, under the 10 h you set as the minimum. Something has to come out, and the engine does not choose what.',
    ])
    expect(A.simulate(on(RICH, {minFree: 0}), {person: RICH, budget: {free: 0, byArea: {leisure: 4.5}, asked: {leisure: 4.5}}}).flags).toEqual([])
  })
})

describe('leisure: review', () => {
  it('a hobby block that is not happening is halved; rest that does not restore gets a longer window to try', () => {
    const c = live(MINE)
    expect(A.review(c, state)).toEqual([{
      title: 'Guitar for 45 minutes, not 1 h 30',
      why: 'Guitar was not logged on any of the last 3 Saturdays, and you used the app on 3 of them. A shorter block is easier to protect; lengthen it again once it happens.',
      ops: [{path: 'areas.leisure.hobbyMinutes', to: 45}],
    }])
    state.log['2026-11-21'].fun = 1
    expect(A.review(c, state)).toEqual([])
    for (const [k, v] of [['2026-11-29', 0], ['2026-11-22', 2], ['2026-11-15', 0]]) state.log[k].restored = v
    expect(A.review(c, state)).toEqual([{
      title: 'A rest window of 4 h, not 3 h',
      why: 'You answered “No” to “was it restoring” on 2 of your last 3 answers. One thing to try is a longer window with nothing planned; your next answers will show whether it helps. Nothing is claimed beyond that.',
      ops: [{path: 'areas.leisure.restMinutes', to: 240}],
    }])
    expect(checkChanges(A.review(c, state)[0].ops, c, state.engine.person).ok).toBe(true)
    expect(A.review(on(state.engine.person, {restMinutes: 480}), state)).toEqual([])
  })
})

describe('leisure: plays', () => {
  it('protect one hobby block and one rest window; only that the time is held is claimed', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence])).toEqual([['leisure-hobby', 90, 7, 'holds', 'l'], ['leisure-rest', 180, 7, 'holds', 'l']])
    expect(A.plays[0].start(cfg(RICH), RICH)).toEqual([{path: 'areas.leisure.on', to: true}])
    expect(A.plays[0].start(on(RICH, {hobby: ''}), RICH)).toEqual([{path: 'areas.leisure.hobby', to: 'Guitar'}])
    expect(A.plays[1].start(on(RICH))).toEqual([])
    for (const p of A.plays) expect(p.benefit).not.toMatch(/reduces? stress|happier|wellbeing|recover/i)
  })
})

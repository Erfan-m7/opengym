import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'health', A = area(ID)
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

const MINE = {doctor: '2024-03', dentist: '2026-06-10', routines: ['Physio stretches 07:45', 'Inhaler 2 puffs evening'], injury: 'left knee'}
const RICH = person(MINE)

describe('health: the definition', () => {
  it('starts off, with a yearly reminder for each visit and the routines the person listed, without doses', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, doctorEvery: 12, dentistEvery: 12, eyesEvery: 12, routines: []})
    expect(A.defaults(RICH).routines).toEqual([{t: 'Physio stretches', at: '07:45'}, {t: 'Inhaler', at: 'evening'}])
    expect(A.defaults(person({routines: ['Vitamin D 1000 IU at lunch', 'Eye drops, bedtime', '5 mg']})).routines).toEqual([{t: 'Vitamin D', at: 'midday'}, {t: 'Eye drops', at: 'evening'}])
  })
  it('checks accept, round and refuse; a dose is never stored', () => {
    expect(check('dentistEvery', 6.4)).toEqual({ok: true, value: 6})
    expect(check('dentistEvery', 0)).toEqual({ok: true, value: 0})
    expect(check('dentistEvery', 61)).toEqual({ok: false, why: 'Between 0 and 60 months.'})
    expect(check('doctorEvery', '12').ok).toBe(false)
    expect(check('routines', [{t: ' Physio  stretches ', at: '7:30'}, {t: 'Inhaler'}])).toEqual({ok: true, value: [{t: 'Physio stretches', at: '07:30'}, {t: 'Inhaler', at: 'morning'}]})
    for (const t of ['Vitamin D 1000 IU', 'Tablets, 2 tablets', 'Ibuprofen 400mg', 'Spray 2 puffs', 'Syrup 5 ml']) {
      expect(check('routines', [{t, at: 'morning'}]), t).toEqual({ok: false, why: 'Names only: leave the dose out. The engine reminds you; it never holds or gives a dose.'})
    }
    expect(check('routines', [{t: 'Stretch 10 minutes', at: 'evening'}]).ok).toBe(true)          // a length of time is not a dose
    expect(check('routines', [{t: 'Stretch', at: 'night'}]).ok).toBe(false)
    expect(check('routines', [{t: '<b>Stretch</b>', at: 'morning'}]).ok).toBe(false)
    expect(check('routines', new Array(6).fill({t: 'Stretch', at: 'morning'})).why).toBe('5 at most.')
    expect(check('routines', ['Stretch']).ok).toBe(false)
    expect(PATHS['areas.health.routines'].fmt([{t: 'Physio stretches', at: '07:45'}, {t: 'Inhaler', at: 'evening'}])).toBe('Physio stretches (07:45), Inhaler (evening)')
    expect(PATHS['areas.health.eyesEvery'].fmt(0)).toBe('Off')
    expect(PATHS['areas.health.eyesEvery'].fmt(24)).toBe('Every 24 months')
  })
})

describe('health: time and steps', () => {
  it('five minutes for each routine: at its clock time, or to find that day', () => {
    const c = on(RICH)
    for (let d = 0; d < 7; d++) expect(rows(c, d, RICH, MON)).toEqual([['routine1', 'routine', '07:45', 5], ['routine2', 'routine', null, 5]])
    expect(weekBudget(c, RICH, {from: MON}).minutes.byArea.health).toBe(70)
    expect(rows(on(PLAIN), 1, PLAIN, MON)).toEqual([])
  })
  it('each routine at its time; on a Monday, the most overdue visit to book', () => {
    const c = on(RICH)
    expect(A.steps(c, MON, {person: RICH})).toEqual([
      {id: 'health-r1', at: '07:45', label: 'Physio stretches', do: 'As it was set for you. Tick it when it is done.', why: 'A fixed time makes a routine harder to forget. The engine only reminds: what it is, and whether it is right for you, stays with whoever set it.'},
      {id: 'health-r2', at: '21:00', label: 'Inhaler', do: 'As it was set for you. Tick it when it is done.', why: 'A fixed time makes a routine harder to forget. The engine only reminds: what it is, and whether it is right for you, stays with whoever set it.'},
      {id: 'health-book-doctor', at: '13:30', label: 'Book a check-up',
       do: 'Your last check-up with a doctor was in March 2024, 32 months ago. Book the next one, then put the new date on the Health page.',
       why: 'You set a reminder every 12 months. The engine keeps the date; how often you need to be seen is for your doctor to say.'},
    ])
    expect(at(c, '2026-12-01', RICH)).toEqual([['health-r1', '07:45'], ['health-r2', '21:00']])          // not a Monday
    expect(at(on(RICH, {doctorEvery: 0}), MON, RICH).map(s => s[0])).toEqual(['health-r1', 'health-r2'])   // reminder off
    // both overdue: the one further past its interval comes first, one a week
    const both = person({...MINE, dentist: '2025-01-15'})
    expect(at(on(both, {doctorEvery: 36}), MON, both)[2]).toEqual(['health-book-dentist', '13:30'])
    for (const s of A.steps(c, MON, {person: RICH})) expect(s.do + s.why).not.toMatch(/\bmg\b|dose of|you should take|symptom|diagnos/i)
  })
})

describe('health: simulate projects nothing; what is overdue is a note', () => {
  it('an overdue visit, a visit with no date, and an injury the engine does not assess', () => {
    expect(A.simulate(on(RICH), {person: RICH, today: MON})).toEqual({flags: [
      {level: 'note', path: 'areas.health.doctorEvery', text: 'Your last check-up with a doctor was in March 2024, 32 months ago, and your reminder is every 12. Book the next one.'},
      {level: 'note', path: 'areas.health.eyesEvery', text: 'There is no date for your last eye test. Add it on the Health page, or set the reminder to 0 to turn it off.'},
      {level: 'note', path: 'train.avoid', text: 'You noted an injury: “left knee”. The engine does not assess it. Pain that goes on is one for a doctor or physio, and Training can leave movements out.'},
    ]})
    const fine = person({doctor: '2026-05-01', dentist: '2026-06-10', eyes: '2025-12-01'})
    expect(A.simulate(on(fine), {person: fine, today: MON})).toEqual({flags: []})
    expect(A.simulate(on(fine), {person: fine, today: '2026-12-01'}).flags.map(f => f.path)).toEqual(['areas.health.eyesEvery'])     // twelve months to the day
    expect(A.simulate(on(PLAIN, {doctorEvery: 0, dentistEvery: 0, eyesEvery: 0}), {person: PLAIN, today: MON})).toEqual({flags: []})
  })
})

describe('health: review', () => {
  const ticks = (id, n) => { state.done = state.done || {}; for (let i = 1; i <= n; i++) { const k = `2026-11-${30 - i}`; state.done[k] = Object.assign(state.done[k] || {}, {[id]: 'd'}) } }
  it('a routine that is not getting ticked is tied to getting up, in one proposal', () => {
    const c = live(MINE)
    expect(A.review(c, state)).toEqual([])                              // no step ticked at all: not ticking is not skipping
    ticks('wake', 7)
    expect(A.review(c, state)).toEqual([{
      title: 'Your routines in the morning',
      why: '“Physio stretches” and “Inhaler” were ticked on 0 and 0 of the 7 days you ticked steps last week. Tied to getting up, a routine has a fixed cue. If the time of day matters for it, keep the time you were given and decline this.',
      ops: [{path: 'areas.health.routines', to: [{t: 'Physio stretches', at: 'morning'}, {t: 'Inhaler', at: 'morning'}]}],
    }])
    ticks('health-r1', 5)
    const one = A.review(c, state)
    expect(one[0].title).toBe('Inhaler in the morning')
    expect(one[0].ops).toEqual([{path: 'areas.health.routines', to: [{t: 'Physio stretches', at: '07:45'}, {t: 'Inhaler', at: 'morning'}]}])
    const moved = checkChanges(one[0].ops, c, state.engine.person)
    expect(moved.ok).toBe(true)
    expect(A.review(moved.config, state)).toEqual([])                   // already in the morning: nothing more to propose
  })
  it('with the ticks holding, the check-in answer is what is read', () => {
    const c = live(MINE)
    ticks('health-r1', 3)
    ticks('health-r2', 3)
    expect(A.review(c, state)).toEqual([])
    for (const [k, v] of [['2026-11-29', 0], ['2026-11-28', 0], ['2026-11-27', 0], ['2026-11-26', 2], ['2026-11-25', 0]]) state.log[k].care = v
    expect(A.review(c, state)[0]).toMatchObject({title: 'Your routines in the morning', why: expect.stringMatching(/^You answered “missed” for your health routines on 4 of 5 days last week\./)})
  })
})

describe('health: plays', () => {
  it('knowing the dates and a fixed time for a routine: bookkeeping, with no claim about health', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence])).toEqual([['health-dates', 0, 1, 'holds', 'l'], ['health-routine', 35, 7, 'holds', 'l']])
    const [dates, routine] = A.plays
    expect(dates.on(on(RICH), {engine: {person: RICH}})).toBe(false)                    // no date for the eyes
    expect(dates.on(on(RICH), {engine: {person: person({...MINE, eyes: '2025-12'})}})).toBe(true)
    expect(routine.start(cfg(RICH), RICH)).toEqual([{path: 'areas.health.on', to: true}])
    expect(routine.start(on(RICH, {routines: []}), RICH)).toEqual([{path: 'areas.health.routines', to: [{t: 'Physio stretches', at: '07:45'}, {t: 'Inhaler', at: 'evening'}]}])
    expect(routine.on(on(PLAIN))).toBe(false)
    expect(routine.on(on(RICH))).toBe(true)
    for (const p of A.plays) expect(p.benefit).not.toMatch(/prevent|cure|healthier|lowers? (your )?risk/i)
  })
})

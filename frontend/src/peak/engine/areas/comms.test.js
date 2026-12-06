import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'comms', A = area(ID)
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

const MINE = {coming: 'Team talk', comingOn: '2026-12-03', feedback: 'ai'}
const RICH = person(MINE)

describe('comms: the definition', () => {
  it('starts off: ten minutes of writing in the evening, speaking on Wednesday, feedback on Friday, and what is coming up', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, writeMinutes: 10, writeAt: 'evening', speakDay: 3, speakMinutes: 10, feedbackDay: 5, rehearse: null})
    expect(A.defaults(RICH).rehearse).toEqual({t: 'Team talk', on: '2026-12-03'})
    expect(A.defaults(person({coming: 'Team talk'})).rehearse).toBeNull()               // no date: nothing to plan back from
  })
  it('checks accept, round and refuse', () => {
    expect(check('writeMinutes', 12)).toEqual({ok: true, value: 10})
    expect(check('writeMinutes', 35)).toEqual({ok: false, why: 'Between 5 and 30 minutes.'})
    expect(check('writeAt', '7:15')).toEqual({ok: true, value: '07:15'})
    expect(check('writeAt', 'morning')).toEqual({ok: true, value: 'morning'})
    expect(check('writeAt', 'night').ok).toBe(false)
    expect(check('speakDay', null)).toEqual({ok: true, value: null})
    expect(check('feedbackDay', 9).ok).toBe(false)
    expect(check('rehearse', null)).toEqual({ok: true, value: null})
    expect(check('rehearse', {t: ' Job  interview ', on: '2027-01-15'})).toEqual({ok: true, value: {t: 'Job interview', on: '2027-01-15'}})
    expect(check('rehearse', {t: 'Talk', on: '2026-13-01'})).toEqual({ok: false, why: 'It needs its date, as YYYY-MM-DD.'})
    expect(check('rehearse', {t: '<b>Talk</b>', on: '2027-01-15'}).ok).toBe(false)
    expect(check('rehearse', 'Talk').ok).toBe(false)
    expect(PATHS['areas.comms.rehearse'].fmt({t: 'Team talk', on: '2026-12-03'})).toBe('Team talk, 3 December 2026')
    expect(PATHS['areas.comms.writeAt'].fmt('evening')).toBe('evening')
  })
})

describe('comms: time and steps', () => {
  it('the paragraph every day; a rehearsal on the three days before what is coming up, in place of the weekly repetition', () => {
    const c = on(RICH)
    expect(rows(c, 1, RICH, '2026-11-30')).toEqual([['write', 'step', null, 10], ['rehearse', 'step', null, 15]])
    expect(rows(c, 3, RICH, '2026-12-02')).toEqual([['write', 'step', null, 10], ['rehearse', 'step', null, 15]])       // Wednesday: the rehearsal is the repetition
    expect(rows(c, 4, RICH, '2026-12-03')).toEqual([['write', 'step', null, 10]])                                        // the day itself
    expect(rows(c, 5, RICH, '2026-12-04')).toEqual([['write', 'step', null, 10], ['feedback', 'step', null, 10]])
    expect(rows(c, 3, RICH, '2026-12-09')).toEqual([['write', 'step', null, 10], ['speak', 'step', null, 10]])
    expect(rows(on(RICH, {writeAt: '07:00', writeMinutes: 20}), 0, RICH, '2026-12-06')).toEqual([['write', 'step', '07:00', 20]])   // a clock time holds its place
    expect(weekBudget(c, RICH, {from: MON}).minutes.byArea.comms).toBe(7 * 10 + 3 * 15 + 10)
  })
  it('write; rehearse aloud before anything that matters; say it aloud; ask for feedback', () => {
    const c = on(RICH)
    expect(at(c, '2026-11-30', RICH)).toEqual([['comms-write', '21:00'], ['comms-rehearse', '21:15']])
    expect(A.steps(c, '2026-11-30')[1].do).toBe('Team talk is in 3 days. Say it through once, out loud, start to finish, and time it.')
    expect(A.steps(c, '2026-12-02')[1].do).toMatch(/^Team talk is in 1 day\./)
    expect(at(c, '2026-12-04', RICH)).toEqual([['comms-write', '21:00'], ['comms-feedback', '13:45']])
    expect(A.steps(c, '2026-12-04', {person: RICH})[1].do).toBe('Send one piece from this week to an AI with one question: what was unclear? Then change one thing.')
    expect(A.steps(c, '2026-12-04')[1].do).toMatch(/to a person or an AI with one question/)
    expect(at(c, '2026-12-09', RICH)).toEqual([['comms-write', '21:00'], ['comms-speak', '21:15']])
    expect(A.steps(c, '2026-12-09')[0]).toEqual({
      id: 'comms-write', at: '21:00', label: 'Write one paragraph',
      do: '10 minutes: one clear paragraph on something from today. One point, said plainly, then cut what it does not need.',
      why: 'Employer surveys put communication at the top of what they want and find lacking in new graduates. That shows it is valued; these are surveys, not measured returns.',
    })
    expect(at(on(PLAIN, {speakDay: null, feedbackDay: null, writeAt: 'morning'}), '2026-12-09', PLAIN)).toEqual([['comms-write', '08:15']])
    expect(Object.keys(A.done)).toEqual(['comms-write', 'comms-speak', 'comms-rehearse', 'comms-feedback'])
    expect(A.done['comms-rehearse']).toEqual({field: 'spoke', value: 1, skip: 0, area: 'comms'})
  })
})

describe('comms: simulate counts repetitions and time', () => {
  it('what four weeks and a year add up to', () => {
    const out = A.simulate(on(RICH), {person: RICH, today: MON, weeks: 4})
    expect(out.outcomes.map(o => [o.id, o.value])).toEqual([['comms.week', 1.5], ['comms.written', 28], ['comms.spoken', 4], ['comms.feedback', 4], ['comms.wait', 416]])
    expect(out.outcomes[4].text).toBe('Start now and a year from today you have written 364 paragraphs and recorded 52 explanations; start in a year and you have none. That counts repetitions, not what they are worth.')
    expect(out.series).toEqual({written: [7, 14, 21, 28]})
    expect(out.flags).toEqual([])
    expect(A.simulate(on(PLAIN, {speakDay: null, feedbackDay: null, writeMinutes: 5}), {person: PLAIN}).outcomes.map(o => o.value)).toEqual([0.6, 364, 0, 0, 364])
  })
  it('notes what has passed, and what was said to be coming with no rehearsal planned', () => {
    const c = on(RICH)
    expect(A.simulate(c, {person: RICH, today: '2026-12-10'}).flags).toEqual([{level: 'note', path: 'areas.comms.rehearse', text: '“Team talk” was on 3 December 2026. Clear it, or put in what comes next.', fix: [{path: 'areas.comms.rehearse', to: null}]}])
    expect(A.simulate(on(RICH, {rehearse: null}), {person: RICH, today: MON}).flags).toEqual([{level: 'note', path: 'areas.comms.rehearse', text: 'You said “Team talk” is coming up on 3 December 2026, and no rehearsal is planned for it.', fix: [{path: 'areas.comms.rehearse', to: {t: 'Team talk', on: '2026-12-03'}}]}])
  })
})

describe('comms: review', () => {
  it('clears what has passed; shortens a paragraph that is not getting written', () => {
    const c = live(MINE, {rehearse: {t: 'Team talk', on: '2026-11-20'}})
    for (const [k, v] of [['2026-11-29', 0], ['2026-11-28', 0], ['2026-11-27', 1], ['2026-11-26', 0]]) state.log[k].wrote = v
    expect(A.review(c, state)).toEqual([
      {title: 'Clear “Team talk”', why: 'Its date, 20 November 2026, has passed, so no more rehearsals are planned for it.', ops: [{path: 'areas.comms.rehearse', to: null}]},
      {title: 'Write for 5 minutes, not 10', why: 'You logged the paragraph as written on 1 of the 4 days you answered last week. 5 minutes is easier to start. Lengthen it again once it is a habit.', ops: [{path: 'areas.comms.writeMinutes', to: 5}]},
    ])
    for (const p of A.review(c, state)) expect(checkChanges(p.ops, c, state.engine.person).ok).toBe(true)
    expect(A.review(on(state.engine.person, {writeMinutes: 5}), state)).toEqual([])    // already the shortest
  })
  it('writing most days with no spoken repetition: add one', () => {
    const c = live(null, {speakDay: null})
    for (let i = 1; i <= 5; i++) state.log[`2026-11-${30 - i}`].wrote = 1
    expect(A.review(c, state)).toEqual([{title: 'Add a spoken repetition on Wednesday', why: 'You wrote on 5 of the last 7 days. Speaking is the other half: 10 minutes once a week, recording one explanation and playing it back.', ops: [{path: 'areas.comms.speakDay', to: 3}]}])
    expect(A.review(live(), state)).toEqual([])
  })
})

describe('comms: plays', () => {
  it('graded as surveys and mixed evidence deserve, with the caveat in the text', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence])).toEqual([
      ['comms-paragraph', 70, 14, 'compounds', 'l'], ['comms-replay', 10, 7, 'holds', 'l'], ['comms-feedback', 10, 7, 'holds', 'l'], ['comms-shot-draft', 0, 7, 'holds', 'l'],
    ])
    expect(A.plays[0].benefit).toMatch(/these are surveys, not measured returns\.$/)
    expect(A.plays[3].benefit).toBe('A short, clear ask is cheap to send, and cheap attempts are the ones that get made. Most get a no or no answer, which is why Career counts the attempts and not the replies.')
    expect(A.plays[3].start(cfg(PLAIN))).toEqual([])
    const off = on(PLAIN, {speakDay: null})
    expect(A.plays[1].start(off)).toEqual([{path: 'areas.comms.speakDay', to: 3}])
    expect(A.plays[1].on(off)).toBe(false)
    expect(A.plays[0].accrues(on(PLAIN, {writeMinutes: 15}))).toEqual({unit: 'minutes', per: 'day', amount: 15})
  })
})

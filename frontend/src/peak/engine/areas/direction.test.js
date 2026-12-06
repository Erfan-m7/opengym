import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { SURVIVORSHIP, kpiRegistry, DIRECTION_BOUNDS } from './direction.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'direction', A = area(ID)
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

const MINE = {mission: 'Build tools people rely on', values: ['Honesty'], goal1: 'Run a 10 k', goal1By: '2027-04-01'}
const RICH = person(MINE)
const sim = (c, p, o = {}) => A.simulate(c, {person: p, today: MON, ...o})
const turn = (c, ids) => { const r = checkChanges(ids.map(id => ({path: `areas.${id}.on`, to: true})), c, RICH); expect(r.dropped).toEqual([]); return r.config }

describe('direction: the mission, the goals, the KPIs', () => {
  it('starts off, holding the mission and goals the person gave; no KPIs or paths until they are chosen', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, mission: '', goals: [], kpis: [], paths: [], lookDay: 0, lookMinutes: 60, weekly: true})
    expect(A.defaults(RICH)).toMatchObject({mission: 'Build tools people rely on', goals: [{t: 'Run a 10 k', by: '2027-04-01', stretch: false}]})
    expect(A.defaults(person({goal2: 'No date yet', goal3By: '2027-01'})).goals).toEqual([{t: 'No date yet', by: '', stretch: false}])
  })
  it('the mission is the person’s own words, bounded', () => {
    expect(check('mission', '  Build tools \n people rely on ')).toEqual({ok: true, value: 'Build tools people rely on'})
    expect(check('mission', '')).toEqual({ok: true, value: ''})
    expect(check('mission', 'x'.repeat(DIRECTION_BOUNDS.mission + 1)).why).toBe('Too long: 200 characters at most.')
    expect(check('mission', '<b>Win</b>').ok).toBe(false)
    expect(check('mission', 5).ok).toBe(false)
  })
  it('a goal is checked for its shape and never for its size', () => {
    expect(check('goals', [{t: ' Run a  10 k ', by: '2027-04-01'}])).toEqual({ok: true, value: [{t: 'Run a 10 k', by: '2027-04-01', stretch: false}]})
    // far beyond anything the plan reaches, decades out or with no date at all: accepted as it is
    const scary = [{t: 'Win an Olympic medal', by: '2040-08-01', stretch: true}, {t: 'Start a company worth a billion', by: '', stretch: true}, {t: 'Bench 300 kg', stretch: true, area: 'train', measure: 'One-rep max'}]
    expect(check('goals', scary)).toEqual({ok: true, value: [
      {t: 'Win an Olympic medal', by: '2040-08-01', stretch: true}, {t: 'Start a company worth a billion', by: '', stretch: true},
      {t: 'Bench 300 kg', by: '', stretch: true, area: 'train', measure: 'One-rep max'},
    ]})
    expect(check('goals', [{t: 'Overdue already', by: '2020-01-01'}]).ok).toBe(true)
    expect(check('goals', [])).toEqual({ok: true, value: []})
    expect(check('goals', [{t: 'A', by: '2026-02-30'}])).toEqual({ok: false, why: 'A goal’s date is YYYY-MM-DD, or empty.'})
    expect(check('goals', [{t: 'A', area: 'nope'}])).toEqual({ok: false, why: 'Not a known area.'})
    for (const g of [{t: ''}, {t: '<b>x</b>'}, {t: 'x'.repeat(101)}, {t: 'A', measure: 'x'.repeat(61)}, 'Run', null]) expect(check('goals', [g]).ok, JSON.stringify(g)).toBe(false)
    expect(check('goals', new Array(6).fill({t: 'A'})).why).toBe('5 at most.')
    expect(PATHS['areas.direction.goals'].fmt(scary.slice(0, 1).map(g => ({...g})))).toBe('Win an Olympic medal (by 1 August 2040), a stretch')
  })
  it('KPIs are chosen by id from what the areas offer: unknown ids are dropped, five at most', () => {
    const ids = kpiRegistry().map(k => k.id)
    for (const id of ['learning-study', 'career-shots', 'ai-task', 'money-budget', 'comms-wrote', 'health-care']) expect(ids).toContain(id)
    expect(kpiRegistry().find(k => k.id === 'career-shots')).toEqual({id: 'career-shots', t: 'Shot taken', unit: 'shot', area: 'career'})
    expect(check('kpis', ['career-shots', 'nope', 'career-shots', 'learning-study'])).toEqual({ok: true, value: ['career-shots', 'learning-study']})
    expect(check('kpis', [])).toEqual({ok: true, value: []})
    expect(check('kpis', ['learning-study', 'learning-recall', 'comms-wrote', 'ai-task', 'career-shots', 'money-budget'])).toEqual({ok: false, why: '5 KPIs at most: the tracker is meant to be read at a glance.'})
    expect(check('kpis', ['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toEqual({ok: true, value: []})        // none known: nothing left, nothing refused
    expect(check('kpis', [5]).ok).toBe(false)
    expect(check('kpis', 'career-shots').ok).toBe(false)
    expect(PATHS['areas.direction.kpis'].fmt(['career-shots', 'learning-study'])).toBe('Shot taken, Study block done')
    expect(PATHS['areas.direction.kpis'].options().map(o => o.id)).toEqual(ids)
  })
  it('a reverse-engineered path is stored, bounded; the caveat about survivorship is fixed wording', () => {
    const path = {goal: 'Run a 10 k', milestones: [{t: 'Run 5 k without stopping', by: '2027-01-15'}, {t: 'A timed 10 k'}], note: 'Laid out with the Mentor.'}
    expect(check('paths', [path])).toEqual({ok: true, value: [{goal: 'Run a 10 k', milestones: [{t: 'Run 5 k without stopping', by: '2027-01-15'}, {t: 'A timed 10 k', by: ''}], note: 'Laid out with the Mentor.'}]})
    expect(check('paths', [{goal: 'Run a 10 k'}])).toEqual({ok: true, value: [{goal: 'Run a 10 k', milestones: [], note: ''}]})
    expect(check('paths', new Array(4).fill(path)).why).toBe('3 at most.')
    expect(check('paths', [{...path, milestones: new Array(9).fill({t: 'Step'})}]).why).toBe('8 at most.')
    for (const p of [{...path, goal: ''}, {...path, milestones: [{t: 'Step', by: 'soon'}]}, {...path, milestones: ['Step']}, {...path, note: 'x'.repeat(301)}, {...path, note: '<a>'}]) expect(check('paths', [p]).ok).toBe(false)
    expect(SURVIVORSHIP).toBe('A path taken by those who made it does not show the people who took the same path and did not. It is a map of what is possible and a source of plays, not a guarantee.')
    expect(PATHS['areas.direction.paths'].fmt([check('paths', [path]).value[0]])).toBe('Run a 10 k: 2 milestones')
  })
  it('the look-back values', () => {
    expect(check('lookMinutes', 40)).toEqual({ok: true, value: 45})
    expect(check('lookMinutes', 100).ok).toBe(false)
    expect(check('lookDay', 7).ok).toBe(false)
    expect(check('weekly', false)).toEqual({ok: true, value: false})
  })
})

describe('direction: time and steps', () => {
  it('an hour to find on the first look day of a month, five minutes on the others', () => {
    const c = on(RICH)
    expect(rows(c, 0, RICH, '2026-12-06')).toEqual([['lookback', 'step', null, 60]])
    expect(rows(c, 0, RICH, '2026-12-13')).toEqual([['glance', 'step', null, 5]])
    expect(rows(c, 1, RICH, '2026-12-07')).toEqual([])
    expect(rows(on(RICH, {weekly: false}), 0, RICH, '2026-12-13')).toEqual([])
  })
  it('the monthly look-back names the next goal due; the weekly look is five minutes', () => {
    const c = on(RICH)
    expect(A.steps(c, '2026-12-06')).toEqual([{
      id: 'direction-look', at: '21:30', label: 'Monthly look-back',
      do: '1 h: read your mission, your rules and your goals. Is this still the right direction? Change what is not, and answer in today’s check-in. “Run a 10 k” is due in 16 weeks.',
      why: 'The engine holds your direction and reflects it back. It does not supply one.',
    }])
    expect(at(c, '2026-12-13', RICH)).toEqual([['direction-week', '21:30']])
    expect(at(c, '2026-12-12', RICH)).toEqual([])
    expect(at(on(RICH, {weekly: false, lookDay: 3}), '2026-12-09', RICH)).toEqual([])
    expect(at(on(RICH, {weekly: false, lookDay: 3}), '2026-12-02', RICH)).toEqual([['direction-look', '21:30']])
    expect(A.done).toEqual({})
    expect(A.fieldDefs.rightdir).toEqual({t: 'Still the right direction', o: [[2, 'Yes'], [1, 'Not sure'], [0, 'No']]})
    expect(A.fieldEvery).toEqual({rightdir: 'month'})
  })
})

describe('direction: simulate reports only what can be computed, and never lowers a goal', () => {
  it('weeks left on each dated goal; a note when there is no mission', () => {
    expect(sim(on(RICH), RICH)).toEqual({
      outcomes: [
        {id: 'direction.goal1', label: 'Run a 10 k', value: 17, unit: 'weeks left', by: '2027-04-01', stretch: false},
        {id: 'direction.kpis', label: 'Daily KPIs chosen', value: 0, unit: 'of 5'},
        {id: 'direction.time', label: 'Looking back, a month', value: 75, unit: 'minutes'},
      ],
      flags: [],
    })
    expect(sim(on(PLAIN), PLAIN).flags).toEqual([{level: 'note', path: 'areas.direction.mission', text: 'No mission yet. Say what you want, in your own words: the engine holds it and does not supply one.'}])
  })
  it('a stretch goal with nothing to count it by gets no gap and no flag, however large', () => {
    const c = on(RICH, {goals: [{t: 'Win an Olympic medal', by: '2027-01-01', stretch: true}, {t: 'Write a book', by: '', stretch: true, area: 'learning', measure: 'Pages'}]})
    const out = sim(turn(c, ['learning']), RICH)
    expect(out.flags).toEqual([])
    expect(out.outcomes.slice(0, 2)).toEqual([
      {id: 'direction.goal1', label: 'Win an Olympic medal', value: 4, unit: 'weeks left', by: '2027-01-01', stretch: true},
      {id: 'direction.goal2', label: 'Write a book', value: null, unit: 'weeks left', by: '', stretch: true},      // "Pages" is not something Learning simulates
    ])
  })
  it('a goal counted by a time another area simulates: where the plan lands, and that area’s own fix', () => {
    const p = normProfile({...PERSON, areas: {direction: MINE, career: {goal: 'Ship the portfolio', goalBy: '2027-06-01', goalNeeds: 120}}})
    const goals = [{t: 'Ship the portfolio', by: '2027-06-01', stretch: true, area: 'career', measure: 'career.weeksToGoal'}]
    const r = checkChanges([{path: 'areas.direction.on', to: true}, {path: 'areas.direction.goals', to: goals}, {path: 'areas.career.on', to: true}, {path: 'areas.career.goalHours', to: 3}], cfg(p), p)
    const out = sim(r.config, p)
    // Career's arithmetic: 120 hours at 3 a week is 40 weeks; 1 June 2027 is 26 weeks and a day away
    expect(out.outcomes[0]).toEqual({id: 'direction.goal1', label: 'Ship the portfolio', value: 26, unit: 'weeks left', by: '2027-06-01', stretch: true, lands: 40, gap: 14})
    expect(out.flags).toEqual([{
      level: 'note', path: 'areas.direction.goals',
      text: 'At this rate “Ship the portfolio” is about 40 weeks away, 14 weeks past its date. The goal stands: what can change is the path or the time.',
      fix: [{path: 'areas.career.goalHours', to: 5}],
    }])
    const fixed = checkChanges(out.flags[0].fix, r.config, p).config
    expect(fixed.areas.direction.goals).toEqual(goals)                 // closing the gap changed the path, not the goal
    expect(sim(fixed, p).outcomes[0]).toMatchObject({lands: 24, gap: -2})
    expect(sim(fixed, p).flags).toEqual([])
    // the same goal with Career off: Career simulates nothing, so nothing is said
    const off = checkChanges([{path: 'areas.career.on', to: false}], r.config, p).config
    expect(sim(off, p).outcomes[0]).not.toHaveProperty('gap')
    expect(sim(off, p).flags).toEqual([])
  })
  it('a goal past its date is noted, not changed; a KPI of an area that is off has nothing to count', () => {
    expect(sim(on(RICH, {goals: [{t: 'Run a 10 k', by: '2026-11-01'}]}), RICH).flags).toEqual([{level: 'note', path: 'areas.direction.goals', text: '“Run a 10 k” was due on 1 November 2026. Give it a new date or close it. The engine does not lower it.'}])
    const c = on(RICH, {kpis: ['learning-study', 'career-shots']})
    expect(sim(c, RICH).flags).toEqual([{level: 'note', path: 'areas.direction.kpis', text: '“Study block done” and “Shot taken” belong to areas that are off, so there is nothing to count. Turn the area on, or pick another KPI.', fix: [{path: 'areas.direction.kpis', to: []}]}])
    const some = sim(turn(c, ['learning']), RICH)
    expect(some.flags[0]).toMatchObject({text: '“Shot taken” belongs to an area that is off, so there is nothing to count. Turn the area on, or pick another KPI.', fix: [{path: 'areas.direction.kpis', to: ['learning-study']}]})
    expect(some.outcomes.find(o => o.id === 'direction.kpis').value).toBe(2)
    expect(sim(turn(c, ['learning', 'career']), RICH).flags).toEqual([])
  })
})

describe('direction: review', () => {
  it('a look-back that is not happening is halved; a weekly look never ticked is dropped', () => {
    const c = on(RICH), sundays = ['2026-11-29', '2026-11-22', '2026-11-15', '2026-11-08', '2026-11-01', '2026-10-04']
    const logs = {done: Object.fromEntries(sundays.map(k => [k, {wake: 'd'}])), log: {}}
    expect(A.review(c, logs)).toEqual([
      {title: 'A look-back of 30 minutes, not 60', why: 'The monthly look-back was not ticked on 4 October 2026 or 1 November 2026, though you ticked other steps on both days. 30 minutes is easier to start; lengthen it again once it happens.', ops: [{path: 'areas.direction.lookMinutes', to: 30}]},
      {title: 'Drop the weekly look, keep the monthly one', why: 'The weekly look at your rules and goals was not ticked on any of the last 4 Sundays, and you ticked other steps on 4 of them. The monthly look-back stays.', ops: [{path: 'areas.direction.weekly', to: false}]},
    ])
    for (const p of A.review(c, logs)) expect(checkChanges(p.ops, c, RICH).ok).toBe(true)
    logs.done['2026-11-01']['direction-look'] = 'd'
    logs.done['2026-11-22']['direction-week'] = 'd'
    expect(A.review(c, logs)).toEqual([])
    startEngine()
    expect(A.review(on(state.engine.person), state)).toEqual([])        // check-ins but no ticks: not ticking is not skipping
    expect(A.review(on(RICH, {lookMinutes: 15, weekly: false}), {done: Object.fromEntries(sundays.map(k => [k, {wake: 'd'}]))})).toEqual([])
  })
})

describe('direction: plays', () => {
  it('write the mission, pick the KPIs, reverse-engineer a goal with the Mentor, goals with dates, a monthly look-back', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence])).toEqual([
      ['direction-mission', 0, 1, 'holds', 'l'], ['direction-kpis', 0, 7, 'holds', 'l'], ['direction-reverse', 0, 14, 'holds', 'l'], ['direction-goals', 0, 14, 'holds', 'l'], ['direction-look', 15, 28, 'holds', 'l'],
    ])
    const [mission, kpis, reverse, goals] = A.plays, bare = on(PLAIN)
    for (const p of A.plays) expect(p.start(cfg(PLAIN), PLAIN)).toEqual([{path: 'areas.direction.on', to: true}])     // the words are the person's: nothing is written for them
    expect([mission.on(bare), kpis.on(bare), reverse.on(bare), goals.on(bare)]).toEqual([false, false, false, false])
    expect(mission.on(on(RICH))).toBe(true)
    expect(goals.on(on(RICH))).toBe(true)
    expect(kpis.on(on(RICH, {kpis: ['career-shots']}))).toBe(true)
    expect(reverse.on(on(RICH, {paths: [{goal: 'Run a 10 k', milestones: [], note: ''}]}))).toBe(true)
    expect(reverse.kind).toBe('mentor')
    expect(reverse.benefit).toBe(`How people who reached a goal like yours got there, turned into milestones and plays. ${SURVIVORSHIP}`)
    expect(kpis.benefit).toMatch(/Lead measures only: never an outcome you hope for\.$/)
    expect(goals.benefit).toMatch(/shows the distance as arithmetic and never lowers it\.$/)
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { scheduleFor, weekBudget } from '../schedule.js'
import { VERDICTS } from '../../data.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30', SUN = '2026-12-06'
const A = area('learning')
const person = (o = {}, learning) => normProfile({...PERSON, ...o, ...(learning ? {areas: {learning}} : null)})
const cfg = p => buildConfig(p, {now: NOW})
function on(p, set = {}) {
  const r = checkChanges([{path: 'areas.learning.on', to: true}].concat(Object.entries(set).map(([k, to]) => ({path: k.includes('.') ? k : `areas.learning.${k}`, to}))), cfg(p), p)
  expect(r.dropped).toEqual([])
  return r.config
}
const check = (k, v) => PATHS[`areas.learning.${k}`].check(v, cfg(OFFICE), OFFICE)
const OFFICE = person()                        // reads 20 minutes in the evening: 22:10, before a 23:30 bed
const rows = (c, d, day = MON) => A.blocks(c, d, OFFICE, {day}).map(b => [b.id, b.kind, b.at, b.minutes])

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('learning: the definition', () => {
  it('starts off, with recall and a Sunday review ready, and the topic from what the person said', () => {
    expect(A.defaults(OFFICE)).toEqual({on: false, recall: true, problem: false, tutor: false, reviewDay: 0, reviewMinutes: 20, topic: ''})
    expect(A.defaults(person({mind: {topics: 'History of science'}})).topic).toBe('History of science')
    expect(A.defaults(person({mind: {topics: 'History'}}, {what: 'Statistics'})).topic).toBe('Statistics')
  })
  it('checks accept, round and refuse', () => {
    expect(check('recall', false)).toEqual({ok: true, value: false})
    expect(check('recall', 1).ok).toBe(false)
    expect(check('reviewDay', null)).toEqual({ok: true, value: null})
    expect(check('reviewDay', 6)).toEqual({ok: true, value: 6})
    expect(check('reviewDay', 7).ok).toBe(false)
    expect(check('reviewMinutes', 23)).toEqual({ok: true, value: 25})
    expect(check('reviewMinutes', 65)).toEqual({ok: false, why: 'Between 10 and 60 minutes.'})
    expect(check('reviewMinutes', 5).ok).toBe(false)
    expect(check('topic', '  Linear \n algebra ')).toEqual({ok: true, value: 'Linear algebra'})
    expect(check('topic', '')).toEqual({ok: true, value: ''})
    expect(check('topic', 'x'.repeat(81)).ok).toBe(false)
    expect(check('topic', '<script>').ok).toBe(false)
    expect(PATHS['areas.learning.reviewDay'].fmt(0)).toBe('Sunday')
    expect(PATHS['areas.learning.reviewDay'].options().map(o => o.id)).toEqual([null, 1, 2, 3, 4, 5, 6, 0])
  })
  it('the model asks what, why, how you study now, and the minutes you have', () => {
    expect(A.model(person({}, {what: 'Statistics', method: 'reread', minutes: 32})).map(r => [r.id, r.value])).toEqual([['what', 'Statistics'], ['why', ''], ['method', 'reread'], ['minutes', 30]])
  })
})

describe('learning: the study block is its own while it is on', () => {
  it('off, it claims nothing: the reading block stays Focus time', () => {
    const c = cfg(OFFICE)
    for (let d = 0; d < 7; d++) expect(A.blocks(c, d, OFFICE, {day: MON})).toEqual([])
    expect(scheduleFor(c, OFFICE, 1, {day: MON}).find(b => b.id === 'read')).toEqual({id: 'read', area: 'focus', kind: 'read', t: 'Read', at: '22:10', minutes: 20})
  })
  it('on: the same block, with five minutes of recall before it, and the weekly review on its day', () => {
    const c = on(OFFICE)
    expect(rows(c, 1)).toEqual([['read', 'read', '22:10', 20], ['recall', 'step', '22:05', 5]])
    expect(rows(c, 0)).toEqual([['read', 'read', '22:10', 20], ['review', 'read', '21:50', 20]])
    expect(scheduleFor(c, OFFICE, 1, {day: MON}).filter(b => b.kind === 'read')).toEqual([{id: 'read', area: 'learning', kind: 'read', t: 'Read', at: '22:10', minutes: 20}])
    expect(scheduleFor(c, OFFICE, 1, {day: MON}).filter(b => b.id === 'read')).toHaveLength(1)        // never laid out twice
    expect(rows(on(OFFICE, {recall: false}), 1)).toEqual([['read', 'read', '22:10', 20]])
    expect(rows(on(OFFICE, {reviewDay: null}), 0)).toEqual([['read', 'read', '22:10', 20], ['recall', 'step', '22:05', 5]])
    expect(rows(on(OFFICE, {reviewDay: 3, reviewMinutes: 30}), 3)).toEqual([['read', 'read', '22:10', 20], ['review', 'read', '21:40', 30]])
  })
  it('the week’s budget moves the reading from Focus to Learning and adds the recall and the review', () => {
    const before = weekBudget(cfg(OFFICE), OFFICE, {from: MON}), after = weekBudget(on(OFFICE), OFFICE, {from: MON})
    expect(before.byArea.focus).toBe(2.33)
    expect(after.byArea).not.toHaveProperty('focus')
    expect(after.minutes.byArea.learning).toBe(7 * 20 + 6 * 5 + 20)
    expect(after.byArea.learning).toBe(3.17)
    expect(after.clashes).toEqual([])
    expect(Math.round((before.free - after.free) * 60)).toBe(50)       // the recall and the review are the only new minutes
  })
  it('a morning reader: what comes first follows the block when there is no room before it', () => {
    const early = person({mind: {read: 20, readAt: 'morning'}})         // 08:00, half an hour after waking
    expect(cfg(early).day.read).toEqual({at: '08:00', minutes: 20})
    expect(A.blocks(on(early), 0, early, {day: SUN})[1]).toMatchObject({id: 'review', at: '07:40'})
    // 45 minutes do not fit between 07:30 and 08:00: the review is time to find, its step after the block
    const long = on(early, {reviewMinutes: 45})
    expect(A.blocks(long, 0, early, {day: SUN})[1]).toEqual({id: 'review', kind: 'read', t: 'Weekly review', at: null, minutes: 45})
    expect(A.steps(long, SUN).map(s => [s.id, s.at])).toEqual([['learning-review', '08:20']])
    expect(weekBudget(long, early, {from: MON}).clashes.filter(x => x.areaA === 'learning' || x.areaB === 'learning')).toEqual([])
  })
  it('no study block planned: no time, no steps', () => {
    const none = person({mind: {read: 0}}), c = on(none)
    expect(c.day.read).toBeNull()
    for (let d = 0; d < 7; d++) expect(A.blocks(c, d, none, {day: MON})).toEqual([])
    expect(A.steps(c, MON)).toEqual([])
  })
})

describe('learning: steps', () => {
  it('a recall of yesterday before the block; on its day, the weekly review instead', () => {
    const c = on(OFFICE, {topic: 'Statistics'})
    expect(A.steps(c, MON)).toEqual([{
      id: 'learning-recall', at: '22:05', label: 'Recall first',
      do: 'Before you open anything: 5 minutes writing down what you remember of yesterday’s material (Statistics). Then check it.',
      why: 'Self-testing is one of the two study techniques rated high utility; rereading and highlighting are rated low.',
    }])
    expect(A.steps(c, SUN)).toEqual([{
      id: 'learning-review', at: '21:50', label: 'Weekly review',
      do: '20 minutes: from memory, write down the main points of this week’s material (Statistics). Check them, and mark what to come back to.',
      why: 'Spaced practice is one of the two study techniques rated high utility: coming back after a gap rather than once in one sitting.',
    }])
    expect(A.steps(on(OFFICE, {recall: false}), MON)).toEqual([])
  })
  it('the hard problem opens the block; with an AI as tutor the steps say how to use it', () => {
    const s = A.steps(on(OFFICE, {problem: true, tutor: true}), MON)
    expect(s.map(x => [x.id, x.at])).toEqual([['learning-recall', '22:05'], ['learning-problem', '22:10']])
    expect(s[0].do).toBe('Before you open anything: 5 minutes writing down what you remember of yesterday’s material. Then check it. Or have an AI quiz you on it, without showing you the answers first.')
    expect(s[1].do).toBe('Open the block with one problem you cannot do yet. Attempt it before you look anything up, then get the attempt checked. An AI can mark it: ask for the gap, not the solution.')
    expect(s[1].why).toBe('Practice with feedback matters, though it explains less of the difference between people than once claimed, and how much depends on the field.')
  })
  it('ticking the day plan’s Read step logs the study block; the recall and the review log recall', () => {
    expect(A.done).toEqual({
      read: {field: 'study', value: 2, skip: 0, area: 'learning'},
      'learning-recall': {field: 'recall', value: 1, skip: 0, area: 'learning'},
      'learning-review': {field: 'recall', value: 1, skip: 0, area: 'learning'},
    })
    expect(A.fieldDefs.study.o).toEqual([[2, 'Whole block'], [1, 'Part of it'], [0, 'Skipped']])
    expect(A.fieldDefs.recall.o).toEqual([[2, 'Most came back'], [1, 'Some came back'], [0, 'Did not try']])
  })
})

describe('learning: simulate', () => {
  it('minutes a day become hours a year, and the cost of waiting a year is those hours', () => {
    const out = A.simulate(on(OFFICE), {person: OFFICE, weeks: 3})
    // 7 × 20 of study, 6 × 5 of recall and a 20-minute review: 190 minutes a week
    expect(out.outcomes).toEqual([
      {id: 'learning.week', label: 'Study a week', value: 3.2, unit: 'hours'},
      {id: 'learning.year', label: 'Study in a year', value: 164.7, unit: 'hours'},
      {id: 'learning.wait', label: 'Starting now against starting in a year', value: 164.7, unit: 'hours', now: {1: 164.7, 5: 823.5}, later: {1: 0, 5: 658.8},
       text: 'Start now and a year from today you have about 164.7 hours of study behind you; start in a year and you have none. The gap stays 164.7 hours for as long as you keep the same pace.'},
      {id: 'learning.yearLikely', label: 'At the 80% follow-through the engine assumes', value: 131.8, unit: 'hours'},
    ])
    expect(out.flags).toEqual([])
    expect(out.series).toEqual({hours: [3.2, 6.3, 9.5], hoursLater: [0, 0, 0]})
    const long = A.simulate(on(OFFICE), {person: OFFICE, weeks: 54}).series
    expect(long.hours[51]).toBe(164.7)
    expect(long.hoursLater.slice(50)).toEqual([0, 0, 3.2, 6.3])          // the same curve, a year behind
  })
  it('the bare block: 20 minutes a day is 121.3 hours over 52 weeks', () => {
    const out = A.simulate(on(OFFICE, {recall: false, reviewDay: null}), {person: OFFICE})
    expect(out.outcomes.slice(0, 2).map(o => o.value)).toEqual([2.3, 121.3])
    expect(out).not.toHaveProperty('series')
  })
  it('on with no study block: a warning, and the block that would fix it', () => {
    const none = person({mind: {read: 0}}), c = on(none), out = A.simulate(c, {person: none})
    expect(out).toEqual({flags: [{level: 'warn', path: 'day.read', text: 'Learning is on but no study block is planned, so there are no hours to count.', fix: [{path: 'day.read', to: {at: '22:10', minutes: 20}}]}]})
    expect(A.simulate(checkChanges(out.flags[0].fix, c, none).config, {person: none}).flags).toEqual([])
    const half = person({mind: {read: 0}}, {minutes: 30})
    expect(A.simulate(on(half), {person: half}).flags[0].fix).toEqual([{path: 'day.read', to: {at: '22:00', minutes: 30}}])     // their own minutes, ending as the wind-down starts
  })
  it('notes a block longer than the minutes the person has, and rereading with recall off', () => {
    const p = person({}, {minutes: 10, method: 'reread'}), c = on(p, {recall: false})
    expect(A.simulate(c, {person: p}).flags).toEqual([
      {level: 'note', path: 'areas.learning.recall', text: 'You said you mostly reread. Rereading is rated low and self-testing high, and recall is off.', fix: [{path: 'areas.learning.recall', to: true}]},
      {level: 'note', path: 'day.read', text: 'The study block is 20 minutes and you said you have 10 minutes a day.', fix: [{path: 'day.read', to: {at: '22:10', minutes: 10}}]},
    ])
    for (const f of A.simulate(c, {person: p}).flags) expect(checkChanges(f.fix, c, p).ok).toBe(true)
  })
})

describe('learning: review', () => {
  // the engine live for the fixture's person, three weeks of logs, Learning on in the definition given
  const live = (set, learning) => { startEngine(learning ? {areas: {learning}} : {}); return on(state.engine.person, set) }
  const studied = (n, v = 2) => { for (let i = 1; i <= n; i++) state.log[`2026-11-${String(30 - i).padStart(2, '0')}`].study = v }
  it('studying without recall: add the five minutes', () => {
    const c = live({recall: false})
    expect(A.review(c, state)).toEqual([])                              // nothing logged yet
    studied(5)
    expect(A.review(c, state)).toEqual([{
      title: 'Add 5 minutes of recall before you study',
      why: 'You did the whole study block on 5 of the last 7 days, about 1 h 40 counting a part block as half. Self-testing is one of the two study techniques rated high utility, and rereading is rated low. Five minutes of writing down what you remember, before you open anything, is the cheapest way to use that.',
      ops: [{path: 'areas.learning.recall', to: true}],
    }])
    expect(A.review(live(), state)).toEqual([])                         // recall already on
  })
  it('studying most days for two weeks with no weekly review: add one', () => {
    const c = live({reviewDay: null})
    studied(9)
    const out = A.review(c, state)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({title: 'Add a weekly review on Sunday', ops: [{path: 'areas.learning.reviewDay', to: 0}]})
    expect(out[0].why).toBe('You did the whole study block on 9 of the last 14 days. Spaced practice is the other technique rated high utility: 20 minutes once a week going back over the week’s material from memory.')
  })
  it('the block held all week and the person has more minutes: ten more, through the planner’s own check', () => {
    const c = live({}, {minutes: 40})
    studied(7)
    expect(A.review(c, state)).toEqual([{
      title: 'Study for 30 minutes, not 20',
      why: 'You did the whole study block on 7 of the last 7 days, about 2 h 20 counting a part block as half, and you said you have 40 minutes a day. Ten minutes more a day is about 61 hours over a year.',
      ops: [{path: 'day.read', to: {at: '22:10', minutes: 30}}],
    }])
    studied(7, 1)                                                       // part blocks only: nothing to build on
    expect(A.review(c, state)).toEqual([])
  })
  it('at most two at a time, the method first', () => {
    const c = live({recall: false, reviewDay: null}, {minutes: 40})
    studied(14)
    expect(A.review(c, state).map(p => p.title)).toEqual(['Add 5 minutes of recall before you study', 'Add a weekly review on Sunday'])
    for (const p of A.review(c, state)) expect(checkChanges(p.ops, c, state.engine.person).ok).toBe(true)
  })
})

describe('learning: plays', () => {
  it('ranked investments, graded as the guide grades them', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence, p.size])).toEqual([
      ['learning-recall', 35, 7, 'compounds', 'w', 2],
      ['learning-space', 20, 14, 'compounds', 'w', 2],
      ['learning-block', 140, 28, 'compounds', 'l', 1],
      ['learning-problem', 0, 14, 'holds', 'l', 1],
      ['learning-tutor', 0, 7, 'holds', 'l', 1],
    ])
    // the grade is the guide's own: the claim row the two techniques rest on
    expect(VERDICTS.find(v => v[0] === 'Self-testing and spaced practice').slice(1, 4)).toEqual(['w', 4, 'The two study techniques rated high utility. Rereading and highlighting are rated low.'])
    expect(A.plays[0].benefit).toBe('Self-testing is one of the two study techniques rated high utility in a review of ten; rereading and highlighting were rated low. The review is of student learning.')
    expect(A.plays[4].cost.money).toBeNull()                            // the tool's price is the person's to check
  })
  it('starting one switches the area on, sets its value, and plans a block when there is none', () => {
    const c = cfg(OFFICE), [recall, space, block, problem] = A.plays
    expect(recall.start(c, OFFICE)).toEqual([{path: 'areas.learning.on', to: true}])                 // recall is on already; the block exists
    expect(problem.start(c, OFFICE)).toEqual([{path: 'areas.learning.on', to: true}, {path: 'areas.learning.problem', to: true}])
    expect(recall.on(c)).toBe(false)
    expect(recall.on(on(OFFICE))).toBe(true)
    expect(space.on(on(OFFICE, {reviewDay: null}))).toBe(false)
    const none = person({mind: {read: 0}}, {minutes: 25}), d = cfg(none)
    expect(block.start(d, none)).toEqual([{path: 'areas.learning.on', to: true}, {path: 'day.read', to: {at: '22:05', minutes: 25}}])
    expect(block.on(checkChanges(block.start(d, none), d, none).config)).toBe(true)
    expect(recall.accrues(c)).toEqual({unit: 'minutes', per: 'day', amount: 5})
    expect(block.accrues(c)).toEqual({unit: 'minutes', per: 'day', amount: 20})
    expect(space.accrues(c)).toEqual({unit: 'minutes', per: 'week', amount: 20})
  })
})

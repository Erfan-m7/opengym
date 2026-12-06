import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { CAREER_BOUNDS } from './career.js'
import { buildConfig, checkChanges, PATHS, setPath } from '../config.js'
import { normProfile } from '../person.js'
import { scheduleFor, weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const A = area('career')
const person = (o = {}, career) => normProfile({...PERSON, ...o, ...(career ? {areas: {career}} : null)})
const cfg = p => buildConfig(p, {now: NOW})
// the definition with Career on and some of its values set through their checks (no shots
// planned unless a test asks for them)
function on(p, set0 = {}) {
  const set = {shots: 0, ...set0}
  const r = checkChanges([{path: 'areas.career.on', to: true}].concat(Object.entries(set).map(([k, to]) => ({path: k.includes('.') ? k : `areas.career.${k}`, to}))), cfg(p), p)
  expect(r.dropped).toEqual([])
  return r.config
}
const check = (k, v, p = OFFICE) => PATHS[`areas.career.${k}`].check(v, cfg(p), p)
// the three people of engine/schedule.test.js
const OFFICE = person()
const SHIFT = person({objectives: ['fitness'], work: {kind: 'shift', days: [1, 2, 3, 4], start: '22:00', end: '06:00', commute: 20}})
const FREE = person({objectives: ['mind', 'strength'], work: {kind: 'none'}, mind: {read: 30, readAt: 'bed'}, food: {meals: 5}})
const GOAL = {kind: 'job', goal: 'Ship the portfolio.', goalBy: '2027-06-01', goalNeeds: 120, satisfaction: 3}
const COURSE = {name: 'Course A', provider: 'Provider X', unlocks: 'The credential my target role asks for', cost: 600, hoursPerWeek: 6, weeks: 12, firstBenefit: 4, alternatives: [], verify: ['Current price', 'Start date']}
const row = b => `${b.id}/${b.area}/${b.kind}/${b.at}/${b.minutes}${b.fixed ? '/f' : ''}`

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('career: taking over work and the commute changes nothing', () => {
  // each person's week (Sunday first) and budget, recorded from schedule.js while it still laid
  // out work, the commute and reading itself (commit b7db96e)
  const O = {
    a: 'breakfast/fuel/meal/08:00/20 ', w: 'commute/career/commute/08:30/30/f work/career/work/09:00/480/f focus/focus/focus/09:15/90 ',
    m: 'lunch/fuel/meal/13:00/30 snack/fuel/meal/16:00/15 ', h: 'commute2/career/commute/17:00/30/f ', t: 'train/train/train/18:00/60 ',
    e: 'dinner/fuel/meal/19:00/30 read/focus/read/22:10/20 sleep/sleep/sleep/23:30/480', c: ' cardio/train/train/null/30',
  }
  const S = {
    a: 'breakfast/fuel/meal/21:00/20 ', w: 'commute/career/commute/21:40/20/f work/career/work/22:00/480/f focus/focus/focus/22:15/90 ',
    m: 'lunch/fuel/meal/02:00/30 snack/fuel/meal/05:00/15 ', h: 'commute2/career/commute/06:00/20/f ', t: 'train/train/train/07:00/60 ',
    e: 'dinner/fuel/meal/08:00/30 read/focus/read/11:10/20 sleep/sleep/sleep/12:30/480', c: ' cardio/train/train/null/30',
  }
  const F = {
    a: 'breakfast/fuel/meal/08:00/20 focus/focus/focus/09:30/90 snack2/fuel/meal/11:00/15 focus2/focus/focus/11:15/90 lunch/fuel/meal/13:00/30 snack/fuel/meal/16:00/15 ',
    t: 'train/train/train/18:00/60 ', e: 'dinner/fuel/meal/19:00/30 read/focus/read/22:30/30 sleep/sleep/sleep/23:30/480',
  }
  const WAS = [
    [OFFICE, [O.a + O.m + O.e, O.a + O.w + O.m + O.h + O.t + O.e, O.a + O.w + O.m + O.h + O.e + O.c, O.a + O.w + O.m + O.h + O.t + O.e, O.a + O.w + O.m + O.h + O.e + O.c, O.a + O.w + O.m + O.h + O.t + O.e, O.a + O.m + O.e],
      {byArea: {sleep: 56, fuel: 7.33, train: 4, focus: 2.33, career: 45}, asked: {sleep: 56, fuel: 11.08, train: 4, focus: 9.83, career: 45}, fixed: 45, free: 53.33, over: 0}, [14.08, 4.83, 5.33, 4.83, 5.33, 4.83, 14.08]],
    [SHIFT, [S.a + S.m + S.e, S.a + S.w + S.m + S.h + S.t + S.e, S.a + S.w + S.m + S.h + S.e + S.c, S.a + S.w + S.m + S.h + S.t + S.e, S.a + S.w + S.m + S.h + S.e + S.c, S.a + S.m + S.t + S.e, S.a + S.m + S.e],
      {byArea: {sleep: 56, train: 4, fuel: 8.08, focus: 2.33, career: 34.67}, asked: {sleep: 56, train: 4, fuel: 11.08, focus: 8.33, career: 34.67}, fixed: 34.67, free: 62.92, over: 0}, [14.08, 5.17, 5.67, 5.17, 5.67, 13.08, 14.08]],
    [FREE, [F.a + F.e, F.a + F.t + F.e, F.a + F.e, F.a + F.t + F.e, F.a + F.e, F.a + F.t + F.e, F.a + F.e],
      {byArea: {sleep: 56, focus: 24.5, train: 3, fuel: 12.83}, asked: {sleep: 56, focus: 24.5, train: 3, fuel: 12.83}, fixed: 0, free: 71.67, over: 0}, [10.67, 9.67, 10.67, 9.67, 10.67, 9.67, 10.67]],
  ]
  it('the week’s schedule of the three people is what it was, block for block', () => {
    for (const [p, days] of WAS) {
      const c = cfg(p)
      for (let d = 0; d < 7; d++) expect(scheduleFor(c, p, d, {day: MON}).map(row).join(' '), `dow ${d}`).toBe(days[d])
    }
  })
  it('and so is the week’s budget', () => {
    for (const [p, , budget, free] of WAS) {
      const b = weekBudget(cfg(p), p, {from: MON})
      expect(b).toMatchObject(budget)
      expect(b.byArea).toEqual(budget.byArea)
      expect(b.asked).toEqual(budget.asked)
      expect(b.days.map(x => x.free)).toEqual(free)
      expect(b.clashes).toEqual([])
    }
  })
  it('the blocks come from Career itself: work and both commutes on a work day, fixed unless the hours are flexible', () => {
    const c = cfg(OFFICE)
    expect(A.blocks(c, 1, OFFICE, {day: MON})).toEqual([
      {id: 'commute', kind: 'commute', t: 'Commute', at: '08:30', minutes: 30, fixed: true},
      {id: 'work', kind: 'work', t: 'Work', at: '09:00', minutes: 480, fixed: true},
      {id: 'commute2', kind: 'commute', t: 'Commute home', at: '17:00', minutes: 30, fixed: true},
    ])
    expect(A.blocks(c, 6, OFFICE, {})).toEqual([])
    expect(A.blocks(c, 1, PERSON, {})).toEqual(A.blocks(c, 1, OFFICE, {}))                // a person as stored, not yet normalised
    expect(A.blocks(cfg(SHIFT), 1, SHIFT, {}).map(b => [b.id, b.at, b.minutes])).toEqual([['commute', '21:40', 20], ['work', '22:00', 480], ['commute2', '06:00', 20]])
    for (let d = 0; d < 7; d++) expect(A.blocks(cfg(FREE), d, FREE, {})).toEqual([])
    const flex = person({work: {kind: 'flexible', commute: 0}})
    expect(A.blocks(cfg(flex), 1, flex, {})).toEqual([{id: 'work', kind: 'work', t: 'Work', at: '09:00', minutes: 480}])
    for (const bad of [null, {}, {day: {work: {days: [1], start: '9', end: '17:00'}}}]) expect(A.blocks(bad, 1, OFFICE, {})).toEqual([])
  })
})

describe('career: the definition', () => {
  it('starts off, with markers on, no goal hours, the goal on days off, a Friday review, shots for the pace and no courses', () => {
    expect(A.defaults(OFFICE)).toEqual({on: false, markers: true, goalHours: 0, goalDays: [0, 6], reviewDay: 5, shots: 2, courses: []})
    expect(['gentle', 'steady', 'hard'].map(pace => A.defaults(person({pace})).shots)).toEqual([1, 2, 3])
    expect(A.defaults(SHIFT).goalDays).toEqual([0, 5, 6])
    expect(A.defaults(FREE).goalDays).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(A.defaults(person({work: {days: [0, 1, 2, 3, 4, 5, 6]}})).goalDays).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
  it('checks accept, round and refuse', () => {
    expect(check('goalHours', 2.26)).toEqual({ok: true, value: 2.5})
    expect(check('goalHours', 0)).toEqual({ok: true, value: 0})
    expect(check('goalHours', 40.5)).toEqual({ok: false, why: 'Between 0 and 40 hours a week.'})
    expect(check('goalHours', -1).ok).toBe(false)
    expect(check('goalHours', '3').ok).toBe(false)
    expect(check('goalDays', [6, 0, 6])).toEqual({ok: true, value: [0, 6]})
    expect(check('goalDays', [])).toEqual({ok: false, why: 'At least 1 day.'})
    expect(check('goalDays', [7]).ok).toBe(false)
    expect(check('reviewDay', null)).toEqual({ok: true, value: null})
    expect(check('reviewDay', 5)).toEqual({ok: true, value: 5})
    expect(check('reviewDay', 7).ok).toBe(false)
    expect(check('markers', false)).toEqual({ok: true, value: false})
    expect(check('markers', 'no').ok).toBe(false)
    expect(PATHS['areas.career.goalHours'].fmt(2.5)).toBe('2 h 30 a week')
    expect(PATHS['areas.career.goalHours'].fmt(0)).toBe('None')
    expect(PATHS['areas.career.goalDays'].fmt([0, 6])).toBe('Sun, Sat')
    expect(PATHS['areas.career.reviewDay'].fmt(null)).toBe('None')
  })
  it('the model asks what you do, a goal in your words, how satisfied you are, and any course', () => {
    expect(A.model(person({}, GOAL)).map(r => [r.id, r.kind, r.value])).toEqual([
      ['kind', 'choice', 'job'], ['role', 'text', ''], ['goal', 'text', 'Ship the portfolio.'], ['goalBy', 'text', '2027-06-01'],
      ['goalNeeds', 'number', 120], ['satisfaction', 'number', 3], ['course', 'text', ''],
    ])
    expect(person({}, {satisfaction: 9, kind: 'astronaut', goalNeeds: -4}).areas.career).toEqual({goalNeeds: 0, satisfaction: 5})       // bounded by the table
  })
})

describe('career: goal hours and courses in the week', () => {
  it('goal hours are time to find on their days; a course being taken on its own', () => {
    const c = on(OFFICE, {goalHours: 3, courses: [{...COURSE, confirmed: true, status: 'accepted'}]})
    expect(A.blocks(c, 6, OFFICE, {})).toEqual([{id: 'goal', kind: 'step', t: 'Goal hours', at: null, minutes: 90}, {id: 'course1', kind: 'read', t: 'Course A', at: null, minutes: 51}])
    expect(A.blocks(c, 1, OFFICE, {}).map(b => [b.id, b.minutes])).toEqual([['commute', 30], ['work', 480], ['commute2', 30], ['course1', 52]])
    let goal = 0, course = 0
    for (let d = 0; d < 7; d++) for (const b of A.blocks(c, d, OFFICE, {})) { if (b.id === 'goal') goal += b.minutes; if (b.id === 'course1') course += b.minutes }
    expect([goal, course]).toEqual([180, 360])
    const b = weekBudget(c, OFFICE, {from: MON})
    expect(b.byArea.career).toBe(54)                                    // 45 of work and commute, 3 on the goal, 6 of coursework
    expect(b.free).toBe(44.33)                                          // nine hours fewer than the 53.33 it was
    expect(b.over).toBe(0)
  })
  it('a course only being weighed takes no time', () => {
    const c = on(OFFICE, {courses: [COURSE]})
    for (let d = 0; d < 7; d++) expect(A.blocks(c, d, OFFICE, {}).some(b => b.id.startsWith('course'))).toBe(false)
  })
})

describe('career: steps', () => {
  const ids = (c, day, p = OFFICE) => A.steps(c, day, {person: p}).map(s => [s.id, s.at])
  it('quiet markers at the start and end of work, the week’s priority on its first day, a review on Friday', () => {
    const c = on(OFFICE)
    expect(ids(c, '2026-11-30')).toEqual([['career-start', '09:00'], ['career-stop', '17:00'], ['career-week', '09:05']])
    expect(ids(c, '2026-12-01')).toEqual([['career-start', '09:00'], ['career-stop', '17:00']])
    expect(ids(c, '2026-12-04')).toEqual([['career-start', '09:00'], ['career-stop', '17:00'], ['career-review', '16:45']])
    expect(ids(c, '2026-12-05')).toEqual([])
    const week = A.steps(c, '2026-11-30').find(s => s.id === 'career-week')
    expect(week.do).toBe('On the Week page, name the one result that would make this week count. Your focus block then works on it.')
    expect(A.steps(c, '2026-12-04')[2].do).toMatch(/First review of the month: also update your satisfaction, 1 to 5/)      // 4 December is the first Friday
    expect(A.steps(c, '2026-12-11')[2].do).toBe('One question: did the week’s priority move, and what got in its way? Write one line.')
  })
  it('markers off, a review moved or dropped, and someone with no job', () => {
    expect(ids(on(OFFICE, {markers: false, reviewDay: null}), '2026-12-04')).toEqual([])
    expect(ids(on(OFFICE, {markers: false}), '2026-11-30')).toEqual([['career-week', '09:05']])
    const c = on(FREE)                                                 // no work: no markers; Monday is the week's first day
    expect(ids(c, '2026-11-30', FREE)).toEqual([['career-week', '08:15']])
    expect(ids(c, '2026-12-04', FREE)).toEqual([['career-review', '11:00']])
    expect(ids(on(SHIFT), '2026-11-30', SHIFT)).toEqual([['career-start', '22:00'], ['career-stop', '06:00'], ['career-week', '22:05']])
  })
  it('goal hours and coursework on their days, in the person’s own words', () => {
    const p = person({}, GOAL), c = on(p, {goalHours: 3, courses: [{...COURSE, confirmed: true, status: 'accepted', days: [6]}]})
    const sat = A.steps(c, '2026-12-05', {person: p})
    expect(sat.map(s => [s.id, s.at, s.label])).toEqual([['career-goal', '11:00', 'Goal hours'], ['career-course1', '11:00', 'Course A']])
    expect(sat[0].do).toBe('1 h 30 on your goal: Ship the portfolio.')
    expect(sat[1].do).toBe('6 h of coursework today.')
    expect(sat[1].why).toBe('6 h a week for 12 weeks, as you planned it. The engine keeps the time; it promises nothing about the result.')
    expect(A.steps(c, '2026-12-05')[0].do).toBe('1 h 30 on your goal.')                    // without the person, no words to quote
    expect(A.steps(c, '2026-12-02', {person: p}).map(s => s.id)).toEqual(['career-start', 'career-stop'])
  })
  it('ticking Stop work logs that work ended on time', () => {
    expect(A.done['career-stop']).toEqual({field: 'workend', value: 3, area: 'career'})
    expect(A.fieldDefs.workend.o).toEqual([[3, 'On time'], [2, 'Under 1 h over'], [1, '1 to 2 h over'], [0, 'Over 2 h over']])
    expect(A.fieldDefs.prio).toEqual({t: 'This week’s priority', o: [[0, 'Not touched'], [1, 'Moved'], [2, 'Done']]})
  })
})

describe('career: simulate', () => {
  const sim = (c, p, o = {}) => A.simulate(c, {person: p, today: MON, ...o})
  it('an office week: the hours, and what the fullest work day leaves', () => {
    const out = sim(on(OFFICE), OFFICE)
    expect(out).toEqual({
      outcomes: [
        {id: 'career.work', label: 'Work', value: 40, unit: 'hours a week'},
        {id: 'career.commute', label: 'Commute', value: 5, unit: 'hours a week'},
        {id: 'career.goal', label: 'On your goal', value: 0, unit: 'hours a week'},
        {id: 'career.total', label: 'Career in all', value: 45, unit: 'hours a week'},
        // Monday: 24 h less 8 of sleep, 8 of work, 1 of commute and the 1-hour session
        {id: 'career.leftWorkDay', label: 'Left on the fullest work day, after sleep, work, the commute and training', value: 6, unit: 'hours', day: 1},
      ],
      flags: [],
    })
  })
  it('a goal with no hours is a note; with hours, weeks to the goal on the person’s own estimate', () => {
    const p = person({}, GOAL)
    expect(sim(on(p), p).flags).toEqual([{level: 'note', path: 'areas.career.goalHours', text: 'Your goal has no hours in the week yet. Until it does, it gets whatever is left over.'}])
    const out = sim(on(p, {goalHours: 6}), p, {weeks: 12})
    expect(out.outcomes.find(o => o.id === 'career.weeksToGoal')).toEqual({id: 'career.weeksToGoal', label: 'Weeks to your goal at this rate, on your own estimate', value: 20, unit: 'weeks', estimate: true})
    expect(out.outcomes.find(o => o.id === 'career.goalHoursIn')).toEqual({id: 'career.goalHoursIn', label: 'Hours on your goal in 12 weeks', value: 72, unit: 'hours'})
    expect(out.outcomes.find(o => o.id === 'career.total').value).toBe(51)
    expect(out.series).toEqual({goalHours: [6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72]})
    expect(out.flags).toEqual([])                                        // 20 weeks, and 1 June 2027 is 26 weeks away
  })
  it('too few hours for the date: a warning with the hours that would do it', () => {
    const p = person({}, GOAL), c = on(p, {goalHours: 3}), out = sim(c, p)
    expect(out.flags).toEqual([{
      level: 'warn', path: 'areas.career.goalHours',
      text: 'At 3 h a week, the 120 hours you estimate take 40 weeks. 1 June 2027 is 26 weeks away: 5 h a week would get there.',
      fix: [{path: 'areas.career.goalHours', to: 5}],                    // 120 ÷ 26 = 4.6, up to the next half hour
    }])
    expect(sim(checkChanges(out.flags[0].fix, c, p).config, p).flags).toEqual([])
    const late = person({}, {...GOAL, goalBy: '2026-11-01'})
    expect(sim(on(late, {goalHours: 3}), late).flags).toEqual([{level: 'note', path: 'areas.career.goalHours', text: 'The date on your goal, 1 November 2026, has passed. Set a new one on the Career page, or close the goal.'}])
    const soon = person({}, {...GOAL, goalBy: '2026-12-14', goalNeeds: 200})            // 2 weeks: 100 h a week is not on offer
    const f = sim(on(soon, {goalHours: 3}), soon).flags[0]
    expect(f.text).toBe('At 3 h a week, the 200 hours you estimate take 67 weeks. 14 December 2026 is 2 weeks away.')
    expect(f).not.toHaveProperty('fix')
  })
  it('overwork: long days leave too little, and work that overlaps training or sleep is said', () => {
    const long = person({work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '07:00', end: '19:00', commute: 60}})
    const c = on(long), out = sim(c, long)
    expect(out.outcomes.find(o => o.id === 'career.total').value).toBe(70)
    const left = out.outcomes.find(o => o.id === 'career.leftWorkDay')
    expect(left.value * 60).toBe(1440 - 480 - 720 - 120 - (c.train.days.includes(left.day) ? c.train.minutes : 0))
    expect(left.value * 60).toBeLessThan(CAREER_BOUNDS.leftMin)
    expect(out.flags[0].level).toBe('warn')
    expect(out.flags[0].text).toMatch(/^On \w+day, 8 h of sleep, work, the commute( and training)? leave (1 h|nothing) for everything else\. Hours like these get paid for out of sleep or training\.$/)
    // a session put inside work hours by hand (the check would refuse it)
    const clash = on(OFFICE)
    clash.train.at = '16:30'
    expect(sim(clash, OFFICE).flags).toEqual([{level: 'warn', path: 'train.at', text: 'Work or the commute overlaps training by 3 h a week.'}])
    const night = on(OFFICE)
    night.sleep.bed = '16:30'
    night.sleep.wake = '00:30'
    expect(sim(night, OFFICE).flags.map(f => f.path)).toContain('sleep.bed')
  })
  it('a course being taken is checked against the week and the self-investment budget', () => {
    const taken = {...COURSE, confirmed: true, status: 'accepted'}
    const c = on(OFFICE, {courses: [taken], 'areas.money.selfInvest': 150}), out = sim(c, OFFICE)
    const o = out.outcomes.find(x => x.id === 'career.course1')
    expect(o).toMatchObject({label: 'Course A', status: 'accepted', value: 72, unit: 'hours'})
    expect(o.worth).toMatchObject({fitsTime: true, fitsMoney: false, totalHours: 72, totalCost: 600, months: 2.8, monthsOfBudget: 4})
    expect(out.outcomes.find(x => x.id === 'career.courses').value).toBe(6)
    expect(out.flags).toEqual([{level: 'warn', path: 'areas.career.courses', text: 'Course A costs 600 over 2.8 months. Your self-investment budget is 150 a month.'}])
    expect(sim(on(OFFICE, {courses: [taken], 'areas.money.selfInvest': 200}), OFFICE).flags).toEqual([])
    // the week: 40 hours of coursework on top of 20 goal hours, in a week with 53 h 20 free
    const big = on(OFFICE, {goalHours: 20, courses: [{...taken, cost: 0, verify: [], hoursPerWeek: 40}]})
    expect(sim(big, OFFICE).flags).toEqual([{level: 'warn', path: 'areas.career.courses', text: 'Course A needs 40 h a week and your week has 33 h 20 free without it.'}])
    // two courses share the budget: A needs 200 a month over its 3 months, B 150 in its one.
    // Each is checked against what the other leaves, so 300 a month covers neither and 350 both
    const both = [taken, {...taken, name: 'Course B', cost: 150, weeks: 4}]
    expect(sim(on(OFFICE, {courses: both, 'areas.money.selfInvest': 300}), OFFICE).flags).toEqual([
      {level: 'warn', path: 'areas.career.courses', text: 'Course A costs 600 over 2.8 months. Your self-investment budget has 150 a month left after your other courses.'},
      {level: 'warn', path: 'areas.career.courses', text: 'Course B costs 150 over 0.9 months. Your self-investment budget has 100 a month left after your other courses.'},
    ])
    expect(sim(on(OFFICE, {courses: both, 'areas.money.selfInvest': 350}), OFFICE).flags).toEqual([])
  })
  it('a course being weighed: its arithmetic as an outcome, and what to confirm before paying', () => {
    const out = sim(on(OFFICE, {courses: [COURSE]}), OFFICE)
    expect(out.outcomes.find(x => x.id === 'career.course1')).toMatchObject({status: 'weighing', worth: {fitsTime: true, totalHours: 72}})
    expect(out.outcomes.some(x => x.id === 'career.courses')).toBe(false)
    expect(out.flags).toEqual([{level: 'note', path: 'areas.career.courses', text: 'Before paying for Course A, confirm: Current price; Start date.'}])
  })
  it('works out the week itself when no budget is passed, and gives the same answer', () => {
    const c = on(OFFICE, {goalHours: 20, courses: [{...COURSE, cost: 0, verify: [], hoursPerWeek: 40, status: 'accepted'}]})
    expect(A.simulate(c, {person: OFFICE, today: MON})).toEqual(A.simulate(c, {person: OFFICE, today: MON, budget: weekBudget(c, OFFICE, {from: MON})}))
  })
})

describe('career: review', () => {
  const live = set => { startEngine(); return on(state.engine.person, set) }
  it('goal hours that are not happening: half as many', () => {
    const c = live({goalHours: 3})                                     // planned on Saturdays and Sundays
    expect(A.review(c, state)).toEqual([])                              // no step ticked at all: not ticking is not skipping
    state.done = Object.fromEntries(['2026-11-29', '2026-11-28', '2026-11-22', '2026-11-21'].map(k => [k, {wake: 'd'}]))
    expect(A.review(c, state)).toEqual([{
      title: '1 h 30 a week on your goal, not 3 h',
      why: 'Your goal hours were ticked on 0 of the last 4 days they were planned and you ticked other steps. Hours you keep count for more than hours you plan. Raise it again once these hold.',
      ops: [{path: 'areas.career.goalHours', to: 1.5}],
    }])
    expect(checkChanges(A.review(c, state)[0].ops, c, state.engine.person).ok).toBe(true)
    Object.assign(state.done['2026-11-28'], {'career-goal': 'd'})
    Object.assign(state.done['2026-11-29'], {'career-goal': 'd'})
    expect(A.review(c, state)).toEqual([])                              // two of four: it holds
  })
  it('work running over, logged: the goal hours on top are halved', () => {
    const c = live({goalHours: 2})
    state.done = {'2026-11-28': {'career-goal': 'd'}, '2026-11-29': {'career-goal': 'd'}, '2026-11-21': {'career-goal': 'd'}}
    for (const [k, v] of [['2026-11-27', 1], ['2026-11-26', 0], ['2026-11-25', 1], ['2026-11-24', 3], ['2026-11-23', 2]]) state.log[k].workend = v
    expect(A.review(c, state)).toEqual([{
      title: '1 h a week on your goal while work runs over',
      why: 'You logged work running over by an hour or more on 3 of the last 5 days you answered, about 5 h 30 in all. The 2 h planned on top of that is unlikely to hold. Raise it again when work is back inside its hours.',
      ops: [{path: 'areas.career.goalHours', to: 1}],
    }])
    state.log['2026-11-27'].workend = 3
    expect(A.review(c, state)).toEqual([])                              // over on two days only
  })
  it('nothing without goal hours, at the smallest amount, or with the area off', () => {
    expect(A.review(live(), state)).toEqual([])
    expect(A.review(live({goalHours: .5}), state)).toEqual([])
    const off = live({goalHours: 3})
    off.areas.career.on = false
    expect(A.review(off, state)).toEqual([])
  })
})

describe('career: shots', () => {
  const week = (c, p = OFFICE) => [1, 2, 3, 4, 5, 6, 0].map(d => (A.blocks(c, d, p, {}).find(b => b.id === 'shot') || {minutes: 0}).minutes / 15)
  it('a weekly number, 0 to 20, checked like any other value', () => {
    expect(check('shots', 3.4)).toEqual({ok: true, value: 3})
    expect(check('shots', 0)).toEqual({ok: true, value: 0})
    expect(check('shots', 20)).toEqual({ok: true, value: 20})
    expect(check('shots', 21)).toEqual({ok: false, why: 'Between 0 and 20 shots a week.'})
    expect(check('shots', -1).ok).toBe(false)
    expect(check('shots', 'many').ok).toBe(false)
    expect(PATHS['areas.career.shots'].fmt(1)).toBe('1 shot a week')
    expect(PATHS['areas.career.shots'].fmt(0)).toBe('None')
  })
  it('spread over the work days, fifteen minutes to find for each; none while the area is off', () => {
    expect(week(on(OFFICE, {shots: 2}))).toEqual([1, 0, 1, 0, 0, 0, 0])            // Monday and Wednesday
    expect(week(on(OFFICE, {shots: 3}))).toEqual([1, 1, 0, 1, 0, 0, 0])
    expect(week(on(OFFICE, {shots: 7}))).toEqual([2, 1, 2, 1, 1, 0, 0])
    expect(week(on(OFFICE, {shots: 20}))).toEqual([4, 4, 4, 4, 4, 0, 0])
    expect(week(on(SHIFT, {shots: 2}), SHIFT)).toEqual([1, 0, 1, 0, 0, 0, 0])      // of the four shift days
    expect(week(on(FREE, {shots: 5}), FREE)).toEqual([1, 1, 1, 1, 1, 0, 0])        // no job: Monday to Friday
    expect(week(on(OFFICE))).toEqual([0, 0, 0, 0, 0, 0, 0])
    expect(week(cfg(OFFICE))).toEqual([0, 0, 0, 0, 0, 0, 0])                       // off: the default number claims nothing
    const b = weekBudget(on(OFFICE, {shots: 4}), OFFICE, {from: MON})
    expect(b.byArea.career).toBe(46)                                    // 45 and four quarter hours
    expect(b.over).toBe(0)
  })
  it('a step on the days one is planned; one tick is one shot, and a no still counts', () => {
    const c = on(OFFICE, {shots: 7})
    expect(A.steps(c, '2026-11-30').map(s => s.id)).toEqual(['career-start', 'career-stop', 'career-week', 'career-shot'])
    expect(A.steps(c, '2026-11-30')[3]).toEqual({
      id: 'career-shot', at: '11:30', label: 'Take 2 shots',
      do: '2 today: an application, a cold email, a pitch, or asking. Keep it short and send it. A no still counts.',
      why: 'Attempts that cost little and occasionally pay a great deal. Most miss, which is why the count is tracked and never the result.',
    })
    expect(A.steps(c, '2026-12-01')[2]).toMatchObject({id: 'career-shot', label: 'Take a shot', do: 'One today: an application, a cold email, a pitch, or asking. Keep it short and send it. A no still counts.'})
    expect(A.steps(c, '2026-12-05').map(s => s.id)).toEqual([])
    expect(A.steps(on(FREE, {shots: 1}), '2026-11-30', {person: FREE}).map(s => [s.id, s.at])).toEqual([['career-week', '08:15'], ['career-shot', '11:30']])
    expect(A.fieldDefs.shots).toEqual({t: 'Shots taken', step: 1, unit: 'shot'})
    expect(A.done['career-shot']).toEqual({field: 'shots', value: 1, skip: 0, area: 'career'})
  })
  it('the KPI is a shot taken today; the week’s count against the number is review’s', () => {
    const k = A.kpis.find(x => x.id === 'career-shots')
    expect(k).toMatchObject({t: 'Shot taken', unit: 'shot', from: {field: 'shots'}, area: 'career'})
    expect(k.target(on(OFFICE, {shots: 4}))).toBe(1)                    // a day counts when one was taken
    expect(k.target(on(OFFICE))).toBeNull()                             // none planned: not offered
    expect(A.kpis.find(x => x.id === 'career-stop').target(on(OFFICE))).toBe(3)
    expect(A.kpis.find(x => x.id === 'career-stop').target(on(FREE))).toBeNull()
  })
  it('simulate counts attempts and assumes nothing about how many land', () => {
    const out = A.simulate(on(OFFICE, {shots: 3}), {person: OFFICE, today: MON, weeks: 4})
    expect(out.outcomes.find(o => o.id === 'career.shots')).toEqual({id: 'career.shots', label: 'Shots a week', value: 3, unit: 'attempts'})
    expect(out.outcomes.find(o => o.id === 'career.shotsYear')).toEqual({
      id: 'career.shotsYear', label: 'Attempts in a year at this rate', value: 156, unit: 'attempts',
      text: '3 a week is 156 attempts in a year. Most will miss; nothing is assumed about how many land, and a no is counted like any other.',
    })
    expect(out.series).toEqual({shots: [3, 6, 9, 12]})
    expect(JSON.stringify(out)).not.toMatch(/success|offer|reply rate|%/i)
    expect(A.simulate(on(OFFICE), {person: OFFICE, today: MON}).outcomes.some(o => o.id.startsWith('career.shot'))).toBe(false)
  })
  it('review looks only at the count: none in two weeks halves the number, the number met twice raises it by one', () => {
    startEngine()
    const c = on(state.engine.person, {shots: 4})
    expect(A.review(c, state)).toEqual([{
      title: '2 shots a week, not 4',
      why: 'You logged no shots in the last 2 weeks against 4 a week planned. One you send beats 4 you plan. Only the count is looked at: a no would have counted.',
      ops: [{path: 'areas.career.shots', to: 2}],
    }])
    state.log['2026-11-25'].shots = 1
    expect(A.review(c, state)).toEqual([])                              // one taken: nothing to change
    for (const [k, v] of [['2026-11-27', 2], ['2026-11-24', 1], ['2026-11-20', 3], ['2026-11-17', 1]]) state.log[k].shots = v
    expect(A.review(c, state)).toEqual([{
      title: '5 shots a week, not 4',
      why: 'You logged 4 and 4 shots in the last two weeks against 4 a week planned. One more a week keeps it a stretch. Only the count is looked at, never what came back.',
      ops: [{path: 'areas.career.shots', to: 5}],
    }])
    expect(A.review(on(state.engine.person, {shots: 20}), state)).toEqual([])        // already at the most
    expect(A.review(on(state.engine.person, {shots: 1}), {log: {}, done: {}})).toEqual([])   // no logs to go by
    // with goal hours slipping too, both are proposed: the goal first
    state.done = Object.fromEntries(['2026-11-29', '2026-11-28', '2026-11-22', '2026-11-21'].map(k => [k, {wake: 'd'}]))
    expect(A.review(on(state.engine.person, {shots: 4, goalHours: 3}), state).map(p => p.ops[0].path)).toEqual(['areas.career.goalHours', 'areas.career.shots'])
  })
  it('the play starts the number for the person’s pace, and says most shots miss', () => {
    const p = A.plays.find(x => x.id === 'career-shots'), c = on(OFFICE)
    expect(p.benefit).toBe('An application, a cold email, a pitch, asking: attempts that cost little and occasionally pay a great deal. Most miss, which is why the count is what is tracked, and a no counts as one done.')
    expect(p.start(c, OFFICE)).toEqual([{path: 'areas.career.shots', to: 2}])
    expect(p.start(c, person({pace: 'hard'}))).toEqual([{path: 'areas.career.shots', to: 3}])
    expect(p.start(cfg(OFFICE), OFFICE)).toEqual([{path: 'areas.career.on', to: true}])      // the default number is already there
    expect(p.on(c)).toBe(false)
    expect(p.on(on(OFFICE, {shots: 2}))).toBe(true)
    expect(p.accrues(on(OFFICE, {shots: 5}))).toEqual({unit: 'shots', per: 'week', amount: 5})
  })
})

describe('career: plays', () => {
  it('one priority a week; fixed hours on the goal; and each course still being weighed', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.first, p.lasts, p.evidence])).toEqual([['career-priority', 10, 7, 'holds', 'l'], ['career-goal-hours', 180, 28, 'compounds', 'l'], ['career-shots', 30, 28, 'holds', 'l']])
    const c = cfg(OFFICE), goal = A.plays[1]
    expect(A.plays[0].start(c)).toEqual([{path: 'areas.career.on', to: true}])
    expect(goal.start(c)).toEqual([{path: 'areas.career.on', to: true}, {path: 'areas.career.goalHours', to: 3}])
    expect(goal.on(c)).toBe(false)
    const started = checkChanges(goal.start(c), c, OFFICE).config
    expect(goal.on(started)).toBe(true)
    expect(goal.accrues(started)).toEqual({unit: 'minutes', per: 'week', amount: 180})
    expect(goal.accrues(setPath(started, 'areas.career.goalHours', 5))).toEqual({unit: 'minutes', per: 'week', amount: 300})
    expect(goal.benefit).toMatch(/an inference from research on childhood.*promises nothing/)
    expect(A.playsFor(c).map(p => p.id)).toEqual(['career-priority', 'career-goal-hours', 'career-shots'])
    expect(A.playsFor(on(OFFICE, {courses: [COURSE]})).map(p => [p.id, p.kind])).toEqual([['career-priority', undefined], ['career-goal-hours', undefined], ['career-shots', undefined], ['career-course-1', 'course']])
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { courseCheck, coursesCheck, coursesOf, acceptedCourses, courseMinutes, worthIt, coursePlay, coursePlays, COURSE_BOUNDS } from './courses.js'
import './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)
const P = normProfile(PERSON)
// invented for the test: the engine holds no real course, provider or price
const COURSE = {
  name: 'Course A', provider: 'Provider X', unlocks: 'The credential my target role asks for', cost: 600, hoursPerWeek: 6, weeks: 12, firstBenefit: 4,
  alternatives: [{name: 'Free route B', cost: 0, hoursPerWeek: 5, weeks: 16}], verify: ['Current price', 'Start date', 'Accreditation where I want to use it'],
}
const FULL = {...COURSE, confirmed: false, status: 'weighing', days: []}
const withCourses = list => {
  const r = checkChanges([{path: 'areas.career.courses', to: list}], buildConfig(P, {now: NOW}), P)
  expect(r.dropped).toEqual([])
  return r.config
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('courseCheck', () => {
  it('accepts a course and fills in what was left out', () => {
    expect(courseCheck(COURSE)).toEqual({ok: true, value: FULL})
    expect(courseCheck({name: '  Course  A ', unlocks: 'A skill\nmy goal needs', cost: 0, hoursPerWeek: 2.3, weeks: 8.2}).value).toEqual({
      name: 'Course A', provider: '', unlocks: 'A skill my goal needs', cost: 0, hoursPerWeek: 2.5, weeks: 8, firstBenefit: 8,
      alternatives: [], verify: [], confirmed: false, status: 'weighing', days: [],
    })
    expect(courseCheck({...COURSE, days: [6, 0, 6], confirmed: true, status: 'accepted'}).value).toMatchObject({days: [0, 6], confirmed: true, status: 'accepted'})
  })
  it('refuses what is missing, out of range or not plain text', () => {
    const bad = o => courseCheck({...COURSE, ...o})
    expect(bad({name: ''})).toEqual({ok: false, why: 'A course needs a name.'})
    expect(bad({unlocks: undefined}).why).toMatch(/^Say what it unlocks/)
    expect(bad({name: 'A <b>course</b>'}).ok).toBe(false)
    expect(bad({provider: 'x'.repeat(81)}).why).toBe('Too long: 80 characters at most.')
    for (const o of [{cost: -1}, {cost: '600'}, {cost: 2e7}, {hoursPerWeek: 0}, {hoursPerWeek: 41}, {weeks: 0}, {weeks: 521}, {firstBenefit: -1}, {status: 'bought'}, {days: [7]}, {days: 'sat'}]) {
      expect(bad(o).ok, JSON.stringify(o)).toBe(false)
    }
    expect(bad({alternatives: new Array(5).fill({name: 'Other', cost: 0})}).why).toBe('4 at most.')
    expect(bad({alternatives: [{name: 'Other', cost: -5}]}).ok).toBe(false)
    expect(bad({alternatives: ['Other']}).ok).toBe(false)
    expect(bad({verify: new Array(7).fill('Price')}).why).toBe('6 at most.')
    expect(bad({verify: [5]}).ok).toBe(false)
    for (const v of [null, undefined, 'Course A', 5, []]) expect(courseCheck(v).ok).toBe(false)
  })
  it('anything with a price says what to verify, and is taken only once that is confirmed', () => {
    expect(courseCheck({...COURSE, verify: []}).why).toMatch(/^Anything with a price lists what to verify before paying/)
    expect(courseCheck({...COURSE, cost: 0, verify: []}).ok).toBe(true)
    expect(courseCheck({...COURSE, status: 'accepted'})).toEqual({ok: false, why: 'Confirm the price, the dates and the recognition first (what to verify), then take it.'})
    expect(courseCheck({...COURSE, status: 'accepted', confirmed: true}).ok).toBe(true)
    expect(courseCheck({...COURSE, cost: 0, verify: [], status: 'accepted'}).ok).toBe(true)        // free: nothing to pay, nothing to confirm
  })
  it('the list: five at most, no name twice; and it is the check of areas.career.courses', () => {
    expect(coursesCheck([COURSE])).toEqual({ok: true, value: [FULL]})
    expect(coursesCheck([])).toEqual({ok: true, value: []})
    expect(coursesCheck(new Array(6).fill(COURSE)).why).toBe(`${COURSE_BOUNDS.max} at most.`)
    expect(coursesCheck([COURSE, {...COURSE, name: 'course a'}]).why).toBe('Two courses have the same name.')
    expect(coursesCheck(COURSE).ok).toBe(false)
    expect(PATHS['areas.career.courses'].check([COURSE], buildConfig(P, {now: NOW}), P)).toEqual({ok: true, value: [FULL]})
    expect(PATHS['areas.career.courses'].check([{...COURSE, verify: []}], buildConfig(P, {now: NOW}), P).ok).toBe(false)
    expect(PATHS['areas.career.courses'].fmt([FULL, {...FULL, name: 'Course C', status: 'accepted'}])).toBe('Course A (weighing it), Course C (taking it)')
  })
})

describe('a course in the week', () => {
  it('its weekly hours are split over its days, to the minute', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(d => courseMinutes(FULL, d))).toEqual([51, 52, 52, 52, 51, 51, 51])
    expect([0, 1, 2, 3, 4, 5, 6].map(d => courseMinutes({...FULL, days: [0, 6]}, d))).toEqual([180, 0, 0, 0, 0, 0, 180])
    expect(courseMinutes(null, 1)).toBe(0)
  })
  it('coursesOf reads a definition no further than its shape; acceptedCourses are the ones being taken', () => {
    const c = withCourses([COURSE, {...COURSE, name: 'Course C', confirmed: true, status: 'accepted'}])
    expect(coursesOf(c).map(x => x.name)).toEqual(['Course A', 'Course C'])
    expect(acceptedCourses(c).map(x => x.name)).toEqual(['Course C'])
    expect(coursesOf({areas: {career: {courses: [null, 'x', {name: 'No hours'}, {name: 5, hoursPerWeek: 2, weeks: 3}]}}})).toEqual([])
    for (const d of [null, {}, {areas: {career: {courses: 'x'}}}]) expect(coursesOf(d)).toEqual([])
  })
})

describe('worthIt: only what can be counted', () => {
  it('a 12-week course at 6 hours a week and 600, against 150 a month and 10 free hours', () => {
    expect(worthIt(FULL, {budget: 150, freeHoursPerWeek: 10})).toEqual({
      fitsTime: true,
      fitsMoney: false,               // 600 against 3 months of 150
      totalHours: 72, totalCost: 600,
      months: 2.8,                    // 12 ÷ (52 ÷ 12)
      monthsOfBudget: 4,
      alternatives: [{name: 'Free route B', totalHours: 80, totalCost: 0}],
      notes: [
        '6 h a week for 12 weeks: 72 hours in all, about 2.8 months.',
        'It costs 600: 4 months of your self-investment budget of 150 a month, more than the 3 months it runs.',
        'First usable benefit after about 4 weeks, as estimated.',
        'Free route B is free (80 hours in all). If it gets you the same thing, it is the one to take.',
        'Before paying, confirm: Current price; Start date; Accreditation where I want to use it.',
      ],
    })
  })
  it('fits the money when the budget over the months it runs covers the price', () => {
    const w = worthIt({...FULL, confirmed: true}, {budget: 200, freeHoursPerWeek: 6})
    expect(w).toMatchObject({fitsTime: true, fitsMoney: true, monthsOfBudget: 3})
    expect(w.notes[1]).toBe('It costs 600: 3 months of your self-investment budget of 200 a month.')
    expect(w.notes.some(n => n.startsWith('Before paying'))).toBe(false)                  // already confirmed
  })
  it('does not fit the week when it needs more hours than are free', () => {
    const w = worthIt(FULL, {budget: 200, freeHoursPerWeek: 4.5})
    expect(w.fitsTime).toBe(false)
    expect(w.notes[1]).toBe('It needs 6 h a week and the week has 4 h 30 free.')
  })
  it('says what it could not check', () => {
    const w = worthIt(FULL)
    expect(w).toMatchObject({fitsTime: null, fitsMoney: null, monthsOfBudget: null, totalHours: 72, totalCost: 600})
    expect(w.notes).toContain('The free hours of your week are not known yet, so the time is not checked.')
    expect(w.notes).toContain('It costs 600. No self-investment budget is known, so the price is not checked against one.')
    const zero = worthIt(FULL, {budget: 0, freeHoursPerWeek: 10})
    expect(zero.fitsMoney).toBe(false)
    expect(zero.notes).toContain('It costs 600 and there is nothing in your self-investment budget for it.')
  })
  it('a free course always fits the money; with no alternative it says to compare one', () => {
    const w = worthIt({...FULL, cost: 0, verify: [], alternatives: [], firstBenefit: 0}, {budget: 0, freeHoursPerWeek: 6})
    expect(w).toMatchObject({fitsTime: true, fitsMoney: true, totalCost: 0, monthsOfBudget: 0, alternatives: []})
    expect(w.notes).toEqual([
      '6 h a week for 12 weeks: 72 hours in all, about 2.8 months.',
      'It is free.',
      'A first usable benefit is expected from the start, as estimated.',
      'No alternative has been compared yet. Compare at least one, a free one included, before deciding.',
    ])
  })
  it('a paid alternative is laid beside it; nothing judges which is better', () => {
    const w = worthIt({...FULL, alternatives: [{name: 'Route C', cost: 250, hoursPerWeek: 4, weeks: 10}, {name: 'Route D', cost: 0, hoursPerWeek: 0, weeks: 0}]}, {budget: 200, freeHoursPerWeek: 8})
    expect(w.alternatives).toEqual([{name: 'Route C', totalHours: 40, totalCost: 250}, {name: 'Route D', totalHours: 0, totalCost: 0}])
    expect(w.notes).toContain('Route C: 250, 40 hours in all.')
    expect(w.notes).toContain('Route D is free (hours not given). If it gets you the same thing, it is the one to take.')
    expect(JSON.stringify(w)).not.toMatch(/better|best|recommend|worth it/i)
  })
  it('never throws on what is not a course', () => {
    for (const v of [null, undefined, 'x', {}, {cost: 'a', hoursPerWeek: NaN, weeks: -3}]) {
      expect(worthIt(v, {budget: 100, freeHoursPerWeek: 5})).toMatchObject({totalHours: 0, totalCost: 0, months: 0, fitsTime: true, fitsMoney: true})
    }
  })
})

describe('a course as a play', () => {
  it('carries its own numbers, what the person says it unlocks, and no promise', () => {
    const p = coursePlay(FULL, 0)
    expect(p).toMatchObject({
      id: 'career-course-1', kind: 'course', t: 'Course A', size: 1,
      cost: {minutes: 360, money: 216.67, effort: 3},          // 600 over 12 weeks ÷ (52 ÷ 12) months
      first: 28, lasts: 'holds', evidence: 'l',
      verify: ['Current price', 'Start date', 'Accreditation where I want to use it'],
    })
    expect(p.benefit).toBe('You say it unlocks: The credential my target role asks for. That is your aim, not a promise: on average more schooling goes with higher earnings, and that says nothing about any one course.')
    expect(p.worth({budget: 200, freeHoursPerWeek: 6})).toEqual(worthIt(FULL, {budget: 200, freeHoursPerWeek: 6}))
    expect(p.accrues()).toEqual({unit: 'minutes', per: 'week', amount: 360})
  })
  it('starting one marks it as taken, and the gate refuses that until the price is confirmed', () => {
    const c = withCourses([COURSE]), plays = coursePlays(c)
    expect(plays.map(p => p.id)).toEqual(['career-course-1'])
    const ops = plays[0].start(c)
    expect(ops).toEqual([{path: 'areas.career.courses', to: [{...FULL, status: 'accepted'}]}])
    expect(checkChanges(ops, c, P).dropped).toEqual([{path: 'areas.career.courses', why: 'Confirm the price, the dates and the recognition first (what to verify), then take it.'}])
    const ok = withCourses([{...COURSE, confirmed: true}]), play = coursePlays(ok)[0]
    expect(play.on(ok)).toBe(false)
    const r = checkChanges(play.start(ok), ok, P)
    expect(r.ok).toBe(true)
    expect(acceptedCourses(r.config).map(x => x.name)).toEqual(['Course A'])
    expect(play.on(r.config)).toBe(true)
    expect(coursePlays(r.config)).toEqual([])                  // no longer something to weigh
    expect(play.start(r.config)).toEqual([])
  })
})

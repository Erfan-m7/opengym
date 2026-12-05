import { describe, it, expect } from 'vitest'
import {
  esc, pad, key, addDays, fromKey, monday, nice, TIME, sum, avg, sg, plural,
  days, clock, fmtTime, hm, toMin, dMin, score, liftTxt, liftStalled
} from './util.js'

// Expected values were read from the prototype (the prototype's app_a.js) running in a browser.

describe('date keys', () => {
  it('key is the local calendar day, zero padded', () => {
    expect(key(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(key(new Date(2026, 10, 30, 0, 0))).toBe('2026-11-30')
  })
  it('fromKey round-trips and lands on local midnight', () => {
    expect(key(fromKey('2026-02-28'))).toBe('2026-02-28')
    const d = fromKey('2026-11-30')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 10, 30, 0])
  })
  it('addDays crosses month ends and does not mutate', () => {
    const d = new Date(2026, 2, 1)
    expect(key(addDays(d, -1))).toBe('2026-02-28')
    expect(key(addDays(d, 31))).toBe('2026-04-01')
    expect(key(d)).toBe('2026-03-01')
  })
  it('monday gives the Monday of the week, Sunday belonging to the week before', () => {
    expect(key(monday(new Date(2026, 10, 29)))).toBe('2026-11-23')   // a Sunday
    expect(key(monday(new Date(2026, 10, 30)))).toBe('2026-11-30')   // a Monday
    expect(key(monday(new Date(2026, 11, 3)))).toBe('2026-11-30')
  })
  it('days lists n keys ending at e, newest first', () => {
    expect(days('2026-03-02', 4)).toEqual(['2026-03-02', '2026-03-01', '2026-02-28', '2026-02-27'])
    expect(days('2026-03-02', 0)).toEqual([])
  })
  it('nice formats a key in the local language', () => {
    expect(nice('2026-11-30')).toBe(new Date(2026, 10, 30).toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short'}))
    expect(nice('2026-11-30', {day: 'numeric'})).toBe('30')
  })
})

describe('clock helpers', () => {
  it('TIME accepts HH:MM only', () => {
    expect(TIME.test('07:05')).toBe(true)
    expect(TIME.test('7:05')).toBe(false)
    expect(TIME.test('')).toBe(false)
  })
  it('clock moves a time back and wraps past midnight', () => {
    expect(clock('23:00', 540)).toEqual({min: 840, txt: '2:00 pm', hhmm: '14:00'})
    expect(clock('00:10', 30)).toEqual({min: 1420, txt: '11:40 pm', hhmm: '23:40'})
    expect(clock('23:00', -150)).toEqual({min: 90, txt: '1:30 am', hhmm: '01:30'})
  })
  it('fmtTime is a 12-hour clock', () => {
    expect(fmtTime(0)).toBe('12:00 am')
    expect(fmtTime(720)).toBe('12:00 pm')
    expect(fmtTime(805)).toBe('1:25 pm')
  })
  it('hm writes decimal hours as hours and minutes', () => {
    expect(hm(7.847222222222222)).toBe('7 h 51')
    expect(hm(8)).toBe('8 h 00')
  })
  it('toMin and dMin measure on a 24-hour circle', () => {
    expect(toMin('07:05')).toBe(425)
    expect(dMin('01:10', '23:00')).toBe(130)
    expect(dMin('22:45', '23:00')).toBe(-15)
    expect(dMin('11:00', '23:00')).toBe(-720)
  })
})

describe('small formatters', () => {
  it('pad, sum, avg', () => {
    expect(pad(7)).toBe('07')
    expect(sum([1, 2, 3.5])).toBe(6.5)
    expect(avg([])).toBe(0)
    expect(avg([2, 4])).toBe(3)
  })
  it('sg signs with a true minus', () => {
    expect(sg(0.214)).toBe('+0.21')
    expect(sg(-0.2)).toBe('−0.20')
    expect(sg(0)).toBe('+0.00')
  })
  it('plural', () => {
    expect(plural(1, 'day')).toBe('1 day')
    expect(plural(0, 'day')).toBe('0 days')
  })
  it('esc covers the five HTML characters', () => {
    expect(esc('<b a="1">Tom & \'Jo\'</b>')).toBe('&lt;b a=&quot;1&quot;&gt;Tom &amp; &#39;Jo&#39;&lt;/b&gt;')
    expect(esc(5)).toBe('5')
  })
})

describe('lift rows', () => {
  it('score estimates strength, or counts reps without weight', () => {
    expect(score({kg: 60, reps: 8})).toBe(76)
    expect(score({kg: 0, reps: 9})).toBe(9)
  })
  it('liftTxt', () => {
    expect(liftTxt({kg: 45, reps: 8, sets: 3})).toBe('45 kg × 8 × 3 sets')
    expect(liftTxt({kg: 45, reps: 8, sets: 3}, 1)).toBe('45 kg × 8')
    expect(liftTxt({kg: 0, reps: 7, sets: 3})).toBe('7 reps × 3 sets')
    expect(liftTxt({nokg: 1, reps: 10})).toBe('3 × 10, no weight')
  })
  it('liftStalled needs three sessions of one exercise at one weight with no rep gain', () => {
    const r = (ex, kg, reps, x) => ({ex, kg, reps, ...x})
    expect(liftStalled([r('A', 40, 8), r('A', 40, 8), r('A', 40, 8)])).toBe(true)
    expect(liftStalled([r('A', 40, 8), r('A', 40, 8), r('A', 40, 9)])).toBe(false)
    expect(liftStalled([r('A', 40, 8), r('A', 40, 8, {dl: 1}), r('A', 40, 8)])).toBe(false)   // deload in the run
    expect(liftStalled([r('B', 40, 8), r('A', 40, 8), r('A', 40, 8)])).toBe(false)             // exercise changed
    expect(liftStalled([])).toBe(false)
  })
})

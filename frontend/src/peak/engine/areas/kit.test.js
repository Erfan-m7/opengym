import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { AREAS, area, STEP_ID, PLAY_ID, FIELD_ID, CORE_FIELD_IDS } from './index.js'
import { FIRST } from './plays8.js'
import {
  text, num, bool, dow, dows, oneOf, time, anyTime, date, money, list, slot, slotAt, hard, shareOn, readDate, asDate, monthsBetween, daysBetween,
  nthOf, today, times, hTxt, mTxt, past, lastOn, busiestDow, used, reviewDay, dayOptions, workOn,
} from './kit.js'
import { buildConfig, checkChanges, PATHS, setPath } from '../config.js'
import { normProfile } from '../person.js'
import { KINDS, scheduleFor, weekBudget } from '../schedule.js'
import { addDays, key, fromKey } from '../../util.js'
import { PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const NEW = ['health', 'learning', 'comms', 'ai', 'career', 'money', 'home', 'community', 'direction', 'leisure']
// one person who has answered every area
const ANSWERS = {
  health: {doctor: '2024-03', dentist: '2026-06-10', routines: ['Physio stretches 07:45', 'Inhaler 2 puffs evening'], injury: 'left knee'},
  learning: {what: 'Statistics', minutes: 30, method: 'reread'},
  comms: {coming: 'Team talk', comingOn: '2026-12-03', feedback: 'ai'},
  ai: {handover: ['Meeting notes', 'First drafts'], approved: 'no'},
  career: {kind: 'job', goal: 'Ship the portfolio.', goalBy: '2027-06-01', goalNeeds: 120, satisfaction: 3},
  money: {income: 3000, fixed: 1400, spending: 900, savings: 2500, debts: 1000, goal: 'A laptop', goalAmount: 4000, goalBy: '2027-03-01', selfBudget: 150},
  home: {living: 'shared', share: 'me', tasks: ['Laundry', 'Bins']},
  community: {group: 'Run club', often: 'fortnight'},
  direction: {values: ['Honesty'], goal1: 'Run a 10 k', goal1By: '2027-04-01'},
  leisure: {fun: ['Guitar'], rest: ['A long walk']},
}
const PLAIN = normProfile(PERSON)
const RICH = normProfile({...PERSON, areas: ANSWERS})
const cfg = p => buildConfig(p, {now: NOW})
const allOn = p => { const c = cfg(p); for (const id of NEW) setPath(c, `areas.${id}.on`, true); return c }
// the step ids the day plan itself uses (peak/char.js): an area's step may not take one
const CORE_STEPS = ['wake', 'out', 'skin', 'breakfast', 'snack2', 'train', 'focus', 'focus2', 'read', 'lunch', 'caf', 'dip', 'snack', 'social', 'drinks', 'money', 'dinner', 'wind', 'phone', 'bed']
const GARBAGE = [undefined, null, NaN, Infinity, -1, 1e12, '', 'x', '<b>x</b>', true, {}, [], [null], [{}], {t: '<i>'}, () => 1, '25:99', '2026-02-30']

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('kit: checks', () => {
  it('text: cleaned, bounded, no angle brackets, empty only when allowed', () => {
    expect(text('  a\u0000b\n c  ', 10)).toEqual({ok: true, value: 'a b c'})
    expect(text('', 10)).toEqual({ok: false, why: 'Empty.'})
    expect(text('', 10, {empty: true})).toEqual({ok: true, value: ''})
    expect(text('abcdef', 5)).toEqual({ok: false, why: 'Too long: 5 characters at most.'})
    expect(text('a <b>', 10)).toEqual({ok: false, why: 'Plain text only.'})
    expect(text(5, 10).ok).toBe(false)
  })
  it('num: on its step, refused outside its range', () => {
    expect(num(12.4, {lo: 5, hi: 30, step: 5})).toEqual({ok: true, value: 10})
    expect(num(2.26, {lo: 0, hi: 40, step: .5})).toEqual({ok: true, value: 2.5})
    expect(num(31, {lo: 5, hi: 30, step: 5})).toEqual({ok: true, value: 30})                 // rounded to its step first, as config.js does
    expect(num(33, {lo: 5, hi: 30, step: 5}, 'minutes')).toEqual({ok: false, why: 'Between 5 and 30 minutes.'})
    for (const v of ['5', null, NaN, Infinity]) expect(num(v, {lo: 0, hi: 9}).ok).toBe(false)
  })
  it('bool, dow, dows, oneOf', () => {
    expect(bool(false)).toEqual({ok: true, value: false})
    expect(bool(0).ok).toBe(false)
    expect(dow(6)).toEqual({ok: true, value: 6})
    for (const v of [7, -1, 1.5, '1', null]) expect(dow(v).ok).toBe(false)
    expect(dow(null, {none: true})).toEqual({ok: true, value: null})
    expect(dows([5, 1, 5, 0])).toEqual({ok: true, value: [0, 1, 5]})
    expect(dows([], {min: 1}).ok).toBe(false)
    expect(dows([7]).ok).toBe(false)
    expect(dows('1').ok).toBe(false)
    expect(oneOf('week', ['week', 'month'])).toEqual({ok: true, value: 'week'})
    expect(oneOf('year', ['week', 'month'], 'frequency')).toEqual({ok: false, why: 'Not a known frequency.'})
  })
  it('time, anyTime, slot and date', () => {
    expect(time('7:05')).toEqual({ok: true, value: '07:05'})
    expect(time('24:00').ok).toBe(false)
    expect(time(null).ok).toBe(false)
    expect(time(null, {none: true})).toEqual({ok: true, value: null})
    expect(anyTime(null)).toEqual({ok: true, value: ''})
    expect(anyTime('')).toEqual({ok: true, value: ''})
    expect(anyTime('18:30')).toEqual({ok: true, value: '18:30'})
    expect(anyTime('evening').ok).toBe(false)
    expect(slot('evening')).toEqual({ok: true, value: 'evening'})
    expect(slot('9:00')).toEqual({ok: true, value: '09:00'})
    expect(slot('night').ok).toBe(false)
    expect(date('2026-12-03')).toEqual({ok: true, value: '2026-12-03'})
    for (const v of ['2026-02-30', '2026-12', '03/12/2026', 20261203, null]) expect(date(v).ok).toBe(false)
    expect(asDate('2026-02-29')).toBe('')
    expect(readDate('2024-03')).toBe('2024-03-01')
    expect(readDate(' 2026-06-10 ')).toBe('2026-06-10')
    expect(readDate('June')).toBe('')
  })
  it('money and list', () => {
    expect(money(12.345)).toEqual({ok: true, value: 12.35})
    expect(money(-1).ok).toBe(false)
    expect(money(2e7).ok).toBe(false)
    expect(money('12').ok).toBe(false)
    expect(list([1, 2], 3, x => num(x, {lo: 0, hi: 9}))).toEqual({ok: true, value: [1, 2]})
    expect(list([1, 2, 3, 4], 3, x => num(x, {lo: 0, hi: 9}))).toEqual({ok: false, why: '3 at most.'})
    expect(list([1, 99], 3, x => num(x, {lo: 0, hi: 9})).ok).toBe(false)
    expect(list('x', 3, x => bool(x)).ok).toBe(false)
  })
  it('dayOptions: the weekdays as a choice, Monday first', () => {
    expect(dayOptions()().map(o => o.id)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(dayOptions({none: true})()[0]).toEqual({id: null, t: 'None'})
  })
})

describe('kit: clock and calendar', () => {
  const c = cfg(PLAIN)                         // wake 07:30, bed 23:30
  it('times: Today’s own wake and bed, else the definition’s night, else a default', () => {
    expect(times(c, MON)).toEqual({wake: '07:30', bed: '23:30'})
    expect(times(c, MON, {wake: '08:10', bed: '00:05'})).toEqual({wake: '08:10', bed: '00:05'})
    expect(times({}, MON)).toEqual({wake: '07:00', bed: '23:00'})
  })
  it('slots are placed against waking and bed; a clock time stays; only a clock time is hard', () => {
    expect(slotAt('morning', c, MON)).toBe('08:15')
    expect(slotAt('midday', c, MON)).toBe('13:30')
    expect(slotAt('evening', c, MON)).toBe('21:00')
    expect(slotAt('06:40', c, MON)).toBe('06:40')
    expect(hard('06:40')).toBe('06:40')
    expect(hard('evening')).toBeNull()
  })
  it('workOn: the planned hours of a weekday, across midnight too', () => {
    expect(workOn(c, 1)).toEqual({start: '09:00', end: '17:00', minutes: 480})
    expect(workOn(c, 6)).toBeNull()
    expect(workOn({day: {work: {days: [1], start: '22:00', end: '06:00'}}}, 1).minutes).toBe(480)
    expect(workOn({}, 1)).toBeNull()
  })
  it('shareOn splits a weekly total over its days, to the minute', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(d => shareOn(360, [], d))).toEqual([51, 52, 52, 52, 51, 51, 51])      // 6 h over seven days, odd minutes from Monday
    expect([0, 1, 2, 3, 4, 5, 6].map(d => shareOn(180, [6, 0], d))).toEqual([90, 0, 0, 0, 0, 0, 90])
    expect(shareOn(0, [1], 1)).toBe(0)
    expect(shareOn(NaN, [1], 1)).toBe(0)
  })
  it('dates: months and days between, the nth weekday of a month, today', () => {
    expect(monthsBetween('2024-03-01', MON)).toBe(32)
    expect(monthsBetween('2026-06-10', MON)).toBe(5)
    expect(monthsBetween('2025-11-30', MON)).toBe(12)
    expect(monthsBetween('2025-12-01', MON)).toBe(11)
    expect(daysBetween(MON, '2026-12-03')).toBe(3)
    expect(nthOf('2026-12-06')).toBe(1)                        // the first Sunday of December
    expect(nthOf('2026-12-13')).toBe(2)
    expect(today()).toBe(MON)
    expect(today({today: '2026-12-25'})).toBe('2026-12-25')
    expect(today({day: '2026-12-26'})).toBe('2026-12-26')
    expect(today({now: new Date(2027, 0, 2)})).toBe('2027-01-02')
  })
  it('hours and minutes as text', () => {
    expect(hTxt(3)).toBe('3 h')
    expect(hTxt(1.5)).toBe('1 h 30')
    expect(mTxt(45)).toBe('45 minutes')
    expect(mTxt(1)).toBe('1 minute')
    expect(mTxt(90)).toBe('1 h 30')
  })
  it('the logs: past days, the last of a weekday, days in use, the busiest weekday', () => {
    expect(past(MON, 3)).toEqual(['2026-11-29', '2026-11-28', '2026-11-27'])
    expect(lastOn(MON, 0, 2)).toEqual(['2026-11-29', '2026-11-22'])
    expect(lastOn(MON, 1, 1)).toEqual(['2026-11-23'])
    const s = {done: {'2026-11-25': {wake: 'd', bed: 'd'}, '2026-11-24': {wake: 'd'}, '2026-11-23': {wake: 's'}}, log: {'2026-11-22': {mood: 3}}}
    expect(['2026-11-25', '2026-11-23', '2026-11-22', '2026-11-21'].map(k => used(s, k))).toEqual([true, false, true, false])
    expect(busiestDow(s, MON)).toBe(3)                          // Wednesday the 25th: two ticks
    expect(busiestDow(s, MON, [3])).toBe(2)
    expect(busiestDow({}, MON)).toBeNull()
    expect(reviewDay({}, {})).toBe(MON)
    expect(reviewDay({now: '2026-12-07'})).toBe('2026-12-07')
    expect(reviewDay({}, {now: new Date(2026, 11, 8)})).toBe('2026-12-08')
  })
})

describe('the ten areas, every face', () => {
  it('are built, off by default, and say where they stop', () => {
    for (const id of NEW) {
      const a = area(id)
      expect(a.built, id).toBe(true)
      expect(a.core).toBe(false)
      expect(a.defaults(PLAIN).on).toBe(false)
      expect(a.defaults(RICH).on).toBe(false)
      expect(a.limits).toMatch(/\.$/)
      expect(a.limits).not.toMatch(/[<>!]|undefined/)
    }
    expect(area('health').limits).toMatch(/organises care and never gives it/)
    expect(area('money').limits).toMatch(/No investment, tax, debt or product advice/)
    expect(area('career').limits).toMatch(/what to verify before paying\. No promised outcomes/)
  })
  it('model: a few answers each, as data the intake can ask for', () => {
    for (const id of NEW) {
      const a = area(id), rows = a.model(RICH)
      expect(Object.keys(a.modelDefs).length, id).toBeGreaterThan(0)
      expect(Object.keys(a.modelDefs).length).toBeLessThanOrEqual(9)
      expect(rows.map(r => r.id)).toEqual(Object.keys(a.modelDefs))
      for (const r of rows) {
        expect(r.t.length).toBeGreaterThan(2)
        expect(['number', 'text', 'choice', 'time', 'money', 'bool', 'list']).toContain(r.kind)
      }
      // what the person answered is what comes back
      for (const [k, v] of Object.entries(ANSWERS[id])) expect(rows.find(r => r.id === k).value, `${id}.${k}`).toEqual(v)
      expect(a.model(PLAIN).every(r => r.answered === false)).toBe(true)
    }
  })
  it('defaults pass their own checks, for someone who answered nothing and someone who answered everything', () => {
    for (const p of [PLAIN, RICH]) {
      const c = cfg(p)
      for (const id of NEW) {
        const a = area(id), d = a.defaults(p)
        expect(Object.keys(d).filter(k => k !== 'on').sort(), id).toEqual(Object.keys(a.paths).sort())
        for (const [k, v] of Object.entries(d)) {
          if (k === 'on') continue
          const r = PATHS[`areas.${id}.${k}`].check(v, c, p)
          expect(r, `areas.${id}.${k}`).toEqual({ok: true, value: v})          // accepted, and already normalised
        }
        expect(c.areas[id]).toEqual(d)                                          // so the definition holds every one
      }
    }
  })
  it('every path has a label, a hint, a format, and a check that never throws', () => {
    const c = cfg(RICH)
    for (const id of NEW) {
      for (const [k, d] of Object.entries(area(id).paths)) {
        const path = `areas.${id}.${k}`, P = PATHS[path]
        expect(P.area).toBe(id)
        expect(d.label.length, path).toBeGreaterThan(2)
        expect(d.hint.length, path).toBeGreaterThan(5)
        expect(typeof P.fmt(c.areas[id][k])).toBe('string')
        expect(P.fmt(c.areas[id][k])).not.toMatch(/undefined|NaN|\[object/)
        if (d.options) for (const o of d.options()) expect(o).toEqual({id: o.id, t: expect.any(String)})
        if (d.why) expect(typeof d.why === 'function' ? d.why(c.areas[id][k], RICH) : d.why).toMatch(/\.$/)
        for (const v of GARBAGE) {
          const r = P.check(v, c, RICH)
          expect(r.ok === true || (r.ok === false && typeof r.why === 'string' && r.why.length > 0), `${path} ← ${String(v)}`).toBe(true)
        }
        expect(P.check('<b>x</b>', c, RICH).ok).toBe(false)
        expect(P.check(undefined, c, RICH).ok).toBe(false)
        expect(c.why[path]).toMatch(/\.$/)                                      // a new definition gives a reason for each
      }
    }
  })
  it('off, an area claims no time (work and the commute are always Career’s), projects nothing and proposes nothing', () => {
    const c = cfg(RICH)
    for (const id of NEW) {
      const a = area(id)
      for (let d = 0; d < 7; d++) {
        const b = a.blocks(c, d, RICH, {day: MON})
        expect(b.filter(x => !['work', 'commute'].includes(x.kind)), id).toEqual([])
      }
      expect(a.simulate(c, {})).toEqual({flags: []})
      expect(a.simulate(c, {weeks: 12, person: RICH, budget: weekBudget(c, RICH, {from: MON})})).toEqual({flags: []})
      expect(a.review(c, {})).toEqual([])
    }
  })
  it('on, the blocks of a week are sane and the week still adds up with nothing lost', () => {
    for (const p of [PLAIN, RICH]) {
      const c = allOn(p)
      for (const id of NEW) {
        for (let i = 0; i < 35; i++) {
          const day = key(addDays(fromKey(MON), i)), d = fromKey(day).getDay()
          for (const b of area(id).blocks(c, d, p, {day})) {
            expect(KINDS, `${id} ${b.id}`).toContain(b.kind)
            expect(b.id).toMatch(/^[a-z][a-z0-9]*$/)
            expect(b.at === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(b.at)).toBe(true)
            expect(Number.isInteger(b.minutes) && b.minutes > 0 && b.minutes <= 600).toBe(true)
            expect(typeof b.t).toBe('string')
          }
        }
      }
      const b = weekBudget(c, p, {from: MON})
      expect(Object.values(b.minutes.byArea).reduce((x, y) => x + y, 0) + b.minutes.free).toBe(10080)
      expect(b.clashes).toEqual([])
      expect(b.over).toBe(0)
      for (let d = 0; d < 7; d++) expect(new Set(scheduleFor(c, p, d, {day: MON}).map(x => x.area + '/' + x.id)).size).toBe(scheduleFor(c, p, d, {day: MON}).length)
    }
  })
  it('steps are well formed, few, and no id is used twice in the app', () => {
    for (const p of [PLAIN, RICH]) {
      const c = allOn(p), seen = new Set()
      for (let i = 0; i < 35; i++) {
        const day = key(addDays(fromKey(MON), i)), ids = []
        for (const id of NEW) {
          const steps = area(id).steps(c, day, {person: p, dow: fromKey(day).getDay(), wake: c.sleep.wake, bed: c.sleep.bed})
          expect(steps.length, `${id} ${day}`).toBeLessThanOrEqual(6)
          for (const s of steps) {
            expect(Object.keys(s).sort()).toEqual(['at', 'do', 'id', 'label', 'why'])
            expect(s.id).toMatch(STEP_ID)
            expect(s.id.startsWith(id + '-'), s.id).toBe(true)
            expect(CORE_STEPS).not.toContain(s.id)
            expect(s.at).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
            expect(s.label.length > 2 && s.label.length <= 40, s.label).toBe(true)
            expect(s.do.length > 10 && s.do.length <= 200, s.do).toBe(true)
            expect(s.why.length > 10 && s.why.length <= 240, s.why).toBe(true)
            for (const t of [s.label, s.do, s.why]) expect(t).not.toMatch(/[<>!]|undefined|NaN|\[object/)
            expect(s.do).toMatch(/[.?]$/)
            expect(s.why).toMatch(/\.$/)
            ids.push(s.id)
            seen.add(s.id)
          }
          // without what Today passes, the definition's own night is enough; only a step that
          // needs the person's answers (an overdue visit to book) is missing
          const bare = area(id).steps(c, day).map(s => s.id)
          expect(bare).toEqual(steps.map(s => s.id).filter(x => !x.startsWith('health-book-')))
        }
        expect(new Set(ids).size, day).toBe(ids.length)
      }
      if (p === RICH) for (const id of NEW) expect([...seen].some(s => s.startsWith(id + '-')), id).toBe(true)      // every area asked for something in five weeks
    }
  })
  it('signals: one to three cheap fields each, and steps that tick them', () => {
    const all = []
    for (const id of NEW) {
      const a = area(id)
      expect(a.fields.length >= 1 && a.fields.length <= 3, id).toBe(true)
      expect(Object.keys(a.fieldDefs).sort()).toEqual(a.fields.slice().sort())            // none dropped by the registry
      for (const f of a.fields) {
        expect(f).toMatch(FIELD_ID)
        expect(CORE_FIELD_IDS).not.toContain(f)
        const d = a.fieldDefs[f]
        if (d.step) expect(d).toEqual({t: expect.any(String), step: 1, unit: expect.any(String)})      // a stepper: a count
        else expect(d.o.length >= 2 && d.o.length <= 5).toBe(true)
        expect(['day', 'week', 'month']).toContain(a.fieldEvery[f])
        all.push(f)
      }
      for (const [step, d] of Object.entries(a.done)) {
        expect(step === 'read' || step.startsWith(id + '-'), step).toBe(true)
        expect(a.fields).toContain(d.field)
        const values = a.fieldDefs[d.field].step ? [0, 1] : a.fieldDefs[d.field].o.map(o => o[0])
        expect(values).toContain(d.value)
        if (d.skip !== undefined) expect(values).toContain(d.skip)
      }
    }
    expect(new Set(all).size).toBe(all.length)
  })
  it('plays: priced, hedged, and what starting one changes passes the gate', () => {
    const ids = [], firsts = Object.values(FIRST)
    for (const id of NEW) {
      const a = area(id)
      expect(a.plays.length, id).toBeGreaterThan(0)
      for (const p of a.plays) {
        expect(p.id).toMatch(PLAY_ID)
        expect(p.id.startsWith(id + '-'), p.id).toBe(true)
        expect(p.area).toBe(id)
        expect(p.t.length > 5 && p.t.length <= 60).toBe(true)
        expect(Number.isInteger(p.cost.minutes) && p.cost.minutes >= 0).toBe(true)
        expect(p.cost.money === null || p.cost.money === 0).toBe(true)                    // free, or a price the person checks: none is invented
        expect([1, 2, 3]).toContain(p.cost.effort)
        expect([1, 2]).toContain(p.size)
        expect(p.benefit).toMatch(/\.$/)
        expect(p.benefit.length).toBeLessThanOrEqual(260)
        expect(p.benefit + p.t).not.toMatch(/[<>!]|guaranteed|will earn|will get you|promotion|salary|proven/i)
        expect(firsts).toContain(p.first)
        expect(['fades', 'holds', 'compounds']).toContain(p.lasts)
        expect(['w', 'l']).toContain(p.evidence)
        if (p.field) expect(a.fields).toContain(p.field)
        for (const person of [PLAIN, RICH]) {
          const c = cfg(person), ops = p.start(c, person)
          expect(Array.isArray(ops)).toBe(true)
          if (ops.length) {
            const r = checkChanges(ops, c, person)
            expect(r.dropped, p.id).toEqual([])
            expect(r.ok).toBe(true)
            expect(r.changes).toEqual(ops)                                                // already normalised
            expect(p.start(r.config, person), p.id).toEqual([])                          // and starting it twice changes nothing more
            if (p.on) expect(typeof p.on(r.config, {engine: {person}})).toBe('boolean')
          }
          if (p.on) expect(typeof p.on(c, {})).toBe('boolean')
          if (p.accrues) {
            const x = p.accrues(c, person)
            if (x !== null) {
              expect(['minutes', 'money', 'shots']).toContain(x.unit)
              expect(['day', 'week', 'month']).toContain(x.per)
              expect(Number.isFinite(x.amount) && x.amount > 0).toBe(true)
            }
          }
        }
        ids.push(p.id)
      }
    }
    expect(new Set(ids).size).toBe(ids.length)
    // only what the guide grades as holding up is graded so: the two study techniques
    expect(AREAS.flatMap(a => (NEW.includes(a.id) ? a.plays : [])).filter(p => p.evidence === 'w').map(p => p.id)).toEqual(['learning-recall', 'learning-space'])
  })
  it('KPIs: one or two lead measures each, read from a signal or a step of the area', () => {
    const c = allOn(RICH), ids = []
    for (const id of NEW) {
      const a = area(id), steps = new Set()
      for (let i = 0; i < 35; i++) for (const s of a.steps(c, key(addDays(fromKey(MON), i)), {person: RICH})) steps.add(s.id)
      expect(a.kpis.length >= 1 && a.kpis.length <= 2, id).toBe(true)
      for (const k of a.kpis) {
        expect(k.id.startsWith(id + '-'), k.id).toBe(true)
        expect(k.id).toMatch(/^[a-z][a-z0-9-]{2,23}$/)
        expect(k.t.length > 3 && k.t.length <= 40).toBe(true)
        expect(typeof k.unit).toBe('string')
        expect(k.area).toBe(id)
        expect(Object.keys(k.from)).toHaveLength(1)
        if (k.from.field) expect(a.fields).toContain(k.from.field)
        else expect([...steps]).toContain(k.from.step)
        const t = k.target(c)
        expect(t === true || (Number.isFinite(t) && t > 0), k.id).toBe(true)
        expect(k.t).not.toMatch(/earn|saved|weight|promot|result|income/i)                // a lead measure, never an outcome
        const none = k.target(null)                                                       // no definition: no target, or one that needs none
        expect(none === null || none === true || Number.isFinite(none), k.id).toBe(true)
        ids.push(k.id)
      }
    }
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(['health-care', 'learning-study', 'learning-recall', 'comms-wrote', 'comms-spoke', 'ai-task', 'career-shots', 'career-stop', 'money-check', 'money-budget', 'home-chores', 'community-went', 'direction-look', 'leisure-fun'])
  })
  it('simulate: pure, tolerant of a missing context, and every flag points at a real value', () => {
    for (const p of [PLAIN, RICH]) {
      const c = allOn(p), snap = JSON.stringify(c), budget = weekBudget(c, p, {from: MON})
      for (const id of NEW) {
        const a = area(id)
        for (const ctx of [{weeks: 12, person: p, config: c, budget, model: {}, today: MON}, {person: p}, {}, undefined]) {
          const out = a.simulate(c, ctx)
          expect(Array.isArray(out.flags), id).toBe(true)
          for (const f of out.flags) {
            expect(['block', 'warn', 'note']).toContain(f.level)
            expect(PATHS, f.path).toHaveProperty([f.path])
            expect(f.text).toMatch(/\.$/)
            expect(f.text).not.toMatch(/[<>!]|undefined|NaN/)
            if (f.fix) expect(checkChanges(f.fix, c, p).ok, `${id}: ${f.text}`).toBe(true)
          }
          for (const o of out.outcomes || []) {
            expect(o.id.startsWith(id + '.'), o.id).toBe(true)
            expect(typeof o.label).toBe('string')
            expect(o.value === null || Number.isFinite(o.value), o.id).toBe(true)
          }
          expect(JSON.stringify(out)).not.toMatch(/undefined|NaN/)
        }
        expect(a.simulate(c, {weeks: 12, person: p, budget, today: MON})).toEqual(a.simulate(c, {weeks: 12, person: p, budget, today: MON}))
        expect(a.simulate(null, {})).toEqual({flags: []})
      }
      expect(JSON.stringify(c)).toBe(snap)
    }
  })
  it('review: at most two proposals, none without logs, and never an error on odd input', () => {
    const c = allOn(RICH)
    for (const id of NEW) {
      for (const logs of [{}, null, undefined, {log: 'x', done: 3}, {log: {}, done: {}, engine: {person: RICH}}]) {
        const out = area(id).review(c, logs)
        expect(Array.isArray(out), id).toBe(true)
        expect(out.length).toBeLessThanOrEqual(2)
      }
      expect(area(id).review(null, {})).toEqual([])
    }
  })
})

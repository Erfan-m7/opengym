import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'money', A = area(ID)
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

const MINE = {income: 3000, fixed: 1400, spending: 900, savings: 2500, debts: 1000, goal: 'A laptop', goalAmount: 4000, goalBy: '2027-03-01', selfBudget: 150}
const RICH = person(MINE)
const sim = (c, p, o = {}) => A.simulate(c, {person: p, today: MON, ...o})

describe('money: the definition', () => {
  it('starts off; the amounts follow from the person’s own numbers', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, save: 0, selfInvest: 0, cap: 0, checkDay: 0, reviewDate: 1})
    // 3,000 less 1,400 and 900 leaves 700; 150 of it is the self-investment budget; 900 a month is 208 a week
    expect(A.defaults(RICH)).toEqual({on: false, save: 550, selfInvest: 150, cap: 208, checkDay: 0, reviewDate: 1})
    expect(A.defaults(person({...MINE, income: 2000})).save).toBe(0)                 // costs above income: nothing to save
  })
  it('checks accept, round and refuse', () => {
    expect(check('save', 12.345)).toEqual({ok: true, value: 12.35})
    expect(check('save', 0)).toEqual({ok: true, value: 0})
    for (const v of [-1, '550', 2e7, null]) expect(check('save', v).ok).toBe(false)
    expect(check('selfInvest', 150)).toEqual({ok: true, value: 150})
    expect(check('cap', -5).ok).toBe(false)
    expect(check('checkDay', 3)).toEqual({ok: true, value: 3})
    expect(check('checkDay', null).ok).toBe(false)
    expect(check('reviewDate', 15.4)).toEqual({ok: true, value: 15})
    expect(check('reviewDate', 29)).toEqual({ok: false, why: 'Between 1 and 28.'})
    expect(check('reviewDate', 0).ok).toBe(false)
    expect([1, 2, 3, 11, 22, 23].map(PATHS['areas.money.reviewDate'].fmt)).toEqual(['The 1st of the month', 'The 2nd of the month', 'The 3rd of the month', 'The 11th of the month', 'The 22nd of the month', 'The 23rd of the month'])
    expect(PATHS['areas.money.save'].fmt(1550)).toBe('1,550 a month')
    expect(PATHS['areas.money.cap'].fmt(0)).toBe('None')
  })
  it('the model is the person’s own figures, bounded', () => {
    expect(A.model(RICH).map(r => [r.id, r.kind])).toEqual([['income', 'money'], ['fixed', 'money'], ['spending', 'money'], ['savings', 'money'], ['debts', 'money'], ['goal', 'text'], ['goalAmount', 'money'], ['goalBy', 'text'], ['selfBudget', 'money']])
    expect(person({income: -5, savings: 'x'}).areas.money).toEqual({income: 0})
  })
})

describe('money: time and steps', () => {
  it('ten minutes to find on the check day, an hour on the monthly review date', () => {
    const c = on(RICH)
    expect(rows(c, 0, RICH, '2026-12-06')).toEqual([['moneycheck', 'step', null, 10]])
    expect(rows(c, 2, RICH, '2026-12-01')).toEqual([['moneyreview', 'step', null, 60]])
    expect(rows(c, 3, RICH, '2026-12-02')).toEqual([])
    expect(rows(on(RICH, {checkDay: 2}), 2, RICH, '2026-12-01')).toEqual([['moneycheck', 'step', null, 10], ['moneyreview', 'step', null, 60]])
    expect(weekBudget(c, RICH, {from: MON}).minutes.byArea.money).toBe(70)
  })
  it('the weekly check where Today has always had it, and a monthly review', () => {
    const c = on(RICH)
    expect(A.steps(c, '2026-12-06')).toEqual([{
      id: 'money-check', at: '18:00', label: 'Money check',
      do: '10 minutes: what came in, what went out, one thing to change. Spending against your cap of 208 a week.',
      why: 'Added by the engine, not from your guide: a short weekly look is what keeps the numbers on the Money page true.',
    }])
    expect(at(c, '2026-12-01', RICH)).toEqual([['money-month', '21:45']])
    expect(at(c, '2026-12-02', RICH)).toEqual([])
    expect(A.steps(on(PLAIN), '2026-12-06')[0].do).toBe('10 minutes: what came in, what went out, one thing to change.')
    expect(at(on(RICH, {checkDay: 3, reviewDate: 2}), '2026-12-02', RICH)).toEqual([['money-check', '18:00'], ['money-month', '21:45']])
    expect(A.done).toEqual({})                                          // doing the check does not say which way it came out
    expect(A.fieldDefs.budget).toEqual({t: 'On budget this week', o: [[1, 'Yes'], [0, 'No']]})
  })
})

describe('money: simulate is arithmetic on the person’s own numbers', () => {
  it('months covered, months to the goal, and the cost of waiting a year', () => {
    expect(sim(on(RICH), RICH, {weeks: 4})).toEqual({
      outcomes: [
        {id: 'money.after', label: 'Left a month after fixed costs and spending', value: 700, unit: 'money'},
        {id: 'money.unplanned', label: 'Left after saving and self-investment', value: 0, unit: 'money'},
        {id: 'money.runway', label: 'Months of expenses your savings cover', value: 1.1, unit: 'months'},      // 2,500 ÷ 2,300
        {id: 'money.year', label: 'Saved in a year at this rate', value: 6600, unit: 'money'},
        {id: 'money.net', label: 'Savings less debts', value: 1500, unit: 'money'},
        {id: 'money.wait', label: 'Starting now against starting in a year', value: 6600, unit: 'money', now: {1: 6600, 5: 33000}, later: {1: 0, 5: 26400},
         text: 'At 550 a month, a year from today you have put aside 6,600; start in a year and it is 0. No interest or return is assumed.'},
        {id: 'money.bufferMonths', label: 'Months until savings cover 3 months of expenses', value: 8, unit: 'months'},   // (6,900 − 2,500) ÷ 550
        {id: 'money.goalMonths', label: 'Months to A laptop at this rate', value: 3, unit: 'months', remaining: 1500},
      ],
      flags: [],
      series: {savings: [3050], savingsLater: [2500]},
    })
    expect(sim(on(RICH), RICH, {weeks: 60}).series.savingsLater.slice(11, 14)).toEqual([2500, 3050, 3600])
    expect(JSON.stringify(sim(on(RICH), RICH))).not.toMatch(/interest rate|invest in|fund|account|loan/i)
  })
  it('fixed costs above income block; costs and spending above income warn', () => {
    const broke = person({...MINE, income: 1000})
    expect(sim(on(broke), broke).flags[0]).toEqual({level: 'block', path: 'areas.money.save', text: 'Your fixed costs (1,400 a month) are more than your income (1,000). Nothing planned here can hold until one of the two changes.'})
    const tight = person({...MINE, income: 2000})
    expect(sim(on(tight), tight).flags.slice(0, 2)).toEqual([
      {level: 'warn', path: 'areas.money.cap', text: 'Fixed costs and typical spending come to 2,300 a month, more than your income of 2,000.'},
      {level: 'warn', path: 'areas.money.selfInvest', text: 'Your self-investment budget (150 a month) is more than the 0 left after costs and saving.', fix: [{path: 'areas.money.selfInvest', to: 0}]},
    ])
  })
  it('saving or self-investment beyond what is left warns, with the amount that fits', () => {
    const c = on(RICH, {selfInvest: 300})
    expect(sim(c, RICH).flags).toEqual([{level: 'warn', path: 'areas.money.selfInvest', text: 'Your self-investment budget (300 a month) is more than the 150 left after costs and saving.', fix: [{path: 'areas.money.selfInvest', to: 150}]}])
    expect(sim(checkChanges(sim(c, RICH).flags[0].fix, c, RICH).config, RICH).flags).toEqual([])
    expect(sim(on(RICH, {save: 800}), RICH).flags).toEqual([
      {level: 'warn', path: 'areas.money.save', text: 'You plan to save 800 a month and 700 is left after costs.', fix: [{path: 'areas.money.save', to: 700}]},
      {level: 'warn', path: 'areas.money.selfInvest', text: 'Your self-investment budget (150 a month) is more than the 0 left after costs and saving.', fix: [{path: 'areas.money.selfInvest', to: 0}]},
    ])
  })
  it('a goal that the planned rate does not reach by its date: the rate that would, when the numbers allow it', () => {
    const p = person({...MINE, goalAmount: 10000, goalBy: '2027-11-30'}), c = on(p, {selfInvest: 0})
    expect(sim(c, p).flags).toEqual([{
      level: 'warn', path: 'areas.money.save',
      text: 'At 550 a month, A laptop takes 14 months. 30 November 2027 is 12 months away: 625 a month would get there.',     // 7,500 to go
      fix: [{path: 'areas.money.save', to: 625}],
    }])
    const far = person({...MINE, goalAmount: 8000})                     // 5,500 to go in 3 months
    expect(sim(on(far), far).flags).toEqual([{level: 'warn', path: 'areas.money.save', text: 'At 550 a month, A laptop takes 10 months. 1 March 2027 is 3 months away, and the 1,834 a month it would need is more than your numbers leave.'}])
    expect(sim(on(RICH, {save: 0}), RICH).flags).toEqual([{level: 'note', path: 'areas.money.save', text: '1,500 to go for A laptop, and nothing is being saved a month, so it has no date.'}])
    const done = person({...MINE, savings: 5000})
    expect(sim(on(done), done).outcomes.find(o => o.id === 'money.goalMonths')).toMatchObject({value: 0, remaining: 0})
  })
  it('without an income there is nothing to project', () => {
    expect(sim(on(PLAIN), PLAIN)).toEqual({flags: [{level: 'note', path: 'areas.money.save', text: 'Add your monthly income and costs on the Money page. Nothing is projected without them.'}]})
  })
})

describe('money: review', () => {
  it('the check missed three Sundays running moves to the day the person ticks most', () => {
    const c = live(MINE)
    expect(A.review(c, state)).toEqual([])                              // no ticks at all: no day to move it to
    state.done = {'2026-11-25': {wake: 'd', bed: 'd'}, '2026-11-18': {wake: 'd'}, '2026-11-24': {wake: 'd'}}
    expect(A.review(c, state)).toEqual([{
      title: 'Money check on Wednesday, not Sunday',
      why: 'The money check was not ticked on any of the last 3 Sundays, though you used the app on 21 of the last 21 days. Wednesday is the day you tick the most steps.',
      ops: [{path: 'areas.money.checkDay', to: 3}],
    }])
    state.done['2026-11-22'] = {'money-check': 'd'}
    expect(A.review(c, state)).toEqual([])
  })
  it('on budget every time: a cap 5% lower, the difference to saving; over most times: the reverse', () => {
    const c = live(MINE)
    for (const k of ['2026-11-29', '2026-11-22', '2026-11-15']) state.log[k].budget = 1
    expect(A.review(c, state)).toEqual([{
      title: 'A weekly cap of 198, not 208',
      why: 'You answered “on budget” on all 3 of your answers in the last 4 weeks, with the cap at 208 a week. 198 is 5% lower, and the 43 a month it frees goes to saving. Decline it if the cap is already tight.',
      ops: [{path: 'areas.money.cap', to: 198}, {path: 'areas.money.save', to: 593}],
    }])
    for (const k of ['2026-11-29', '2026-11-22', '2026-11-15']) state.log[k].budget = 0
    const over = A.review(c, state)
    expect(over).toHaveLength(1)
    expect(over[0].title).toBe('A weekly cap of 218, not 208')
    expect(over[0].ops).toEqual([{path: 'areas.money.cap', to: 218}, {path: 'areas.money.save', to: 507}])
    expect(checkChanges(over[0].ops, c, state.engine.person).ok).toBe(true)
    expect(A.review(on(state.engine.person, {cap: 0}), state)).toEqual([])           // no cap to move
  })
})

describe('money: plays', () => {
  it('a weekly check, a three-month margin, a self-investment budget: bookkeeping, and said to be', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.cost.money, p.first, p.lasts, p.evidence])).toEqual([
      ['money-check', 10, 0, 7, 'holds', 'l'], ['money-buffer', 0, 0, 28, 'holds', 'l'], ['money-self', 0, null, 28, 'holds', 'l'],
    ])
    const [, buffer, self] = A.plays, c = cfg(PLAIN)
    expect(buffer.start(c, PLAIN)).toEqual([{path: 'areas.money.on', to: true}])
    const bare = on(RICH, {save: 0, selfInvest: 0})
    expect(buffer.start(bare, RICH)).toEqual([{path: 'areas.money.save', to: 550}])
    expect(self.start(bare, RICH)).toEqual([{path: 'areas.money.selfInvest', to: 150}])
    expect(self.on(bare)).toBe(false)
    expect(self.on(on(RICH))).toBe(true)
    expect(buffer.on(on(RICH), {engine: {person: RICH}})).toBe(false)                 // 2,500 against three months of 2,300
    expect(buffer.on(on(RICH), {engine: {person: person({...MINE, savings: 6900})}})).toBe(true)
    expect(buffer.accrues(on(RICH))).toEqual({unit: 'money', per: 'month', amount: 550})
    expect(buffer.accrues(bare)).toBeNull()
    for (const p of A.plays) expect(p.benefit).not.toMatch(/invest your|returns?\b|interest|stock|fund|bank/i)
  })
})

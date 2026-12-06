// Money: earning, spending, saving, and the safety margin (docs/research/life-areas.md section 4).
//
// Arithmetic on the person's own numbers and nothing else: what is left after costs, how many
// months of expenses the savings cover, how long a goal takes at the planned rate. No interest,
// no returns, no product, and no advice on investment, tax or debt (section 6).
//
// The weekly check is the app's own Sunday "money check" (state.money): while this area is on,
// its `money-check` step takes that step's place (peak/char.js steps the older one aside).
// The self-investment budget set here is what Career checks a course's price against.
import { registerArea } from './base.js'
import { FIRST } from './plays8.js'
import {
  obj, fin, r1, r2, n3, plural, DAY_NAMES, part, isOn, turnOn, told, pick, isDow, inRange,
  num, dow, dayOptions, money, times, shift, beforeBed, today, dowOf, monthsBetween, readDate, niceDate,
  past, logOf, ticksOf, used, reviewDay, busiestDow, lastOn, personOf, WEEKS_PER_MONTH,
} from './kit.js'

export const MONEY_BOUNDS = {
  reviewDate: {lo: 1, hi: 28},   // the day of the month of the monthly review
  bufferMonths: 3,               // the safety margin the play counts towards: months of the person's own expenses
  capStep: .05,                  // the share a review moves the weekly cap by
}
const B = MONEY_BOUNDS
const amount = v => (fin(v) && v > 0 ? v : 0)
const ordinal = n => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

function read(def) {
  const m = part(def, 'money')
  return {
    on: m.on === true,
    save: amount(m.save), selfInvest: amount(m.selfInvest), cap: amount(m.cap),
    checkDay: pick(m.checkDay, isDow, 0),
    reviewDate: pick(m.reviewDate, inRange(B.reviewDate.lo, B.reviewDate.hi), 1),
  }
}
// the person's own figures, a month: {known, income, fixed, spending, expenses, after, savings, debts}
function sums(person) {
  const K = told(person, 'money'), income = amount(K.income), fixed = amount(K.fixed), spending = amount(K.spending)
  return {known: fin(K.income), income, fixed, spending, expenses: fixed + spending, after: r2(income - fixed - spending), savings: amount(K.savings), debts: amount(K.debts), K}
}
// what a new definition saves a month: what the person's own numbers leave after costs and the self-investment budget
const defaultSave = person => { const S = sums(person); return S.known ? Math.max(0, Math.floor(S.after - amount(S.K.selfBudget))) : 0 }

function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), flags = []
  if (!mine.on) return {flags}
  const S = sums(c.person), K = S.K, e = today(c)
  if (!S.known) {
    flags.push({level: 'note', path: 'areas.money.save', text: 'Add your monthly income and costs on the Money page. Nothing is projected without them.'})
    return {flags}
  }
  const left = r2(S.after - mine.save - mine.selfInvest), runway = S.expenses > 0 ? r1(S.savings / S.expenses) : null
  const outcomes = [
    {id: 'money.after', label: 'Left a month after fixed costs and spending', value: S.after, unit: 'money'},
    {id: 'money.unplanned', label: 'Left after saving and self-investment', value: left, unit: 'money'},
    {id: 'money.runway', label: 'Months of expenses your savings cover', value: runway, unit: 'months'},
    {id: 'money.year', label: 'Saved in a year at this rate', value: r2(mine.save * 12), unit: 'money'},
  ]
  if (S.debts > 0) outcomes.push({id: 'money.net', label: 'Savings less debts', value: r2(S.savings - S.debts), unit: 'money'})
  if (mine.save > 0) {
    // the cost of waiting, as arithmetic: what is put aside at each point, starting now or in a year
    outcomes.push({id: 'money.wait', label: 'Starting now against starting in a year', value: r2(mine.save * 12), unit: 'money', now: {1: r2(mine.save * 12), 5: r2(mine.save * 60)}, later: {1: 0, 5: r2(mine.save * 48)},
      text: `At ${n3(mine.save)} a month, a year from today you have put aside ${n3(r2(mine.save * 12))}; start in a year and it is 0. No interest or return is assumed.`})
    if (S.expenses > 0) {
      const target = B.bufferMonths * S.expenses
      outcomes.push({id: 'money.bufferMonths', label: `Months until savings cover ${B.bufferMonths} months of expenses`, value: Math.ceil(Math.max(0, target - S.savings) / mine.save), unit: 'months'})
    }
  }

  if (S.fixed > S.income) {
    flags.push({level: 'block', path: 'areas.money.save', text: `Your fixed costs (${n3(S.fixed)} a month) are more than your income (${n3(S.income)}). Nothing planned here can hold until one of the two changes.`})
  } else if (S.expenses > S.income) {
    flags.push({level: 'warn', path: 'areas.money.cap', text: `Fixed costs and typical spending come to ${n3(r2(S.expenses))} a month, more than your income of ${n3(S.income)}.`})
  }
  const room = Math.max(0, S.after)
  if (mine.save > room) {
    flags.push({level: 'warn', path: 'areas.money.save', text: `You plan to save ${n3(mine.save)} a month and ${n3(room)} is left after costs.`, fix: [{path: 'areas.money.save', to: room}]})
  }
  const forSelf = Math.max(0, r2(S.after - Math.min(mine.save, room)))
  if (mine.selfInvest > forSelf) {
    flags.push({level: 'warn', path: 'areas.money.selfInvest', text: `Your self-investment budget (${n3(mine.selfInvest)} a month) is more than the ${n3(forSelf)} left after costs and saving.`, fix: [{path: 'areas.money.selfInvest', to: forSelf}]})
  }

  // the goal, at the planned rate, against its own date
  const goal = amount(K.goalAmount), name = K.goal || 'your goal', by = readDate(K.goalBy)
  if (goal > 0) {
    const remaining = Math.max(0, r2(goal - S.savings)), months = remaining === 0 ? 0 : mine.save > 0 ? Math.ceil(remaining / mine.save) : null
    outcomes.push({id: 'money.goalMonths', label: `Months to ${name} at this rate`, value: months, unit: 'months', remaining})
    const monthsLeft = by ? monthsBetween(e, by) : null
    if (months === null) {
      flags.push({level: 'note', path: 'areas.money.save', text: `${n3(remaining)} to go for ${name}, and nothing is being saved a month, so it has no date.`})
    } else if (monthsLeft !== null && monthsLeft > 0 && months > monthsLeft) {
      const want = Math.ceil(remaining / monthsLeft), can = want <= Math.max(0, S.after - mine.selfInvest)
      const f = {level: 'warn', path: 'areas.money.save', text: `At ${n3(mine.save)} a month, ${name} takes ${plural(months, 'month')}. ${niceDate(by)} is ${plural(monthsLeft, 'month')} away${can ? `: ${n3(want)} a month would get there` : `, and the ${n3(want)} a month it would need is more than your numbers leave`}.`}
      if (can) f.fix = [{path: 'areas.money.save', to: want}]
      flags.push(f)
    }
    if (by && monthsLeft !== null && monthsLeft <= 0 && remaining > 0) flags.push({level: 'note', path: 'areas.money.save', text: `The date on ${name}, ${niceDate(by)}, has passed with ${n3(remaining)} to go. Set a new date on the Money page.`})
  }
  const out = {outcomes, flags}
  const weeks = fin(c.weeks) && c.weeks > 0 ? Math.min(520, Math.round(c.weeks)) : 0
  if (weeks) {
    const months = Math.ceil(weeks / WEEKS_PER_MONTH)
    out.series = {
      savings: Array.from({length: months}, (_, i) => r2(S.savings + mine.save * (i + 1))),
      savingsLater: Array.from({length: months}, (_, i) => r2(S.savings + mine.save * Math.max(0, i + 1 - 12))),
    }
  }
  return out
}

function review(def, logs, opts) {
  const mine = read(def), out = []
  if (!mine.on) return out
  const e = reviewDay(logs, opts)
  // 1. the weekly check missed three times running, on days the app was in use: move it
  const checks = lastOn(e, mine.checkDay, 3), missed = checks.filter(k => ticksOf(logs, k)['money-check'] !== 'd')
  const active = past(e, 21).filter(k => used(logs, k)).length
  if (missed.length === 3 && active >= 8) {
    const to = busiestDow(logs, e, [mine.checkDay])
    if (to !== null) {
      out.push({
        title: `Money check on ${DAY_NAMES[to]}, not ${DAY_NAMES[mine.checkDay]}`,
        why: `The money check was not ticked on any of the last 3 ${DAY_NAMES[mine.checkDay]}s, though you used the app on ${active} of the last 21 days. ${DAY_NAMES[to]} is the day you tick the most steps.`,
        ops: [{path: 'areas.money.checkDay', to}],
      })
    }
  }
  // 2. the weekly cap, against the last four weeks of "on budget" answers
  const answers = past(e, 28).map(k => logOf(logs, k).budget).filter(v => v === 0 || v === 1), yes = answers.filter(v => v === 1).length
  const delta = Math.max(1, Math.round(mine.cap * B.capStep)), monthly = Math.round(delta * WEEKS_PER_MONTH)
  if (mine.cap > 0 && answers.length >= 3 && yes === answers.length && mine.cap - delta > 0) {
    out.push({
      title: `A weekly cap of ${n3(mine.cap - delta)}, not ${n3(mine.cap)}`,
      why: `You answered “on budget” on all ${answers.length} of your answers in the last 4 weeks, with the cap at ${n3(mine.cap)} a week. ${n3(mine.cap - delta)} is 5% lower, and the ${n3(monthly)} a month it frees goes to saving. Decline it if the cap is already tight.`,
      ops: [{path: 'areas.money.cap', to: mine.cap - delta}, {path: 'areas.money.save', to: r2(mine.save + monthly)}],
    })
  } else if (mine.cap > 0 && answers.length >= 3 && answers.length - yes >= 3) {
    out.push({
      title: `A weekly cap of ${n3(mine.cap + delta)}, not ${n3(mine.cap)}`,
      why: `You answered “over budget” on ${answers.length - yes} of your ${answers.length} answers in the last 4 weeks, with the cap at ${n3(mine.cap)} a week. A cap you keep is worth more than one you miss: ${n3(mine.cap + delta)} is 5% higher, and the ${n3(monthly)} a month comes out of planned saving so the plan stays true. Or decline this and name one thing to cut.`,
      ops: [{path: 'areas.money.cap', to: mine.cap + delta}, {path: 'areas.money.save', to: Math.max(0, r2(mine.save - monthly))}],
    })
  }
  return out.slice(0, 2)
}

// None of these has an evidence row: the guide does not cover money, and the app's own Sunday
// check is marked "added, not from your guide". Each is graded 'l' and says it is bookkeeping.
const PLAYS = [
  {
    id: 'money-check', t: 'A weekly ten-minute money check', size: 1,
    cost: {minutes: 10, money: 0, effort: 1},
    benefit: 'You know what came in and what went out each week, which every number on the Money page depends on. Added by the engine, not from your guide.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'money'),
  },
  {
    id: 'money-buffer', t: 'A three-month safety margin', size: 1,
    cost: {minutes: 0, money: 0, effort: 3},
    benefit: 'Savings that cover three months of your own expenses. Arithmetic on your numbers: where to keep them is not something the engine advises on.',
    first: FIRST.month, lasts: 'holds', evidence: 'l',
    start: (def, person) => turnOn(def, 'money').concat(read(def).save > 0 || !defaultSave(person) ? [] : [{path: 'areas.money.save', to: defaultSave(person)}]),
    on: (def, state) => { const S = sums(personOf(state)); return S.expenses > 0 && S.savings >= B.bufferMonths * S.expenses },
    accrues: def => (read(def).save > 0 ? {unit: 'money', per: 'month', amount: read(def).save} : null),
  },
  {
    // money null: the budget is the person's own figure, not a price the engine can state
    id: 'money-self', t: 'A self-investment budget', size: 1,
    cost: {minutes: 0, money: null, effort: 1},
    benefit: '“Invest in yourself” becomes a number: what courses, books, tools and clothes can draw on each month, and what a course’s price is checked against.',
    first: FIRST.month, lasts: 'holds', evidence: 'l',
    start: (def, person) => {
      const want = amount(told(person, 'money').selfBudget)
      return turnOn(def, 'money').concat(read(def).selfInvest > 0 || !want ? [] : [{path: 'areas.money.selfInvest', to: want}])
    },
    on: def => isOn(def, 'money') && read(def).selfInvest > 0,
  },
]

registerArea({
  id: 'money',
  modelDefs: {
    income: {t: 'Monthly income after tax', kind: 'money', def: null},
    fixed: {t: 'Fixed costs a month', kind: 'money', def: null, hint: 'Rent, bills, subscriptions, repayments.'},
    spending: {t: 'Other spending in a typical month', kind: 'money', def: null},
    savings: {t: 'Savings now', kind: 'money', def: null, hint: 'Update it at the monthly review.'},
    debts: {t: 'Debts in all', kind: 'money', def: null, hint: 'Only so the totals are true. The engine gives no advice on debt.'},
    goal: {t: 'One money goal', kind: 'text', maxLen: 80, def: ''},
    goalAmount: {t: 'The amount it needs', kind: 'money', def: null},
    goalBy: {t: 'By when', kind: 'text', maxLen: 10, def: '', hint: 'A date: YYYY-MM-DD or YYYY-MM.'},
    selfBudget: {t: 'Self-investment budget a month', kind: 'money', def: null, hint: 'Courses, books, tools, clothes.'},
  },
  // off to start; the amounts follow from the person's own numbers where there are any
  defaults(person) {
    const S = sums(person)
    return {on: false, save: defaultSave(person), selfInvest: amount(S.K.selfBudget), cap: S.spending ? Math.round(S.spending / WEEKS_PER_MONTH) : 0, checkDay: 0, reviewDate: 1}
  },
  paths: {
    save: {label: 'Saved a month', hint: 'an amount in your own currency, 0 or more', fmt: v => `${n3(v)} a month`, check: v => money(v), why: (v, person) => (sums(person).known ? 'What your own numbers leave a month after fixed costs, typical spending and the self-investment budget.' : 'Nothing until your income and costs are in: the engine does arithmetic on your numbers only.')},
    selfInvest: {label: 'Self-investment budget', hint: 'an amount a month for courses, books, tools and clothes; 0 for none', fmt: v => (v ? `${n3(v)} a month` : 'None'), check: v => money(v)},
    cap: {label: 'Weekly spending cap', hint: 'an amount a week for spending beyond fixed costs; 0 for no cap', fmt: v => (v ? `${n3(v)} a week` : 'None'), check: v => money(v), why: v => (v ? 'Your typical monthly spending, as a weekly figure.' : 'No cap until your typical spending is in.')},
    checkDay: {label: 'Money check day', hint: '0 (Sunday) to 6', fmt: v => DAY_NAMES[v], check: v => dow(v), options: dayOptions(), why: 'Sunday, where the app’s money check has always been.'},
    reviewDate: {label: 'Monthly review date', hint: 'the day of the month, 1 to 28', fmt: v => `The ${ordinal(v)} of the month`, check: v => num(v, B.reviewDate)},
  },
  // ten minutes to find on the check day (its step sits where Today has always put the money
  // check, ten and a half hours after waking); an hour to find on the monthly review date
  blocks(def, dowN, person, ctx) {
    const mine = read(def), day = obj(ctx).day, out = []
    if (!mine.on) return out
    if (dowN === mine.checkDay) out.push({id: 'moneycheck', kind: 'step', t: 'Money check', at: null, minutes: 10})
    if (day && +day.slice(8) === mine.reviewDate && dowOf(day) === dowN) out.push({id: 'moneyreview', kind: 'step', t: 'Monthly money review', at: null, minutes: 60})
    return out
  },
  steps(def, day, ctx) {
    const mine = read(def), out = [], {wake} = times(def, day, ctx)
    if (dowOf(day) === mine.checkDay) {
      out.push({id: 'money-check', at: shift(wake, 630), label: 'Money check', do: `10 minutes: what came in, what went out, one thing to change.${mine.cap ? ` Spending against your cap of ${n3(mine.cap)} a week.` : ''}`, why: 'Added by the engine, not from your guide: a short weekly look is what keeps the numbers on the Money page true.'})
    }
    if (+day.slice(8) === mine.reviewDate) {
      out.push({id: 'money-month', at: beforeBed(def, day, ctx, 105), label: 'Monthly money review', do: 'An hour: update income, fixed costs, spending and savings on the Money page, then look at months covered and months to your goal.', why: 'The projections are arithmetic on these figures and nothing else, so they are only as good as the figures.'})
    }
    return out
  },
  fields: ['budget'],
  fieldDefs: {budget: {t: 'On budget this week', o: [[1, 'Yes'], [0, 'No']]}},
  fieldEvery: {budget: 'week'},
  // no step writes `budget`: doing the check does not say which way it came out
  done: {},
  // lead measures: the check done and the week on budget, never a balance
  kpis: [
    {id: 'money-check', t: 'Money check done', unit: '', per: 'week', from: {step: 'money-check'}, target: () => true},
    {id: 'money-budget', t: 'On budget', unit: '', per: 'week', from: {field: 'budget'}, target: () => 1},
  ],
  simulate,
  review,
  plays: PLAYS,
  limits: 'Arithmetic on your own numbers only. No investment, tax, debt or product advice of any kind.',
})

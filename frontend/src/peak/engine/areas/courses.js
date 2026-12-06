// Courses and qualifications as investments (docs/research/high-performer.md section 6).
//
// A course is data. The Mentor's conversation with Claude fills it in (what exists, what it
// unlocks, what to confirm before paying); the engine stores it in the definition at
// `areas.career.courses`, checks its shape, and does the arithmetic. It never judges whether a
// course is good, and nothing here names a real course, provider or price.
//
//   {name, provider, unlocks,            text: what it is, who runs it, what the person says it unlocks
//    cost,                               the whole price in the person's currency, 0 when free
//    hoursPerWeek, weeks,                the time it takes
//    firstBenefit,                       weeks until the first usable benefit, as estimated
//    alternatives: [{name, cost, hoursPerWeek, weeks}],   other routes to the same thing, free ones included
//    verify: ['Current price', …],       what to confirm before paying; required when it has a price
//    confirmed,                          the person has confirmed those: the arithmetic is on their numbers
//    status: 'weighing' | 'accepted' | 'done',
//    days: [0–6]}                        the weekdays its hours fall on; [] spreads them over all seven
//
// Pure; imports kit.js only.
import { obj, isObj, fin, r1, r2, n3, hTxt, plural, yes, no, text, num, money, list, dows, oneOf, shareOn, WEEKS_PER_MONTH } from './kit.js'

export const COURSE_BOUNDS = {
  max: 5,                                   // courses in a definition
  name: 80, provider: 80, unlocks: 200,     // characters
  hoursPerWeek: {lo: .5, hi: 40, step: .5},
  weeks: {lo: 1, hi: 520},
  firstBenefit: {lo: 0, hi: 520},           // weeks
  alternatives: 4, verify: 6, verifyText: 120,
}
export const COURSE_STATUS = [{id: 'weighing', t: 'Weighing it'}, {id: 'accepted', t: 'Taking it'}, {id: 'done', t: 'Finished'}]
/** The confirmation a priced course needs before it is taken, in the same words wherever it is
    asked (a proposal's card on the Mentor page, the course form). */
export const COURSE_CONFIRM = {
  label: 'I have checked these myself, with the provider, today.',
  why: 'What the Mentor knows about prices, dates and syllabuses can be out of date. The engine does its arithmetic on the numbers you confirm.',
}
const CB = COURSE_BOUNDS
const STATUS_IDS = COURSE_STATUS.map(s => s.id)

function altCheck(a) {
  if (!isObj(a)) return no('An alternative is a name, a price, hours a week and weeks.')
  const name = text(a.name, CB.name)
  if (!name.ok) return name
  const cost = money(a.cost === undefined ? 0 : a.cost)
  if (!cost.ok) return cost
  const hpw = num(a.hoursPerWeek === undefined ? 0 : a.hoursPerWeek, {lo: 0, hi: CB.hoursPerWeek.hi, step: CB.hoursPerWeek.step}, 'hours a week')
  if (!hpw.ok) return hpw
  const weeks = num(a.weeks === undefined ? 0 : a.weeks, {lo: 0, hi: CB.weeks.hi}, 'weeks')
  if (!weeks.ok) return weeks
  return yes({name: name.value, cost: cost.value, hoursPerWeek: hpw.value, weeks: weeks.value})
}

/** One course, checked and normalised: bounded text, non-negative numbers, and for anything with
    a price a non-empty list of what to verify before paying. Taking a course that has a price
    needs `confirmed`: the engine does its arithmetic on numbers the person has confirmed. */
export function courseCheck(c) {
  if (!isObj(c)) return no('A course is its name, what it unlocks, its price, hours a week and weeks.')
  const name = text(c.name, CB.name)
  if (!name.ok) return no('A course needs a name.')
  const provider = text(c.provider === undefined ? '' : c.provider, CB.provider, {empty: true})
  if (!provider.ok) return provider
  const unlocks = text(c.unlocks, CB.unlocks)
  if (!unlocks.ok) return no('Say what it unlocks: a skill your goal needs, or a credential the role you want asks for.')
  const cost = money(c.cost)
  if (!cost.ok) return cost
  const hpw = num(c.hoursPerWeek, CB.hoursPerWeek, 'hours a week')
  if (!hpw.ok) return hpw
  const weeks = num(c.weeks, CB.weeks, 'weeks')
  if (!weeks.ok) return weeks
  const first = num(c.firstBenefit === undefined ? weeks.value : c.firstBenefit, CB.firstBenefit, 'weeks')
  if (!first.ok) return first
  const alternatives = list(c.alternatives === undefined ? [] : c.alternatives, CB.alternatives, altCheck)
  if (!alternatives.ok) return alternatives
  const verify = list(c.verify === undefined ? [] : c.verify, CB.verify, x => text(x, CB.verifyText))
  if (!verify.ok) return verify
  if (cost.value > 0 && !verify.value.length) return no('Anything with a price lists what to verify before paying: the current price, the dates, and whether it is recognised where you want to use it.')
  const status = oneOf(c.status === undefined ? 'weighing' : c.status, STATUS_IDS, 'status')
  if (!status.ok) return status
  const confirmed = c.confirmed === true
  if (status.value === 'accepted' && cost.value > 0 && !confirmed) return no('Confirm the price, the dates and the recognition first (what to verify), then take it.')
  const ds = dows(c.days === undefined ? [] : c.days)
  if (!ds.ok) return ds
  return yes({
    name: name.value, provider: provider.value, unlocks: unlocks.value, cost: cost.value, hoursPerWeek: hpw.value, weeks: weeks.value,
    firstBenefit: first.value, alternatives: alternatives.value, verify: verify.value, confirmed, status: status.value, days: ds.value,
  })
}

/** The value of `areas.career.courses`: at most five courses, each through courseCheck, no name twice. */
export function coursesCheck(v) {
  const r = list(v, CB.max, courseCheck)
  if (!r.ok) return r
  const names = r.value.map(c => c.name.toLowerCase())
  return new Set(names).size !== names.length ? no('Two courses have the same name.') : r
}

/** The courses of a definition that are well formed (a stored list is trusted no further than its shape). */
export function coursesOf(def) {
  const v = obj(obj(obj(def).areas).career).courses
  return (Array.isArray(v) ? v : []).filter(c => isObj(c) && typeof c.name === 'string' && fin(c.hoursPerWeek) && c.hoursPerWeek > 0 && fin(c.weeks)).slice(0, CB.max)
}
export const acceptedCourses = def => coursesOf(def).filter(c => c.status === 'accepted')

/** The minutes of a course that fall on a weekday: its weekly hours split evenly over its days
    (all seven when none are given), so the seven days add up to exactly its weekly minutes. */
export function courseMinutes(course, dow) {
  const c = obj(course)
  return shareOn(fin(c.hoursPerWeek) ? c.hoursPerWeek * 60 : 0, c.days, dow)
}

const nonNeg = v => (fin(v) && v > 0 ? v : 0)

/** The worth-it arithmetic for one course: only what can be computed, no judgement of quality.
      budget             the self-investment budget, per month (Money: areas.money.selfInvest)
      freeHoursPerWeek   the hours the rehearsed week has free without this course
    → {fitsTime, fitsMoney, totalHours, totalCost, months, monthsOfBudget, alternatives, notes}
      fitsTime   its hours a week fit the free hours (null when the free hours are not given)
      fitsMoney  free, or its price is covered by the budget over the months it runs, one month at
                 least (null when no budget is given; false when the budget is 0)
      months     how long it runs, weeks ÷ (52 / 12), to one decimal
      monthsOfBudget  how many months of the budget its price is (null without a budget)
      alternatives    [{name, totalHours, totalCost}] for each alternative listed
      notes      plain sentences: the figures, what does not fit, what to compare and what to verify. */
export function worthIt(course, {budget, freeHoursPerWeek} = {}) {
  const c = obj(course), hpw = nonNeg(c.hoursPerWeek), weeks = nonNeg(c.weeks), cost = r2(nonNeg(c.cost))
  const totalHours = r1(hpw * weeks), months = r1(weeks / WEEKS_PER_MONTH), notes = []
  const hasFree = fin(freeHoursPerWeek), hasBudget = fin(budget) && budget >= 0
  const fitsTime = hasFree ? hpw <= freeHoursPerWeek : null
  const fitsMoney = cost === 0 ? true : !hasBudget ? null : budget > 0 && cost <= budget * Math.max(1, Math.ceil(months))
  const monthsOfBudget = cost > 0 && hasBudget && budget > 0 ? r1(cost / budget) : cost === 0 && hasBudget ? 0 : null
  notes.push(`${hTxt(hpw)} a week for ${plural(weeks, 'week')}: ${n3(totalHours)} hours in all, about ${plural(months, 'month')}.`)
  if (fitsTime === false) notes.push(`It needs ${hTxt(hpw)} a week and the week has ${hTxt(Math.max(0, freeHoursPerWeek))} free.`)
  else if (fitsTime === null) notes.push('The free hours of your week are not known yet, so the time is not checked.')
  if (cost === 0) notes.push('It is free.')
  else if (!hasBudget) notes.push(`It costs ${n3(cost)}. No self-investment budget is known, so the price is not checked against one.`)
  else if (budget === 0) notes.push(`It costs ${n3(cost)} and there is nothing in your self-investment budget for it.`)
  else notes.push(`It costs ${n3(cost)}: ${plural(monthsOfBudget, 'month')} of your self-investment budget of ${n3(r2(budget))} a month${fitsMoney ? '' : `, more than the ${plural(Math.max(1, Math.ceil(months)), 'month')} it runs`}.`)
  if (fin(c.firstBenefit)) notes.push(c.firstBenefit > 0 ? `First usable benefit after about ${plural(c.firstBenefit, 'week')}, as estimated.` : 'A first usable benefit is expected from the start, as estimated.')
  const alts = (Array.isArray(c.alternatives) ? c.alternatives : []).filter(a => isObj(a) && typeof a.name === 'string')
    .map(a => ({name: a.name, totalHours: r1(nonNeg(a.hoursPerWeek) * nonNeg(a.weeks)), totalCost: r2(nonNeg(a.cost))}))
  if (!alts.length) notes.push('No alternative has been compared yet. Compare at least one, a free one included, before deciding.')
  for (const a of alts) {
    const hours = a.totalHours ? `${n3(a.totalHours)} hours in all` : 'hours not given'
    notes.push(a.totalCost === 0 && cost > 0
      ? `${a.name} is free (${hours}). If it gets you the same thing, it is the one to take.`
      : `${a.name}: ${a.totalCost ? n3(a.totalCost) : 'free'}, ${hours}.`)
  }
  const verify = (Array.isArray(c.verify) ? c.verify : []).filter(x => typeof x === 'string' && x)
  if (cost > 0 && !c.confirmed) notes.push(verify.length ? `Before paying, confirm: ${verify.join('; ')}.` : 'Before paying, confirm the current price, the dates, and whether it is recognised where you want to use it.')
  return {fitsTime, fitsMoney, totalHours, totalCost: cost, months, monthsOfBudget, alternatives: alts, notes}
}

/** A course as a play (high-performer.md section 4), for the playbook: its cost is its own
    numbers, its benefit is what the person says it unlocks, and nothing is promised.
      cost.minutes  its hours a week; cost.money  its price spread over the months it runs
      first         the estimated weeks to a first usable benefit, in days
      evidence      'l' (partly): the research on education is a population average and says
                    nothing about any one course (high-performer.md section 2)
    start(def) → the op that marks it as taken; the check refuses it until the price is confirmed. */
export function coursePlay(course, index = 0) {
  const c = obj(course), months = Math.max(1, nonNeg(c.weeks) / WEEKS_PER_MONTH)
  return {
    id: `career-course-${index + 1}`, kind: 'course', t: String(c.name || 'Course').slice(0, CB.name), size: 1,
    cost: {minutes: Math.round(nonNeg(c.hoursPerWeek) * 60), money: r2(nonNeg(c.cost) / months), effort: 3},
    benefit: `You say it unlocks: ${String(c.unlocks || '').slice(0, CB.unlocks).replace(/[.\s]+$/, '')}. That is your aim, not a promise: on average more schooling goes with higher earnings, and that says nothing about any one course.`,
    first: Math.round((fin(c.firstBenefit) ? c.firstBenefit : nonNeg(c.weeks)) * 7), lasts: 'holds', evidence: 'l',
    course: c,
    verify: Array.isArray(c.verify) ? c.verify.slice() : [],
    worth: opts => worthIt(c, opts),
    start: def => coursesOf(def).some(x => x.name === c.name && x.status === 'weighing')
      ? [{path: 'areas.career.courses', to: coursesOf(def).map(x => (x.name === c.name ? {...x, status: 'accepted'} : x))}]
      : [],
    on: def => coursesOf(def).some(x => x.name === c.name && x.status !== 'weighing'),
    accrues: () => ({unit: 'minutes', per: 'week', amount: Math.round(nonNeg(c.hoursPerWeek) * 60)}),
  }
}

/** The courses a definition is still weighing, as plays. */
export function coursePlays(def) {
  return coursesOf(def).map((c, i) => [c, i]).filter(([c]) => c.status === 'weighing').map(([c, i]) => coursePlay(c, i))
}

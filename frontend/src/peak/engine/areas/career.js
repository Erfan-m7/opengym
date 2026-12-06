// Career: your job, studies or business: the work itself and where it is going
// (docs/research/life-areas.md section 4).
//
// Career owns the work hours and the commute of the week: the planner's `day.work` is the source
// of the times, the person's work answers say whether they are fixed and how long the commute is,
// and blocks() lays them out. On top of that it holds the hours a week given to one goal and the
// courses being weighed or taken (courses.js), as arithmetic: nothing here promises an outcome.
//
// Shots (docs/research/high-performer.md section 7.5): low-cost, long-odds attempts such as an
// application, a cold email or a pitch. The engine sets a weekly number and counts attempts, never
// results: most shots miss, which is why the count is what is tracked. A "no" is a completed one.
//
// The week's one priority is the app's own (state.week[monday].pri, set on the Week page): the
// steps point at it and the `prio` signal logs it; it is not stored a second time.
import { registerArea } from './base.js'
import { toMin } from '../../util.js'
import { normProfile } from '../person.js'
import { hhmm } from '../clock.js'
import { weekBudget } from '../schedule.js'
import { FIRST } from './plays8.js'
import {
  obj, isObj, fin, r1, r2, n3, hTxt, mTxt, plural, DAY_NAMES, part, isOn, turnOn, told, pick, isDow, inRange,
  bool, num, dow, dows, dayOptions, times, shift, afterWake, beforeBed, workOn, shareOn, today, dowOf, nthOf, daysBetween, readDate, niceDate,
  past, logOf, ticksOf, used, ticked, reviewDay, WEEKS_PER_MONTH,
} from './kit.js'
import { coursesCheck, coursesOf, acceptedCourses, courseMinutes, worthIt, coursePlays, COURSE_BOUNDS, COURSE_STATUS, COURSE_CONFIRM } from './courses.js'

export const CAREER_BOUNDS = {
  goalHours: {lo: 0, hi: 40, step: .5},     // hours a week on the goal
  // minutes that sleep, work, the commute and training should leave on a work day before the
  // overwork flag is raised. A planning threshold, stated as one: not a finding.
  leftMin: 120,
  shots: {lo: 0, hi: 20},                   // attempts a week
  shotsByPace: {gentle: 1, steady: 2, hard: 3},   // what a new definition starts with
  shotMinutes: 15,                          // what one attempt claims: it is meant to be cheap
}
const B = CAREER_BOUNDS
const ALL = [0, 1, 2, 3, 4, 5, 6]
const KINDS = [
  {id: 'job', t: 'A job'}, {id: 'study', t: 'Studying'}, {id: 'business', t: 'My own business'},
  {id: 'mix', t: 'A mix of these'}, {id: 'between', t: 'Between things'},
]
// hours over, read from the `workend` signal: the middle of each band, 2 hours for "over 2 hours"
const OVER_HOURS = {3: 0, 2: .5, 1: 1.5, 0: 2}

// the person as scheduleFor() passes them (already normalised), or normalised here
const personOf = p => (isObj(p) && p.v === 1 && isObj(p.work) && fin(p.work.commute) ? p : normProfile(p))
// the area's values, each read no further than its shape
function read(def) {
  const m = part(def, 'career')
  return {
    markers: m.markers !== false,
    goalHours: pick(m.goalHours, inRange(B.goalHours.lo, B.goalHours.hi), 0),
    goalDays: Array.isArray(m.goalDays) && m.goalDays.length && m.goalDays.every(isDow) ? m.goalDays : ALL,
    reviewDay: m.reviewDay === null ? null : pick(m.reviewDay, isDow, 5),
    shots: Math.round(pick(m.shots, inRange(B.shots.lo, B.shots.hi), 0)),
  }
}
// the shots planned on a weekday: the weekly number spread evenly over the work days (Monday to
// Friday when there are none), the first ones from the start of the week
function shotsOn(def, n, dowN) {
  const wd = workDays(def), ds = [1, 2, 3, 4, 5, 6, 0].filter(d => (wd.length ? wd.includes(d) : d >= 1 && d <= 5)), i = ds.indexOf(dowN)
  if (i < 0 || n <= 0) return 0
  const base = Math.floor(n / ds.length), extra = n - base * ds.length
  let more = 0
  for (let j = 0; j < extra; j++) if (Math.floor(j * ds.length / extra) === i) more = 1
  return base + more
}
function workDays(def) { const w = obj(obj(def).day).work; return w && Array.isArray(w.days) ? w.days.filter(isDow) : [] }
const commuteOf = p => (p.work.kind === 'none' ? 0 : p.work.commute)
const half = h => Math.max(.5, Math.round(h) / 2)
// a copy of the definition with another list of courses (the definition given is not touched)
const withCourses = (def, courses) => Object.assign({}, obj(def), {areas: Object.assign({}, obj(obj(def).areas), {career: Object.assign({}, part(def, 'career'), {courses})})})

function simulate(def, ctx) {
  if (!isOn(def, 'career')) return {flags: []}
  const c = obj(ctx), p = personOf(c.person), mine = read(def), K = told(p, 'career'), e = today(c), flags = [], outcomes = []
  const from = {from: e}
  const budget = isObj(c.budget) && isObj(c.budget.byArea) ? c.budget : weekBudget(def, p, from)
  const com = commuteOf(p), days = ALL.map(d => [d, workOn(def, d)]).filter(x => x[1])
  const workMin = days.reduce((a, x) => a + x[1].minutes, 0), comMin = days.length * 2 * com
  const taken = acceptedCourses(def), courseMin = taken.reduce((a, x) => a + Math.round(x.hoursPerWeek * 60), 0)
  const goalMin = Math.round(mine.goalHours * 60)
  outcomes.push({id: 'career.work', label: 'Work', value: r1(workMin / 60), unit: 'hours a week'})
  outcomes.push({id: 'career.commute', label: 'Commute', value: r1(comMin / 60), unit: 'hours a week'})
  outcomes.push({id: 'career.goal', label: 'On your goal', value: mine.goalHours, unit: 'hours a week'})
  if (taken.length) outcomes.push({id: 'career.courses', label: 'Courses', value: r1(courseMin / 60), unit: 'hours a week'})
  outcomes.push({id: 'career.total', label: 'Career in all', value: r1((workMin + comMin + goalMin + courseMin) / 60), unit: 'hours a week'})

  // work against sleep and training: what a work day leaves, and what overlaps
  const need = Math.round(p.sleep.hours * 60), t = obj(obj(def).train)
  const trains = d => (Array.isArray(t.days) && t.days.includes(d) && fin(t.minutes) ? t.minutes : 0)
  let tight = null
  for (const [d, w] of days) {
    const left = 1440 - need - w.minutes - 2 * com - trains(d)
    if (!tight || left < tight.left) tight = {d, left, train: trains(d) > 0}
  }
  if (tight) {
    outcomes.push({id: 'career.leftWorkDay', label: 'Left on the fullest work day, after sleep, work, the commute and training', value: r2(tight.left / 60), unit: 'hours', day: tight.d})
    if (tight.left < B.leftMin) {
      flags.push({
        level: 'warn', path: tight.train ? 'train.days' : 'sleep.bed',
        text: `On ${DAY_NAMES[tight.d]}, ${hTxt(need / 60)} of sleep, work, the commute${tight.train ? ' and training' : ''} leave ${tight.left > 0 ? hTxt(tight.left / 60) : 'nothing'} for everything else. Hours like these get paid for out of sleep or training.`,
      })
    }
  }
  const lost = {sleep: 0, train: 0}
  for (const x of Array.isArray(budget.clashes) ? budget.clashes : []) {
    const other = x.areaA === 'career' ? x.areaB : x.areaB === 'career' ? x.areaA : null
    if (other === 'sleep' || other === 'train') lost[other] += fin(x.minutes) ? x.minutes : 0
  }
  if (lost.sleep) flags.push({level: 'warn', path: 'sleep.bed', text: `Work or the commute overlaps your planned sleep by ${hTxt(lost.sleep / 60)} a week.`})
  if (lost.train) flags.push({level: 'warn', path: 'train.at', text: `Work or the commute overlaps training by ${hTxt(lost.train / 60)} a week.`})

  // the goal: weeks at the planned hours, against the person's own estimate and date
  const needs = fin(K.goalNeeds) ? K.goalNeeds : 0, by = readDate(K.goalBy), weeksLeft = by ? Math.floor(daysBetween(e, by) / 7) : null
  const weeks = fin(c.weeks) && c.weeks > 0 ? Math.min(520, Math.round(c.weeks)) : 0
  const series = {}
  if (weeks && mine.goalHours > 0) {
    outcomes.push({id: 'career.goalHoursIn', label: `Hours on your goal in ${plural(weeks, 'week')}`, value: r1(mine.goalHours * weeks), unit: 'hours'})
    series.goalHours = Array.from({length: weeks}, (_, i) => r1(mine.goalHours * (i + 1)))
  }
  if (needs > 0 && mine.goalHours > 0) {
    const w = Math.ceil(needs / mine.goalHours)
    outcomes.push({id: 'career.weeksToGoal', label: 'Weeks to your goal at this rate, on your own estimate', value: w, unit: 'weeks', estimate: true})
    if (weeksLeft !== null && weeksLeft > 0 && w > weeksLeft) {
      const want = Math.ceil(needs / weeksLeft * 2) / 2
      const f = {
        level: 'warn', path: 'areas.career.goalHours',
        text: `At ${hTxt(mine.goalHours)} a week, the ${n3(needs)} hours you estimate take ${plural(w, 'week')}. ${niceDate(by)} is ${plural(weeksLeft, 'week')} away${want <= B.goalHours.hi ? `: ${hTxt(want)} a week would get there` : ''}.`,
      }
      if (want <= B.goalHours.hi) f.fix = [{path: 'areas.career.goalHours', to: want}]
      flags.push(f)
    }
  } else if ((needs > 0 || K.goal) && mine.goalHours === 0) {
    flags.push({level: 'note', path: 'areas.career.goalHours', text: 'Your goal has no hours in the week yet. Until it does, it gets whatever is left over.'})
  }
  // shots: the count, and nothing about how many land
  if (mine.shots > 0) {
    outcomes.push({id: 'career.shots', label: 'Shots a week', value: mine.shots, unit: 'attempts'})
    outcomes.push({id: 'career.shotsYear', label: 'Attempts in a year at this rate', value: mine.shots * 52, unit: 'attempts',
      text: `${mine.shots} a week is ${mine.shots * 52} attempts in a year. Most will miss; nothing is assumed about how many land, and a no is counted like any other.`})
    if (weeks) series.shots = Array.from({length: weeks}, (_, i) => mine.shots * (i + 1))
  }
  if (by && weeksLeft !== null && weeksLeft <= 0) flags.push({level: 'note', path: 'areas.career.goalHours', text: `The date on your goal, ${niceDate(by)}, has passed. Set a new one on the Career page, or close the goal.`})

  // courses: the worth-it arithmetic, on the week and the self-investment budget
  const self = part(def, 'money').selfInvest, hasSelf = fin(self) && self >= 0
  const share = x => (x.cost > 0 ? x.cost / Math.max(1, Math.ceil(x.weeks / WEEKS_PER_MONTH)) : 0)
  coursesOf(def).forEach((x, i) => {
    if (x.status === 'done') return
    const is = x.status === 'accepted'
    // the free hours of the week without this course: a course being taken already holds its own
    const without = is ? weekBudget(withCourses(def, coursesOf(def).filter(y => y !== x)), p, from) : budget
    const others = taken.filter(y => y !== x).reduce((a, y) => a + share(y), 0)
    const wi = worthIt(x, {budget: hasSelf ? Math.max(0, r2(self - others)) : undefined, freeHoursPerWeek: fin(without.free) ? without.free : undefined})
    outcomes.push({id: `career.course${i + 1}`, label: x.name, status: x.status, value: wi.totalHours, unit: 'hours', worth: wi})
    if (is && wi.fitsTime === false) flags.push({level: 'warn', path: 'areas.career.courses', text: `${x.name} needs ${hTxt(x.hoursPerWeek)} a week and your week has ${hTxt(Math.max(0, without.free))} free without it.`})
    if (is && wi.fitsMoney === false) flags.push({level: 'warn', path: 'areas.career.courses', text: `${x.name} costs ${n3(x.cost)} over ${plural(wi.months, 'month')}. Your self-investment budget ${others ? 'has' : 'is'} ${n3(Math.max(0, r2(self - others)))} a month${others ? ' left after your other courses' : ''}.`})
    if (is && wi.fitsMoney === null) flags.push({level: 'note', path: 'areas.money.selfInvest', text: `No self-investment budget is set in Money, so the price of ${x.name} is not checked against one.`})
    if (!is && x.cost > 0 && !x.confirmed) flags.push({level: 'note', path: 'areas.career.courses', text: `Before paying for ${x.name}, confirm: ${(x.verify || []).join('; ')}.`})
  })
  const out = {outcomes, flags}
  if (Object.keys(series).length) out.series = series
  return out
}

/** The worth-it arithmetic (courses.js worthIt) for each course of a list being written, against a
    definition: the free hours are the week's with that list in place of the courses it holds,
    less the course itself when it is being taken; the budget is Money's self-investment budget less
    what the other courses being taken use a month. Works on half-filled courses (a number not given
    reads as 0). → [{fitsTime, fitsMoney, totalHours, totalCost, months, notes}], one per entry. */
export function coursesWorth(list, def, person) {
  const all = (Array.isArray(list) ? list : []).map(x => obj(x)), p = personOf(person)
  const self = part(def, 'money').selfInvest, hasSelf = fin(self) && self >= 0
  const n = v => (fin(v) && v > 0 ? v : 0)
  const share = x => (n(x.cost) > 0 ? n(x.cost) / Math.max(1, Math.ceil(n(x.weeks) / WEEKS_PER_MONTH)) : 0)
  // the week as it would be with the courses being taken from the list (their hours held), each well formed
  const taking = all.filter(x => x.status === 'accepted' && n(x.hoursPerWeek) > 0 && fin(x.weeks))
  let base
  try { base = weekBudget(withCourses(def, taking), p) } catch { base = null }
  return all.map(x => {
    const is = taking.includes(x), others = all.filter(y => y !== x && y.status === 'accepted').reduce((a, y) => a + share(y), 0)
    const free = base && fin(base.free) ? base.free + (is ? n(x.hoursPerWeek) : 0) : undefined
    return worthIt(x, {budget: hasSelf ? Math.max(0, r2(self - others)) : undefined, freeHoursPerWeek: free})
  })
}
const CB = COURSE_BOUNDS
/** The course form (see the Form shape in base.js): every field courseCheck reads, with its bounds. */
export const COURSE_FORM = {
  kind: 'records', max: CB.max, empty: [], add: 'Add a course', item: 'Course',
  note: 'The engine takes no commission and has no preferred providers. It does the arithmetic on the numbers you give and promises nothing about what a course leads to.',
  fields: [
    {id: 'name', t: 'Name', kind: 'text', maxLen: CB.name, required: true, hint: 'What it is, in your words.'},
    {id: 'provider', t: 'Who runs it', kind: 'text', maxLen: CB.provider},
    {id: 'unlocks', t: 'What it unlocks', kind: 'long', maxLen: CB.unlocks, required: true, hint: 'A skill your goal needs, or a credential the role you want asks for.'},
    {id: 'cost', t: 'Price in all', kind: 'money', def: 0, required: true, hint: '0 when it is free.'},
    {id: 'hoursPerWeek', t: 'Hours a week', kind: 'number', unit: 'h', min: CB.hoursPerWeek.lo, max: CB.hoursPerWeek.hi, step: CB.hoursPerWeek.step, def: 3, required: true},
    {id: 'weeks', t: 'Weeks', kind: 'number', min: CB.weeks.lo, max: CB.weeks.hi, step: 1, def: 8, required: true},
    {id: 'firstBenefit', t: 'Weeks to the first use', kind: 'number', min: CB.firstBenefit.lo, max: CB.firstBenefit.hi, step: 1, hint: 'Your estimate of when you could first use it. Empty: when it ends.'},
    {id: 'alternatives', t: 'Other ways to the same thing', kind: 'records', max: CB.alternatives, add: 'Add an alternative', item: 'Alternative', hint: 'Compare at least one, a free one included. If the free one is as good, it is the one to take.',
      fields: [
        {id: 'name', t: 'Name', kind: 'text', maxLen: CB.name, required: true},
        {id: 'cost', t: 'Price in all', kind: 'money', def: 0},
        {id: 'hoursPerWeek', t: 'Hours a week', kind: 'number', unit: 'h', min: 0, max: CB.hoursPerWeek.hi, step: CB.hoursPerWeek.step, def: 0},
        {id: 'weeks', t: 'Weeks', kind: 'number', min: 0, max: CB.weeks.hi, step: 1, def: 0},
      ]},
    {id: 'verify', t: 'What to check before paying', kind: 'strings', max: CB.verify, maxLen: CB.verifyText, def: ['Current price', 'Start dates', 'Whether it is recognised where I want to use it'],
      hint: `Needed when it has a price. One a line, ${CB.verify} at most.`},
    {id: 'status', t: 'Where it stands', kind: 'choice', options: COURSE_STATUS, def: 'weighing', hint: 'Taking one with a price needs the box below ticked first.'},
    {id: 'confirmed', t: COURSE_CONFIRM.label, kind: 'bool', def: false, hint: COURSE_CONFIRM.why},
    {id: 'days', t: 'Days its hours fall on', kind: 'days', def: [], hint: 'None picked: spread over all seven.'},
  ],
  live: (value, def, person) => ({records: coursesWorth(value, def, person).map(w => w.notes)}),
}

// goal hours against what was done: at most one proposal
function goalRule(def, mine, logs, e) {
  if (mine.goalHours <= 0) return null
  const total = mine.goalHours * 60, to = half(mine.goalHours)
  if (to >= mine.goalHours) return null
  const op = [{path: 'areas.career.goalHours', to}]
  // 1. the goal step ticked on under half of the days it was planned, in two weeks
  const planned = past(e, 14).filter(k => shareOn(total, mine.goalDays, dowOf(k)) > 0 && ticked(logs, k))
  const done = planned.filter(k => ticksOf(logs, k)['career-goal'] === 'd').length
  if (planned.length >= 3 && done * 2 < planned.length) {
    return {
      title: `${hTxt(to)} a week on your goal, not ${hTxt(mine.goalHours)}`,
      why: `Your goal hours were ticked on ${done} of the last ${plural(planned.length, 'day')} they were planned and you ticked other steps. Hours you keep count for more than hours you plan. Raise it again once these hold.`,
      ops: op,
    }
  }
  // 2. work ran over by an hour or more on three days of the last week
  const ends = past(e, 7).map(k => logOf(logs, k).workend).filter(v => Object.hasOwn(OVER_HOURS, v))
  const late = ends.filter(v => v <= 1), hours = ends.reduce((a, v) => a + OVER_HOURS[v], 0)
  if (ends.length >= 4 && late.length >= 3) {
    return {
      title: `${hTxt(to)} a week on your goal while work runs over`,
      why: `You logged work running over by an hour or more on ${late.length} of the last ${plural(ends.length, 'day')} you answered, about ${hTxt(hours)} in all. The ${hTxt(mine.goalHours)} planned on top of that is unlikely to hold. Raise it again when work is back inside its hours.`,
      ops: op,
    }
  }
  return null
}
// shots: the count of the last two weeks against the weekly number, and nothing else. What came
// back from a shot is never read: a no is a completed attempt.
function shotsRule(mine, logs, e) {
  const n = mine.shots
  if (n <= 0) return null
  const count = ks => ks.reduce((a, k) => a + (fin(logOf(logs, k).shots) && logOf(logs, k).shots > 0 ? logOf(logs, k).shots : 0), 0)
  const days = past(e, 14), last = count(days.slice(0, 7)), before = count(days.slice(7)), active = days.filter(k => used(logs, k)).length
  if (active < 8) return null
  if (last === 0 && before === 0 && n > 1) {
    const to = Math.max(1, Math.round(n / 2))
    return {
      title: `${plural(to, 'shot')} a week, not ${n}`,
      why: `You logged no shots in the last 2 weeks against ${n} a week planned. One you send beats ${n} you plan. Only the count is looked at: a no would have counted.`,
      ops: [{path: 'areas.career.shots', to}],
    }
  }
  if (last >= n && before >= n && n < B.shots.hi) {
    return {
      title: `${plural(n + 1, 'shot')} a week, not ${n}`,
      why: `You logged ${last} and ${before} shots in the last two weeks against ${n} a week planned. One more a week keeps it a stretch. Only the count is looked at, never what came back.`,
      ops: [{path: 'areas.career.shots', to: n + 1}],
    }
  }
  return null
}
function review(def, logs, opts) {
  if (!isOn(def, 'career')) return []
  const mine = read(def), e = reviewDay(logs, opts)
  return [goalRule(def, mine, logs, e), shotsRule(mine, logs, e)].filter(Boolean)
}

const PLAYS = [
  {
    // No evidence row: an organising habit the app already has (the week's priority). Graded
    // 'l' and said to be the engine's own, not the guide's.
    id: 'career-priority', t: 'One priority a week, worked on first', size: 1,
    cost: {minutes: 10, money: 0, effort: 2},
    benefit: 'The focus block gets a named target and the week one result to judge it by. Added by the engine: the guide has no study on it.',
    first: FIRST.week, lasts: 'holds', evidence: 'l', field: 'prio',
    start: def => turnOn(def, 'career').concat(part(def, 'career').markers === true ? [] : [{path: 'areas.career.markers', to: true}]),
  },
  {
    // high-performer.md section 2, "Investing early": firm in direction, the adult case an
    // inference, so 'l'. 180 minutes: the three hours start() plans.
    id: 'career-goal-hours', t: 'Fixed hours a week on your goal', size: 1,
    cost: {minutes: 180, money: 0, effort: 3},
    benefit: 'Skills build on skills, so hours put in early have longer to pay; for an adult that is an inference from research on childhood. The engine counts the hours and promises nothing about where they lead.',
    first: FIRST.month, lasts: 'compounds', evidence: 'l',
    start: def => turnOn(def, 'career').concat(read(def).goalHours > 0 ? [] : [{path: 'areas.career.goalHours', to: 3}]),
    on: def => isOn(def, 'career') && read(def).goalHours > 0,
    accrues: def => ({unit: 'minutes', per: 'week', amount: Math.round((read(def).goalHours || 3) * 60)}),
  },
  {
    // high-performer.md section 7.5. No evidence row: an attempt that costs little and
    // occasionally pays a great deal is arithmetic about cost, not a finding, so 'l'. 30 minutes:
    // two fifteen-minute attempts a week (a steady pace). No source for how soon: FIRST.month.
    id: 'career-shots', t: 'A weekly number of shots', size: 1, field: 'shots',
    cost: {minutes: 2 * B.shotMinutes, money: 0, effort: 3},
    benefit: 'An application, a cold email, a pitch, asking: attempts that cost little and occasionally pay a great deal. Most miss, which is why the count is what is tracked, and a no counts as one done.',
    first: FIRST.month, lasts: 'holds', evidence: 'l',
    start: (def, person) => turnOn(def, 'career').concat(read(def).shots > 0 ? [] : [{path: 'areas.career.shots', to: B.shotsByPace[personOf(person).pace] || B.shotsByPace.steady}]),
    on: def => isOn(def, 'career') && read(def).shots > 0,
    accrues: def => ({unit: 'shots', per: 'week', amount: read(def).shots || B.shotsByPace.steady}),
  },
]

registerArea({
  id: 'career',
  modelDefs: {
    kind: {t: 'What you do', kind: 'choice', options: KINDS, def: ''},
    role: {t: 'Your role or course, in a few words', kind: 'text', maxLen: 80, def: ''},
    goal: {t: 'Your goal for the next 6 to 12 months', kind: 'text', maxLen: 200, def: '', hint: 'In your own words. The engine holds it; it does not choose it.'},
    goalBy: {t: 'By when', kind: 'text', maxLen: 10, def: '', hint: 'A date: YYYY-MM-DD or YYYY-MM.'},
    goalNeeds: {t: 'Hours you think the goal needs', kind: 'number', min: 0, max: 5000, step: 1, def: null, unit: 'hours', hint: 'Your own estimate. Weeks-to-goal is worked out from it.'},
    satisfaction: {t: 'How satisfied you are with your work', kind: 'number', min: 1, max: 5, step: 1, def: null, hint: '1 not at all, 5 very. Update it once a month.'},
    course: {t: 'A course or qualification you are taking or weighing', kind: 'text', maxLen: 120, def: ''},
  },
  // off to start; the goal hours go on days off where there are any
  defaults(person) {
    const p = personOf(person), off = p.work.kind === 'none' ? [] : ALL.filter(d => !p.work.days.includes(d))
    return {on: false, markers: true, goalHours: 0, goalDays: off.length ? off : ALL.slice(), reviewDay: 5, shots: B.shotsByPace[p.pace] || B.shotsByPace.steady, courses: []}
  },
  paths: {
    markers: {label: 'Start and stop markers', hint: 'true | false: a step at the start and at the end of each work day', fmt: v => (v ? 'On' : 'Off'), check: bool},
    goalHours: {label: 'Hours a week on your goal', hint: '0 to 40, to the nearest half hour; 0 plans none', fmt: v => (v ? `${hTxt(v)} a week` : 'None'), check: v => num(v, B.goalHours, 'hours a week'), why: 'None to start: the goal and its hours are yours to set, not the engine’s.'},
    goalDays: {label: 'Goal days', hint: 'days of the week, 0 = Sunday, at least one; the goal hours are split evenly over them', fmt: v => (Array.isArray(v) ? v.map(d => DAY_NAMES[d].slice(0, 3)).join(', ') : ''), check: v => dows(v, {min: 1})},
    reviewDay: {label: 'Weekly review day', hint: '0 (Sunday) to 6, or null for none', fmt: v => (v === null ? 'None' : DAY_NAMES[v]), check: v => dow(v, {none: true}), options: dayOptions({none: true})},
    shots: {
      label: 'Shots a week', hint: '0 to 20 attempts a week (an application, a cold email, a pitch, asking); 0 plans none. Attempts are counted, never results',
      fmt: v => (v ? `${plural(v, 'shot')} a week` : 'None'), check: v => num(v, B.shots, 'shots a week'),
      why: 'A starting number for your pace. Most shots miss, which is why the count is what is tracked.',
    },
    courses: {
      label: 'Courses and qualifications',
      hint: `up to ${COURSE_BOUNDS.max} of {name, provider, unlocks, cost (0 when free), hoursPerWeek 0.5 to 40, weeks 1 to 520, firstBenefit (weeks), alternatives: up to 4 of {name, cost, hoursPerWeek, weeks}, verify: up to 6 lines, required when it has a price, confirmed: true once you have checked them, status: weighing | accepted | done, days}; taking one with a price needs confirmed`,
      fmt: v => (Array.isArray(v) && v.length ? v.map(c => `${c.name} (${c.status === 'accepted' ? 'taking it' : c.status === 'done' ? 'finished' : 'weighing it'})`).join(', ') : 'None'),
      check: coursesCheck,
      form: COURSE_FORM,
    },
  },
  // work and both commutes on a work day (fixed unless the hours are flexible); the goal hours and
  // the courses being taken as time to find on their days; while the area is on, fifteen minutes
  // to find for each shot planned that day
  blocks(def, dowN, person) {
    const out = [], w = workOn(def, dowN), mine = read(def)
    if (w) {
      const p = personOf(person), fixed = p.work.kind !== 'flexible', c = commuteOf(p)
      const row = (id, t, kind, at, minutes) => out.push(Object.assign({id, kind, t, at, minutes}, fixed ? {fixed: true} : null))
      if (c > 0) row('commute', 'Commute', 'commute', hhmm(toMin(w.start) - c), c)
      row('work', 'Work', 'work', w.start, w.minutes)
      if (c > 0) row('commute2', 'Commute home', 'commute', w.end, c)
    }
    const g = shareOn(mine.goalHours * 60, mine.goalDays, dowN)
    if (g > 0) out.push({id: 'goal', kind: 'step', t: 'Goal hours', at: null, minutes: g})
    acceptedCourses(def).forEach((c, i) => {
      const m = courseMinutes(c, dowN)
      if (m > 0) out.push({id: `course${i + 1}`, kind: 'read', t: c.name, at: null, minutes: m})
    })
    const shots = isOn(def, 'career') ? shotsOn(def, mine.shots, dowN) : 0
    if (shots > 0) out.push({id: 'shot', kind: 'step', t: 'Take a shot', at: null, minutes: shots * B.shotMinutes})
    return out
  },
  steps(def, day, ctx) {
    const mine = read(def), d = dowOf(day), w = workOn(def, d), wd = workDays(def), out = []
    const K = told(obj(ctx).person, 'career'), {wake} = times(def, day, ctx)
    const first = [1, 2, 3, 4, 5, 6, 0].find(x => wd.includes(x))
    const spare = w ? beforeBed(def, day, ctx, 165) : afterWake(def, day, ctx, 210)
    if (w && mine.markers) {
      out.push({id: 'career-start', at: w.start, label: 'Start work', do: 'Before mail or chat, write down the one thing that has to be done today.', why: 'A marked start and stop keep work inside its hours. Added by the engine, not from your guide.'})
      out.push({id: 'career-stop', at: w.end, label: 'Stop work', do: 'Write tomorrow’s first task, close everything, and stop.', why: 'Hours that run over come out of the rest of the day. Tick it when you stop on time; your check-in keeps the count.'})
    }
    if (wd.length ? d === first : d === 1) {
      out.push({id: 'career-week', at: w ? shift(w.start, 5) : shift(wake, 45), label: 'Set the week’s priority', do: 'On the Week page, name the one result that would make this week count. Your focus block then works on it.', why: 'One priority at a time. Added by the engine, not from your guide.'})
    }
    if (mine.reviewDay === d) {
      const month = nthOf(day) === 1 ? ' First review of the month: also update your satisfaction, 1 to 5, on the Career page.' : ''
      out.push({id: 'career-review', at: w ? shift(w.end, -15) : spare, label: 'Weekly review', do: `One question: did the week’s priority move, and what got in its way? Write one line.${month}`, why: 'Next week’s priority comes from this week’s answer. Added by the engine, not from your guide.'})
    }
    const shots = shotsOn(def, mine.shots, d)
    if (shots > 0) {
      out.push({
        id: 'career-shot', at: w ? shift(w.start, 150) : afterWake(def, day, ctx, 240), label: shots === 1 ? 'Take a shot' : `Take ${shots} shots`,
        do: `${shots === 1 ? 'One' : shots} today: an application, a cold email, a pitch, or asking. Keep it short and send it. A no still counts.`,
        why: 'Attempts that cost little and occasionally pay a great deal. Most miss, which is why the count is tracked and never the result.',
      })
    }
    const g = shareOn(mine.goalHours * 60, mine.goalDays, d)
    if (g > 0) out.push({id: 'career-goal', at: spare, label: 'Goal hours', do: `${mTxt(g)} on your goal${K.goal ? ': ' + K.goal.slice(0, 120).replace(/[.\s]+$/, '') : ''}.`, why: 'Planned hours on the goal you set. The engine counts them; it does not promise where they lead.'})
    acceptedCourses(def).slice(0, 2).forEach((c, i) => {
      const m = courseMinutes(c, d)
      if (m > 0) out.push({id: `career-course${i + 1}`, at: spare, label: c.name.slice(0, 40), do: `${mTxt(m)} of coursework today.`, why: `${hTxt(c.hoursPerWeek)} a week for ${plural(c.weeks, 'week')}, as you planned it. The engine keeps the time; it promises nothing about the result.`})
    })
    return out
  },
  fields: ['prio', 'workend', 'shots'],
  fieldDefs: {
    shots: {t: 'Shots taken', step: 1, unit: 'shot'},
    prio: {t: 'This week’s priority', o: [[0, 'Not touched'], [1, 'Moved'], [2, 'Done']]},
    workend: {t: 'Stopped work', o: [[3, 'On time'], [2, 'Under 1 h over'], [1, '1 to 2 h over'], [0, 'Over 2 h over']]},
  },
  // how often each signal is worth asking (the check-in may use it; nothing depends on it)
  fieldEvery: {prio: 'day', workend: 'day', shots: 'day'},
  // one tick is one shot: the stepper in the check-in counts the rest
  done: {'career-stop': {field: 'workend', value: 3}, 'career-shot': {field: 'shots', value: 1, skip: 0}},
  // lead measures: what the person controls today. A day counts when a shot was taken (the week's
  // count against areas.career.shots is review's and simulate's); not offered when none are planned
  kpis: [
    {id: 'career-shots', t: 'Shot taken', unit: 'shot', from: {field: 'shots'}, target: def => (read(def).shots > 0 ? 1 : null)},
    {id: 'career-stop', t: 'Stopped work on time', unit: '', from: {field: 'workend'}, target: def => (workDays(def).length ? 3 : null)},
  ],
  simulate,
  review,
  plays: PLAYS,
  /** The plays for one definition: the fixed ones, and each course still being weighed. */
  playsFor: def => PLAYS.concat(coursePlays(def)),
  limits: 'Every named course or qualification says what to verify before paying. No promised outcomes.',
})

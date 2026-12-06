// Direction: what you are aiming at and who you are becoming: values, goals, identity
// (docs/research/life-areas.md section 4).
//
// The who-statement, the rules and won'ts, and the season with its three priorities already exist
// in the definition (identity.*). This area adds what the person says matters, up to three goals
// with dates, a monthly look-back and a short weekly look. The engine holds the person's
// direction and reflects it back. It does not supply one.
import { registerArea } from './base.js'
import { FIRST } from './plays8.js'
import {
  obj, plural, mTxt, DAY_NAMES, part, isOn, turnOn, told, pick, isDow, inRange,
  bool, num, dow, dayOptions, beforeBed, today, dowOf, nthOf, daysBetween, readDate, niceDate,
  ticksOf, used, reviewDay, lastOn, personOf,
} from './kit.js'

export const DIRECTION_BOUNDS = {lookMinutes: {lo: 15, hi: 90, step: 15}, weekMinutes: 5}
const B = DIRECTION_BOUNDS

function read(def) {
  const m = part(def, 'direction')
  return {
    on: m.on === true,
    lookDay: pick(m.lookDay, isDow, 0),
    lookMinutes: pick(m.lookMinutes, inRange(B.lookMinutes.lo, B.lookMinutes.hi), 60),
    weekly: m.weekly !== false,
  }
}
// the person's goals, in their words: [{t, by: 'YYYY-MM-DD' | ''}]
function goals(person) {
  const K = told(person, 'direction')
  return [1, 2, 3].map(i => ({t: K['goal' + i], by: readDate(K['goal' + i + 'By'])})).filter(g => g.t)
}
// which look falls on a date: 'month' on the first look day of a month, 'week' on the others
const lookOn = (mine, day) => (dowOf(day) !== mine.lookDay ? '' : nthOf(day) === 1 ? 'month' : mine.weekly ? 'week' : '')

function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), flags = []
  if (!mine.on) return {flags}
  const e = today(c), G = goals(c.person), K = told(c.person, 'direction'), outcomes = []
  if (!G.length && !K.values.length) flags.push({level: 'note', path: 'areas.direction.lookDay', text: 'Direction holds what you give it. Add what matters to you, or a goal with a date, on the Direction page.'})
  G.forEach((g, i) => {
    if (!g.by) return
    const days = daysBetween(e, g.by)
    outcomes.push({id: `direction.goal${i + 1}`, label: g.t, value: Math.max(0, Math.floor(days / 7)), unit: 'weeks left', by: g.by})
    if (days < 0) flags.push({level: 'note', path: 'areas.direction.lookDay', text: `“${g.t.slice(0, 80)}” was due on ${niceDate(g.by)}. Give it a new date or close it, on the Direction page.`})
  })
  outcomes.push({id: 'direction.time', label: 'Looking back, a month', value: mine.lookMinutes + (mine.weekly ? 3 * B.weekMinutes : 0), unit: 'minutes'})
  return {outcomes, flags}
}

function review(def, logs, opts) {
  const mine = read(def), out = []
  if (!mine.on) return out
  const e = reviewDay(logs, opts), days = lastOn(e, mine.lookDay, 13)
  // 1. the monthly look-back not ticked on its last two dates, with the app in use: make it shorter
  const months = days.filter(k => nthOf(k) === 1).slice(0, 2), to = Math.max(B.lookMinutes.lo, Math.round(mine.lookMinutes / 2 / 15) * 15)
  if (months.length === 2 && months.every(k => ticksOf(logs, k)['direction-look'] !== 'd' && used(logs, k)) && to < mine.lookMinutes) {
    out.push({
      title: `A look-back of ${to} minutes, not ${mine.lookMinutes}`,
      why: `The monthly look-back was not ticked on ${niceDate(months[1])} or ${niceDate(months[0])}, though you used the app on both days. ${plural(to, 'minute')} is easier to start; lengthen it again once it happens.`,
      ops: [{path: 'areas.direction.lookMinutes', to}],
    })
  }
  // 2. the weekly look not ticked four times running, with the app in use: drop it and keep the monthly one
  const weeks = days.filter(k => nthOf(k) !== 1).slice(0, 4), active = weeks.filter(k => used(logs, k)).length
  if (mine.weekly && weeks.length === 4 && active >= 2 && weeks.every(k => ticksOf(logs, k)['direction-week'] !== 'd')) {
    out.push({
      title: 'Drop the weekly look, keep the monthly one',
      why: `The weekly look at your rules and goals was not ticked on any of the last 4 ${DAY_NAMES[mine.lookDay]}s, and you used the app on ${active} of them. The monthly look-back stays.`,
      ops: [{path: 'areas.direction.weekly', to: false}],
    })
  }
  return out.slice(0, 2)
}

// No evidence rows: nothing in the guide grades reflection or goal-setting. Each is graded 'l'
// and says what the engine does and does not do. No source for how soon: FIRST.month / fortnight.
const PLAYS = [
  {
    // 15 minutes a week: an hour a month
    id: 'direction-look', t: 'A monthly look-back', size: 1,
    cost: {minutes: 15, money: 0, effort: 1},
    benefit: 'Once a month you check the plan against what you said you want. The engine reflects your direction back; it does not supply one.',
    first: FIRST.month, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'direction'),
  },
  {
    id: 'direction-goals', t: 'Up to three goals, each with a date', size: 1,
    cost: {minutes: 0, money: 0, effort: 2},
    benefit: 'A goal with a date can be given hours in the week and checked against them. The goals are yours; the engine only does the counting.',
    first: FIRST.fortnight, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'direction'),
    on: (def, state) => isOn(def, 'direction') && goals(personOf(state)).some(g => g.by),
  },
]

const goalDef = n => ({t: `Goal ${n}`, kind: 'text', maxLen: 100, def: '', hint: 'In your own words.'})
const byDef = n => ({t: `Goal ${n}: by when`, kind: 'text', maxLen: 10, def: '', hint: 'A date: YYYY-MM-DD or YYYY-MM.'})

registerArea({
  id: 'direction',
  modelDefs: {
    values: {t: 'What matters to you', kind: 'list', max: 5, maxLen: 80, def: [], hint: 'In your own words, one a line.'},
    goal1: goalDef(1), goal1By: byDef(1),
    goal2: goalDef(2), goal2By: byDef(2),
    goal3: goalDef(3), goal3By: byDef(3),
  },
  defaults: () => ({on: false, lookDay: 0, lookMinutes: 60, weekly: true}),
  paths: {
    lookDay: {label: 'Look-back day', hint: '0 (Sunday) to 6: the monthly look-back is on the first of them in a month, the weekly look on the others', fmt: v => DAY_NAMES[v], check: v => dow(v), options: dayOptions()},
    lookMinutes: {label: 'Monthly look-back length', hint: 'minutes, to the nearest 15; 15 to 90', fmt: v => `${v} min`, check: v => num(v, B.lookMinutes, 'minutes')},
    weekly: {label: 'Weekly look', hint: 'true | false: five minutes a week on your rules and goals', fmt: v => (v ? 'On' : 'Off'), check: bool},
  },
  // time to find on the look day: the monthly look-back when the date is the first of them in a
  // month, five minutes otherwise (without a date, the weekly five minutes)
  blocks(def, dowN, person, ctx) {
    const mine = read(def), day = obj(ctx).day
    if (!mine.on || dowN !== mine.lookDay) return []
    if (day && dowOf(day) === dowN && nthOf(day) === 1) return [{id: 'lookback', kind: 'step', t: 'Monthly look-back', at: null, minutes: mine.lookMinutes}]
    return mine.weekly ? [{id: 'glance', kind: 'step', t: 'Rules and goals', at: null, minutes: B.weekMinutes}] : []
  },
  steps(def, day, ctx) {
    const mine = read(def), which = lookOn(mine, day), at = beforeBed(def, day, ctx, 120)
    if (which === 'month') {
      const next = goals(obj(ctx).person).filter(g => g.by && g.by >= day).sort((a, b) => (a.by < b.by ? -1 : 1))[0]
      const due = next ? ` “${next.t.slice(0, 60)}” is due in ${plural(Math.floor(daysBetween(day, next.by) / 7), 'week')}.` : ''
      return [{
        id: 'direction-look', at, label: 'Monthly look-back',
        do: `${mTxt(mine.lookMinutes)}: read your who-statement, your rules and your goals. Is this still the right direction? Change what is not, and answer in today’s check-in.${due}`,
        why: 'The engine holds your direction and reflects it back. It does not supply one.',
      }]
    }
    if (which === 'week') {
      return [{
        id: 'direction-week', at, label: 'Rules and goals',
        do: 'Five minutes: which rule slipped this week, and does each goal still have time in the week?',
        why: 'A short weekly look keeps the plan pointed at what you said you want. Added by the engine, not from your guide.',
      }]
    }
    return []
  },
  fields: ['rightdir'],
  fieldDefs: {rightdir: {t: 'Still the right direction', o: [[2, 'Yes'], [1, 'Not sure'], [0, 'No']]}},
  fieldEvery: {rightdir: 'month'},
  // no step writes `rightdir`: doing the look-back does not say which way it came out
  done: {},
  simulate,
  review,
  plays: PLAYS,
  limits: 'The engine holds your direction and reflects it back. It does not supply one.',
})

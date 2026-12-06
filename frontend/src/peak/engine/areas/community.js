// Community: belonging to and giving to something beyond your own circle
// (docs/research/life-areas.md section 4). Small on purpose, and optional.
//
// One recurring commitment: a group, its day, how often. The engine keeps its time in the week
// and counts the times the person went. No effect is claimed: the guide has no evidence on it.
import { registerArea } from './base.js'
import { FIRST } from './plays8.js'
import {
  obj, r1, mTxt, DAY_NAMES, part, isOn, turnOn, told, pick, isDow, inRange,
  text, num, dow, dayOptions, anyTime, oneOf, afterWake, dowOf, nthOf, past, logOf, ticksOf, reviewDay,
} from './kit.js'
import { isTime } from '../person.js'

export const COMMUNITY_BOUNDS = {name: 60, minutes: {lo: 30, hi: 240, step: 15}}
const B = COMMUNITY_BOUNDS
const KINDS = [{id: 'club', t: 'A club'}, {id: 'team', t: 'A team'}, {id: 'faith', t: 'A faith community'}, {id: 'volunteering', t: 'Volunteering'}, {id: 'neighbourhood', t: 'The neighbourhood'}, {id: 'other', t: 'Something else'}]
// how often, placed by the calendar so no start date is needed
const EVERY = [
  {id: 'week', t: 'Every week', year: 52},
  {id: 'fortnight', t: 'Twice a month', sub: 'The first and third of its weekday', year: 24},
  {id: 'month', t: 'Once a month', sub: 'The first of its weekday', year: 12},
]
const EVERY_IDS = EVERY.map(x => x.id)
const LESS = {week: 'fortnight', fortnight: 'month'}

function read(def) {
  const m = part(def, 'community')
  return {
    on: m.on === true,
    name: typeof m.name === 'string' ? m.name : '',
    every: pick(m.every, v => EVERY_IDS.includes(v), 'week'),
    day: pick(m.day, isDow, 6),
    at: isTime(m.at) ? m.at : null,
    minutes: pick(m.minutes, inRange(B.minutes.lo, B.minutes.hi), 90),
  }
}
// does the commitment fall on a date? Twice or once a month needs the date itself
function falls(mine, dowN, day) {
  if (dowN !== mine.day) return false
  if (mine.every === 'week') return true
  if (!day) return false
  return mine.every === 'fortnight' ? [1, 3].includes(nthOf(day)) : nthOf(day) === 1
}

function simulate(def) {
  const mine = read(def), flags = []
  if (!mine.on) return {flags}
  if (!mine.name) {
    flags.push({level: 'note', path: 'areas.community.name', text: 'Community is on with no commitment named, so it holds no time. Name one group, or turn the area off: it is optional.'})
    return {flags}
  }
  const year = EVERY.find(x => x.id === mine.every).year
  return {
    outcomes: [
      {id: 'community.year', label: 'Times a year', value: year, unit: 'times'},
      {id: 'community.hours', label: 'Hours a year', value: r1(year * mine.minutes / 60), unit: 'hours'},
      {id: 'community.week', label: 'Hours a week, on average', value: r1(year * mine.minutes / 60 / 52), unit: 'hours'},
    ],
    flags,
  }
}

function review(def, logs, opts) {
  const mine = read(def)
  if (!mine.on || !mine.name || !LESS[mine.every]) return []
  // the last three dates it fell on, and what was logged: missed is an answer, not a blank
  const e = reviewDay(logs, opts), last = past(e, 100).filter(k => falls(mine, dowOf(k), k)).slice(0, 3)
  const missed = last.filter(k => logOf(logs, k).attended === 0 || ticksOf(logs, k)['community-go'] === 's').length
  if (last.length < 3 || missed < 2) return []
  const to = LESS[mine.every], t = EVERY.find(x => x.id === to).t.toLowerCase()
  return [{
    title: `${mine.name} ${t}`,
    why: `You logged ${mine.name} as missed on ${missed} of the last 3 times it came round. A commitment you keep ${t} counts for more than one you miss more often. Raise it again when it holds.`,
    ops: [{path: 'areas.community.every', to}],
  }]
}

const PLAYS = [
  {
    // No evidence row: the guide does not cover it, so 'l', and no effect is claimed.
    // 90 minutes: the weekly commitment a definition starts with. No source for how soon: FIRST.month.
    id: 'community-one', t: 'One recurring commitment', size: 1, field: 'attended',
    cost: {minutes: 90, money: 0, effort: 2},
    benefit: 'One group, at a fixed time that the week keeps free. Small on purpose and optional; the engine counts the times you went and claims nothing more.',
    first: FIRST.month, lasts: 'holds', evidence: 'l',
    start: (def, person) => {
      const group = told(person, 'community').group.replace(/[<>]/g, ' ').trim().slice(0, B.name)
      return turnOn(def, 'community').concat(read(def).name || !group ? [] : [{path: 'areas.community.name', to: group}])
    },
    on: def => isOn(def, 'community') && !!read(def).name,
    accrues: def => { const m = read(def); return m.name ? {unit: 'minutes', per: 'week', amount: Math.round(EVERY.find(x => x.id === m.every).year * m.minutes / 52)} : null },
  },
]

registerArea({
  id: 'community',
  modelDefs: {
    group: {t: 'One group you belong to, or want to', kind: 'text', maxLen: B.name, def: ''},
    kind: {t: 'What kind of group', kind: 'choice', options: KINDS, def: ''},
    often: {t: 'How often', kind: 'choice', options: EVERY.map(({id, t, sub}) => (sub ? {id, t, sub} : {id, t})), def: ''},
  },
  defaults(person) {
    const K = told(person, 'community')
    return {on: false, name: K.group.replace(/[<>]/g, ' ').trim().slice(0, B.name), every: K.often || 'week', day: 6, at: '', minutes: 90}
  },
  paths: {
    name: {label: 'Your commitment', hint: `plain text, up to ${B.name} characters; empty for none`, fmt: v => String(v || 'None'), check: v => text(v, B.name, {empty: true})},
    every: {label: 'How often', hint: 'week | fortnight (the first and third of its weekday in the month) | month (the first)', fmt: v => (EVERY.find(x => x.id === v) || EVERY[0]).t, check: v => oneOf(v, EVERY_IDS, 'frequency'), options: () => EVERY.map(({id, t}) => ({id, t}))},
    day: {label: 'Its day', hint: '0 (Sunday) to 6', fmt: v => DAY_NAMES[v], check: v => dow(v), options: dayOptions()},
    at: {label: 'Its time', hint: 'HH:MM, or empty for any free time that day', fmt: v => v || 'Any time', check: anyTime},
    minutes: {label: 'Its length', hint: 'minutes, to the nearest 15; 30 to 240', fmt: v => `${v} min`, check: v => num(v, B.minutes, 'minutes')},
  },
  blocks(def, dowN, person, ctx) {
    const mine = read(def)
    return mine.on && mine.name && falls(mine, dowN, obj(ctx).day) ? [{id: 'community', kind: 'step', t: mine.name, at: mine.at, minutes: mine.minutes}] : []
  },
  steps(def, day, ctx) {
    const mine = read(def)
    if (!mine.name || !falls(mine, dowOf(day), day)) return []
    return [{
      id: 'community-go', at: mine.at || afterWake(def, day, ctx, 390), label: mine.name.slice(0, 40),
      do: `${mTxt(mine.minutes)} with ${mine.name}. Turning up is the whole step.`,
      why: 'You chose this commitment. The engine keeps its time in the week and counts the times you went; it claims nothing more.',
    }]
  },
  fields: ['attended'],
  fieldDefs: {attended: {t: 'Group or community', o: [[1, 'Went'], [0, 'Missed']]}},
  fieldEvery: {attended: 'week'},
  done: {'community-go': {field: 'attended', value: 1, skip: 0}},
  kpis: [{id: 'community-went', t: 'Turned up', unit: '', from: {step: 'community-go'}, target: def => (read(def).name ? true : null)}],
  simulate,
  review,
  plays: PLAYS,
  limits: 'None. This area is small on purpose, and optional.',
})

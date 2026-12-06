// Leisure: play, hobbies, rest that actually restores (docs/research/life-areas.md section 4).
//
// Protected time for one hobby and one full rest window a week, and a minimum of free time the
// week must leave. Free time is whatever the week has left after everything else; this area is
// where a definition that leaves too little of it is flagged. No effect is claimed: whether the
// time restores the person is for their own answers to show.
import { registerArea } from './base.js'
import { isTime } from '../person.js'
import { weekBudget } from '../schedule.js'
import { FIRST } from './plays8.js'
import {
  obj, isObj, fin, r2, hTxt, mTxt, DAY_NAMES, part, turnOn, told, pick, isDow, inRange,
  text, num, dow, dayOptions, anyTime, afterWake, today, dowOf, past, logOf, ticksOf, used, reviewDay, lastOn,
} from './kit.js'

export const LEISURE_BOUNDS = {
  hobby: 60,                                   // characters
  hobbyMinutes: {lo: 30, hi: 240, step: 15},
  restMinutes: {lo: 60, hi: 480, step: 30},
  // hours a week of free time a definition must leave. 10 is a starting value the person can
  // see and move, not a finding: no source in the guide sets one.
  minFree: {lo: 0, hi: 60, step: 1, def: 10},
}
const B = LEISURE_BOUNDS

function read(def) {
  const m = part(def, 'leisure')
  return {
    on: m.on === true,
    hobby: typeof m.hobby === 'string' ? m.hobby : '',
    hobbyDay: pick(m.hobbyDay, isDow, 6),
    hobbyAt: isTime(m.hobbyAt) ? m.hobbyAt : null,
    hobbyMinutes: pick(m.hobbyMinutes, inRange(B.hobbyMinutes.lo, B.hobbyMinutes.hi), 90),
    restDay: pick(m.restDay, isDow, 0),
    restMinutes: pick(m.restMinutes, inRange(B.restMinutes.lo, B.restMinutes.hi), 180),
    minFree: pick(m.minFree, inRange(B.minFree.lo, B.minFree.hi), B.minFree.def),
  }
}
const clean = t => String(t || '').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, B.hobby)

function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), flags = []
  if (!mine.on) return {flags}
  const budget = isObj(c.budget) && isObj(c.budget.byArea) ? c.budget : weekBudget(def, c.person, {from: today(c)})
  const own = fin(obj(budget.byArea).leisure) ? budget.byArea.leisure : 0, asked = fin(obj(budget.asked).leisure) ? budget.asked.leisure : 0
  const free = fin(budget.free) ? budget.free : 0, yours = r2(free + own)
  const outcomes = [
    {id: 'leisure.free', label: 'Free time a week that nothing claims', value: free, unit: 'hours'},
    {id: 'leisure.own', label: 'Hobby and rest window', value: own, unit: 'hours'},
    {id: 'leisure.yours', label: 'Time that is yours, in all', value: yours, unit: 'hours'},
    {id: 'leisure.min', label: 'The minimum you set', value: mine.minFree, unit: 'hours'},
  ]
  if (asked > own + .01) {
    flags.push({level: 'warn', path: 'areas.leisure.restMinutes', text: `Your hobby and rest window ask for ${hTxt(asked)} a week and the week has room for ${own > 0 ? hTxt(own) : 'none of it'}.`})
  }
  if (yours < mine.minFree) {
    flags.push({
      level: 'warn', path: 'areas.leisure.minFree',
      text: yours <= 0
        ? `This definition leaves no free time at all in the week; you set a minimum of ${hTxt(mine.minFree)}. Something has to come out, and the engine does not choose what.`
        : `This definition leaves ${hTxt(yours)} a week that is yours, under the ${hTxt(mine.minFree)} you set as the minimum. Something has to come out, and the engine does not choose what.`,
    })
  }
  return {outcomes, flags}
}

function review(def, logs, opts) {
  const mine = read(def), out = []
  if (!mine.on) return out
  const e = reviewDay(logs, opts)
  // 1. the hobby block not done on its last three days, with the app in use: make it shorter
  const ks = lastOn(e, mine.hobbyDay, 3), did = ks.filter(k => logOf(logs, k).fun === 1 || ticksOf(logs, k)['leisure-hobby'] === 'd').length
  const active = ks.filter(k => used(logs, k)).length, to = Math.max(B.hobbyMinutes.lo, Math.round(mine.hobbyMinutes / 2 / 15) * 15)
  if (!did && active >= 2 && to < mine.hobbyMinutes) {
    out.push({
      title: `${mine.hobby || 'Your hobby'} for ${mTxt(to)}, not ${mTxt(mine.hobbyMinutes)}`,
      why: `${mine.hobby || 'The hobby block'} was not logged on any of the last 3 ${DAY_NAMES[mine.hobbyDay]}s, and you used the app on ${active} of them. A shorter block is easier to protect; lengthen it again once it happens.`,
      ops: [{path: 'areas.leisure.hobbyMinutes', to}],
    })
  }
  // 2. "was it restoring" answered No on two of the last three answers: try a longer window
  const answers = past(e, 28).map(k => logOf(logs, k).restored).filter(v => v === 0 || v === 1 || v === 2).slice(0, 3), noes = answers.filter(v => v === 0).length
  const longer = Math.min(B.restMinutes.hi, mine.restMinutes + 60)
  if (answers.length === 3 && noes >= 2 && longer > mine.restMinutes) {
    out.push({
      title: `A rest window of ${hTxt(longer / 60)}, not ${hTxt(mine.restMinutes / 60)}`,
      why: `You answered “No” to “was it restoring” on ${noes} of your last 3 answers. One thing to try is a longer window with nothing planned; your next answers will show whether it helps. Nothing is claimed beyond that.`,
      ops: [{path: 'areas.leisure.restMinutes', to: longer}],
    })
  }
  return out.slice(0, 2)
}

// No evidence rows: the guide does not grade leisure. Each play is graded 'l' and claims only
// that the time is held. No source for how soon: FIRST.week (the first week it is kept).
const PLAYS = [
  {
    id: 'leisure-hobby', t: 'Protect one hobby block a week', size: 1, field: 'fun',
    cost: {minutes: 90, money: 0, effort: 1},
    benefit: 'The time is held in the week before work and study fill it. That is all that is claimed.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: (def, person) => {
      const first = clean(told(person, 'leisure').fun[0])
      return turnOn(def, 'leisure').concat(read(def).hobby || !first ? [] : [{path: 'areas.leisure.hobby', to: first}])
    },
  },
  {
    id: 'leisure-rest', t: 'One full rest window a week', size: 1, field: 'restored',
    cost: {minutes: 180, money: 0, effort: 1},
    benefit: 'Three hours with nothing planned, kept free in the week. Whether it restores you is for your own answers to show.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'leisure'),
  },
]

registerArea({
  id: 'leisure',
  modelDefs: {
    fun: {t: 'What you do for fun', kind: 'list', max: 5, maxLen: B.hobby, def: []},
    rest: {t: 'What actually rests you', kind: 'list', max: 5, maxLen: B.hobby, def: []},
    stopped: {t: 'Something you stopped doing and miss', kind: 'text', maxLen: 120, def: ''},
  },
  defaults: person => ({on: false, hobby: clean(told(person, 'leisure').fun[0]), hobbyDay: 6, hobbyAt: '', hobbyMinutes: 90, restDay: 0, restMinutes: 180, minFree: B.minFree.def}),
  paths: {
    hobby: {label: 'Your hobby', hint: `plain text, up to ${B.hobby} characters; may be empty`, fmt: v => String(v || 'Not named'), check: v => text(v, B.hobby, {empty: true})},
    hobbyDay: {label: 'Hobby day', hint: '0 (Sunday) to 6', fmt: v => DAY_NAMES[v], check: v => dow(v), options: dayOptions()},
    hobbyAt: {label: 'Hobby time', hint: 'HH:MM, or empty for any free time that day', fmt: v => v || 'Any time', check: anyTime},
    hobbyMinutes: {label: 'Hobby block', hint: 'minutes, to the nearest 15; 30 to 240', fmt: v => mTxt(v), check: v => num(v, B.hobbyMinutes, 'minutes')},
    restDay: {label: 'Rest day', hint: '0 (Sunday) to 6', fmt: v => DAY_NAMES[v], check: v => dow(v), options: dayOptions()},
    restMinutes: {label: 'Rest window', hint: 'minutes with nothing planned, to the nearest 30; 60 to 480', fmt: v => hTxt(v / 60), check: v => num(v, B.restMinutes, 'minutes')},
    minFree: {label: 'Free time to protect', hint: 'hours a week the definition must leave free, hobby and rest window included; 0 to 60. A starting value for you to move, not a finding', fmt: v => `${v} h a week`, check: v => num(v, B.minFree, 'hours a week'), why: 'Ten hours a week is a starting value for you to move. No source sets one.'},
  },
  blocks(def, dowN) {
    const mine = read(def), out = []
    if (!mine.on) return out
    if (mine.hobbyDay === dowN) out.push({id: 'hobby', kind: 'step', t: mine.hobby || 'Hobby', at: mine.hobbyAt, minutes: mine.hobbyMinutes})
    if (mine.restDay === dowN) out.push({id: 'rest', kind: 'step', t: 'Rest window', at: null, minutes: mine.restMinutes})
    return out
  },
  steps(def, day, ctx) {
    const mine = read(def), d = dowOf(day), out = [], rest = told(obj(ctx).person, 'leisure').rest.slice(0, 2).map(clean).filter(Boolean)
    if (mine.hobbyDay === d) {
      out.push({
        id: 'leisure-hobby', at: mine.hobbyAt || afterWake(def, day, ctx, 480), label: (mine.hobby || 'Hobby time').slice(0, 40),
        do: `${mTxt(mine.hobbyMinutes)} of ${mine.hobby ? mine.hobby : 'something you do for its own sake'}. It is in the plan, so it is not taken from anything.`,
        why: 'Protected so that work and study do not quietly fill it. Nothing more is claimed.',
      })
    }
    if (mine.restDay === d) {
      out.push({
        id: 'leisure-rest', at: afterWake(def, day, ctx, 510), label: 'Rest window',
        do: `${hTxt(mine.restMinutes / 60)} with nothing planned${rest.length ? `: ${rest.join(', ')}, or nothing at all` : ''}. No catching up.`,
        why: 'One window a week that nothing else may book. Afterwards, answer whether it was restoring: your answers are the evidence here.',
      })
    }
    return out
  },
  fields: ['fun', 'restored'],
  fieldDefs: {
    fun: {t: 'Hobby or play', o: [[1, 'Did it'], [0, 'Not today']]},
    restored: {t: 'Was it restoring', o: [[2, 'Yes'], [1, 'A little'], [0, 'No']]},
  },
  fieldEvery: {fun: 'week', restored: 'week'},
  done: {'leisure-hobby': {field: 'fun', value: 1, skip: 0}},
  kpis: [{id: 'leisure-fun', t: 'Hobby done', unit: '', per: 'week', from: {field: 'fun'}, target: () => 1}],
  simulate,
  review,
  plays: PLAYS,
  limits: 'None.',
})

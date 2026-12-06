// Learning: what you study and, above all, how (docs/research/life-areas.md section 4).
//
// Learning owns the reading or study block of the day while it is on: the planner's `day.read` is
// the source of its time and length, and blocks() lays it out with a short recall before it and a
// weekly review. The method is the investment (high-performer.md section 2): recall before
// rereading, sessions spaced out, practice with feedback, an AI used to quiz and explain.
//
// The study step itself is the day plan's own `read` step (peak/char.js builds it from the block),
// so it is not added a second time here: `done` maps it to this area's `study` signal.
//
// Evidence: the guide grades "Self-testing and spaced practice" as holding up (VERDICTS in
// peak/data.js). Everything else here is arithmetic on the person's own minutes.
import { registerArea } from './base.js'
import { toMin } from '../../util.js'
import { isTime } from '../person.js'
import { hhmm, nightOf, relTo } from '../clock.js'
import { checkChanges } from '../config.js'
import { FIRST } from './plays8.js'
import {
  obj, fin, r1, mTxt, DAY_NAMES, part, turnOn, told, pick, isDow, inRange,
  bool, num, dow, dayOptions, text, shift, dowOf, past, logOf, reviewDay, personOf,
} from './kit.js'

export const LEARNING_BOUNDS = {
  recall: 5,                                // minutes of recall before the block
  reviewMinutes: {lo: 10, hi: 60, step: 5}, // the weekly review
  topic: 80,                                // characters
  block: 20,                                // minutes a play plans when there is no study block yet
}
const B = LEARNING_BOUNDS
const METHODS = [
  {id: 'reread', t: 'Reread and highlight'}, {id: 'notes', t: 'Write summaries'}, {id: 'test', t: 'Test myself from memory'},
  {id: 'practice', t: 'Practice problems'}, {id: 'none', t: 'No fixed method'},
]

// the area's values and the planner's block, each read no further than its shape
function read(def) {
  const m = part(def, 'learning'), r = obj(obj(def).day).read
  return {
    on: m.on === true,
    block: r && isTime(r.at) && fin(r.minutes) && r.minutes > 0 ? {at: r.at, minutes: r.minutes} : null,
    recall: m.recall !== false, problem: m.problem === true, tutor: m.tutor === true,
    reviewDay: m.reviewDay === null ? null : pick(m.reviewDay, isDow, 0),
    reviewMinutes: pick(m.reviewMinutes, inRange(B.reviewMinutes.lo, B.reviewMinutes.hi), 20),
    topic: typeof m.topic === 'string' ? m.topic : '',
  }
}
// what comes before the block on a weekday: the weekly review on its day, else the recall.
// It ends as the block starts. With no room between waking and the block it is `soft`: its step
// follows the block, and its minutes are time to find that day (so they cannot clash).
function lead(def, mine, dowN, day) {
  const b = mine.block, minutes = mine.reviewDay === dowN ? mine.reviewMinutes : mine.recall ? B.recall : 0
  if (!b || !minutes) return null
  const n = nightOf(def, day), soft = !!n && relTo(n.wake, b.at) < minutes
  return {review: mine.reviewDay === dowN, minutes, soft, at: soft ? shift(b.at, b.minutes) : shift(b.at, -minutes)}
}
function blocks(def, dowN, person, ctx) {
  const mine = read(def)
  if (!mine.on || !mine.block) return []
  const out = [{id: 'read', kind: 'read', t: 'Read', at: mine.block.at, minutes: mine.block.minutes}]
  const l = lead(def, mine, dowN, obj(ctx).day)
  if (l) out.push(Object.assign(l.review ? {id: 'review', kind: 'read', t: 'Weekly review'} : {id: 'recall', kind: 'step', t: 'Recall'}, {at: l.soft ? null : l.at, minutes: l.minutes}))
  return out
}
const weekMinutes = def => [0, 1, 2, 3, 4, 5, 6].reduce((a, d) => a + blocks(def, d).reduce((x, b) => x + b.minutes, 0), 0)
// a study block for a definition that has none: ending as the wind-down starts, an hour before bed
function blockOps(def, person) {
  if (read(def).block) return []
  const n = nightOf(def), want = told(person, 'learning').minutes
  const m = fin(want) && want >= 5 ? want : B.block
  return n ? [{path: 'day.read', to: {at: hhmm(toMin(n.bed) - 60 - m), minutes: m}}] : []
}

function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), K = told(c.person, 'learning'), flags = []
  if (!mine.on) return {flags}
  if (K.method === 'reread' && !mine.recall) {
    flags.push({level: 'note', path: 'areas.learning.recall', text: 'You said you mostly reread. Rereading is rated low and self-testing high, and recall is off.', fix: [{path: 'areas.learning.recall', to: true}]})
  }
  if (!mine.block) {
    const fix = blockOps(def, c.person)
    flags.push(Object.assign({level: 'warn', path: 'day.read', text: 'Learning is on but no study block is planned, so there are no hours to count.'}, fix.length ? {fix} : null))
    return {flags}
  }
  if (fin(K.minutes) && K.minutes >= 5 && mine.block.minutes > K.minutes) {
    flags.push({level: 'note', path: 'day.read', text: `The study block is ${mTxt(mine.block.minutes)} and you said you have ${mTxt(K.minutes)} a day.`, fix: [{path: 'day.read', to: {at: mine.block.at, minutes: K.minutes}}]})
  }
  const week = weekMinutes(def), year = r1(week * 52 / 60), a = obj(obj(def).policy).adherence
  const outcomes = [
    {id: 'learning.week', label: 'Study a week', value: r1(week / 60), unit: 'hours'},
    {id: 'learning.year', label: 'Study in a year', value: year, unit: 'hours'},
    // the cost of waiting, as arithmetic: the hours behind you at each point, starting now or in a year
    {id: 'learning.wait', label: 'Starting now against starting in a year', value: year, unit: 'hours', now: {1: year, 5: r1(year * 5)}, later: {1: 0, 5: r1(year * 4)},
     text: `Start now and a year from today you have about ${year} hours of study behind you; start in a year and you have none. The gap stays ${year} hours for as long as you keep the same pace.`},
  ]
  if (fin(a) && a > 0 && a < 1) outcomes.push({id: 'learning.yearLikely', label: `At the ${Math.round(a * 100)}% follow-through the engine assumes`, value: r1(year * a), unit: 'hours'})
  const out = {outcomes, flags}
  const weeks = fin(c.weeks) && c.weeks > 0 ? Math.min(520, Math.round(c.weeks)) : 0
  if (weeks) {
    out.series = {
      hours: Array.from({length: weeks}, (_, i) => r1(week * (i + 1) / 60)),
      hoursLater: Array.from({length: weeks}, (_, i) => r1(week * Math.max(0, i + 1 - 52) / 60)),
    }
  }
  return out
}

function review(def, logs, opts) {
  const mine = read(def)
  if (!mine.on || !mine.block) return []
  const e = reviewDay(logs, opts), m = mine.block.minutes, out = []
  const logged = n => past(e, n).map(k => logOf(logs, k).study).filter(v => v === 0 || v === 1 || v === 2)
  const week = logged(7), full = week.filter(v => v === 2).length, est = week.reduce((a, v) => a + (v === 2 ? m : v === 1 ? m / 2 : 0), 0)
  const did = `You did the whole study block on ${full} of the last 7 days, about ${mTxt(Math.round(est))} counting a part block as half`
  // 1. studying, without recall: add it
  if (!mine.recall && full >= 4) {
    out.push({
      title: 'Add 5 minutes of recall before you study',
      why: `${did}. Self-testing is one of the two study techniques rated high utility, and rereading is rated low. Five minutes of writing down what you remember, before you open anything, is the cheapest way to use that.`,
      ops: [{path: 'areas.learning.recall', to: true}],
    })
  }
  // 2. studying most days for two weeks, with no weekly review: space it
  const two = logged(14).filter(v => v === 2).length
  if (mine.reviewDay === null && two >= 8) {
    out.push({
      title: 'Add a weekly review on Sunday',
      why: `You did the whole study block on ${two} of the last 14 days. Spaced practice is the other technique rated high utility: ${mTxt(mine.reviewMinutes)} once a week going back over the week’s material from memory.`,
      ops: [{path: 'areas.learning.reviewDay', to: 0}],
    })
  }
  // 3. the block held all week and the person has more minutes than it uses: lengthen it a little
  const have = told(personOf(logs), 'learning').minutes
  if (full >= 6 && fin(have) && have >= m + 5) {
    const to = Math.min(have, m + 10), person = personOf(logs)
    // keep the start; where that runs too late, keep the end
    const r = [{at: mine.block.at, minutes: to}, {at: shift(mine.block.at, m - to), minutes: to}].map(v => checkChanges([{path: 'day.read', to: v}], def, person)).find(x => x.ok)
    if (r) {
      out.push({
        title: `Study for ${to} minutes, not ${m}`,
        why: `${did}, and you said you have ${mTxt(have)} a day. Ten minutes more a day is about ${Math.round((to - m) * 365 / 60)} hours over a year.`,
        ops: r.changes,
      })
    }
  }
  return out.slice(0, 2)
}

const PLAYS = [
  {
    // VERDICTS "Self-testing and spaced practice": holds up ('w'). "Within a week" and
    // "compounds" are high-performer.md section 4's own example of a daily recall session.
    // 35 minutes: 5 a day. Size 2: the guide calls these two the techniques rated high utility.
    id: 'learning-recall', t: 'Recall before rereading', size: 2, field: 'recall',
    cost: {minutes: 7 * B.recall, money: 0, effort: 2},
    benefit: 'Self-testing is one of the two study techniques rated high utility in a review of ten; rereading and highlighting were rated low. The review is of student learning.',
    first: FIRST.week, lasts: 'compounds', evidence: 'w',
    start: (def, person) => turnOn(def, 'learning').concat(part(def, 'learning').recall === true ? [] : [{path: 'areas.learning.recall', to: true}], blockOps(def, person)),
    on: def => { const m = read(def); return m.on && m.recall && !!m.block },
    accrues: () => ({unit: 'minutes', per: 'day', amount: B.recall}),
  },
  {
    // The same claim row, the other technique. No source says how soon spacing shows: FIRST.fortnight
    // (the framework's table), since it needs at least one return to material after a gap.
    id: 'learning-space', t: 'Space it out: a weekly review', size: 2,
    cost: {minutes: 20, money: 0, effort: 1},
    benefit: 'Spaced practice is the other technique rated high utility: coming back to material after a gap, rather than once in one long sitting.',
    first: FIRST.fortnight, lasts: 'compounds', evidence: 'w',
    start: (def, person) => turnOn(def, 'learning').concat(isDow(part(def, 'learning').reviewDay) ? [] : [{path: 'areas.learning.reviewDay', to: 0}], blockOps(def, person)),
    on: def => { const m = read(def); return m.on && m.reviewDay !== null && !!m.block },
    accrues: def => ({unit: 'minutes', per: 'week', amount: read(def).reviewMinutes}),
  },
  {
    // Arithmetic, not a finding: 20 minutes a day is 121.7 hours a year. "Investing early"
    // (high-performer.md section 2) is firm in direction and an inference for adults: 'l'.
    id: 'learning-block', t: 'A daily study block', size: 1, field: 'study',
    cost: {minutes: 7 * B.block, money: 0, effort: 2},
    benefit: 'Twenty minutes a day is about 120 hours in a year, and skills build on skills. That counts the time; what it produces depends on how it is spent.',
    first: FIRST.month, lasts: 'compounds', evidence: 'l',
    start: (def, person) => turnOn(def, 'learning').concat(blockOps(def, person)),
    on: def => { const m = read(def); return m.on && !!m.block },
    accrues: def => ({unit: 'minutes', per: 'day', amount: (read(def).block || {minutes: B.block}).minutes}),
  },
  {
    // high-performer.md section 2, "Deliberate practice": mixed, "necessary, not sufficient": 'l'.
    // No extra minutes: it is how the block opens.
    id: 'learning-problem', t: 'One hard problem a day', size: 1,
    cost: {minutes: 0, money: 0, effort: 3},
    benefit: 'Structured practice with feedback matters, but explains less of the difference between people than once claimed, and how much depends on the field. Necessary, not sufficient.',
    first: FIRST.fortnight, lasts: 'holds', evidence: 'l',
    start: (def, person) => turnOn(def, 'learning').concat(part(def, 'learning').problem === true ? [] : [{path: 'areas.learning.problem', to: true}], blockOps(def, person)),
    on: def => { const m = read(def); return m.on && m.problem },
  },
  {
    // The two techniques are graded; doing them with an AI is the engine's inference
    // (high-performer.md section 3), so 'l'. money null: the tool's price is the person's to check.
    id: 'learning-tutor', t: 'An AI as tutor: quiz and explain, not answer', size: 1,
    cost: {minutes: 0, money: null, effort: 1},
    benefit: 'An AI that quizzes you and marks your attempt serves the two techniques that work: recall first, then ask. Using an AI for it is the engine’s inference, not a tested result.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: (def, person) => turnOn(def, 'learning').concat(part(def, 'learning').tutor === true ? [] : [{path: 'areas.learning.tutor', to: true}], blockOps(def, person)),
    on: def => { const m = read(def); return m.on && m.tutor },
  },
]

registerArea({
  id: 'learning',
  modelDefs: {
    what: {t: 'What you want to learn', kind: 'text', maxLen: 120, def: ''},
    why: {t: 'Why', kind: 'text', maxLen: 160, def: '', hint: 'What it is for: a goal, a role, or curiosity.'},
    method: {t: 'How you study now', kind: 'choice', options: METHODS, def: ''},
    minutes: {t: 'Minutes a day you can give it', kind: 'number', min: 0, max: 120, step: 5, def: null, unit: 'minutes', hint: 'Leave empty to use your reading minutes.'},
  },
  defaults(person) {
    const K = told(person, 'learning'), topics = obj(obj(person).mind).topics
    return {on: false, recall: true, problem: false, tutor: false, reviewDay: 0, reviewMinutes: 20, topic: (K.what || (typeof topics === 'string' ? topics : '')).slice(0, B.topic)}
  },
  paths: {
    recall: {label: 'Recall first', hint: 'true | false: 5 minutes of recall from memory before the study block', fmt: v => (v ? 'On' : 'Off'), check: bool, why: 'Self-testing is one of the two study techniques rated high utility; rereading is rated low.'},
    problem: {label: 'One hard problem', hint: 'true | false: open the block with one problem you cannot do yet', fmt: v => (v ? 'On' : 'Off'), check: bool},
    tutor: {label: 'AI as tutor', hint: 'true | false: use an AI to quiz you and explain, not to hand over answers', fmt: v => (v ? 'On' : 'Off'), check: bool},
    reviewDay: {label: 'Weekly review day', hint: '0 (Sunday) to 6, or null for none; the review takes the place of that day’s recall', fmt: v => (v === null ? 'None' : DAY_NAMES[v]), check: v => dow(v, {none: true}), options: dayOptions({none: true}), why: 'Spaced practice is the other study technique rated high utility: a weekly return to the week’s material.'},
    reviewMinutes: {label: 'Weekly review length', hint: 'minutes, to the nearest 5; 10 to 60', fmt: v => `${v} min`, check: v => num(v, B.reviewMinutes, 'minutes')},
    topic: {label: 'What the block is for', hint: `plain text, up to ${B.topic} characters; may be empty`, fmt: v => String(v || 'Not set'), check: v => text(v, B.topic, {empty: true})},
  },
  blocks,
  // the recall (or, on its day, the weekly review) before the block, and the hard problem that
  // opens it. The block's own step is the day plan's `read`.
  steps(def, day, ctx) {
    const mine = read(def), out = []
    if (!mine.block) return out
    const l = lead(def, mine, dowOf(day), day)
    const about = mine.topic ? ` (${mine.topic})` : '', ai = mine.tutor ? ' Or have an AI quiz you on it, without showing you the answers first.' : ''
    if (l && l.review) {
      out.push({id: 'learning-review', at: l.at, label: 'Weekly review', do: `${mTxt(l.minutes)}: from memory, write down the main points of this week’s material${about}. Check them, and mark what to come back to.${ai}`, why: 'Spaced practice is one of the two study techniques rated high utility: coming back after a gap rather than once in one sitting.'})
    } else if (l) {
      out.push({id: 'learning-recall', at: l.at, label: 'Recall first', do: `Before you open anything: ${mTxt(l.minutes)} writing down what you remember of yesterday’s material${about}. Then check it.${ai}`, why: 'Self-testing is one of the two study techniques rated high utility; rereading and highlighting are rated low.'})
    }
    if (mine.problem) {
      out.push({id: 'learning-problem', at: mine.block.at, label: 'One hard problem', do: `Open the block with one problem you cannot do yet. Attempt it before you look anything up, then get the attempt checked.${mine.tutor ? ' An AI can mark it: ask for the gap, not the solution.' : ''}`, why: 'Practice with feedback matters, though it explains less of the difference between people than once claimed, and how much depends on the field.'})
    }
    return out
  },
  fields: ['study', 'recall'],
  fieldDefs: {
    study: {t: 'Study block', o: [[2, 'Whole block'], [1, 'Part of it'], [0, 'Skipped']]},
    recall: {t: 'Recall from memory', o: [[2, 'Most came back'], [1, 'Some came back'], [0, 'Did not try']]},
  },
  fieldEvery: {study: 'day', recall: 'day'},
  // ticking the day plan's Read step logs the study block; the recall and the review log recall
  done: {
    read: {field: 'study', value: 2, skip: 0},
    'learning-recall': {field: 'recall', value: 1, skip: 0},
    'learning-review': {field: 'recall', value: 1, skip: 0},
  },
  // lead measures: the block done, and recall before it
  kpis: [
    {id: 'learning-study', t: 'Study block done', unit: '', from: {field: 'study'}, target: def => (read(def).block ? 2 : null)},
    {id: 'learning-recall', t: 'Recall before studying', unit: '', from: {field: 'recall'}, target: def => (read(def).block && read(def).recall ? 1 : null)},
  ],
  simulate,
  review,
  plays: PLAYS,
  limits: 'Nothing is claimed about results beyond what the techniques’ own evidence supports.',
})

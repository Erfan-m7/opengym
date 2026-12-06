// Communication: writing, speaking, presenting, persuading, listening
// (docs/research/life-areas.md section 4).
//
// A small daily writing habit, a weekly spoken repetition, feedback on one piece a week, and a
// rehearsal aloud in the days before anything that matters. What is counted is repetitions and
// minutes; nothing is claimed about what they return.
//
// Evidence (high-performer.md section 2): employer surveys put communication at the top of what
// they want and find lacking in new graduates. That is firm on what is valued; these are surveys,
// not measured returns, so every play here is graded 'l' and says so.
import { registerArea } from './base.js'
import { FIRST } from './plays8.js'
import {
  obj, isObj, fin, r1, plural, mTxt, DAY_NAMES, part, isOn, turnOn, told, pick, isDow, inRange, yes, no,
  text, num, dow, dayOptions, slot, isSlot, slotAt, slotTxt, hard, afterWake, beforeBed, asDate, readDate, niceDate, today, dowOf, daysBetween,
  past, logOf, reviewDay,
} from './kit.js'

export const COMMS_BOUNDS = {
  writeMinutes: {lo: 5, hi: 30, step: 5},
  speakMinutes: {lo: 5, hi: 30, step: 5},
  feedbackMinutes: 10,        // asking for feedback on one piece
  rehearseMinutes: 15,        // one run-through aloud
  rehearseDays: 3,            // the days before the date on which a rehearsal is planned
  rehearse: 60,               // characters of what is coming up
}
const B = COMMS_BOUNDS
const FEEDBACK = [{id: 'person', t: 'A person'}, {id: 'ai', t: 'An AI'}, {id: 'both', t: 'Both'}, {id: 'none', t: 'No one yet'}]

function rehearseCheck(v) {
  if (v === null) return yes(null)
  if (!isObj(v)) return no('What is coming up and its date, or none.')
  const t = text(v.t, B.rehearse)
  if (!t.ok) return t
  return asDate(v.on) ? yes({t: t.value, on: v.on}) : no('It needs its date, as YYYY-MM-DD.')
}
function read(def) {
  const m = part(def, 'comms'), r = m.rehearse
  return {
    on: m.on === true,
    writeMinutes: pick(m.writeMinutes, inRange(B.writeMinutes.lo, B.writeMinutes.hi), 10),
    writeAt: pick(m.writeAt, isSlot, 'evening'),
    speakDay: m.speakDay === null ? null : pick(m.speakDay, isDow, 3),
    speakMinutes: pick(m.speakMinutes, inRange(B.speakMinutes.lo, B.speakMinutes.hi), 10),
    feedbackDay: m.feedbackDay === null ? null : pick(m.feedbackDay, isDow, 5),
    rehearse: isObj(r) && typeof r.t === 'string' && asDate(r.on) ? {t: r.t, on: r.on} : null,
  }
}
// days from a date to what is coming up, when a rehearsal is planned that day (1 to rehearseDays), else 0
const toGo = (mine, day) => { const n = mine.rehearse && day ? daysBetween(day, mine.rehearse.on) : 0; return n >= 1 && n <= B.rehearseDays ? n : 0 }
// what a person said is coming up, as the definition holds it; null without a date on or after e
function upcoming(person, e) {
  const K = told(person, 'comms'), on = readDate(K.comingOn)
  return K.coming && on && on >= e ? {t: K.coming.slice(0, B.rehearse), on} : null
}

function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), flags = []
  if (!mine.on) return {flags}
  const e = today(c), week = 7 * mine.writeMinutes + (mine.speakDay === null ? 0 : mine.speakMinutes) + (mine.feedbackDay === null ? 0 : B.feedbackMinutes)
  const weeks = fin(c.weeks) && c.weeks > 0 ? Math.min(520, Math.round(c.weeks)) : 52
  const spoken = mine.speakDay === null ? 0 : 1, asked = mine.feedbackDay === null ? 0 : 1
  const outcomes = [
    {id: 'comms.week', label: 'Practice a week', value: r1(week / 60), unit: 'hours'},
    {id: 'comms.written', label: `Paragraphs written in ${plural(weeks, 'week')}`, value: 7 * weeks, unit: 'repetitions'},
    {id: 'comms.spoken', label: `Explanations recorded in ${plural(weeks, 'week')}`, value: spoken * weeks, unit: 'repetitions'},
    {id: 'comms.feedback', label: `Pieces sent for feedback in ${plural(weeks, 'week')}`, value: asked * weeks, unit: 'repetitions'},
    // the cost of waiting, as arithmetic: repetitions behind you a year from today, starting now or in a year
    {id: 'comms.wait', label: 'Starting now against starting in a year', value: 364 + 52 * spoken, unit: 'repetitions', now: {1: 364 + 52 * spoken}, later: {1: 0},
     text: `Start now and a year from today you have written 364 paragraphs${spoken ? ' and recorded 52 explanations' : ''}; start in a year and you have none. That counts repetitions, not what they are worth.`},
  ]
  if (mine.rehearse && mine.rehearse.on < e) {
    flags.push({level: 'note', path: 'areas.comms.rehearse', text: `“${mine.rehearse.t}” was on ${niceDate(mine.rehearse.on)}. Clear it, or put in what comes next.`, fix: [{path: 'areas.comms.rehearse', to: null}]})
  }
  const up = upcoming(c.person, e)
  if (up && !mine.rehearse) {
    flags.push({level: 'note', path: 'areas.comms.rehearse', text: `You said “${up.t}” is coming up on ${niceDate(up.on)}, and no rehearsal is planned for it.`, fix: [{path: 'areas.comms.rehearse', to: up}]})
  }
  return {outcomes, flags, series: {written: Array.from({length: weeks}, (_, i) => 7 * (i + 1))}}
}

function review(def, logs, opts) {
  const mine = read(def), out = []
  if (!mine.on) return out
  const e = reviewDay(logs, opts)
  // 1. what was coming up has passed: clear it
  if (mine.rehearse && mine.rehearse.on < e) {
    out.push({
      title: `Clear “${mine.rehearse.t}”`,
      why: `Its date, ${niceDate(mine.rehearse.on)}, has passed, so no more rehearsals are planned for it.`,
      ops: [{path: 'areas.comms.rehearse', to: null}],
    })
  }
  const week = past(e, 7).map(k => logOf(logs, k).wrote).filter(v => v === 0 || v === 1), wrote = week.filter(v => v === 1).length
  // 2. the paragraph written on one day or none of a week it was answered: make it shorter
  if (week.length >= 4 && wrote <= 1 && mine.writeMinutes > B.writeMinutes.lo) {
    out.push({
      title: `Write for ${B.writeMinutes.lo} minutes, not ${mine.writeMinutes}`,
      why: `You logged the paragraph as written on ${wrote} of the ${plural(week.length, 'day')} you answered last week. ${plural(B.writeMinutes.lo, 'minute')} is easier to start. Lengthen it again once it is a habit.`,
      ops: [{path: 'areas.comms.writeMinutes', to: B.writeMinutes.lo}],
    })
  }
  // 3. writing most days, with no spoken repetition planned: add one
  if (wrote >= 5 && mine.speakDay === null) {
    out.push({
      title: 'Add a spoken repetition on Wednesday',
      why: `You wrote on ${wrote} of the last 7 days. Speaking is the other half: ${mTxt(mine.speakMinutes)} once a week, recording one explanation and playing it back.`,
      ops: [{path: 'areas.comms.speakDay', to: 3}],
    })
  }
  return out.slice(0, 2)
}

const SURVEY = 'Employer surveys put communication at the top of what they want and find lacking in new graduates. That shows it is valued; these are surveys, not measured returns.'
const PLAYS = [
  {
    // Section 2, "Communication": surveys, so 'l'. 70 minutes: ten a day. "Does not expire"
    // (section 3) is why it is 'compounds'. No source for how soon: FIRST.fortnight.
    id: 'comms-paragraph', t: 'One clear paragraph a day', size: 1, field: 'wrote',
    cost: {minutes: 70, money: 0, effort: 2},
    benefit: SURVEY,
    first: FIRST.fortnight, lasts: 'compounds', evidence: 'l',
    start: def => turnOn(def, 'comms'),
    accrues: def => ({unit: 'minutes', per: 'day', amount: read(def).writeMinutes}),
  },
  {
    // Practice with feedback: section 2, "Deliberate practice", mixed ("necessary, not sufficient").
    id: 'comms-replay', t: 'Record and replay one explanation a week', size: 1, field: 'spoke',
    cost: {minutes: 10, money: 0, effort: 2},
    benefit: 'Hearing yourself back is practice with feedback. Structured practice matters, but explains less of the difference between people than once claimed, and how much depends on the field.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'comms').concat(isDow(part(def, 'comms').speakDay) ? [] : [{path: 'areas.comms.speakDay', to: 3}]),
    on: def => isOn(def, 'comms') && read(def).speakDay !== null,
  },
  {
    id: 'comms-feedback', t: 'Ask for specific feedback once a week', size: 1, field: 'fbchange',
    cost: {minutes: B.feedbackMinutes, money: 0, effort: 2},
    benefit: 'One piece a week goes to a person or an AI with one question: what was unclear? Practice with feedback is necessary, not sufficient; nothing more is claimed.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'comms').concat(isDow(part(def, 'comms').feedbackDay) ? [] : [{path: 'areas.comms.feedbackDay', to: 5}]),
    on: def => isOn(def, 'comms') && read(def).feedbackDay !== null,
  },
  {
    // high-performer.md section 7.5: shots are kept cheap by drafting them. The count lives in
    // Career (areas.career.shots); this is only the habit of writing the ask short. No evidence
    // row, so 'l'; a habit to tick, so start() changes nothing.
    id: 'comms-shot-draft', t: 'Draft a shot in ten minutes', size: 1,
    cost: {minutes: 0, money: 0, effort: 2},
    benefit: 'A short, clear ask is cheap to send, and cheap attempts are the ones that get made. Most get a no or no answer, which is why Career counts the attempts and not the replies.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: () => [],
  },
]

registerArea({
  id: 'comms',
  modelDefs: {
    where: {t: 'Where you write and speak', kind: 'text', maxLen: 120, def: '', hint: 'Work email, reports, meetings, a class, online.'},
    hard: {t: 'What you find hard', kind: 'text', maxLen: 160, def: ''},
    coming: {t: 'Anything coming up', kind: 'text', maxLen: B.rehearse, def: '', hint: 'A talk, an interview, a negotiation.'},
    comingOn: {t: 'Its date', kind: 'text', maxLen: 10, def: '', hint: 'YYYY-MM-DD.'},
    feedback: {t: 'Who can give you feedback', kind: 'choice', options: FEEDBACK, def: ''},
  },
  defaults: person => ({on: false, writeMinutes: 10, writeAt: 'evening', speakDay: 3, speakMinutes: 10, feedbackDay: 5, rehearse: upcoming(person, '')}),
  paths: {
    writeMinutes: {label: 'Daily writing', hint: 'minutes, to the nearest 5; 5 to 30', fmt: v => `${v} min`, check: v => num(v, B.writeMinutes, 'minutes')},
    writeAt: {label: 'Writing time', hint: 'HH:MM, or morning | midday | evening', fmt: slotTxt, check: slot},
    speakDay: {label: 'Speaking day', hint: '0 (Sunday) to 6, or null for none: record one explanation and play it back', fmt: v => (v === null ? 'None' : DAY_NAMES[v]), check: v => dow(v, {none: true}), options: dayOptions({none: true})},
    speakMinutes: {label: 'Speaking length', hint: 'minutes, to the nearest 5; 5 to 30', fmt: v => `${v} min`, check: v => num(v, B.speakMinutes, 'minutes')},
    feedbackDay: {label: 'Feedback day', hint: '0 (Sunday) to 6, or null for none: ask for feedback on one piece', fmt: v => (v === null ? 'None' : DAY_NAMES[v]), check: v => dow(v, {none: true}), options: dayOptions({none: true})},
    rehearse: {
      label: 'Coming up', hint: `null, or {t: what it is, up to ${B.rehearse} characters; on: its date, YYYY-MM-DD}; a rehearsal aloud is planned on the ${B.rehearseDays} days before it`, fmt: v => (v ? `${v.t}, ${niceDate(v.on)}` : 'Nothing'), check: rehearseCheck,
      form: {
        kind: 'record', empty: null, none: 'Nothing coming up',
        fields: [
          {id: 't', t: 'What is coming up', kind: 'text', maxLen: B.rehearse, required: true, hint: 'A talk, an interview, a negotiation.'},
          {id: 'on', t: 'Its date', kind: 'date', required: true, hint: `A rehearsal aloud is planned on the ${B.rehearseDays} days before it.`},
        ],
      },
    },
  },
  // the paragraph at its clock time (a named slot is time to find); the spoken repetition, the
  // feedback and a rehearsal as time to find
  blocks(def, dowN, person, ctx) {
    const mine = read(def), day = obj(ctx).day
    if (!mine.on) return []
    const out = [{id: 'write', kind: 'step', t: 'Write one paragraph', at: hard(mine.writeAt), minutes: mine.writeMinutes}]
    if (toGo(mine, day) && dowOf(day) === dowN) out.push({id: 'rehearse', kind: 'step', t: 'Rehearse aloud', at: null, minutes: B.rehearseMinutes})
    else if (mine.speakDay === dowN) out.push({id: 'speak', kind: 'step', t: 'Say it aloud', at: null, minutes: mine.speakMinutes})
    if (mine.feedbackDay === dowN) out.push({id: 'feedback', kind: 'step', t: 'Ask for feedback', at: null, minutes: B.feedbackMinutes})
    return out
  },
  steps(def, day, ctx) {
    const mine = read(def), d = dowOf(day), at = slotAt(mine.writeAt, def, day, ctx), n = toGo(mine, day)
    const out = [{
      id: 'comms-write', at, label: 'Write one paragraph',
      do: `${mTxt(mine.writeMinutes)}: one clear paragraph on something from today. One point, said plainly, then cut what it does not need.`,
      why: SURVEY,
    }]
    if (n) {
      out.push({
        id: 'comms-rehearse', at: beforeBed(def, day, ctx, 135), label: 'Rehearse aloud',
        do: `${mine.rehearse.t} is in ${plural(n, 'day')}. Say it through once, out loud, start to finish, and time it.`,
        why: 'A run-through aloud is practice you can hear. Practice with feedback is necessary, not sufficient; nothing more is claimed.',
      })
    } else if (mine.speakDay === d) {
      out.push({
        id: 'comms-speak', at: beforeBed(def, day, ctx, 135), label: 'Say it aloud',
        do: `${mTxt(mine.speakMinutes)}: record yourself explaining one idea, play it back once, and note one thing to change.`,
        why: 'Hearing yourself back is practice with feedback. How much practice explains depends on the field; it is necessary, not sufficient.',
      })
    }
    if (mine.feedbackDay === d) {
      const who = told(obj(ctx).person, 'comms').feedback
      out.push({
        id: 'comms-feedback', at: afterWake(def, day, ctx, 375), label: 'Ask for feedback',
        do: `Send one piece from this week to ${who === 'ai' ? 'an AI' : who === 'person' ? 'someone' : 'a person or an AI'} with one question: what was unclear? Then change one thing.`,
        why: 'Specific feedback is what turns repetition into practice. The engine gives structure; it does not write your messages for you.',
      })
    }
    return out
  },
  fields: ['wrote', 'spoke', 'fbchange'],
  fieldDefs: {
    wrote: {t: 'Wrote a paragraph', o: [[1, 'Done'], [0, 'Not today']]},
    spoke: {t: 'Said it aloud', o: [[1, 'Done'], [0, 'Not today']]},
    fbchange: {t: 'After feedback', o: [[2, 'Changed something'], [1, 'Got feedback'], [0, 'None']]},
  },
  fieldEvery: {wrote: 'day', spoke: 'week', fbchange: 'week'},
  // the weekly repetition and a rehearsal never fall on the same day, so they can share `spoke`
  done: {
    'comms-write': {field: 'wrote', value: 1, skip: 0},
    'comms-speak': {field: 'spoke', value: 1, skip: 0},
    'comms-rehearse': {field: 'spoke', value: 1, skip: 0},
    'comms-feedback': {field: 'fbchange', value: 1, skip: 0},
  },
  kpis: [
    {id: 'comms-wrote', t: 'Paragraph written', unit: '', from: {field: 'wrote'}, target: () => 1},
    {id: 'comms-spoke', t: 'Said it aloud', unit: '', from: {step: 'comms-speak'}, target: def => (read(def).speakDay === null ? null : true)},
  ],
  simulate,
  review,
  plays: PLAYS,
  limits: 'The engine gives structure and feedback on clarity. It does not write your messages to other people for you unless you ask.',
})

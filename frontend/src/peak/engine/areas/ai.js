// AI leverage: using AI well on real work, checking it, and building with it
// (docs/research/life-areas.md section 4).
//
// One real task a day done with AI and checked, a small build or automation each week, and a list
// of the tasks tried with what worked. The only projection is the person's own estimate of the
// time those tasks save, and it is labelled as their estimate.
//
// Evidence (high-performer.md section 2): in a study of about 5,200 support agents an AI
// assistant raised issues resolved per hour by about 14%, and by much more for the least
// experienced; in an experiment with 453 professionals it sped up short writing tasks, which the
// authors caution were simpler than real work. Firm that gains exist on some tasks; the size
// depends on the task and the person. So every play here is graded 'l'.
import { registerArea } from './base.js'
import { FIRST } from './plays8.js'
import {
  obj, isObj, fin, r1, plural, mTxt, hTxt, DAY_NAMES, part, isOn, turnOn, told, pick, isDow, inRange, yes, no,
  bool, text, num, dow, dayOptions, list, shift, slotAt, afterWake, beforeBed, workOn, dowOf, past, logOf, reviewDay,
} from './kit.js'

export const AI_BOUNDS = {
  buildMinutes: {lo: 30, hi: 120, step: 15},
  tasks: 10, task: 80,             // tasks listed, and the characters of one
  saves: {lo: 0, hi: 600, step: 5}, // minutes a week a task saves, by the person's own estimate
  taskMinutes: 15,                 // what the daily task claims: inside work hours it claims nothing extra
}
const B = AI_BOUNDS
const WORKED = [{id: '', t: 'Not tried'}, {id: 'yes', t: 'Worked'}, {id: 'partly', t: 'Partly'}, {id: 'no', t: 'Did not work'}]
const WORKED_IDS = WORKED.map(w => w.id)
const APPROVED = [{id: 'yes', t: 'Yes'}, {id: 'no', t: 'No'}, {id: 'unsure', t: 'Not sure'}]
const CAUTION = 'Keep confidential and other people’s personal data out of tools not approved for it.'

function taskCheck(x) {
  if (!isObj(x)) return no('A task is what it is, whether it worked, and the minutes a week you estimate it saves.')
  const t = text(x.t, B.task)
  if (!t.ok) return t
  const worked = x.worked === undefined ? '' : x.worked
  if (typeof worked !== 'string' || !WORKED_IDS.includes(worked)) return no('Whether it worked is "" (not tried), yes, partly or no.')
  const saves = num(x.saves === undefined ? 0 : x.saves, B.saves, 'minutes a week')
  return saves.ok ? yes({t: t.value, worked, saves: saves.value}) : saves
}
function read(def) {
  const m = part(def, 'ai')
  return {
    on: m.on === true,
    daily: m.daily !== false,
    buildDay: m.buildDay === null ? null : pick(m.buildDay, isDow, 6),
    buildMinutes: pick(m.buildMinutes, inRange(B.buildMinutes.lo, B.buildMinutes.hi), 60),
    tasks: (Array.isArray(m.tasks) ? m.tasks : []).filter(x => isObj(x) && typeof x.t === 'string' && x.t).slice(0, B.tasks),
  }
}
const hasWork = def => { const w = obj(obj(def).day).work; return !!w && Array.isArray(w.days) && w.days.length > 0 }
// the daily task: an hour into work on a work day; with no work days at all, every day at midday
// ({at, soft}: soft when it is not inside work, so its minutes are time to find); null on a day off
function taskAt(def, dowN, day, ctx) {
  const w = workOn(def, dowN)
  return w ? {at: shift(w.start, 60), soft: false} : hasWork(def) ? null : {at: slotAt('midday', def, day, ctx), soft: true}
}
// minutes a week the listed tasks save, by the person's own estimates: the ones that worked or partly worked
const saved = mine => mine.tasks.filter(x => (x.worked === 'yes' || x.worked === 'partly') && fin(x.saves)).reduce((a, x) => a + x.saves, 0)

function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), flags = []
  if (!mine.on) return {flags}
  const gross = saved(mine), cost = mine.buildDay === null ? 0 : mine.buildMinutes
  const tried = mine.tasks.filter(x => x.worked).length, worked = mine.tasks.filter(x => x.worked === 'yes' || x.worked === 'partly').length
  const outcomes = [
    {id: 'ai.saved', label: 'Hours a week freed, by your own estimate', value: r1(gross / 60), unit: 'hours', estimate: true},
    {id: 'ai.cost', label: 'Hours a week the weekly build takes', value: r1(cost / 60), unit: 'hours'},
    {id: 'ai.net', label: 'Net, by your own estimate', value: r1((gross - cost) / 60), unit: 'hours', estimate: true},
    {id: 'ai.tried', label: 'Tasks tried', value: tried, unit: 'tasks', worked, listed: mine.tasks.length},
  ]
  if (!gross) flags.push({level: 'note', path: 'areas.ai.tasks', text: 'No task on your list has worked with a time-saved estimate yet, so no hours are projected. The figure is only ever your own estimate.'})
  if (told(c.person, 'ai').approved === 'no') flags.push({level: 'note', path: 'areas.ai.daily', text: `You said no tool is approved for your work’s data. ${CAUTION}`})
  const out = {outcomes, flags}
  const weeks = fin(c.weeks) && c.weeks > 0 ? Math.min(520, Math.round(c.weeks)) : 0
  if (weeks && gross) out.series = {savedHours: Array.from({length: weeks}, (_, i) => r1(gross * (i + 1) / 60))}
  return out
}

function review(def, logs, opts) {
  const mine = read(def), out = []
  if (!mine.on) return out
  const e = reviewDay(logs, opts)
  const week = past(e, 7).map(k => logOf(logs, k).aitask).filter(v => v === 0 || v === 1 || v === 2)
  const tried = week.filter(v => v >= 1).length, worked = week.filter(v => v === 2).length
  const mins = past(e, 7).map(k => logOf(logs, k).aisaved).filter(v => fin(v) && v > 0).reduce((a, v) => a + v, 0)
  // 1. the daily task tried on one day or none of a week it was answered: drop the weekly build, keep the task
  if (week.length >= 4 && tried <= 1 && mine.buildDay !== null) {
    out.push({
      title: 'Drop the weekly build for now',
      why: `You logged a task tried with AI on ${tried} of the ${plural(week.length, 'day')} you answered last week. One thing at a time: keep the daily task, and add the ${mTxt(mine.buildMinutes)} build back once that holds.`,
      ops: [{path: 'areas.ai.buildDay', to: null}],
    })
  }
  // 2. tasks working most days, and no weekly build: add one
  if (worked >= 4 && mine.buildDay === null) {
    out.push({
      title: 'Add a small build on Saturday',
      why: `You logged a task that worked, checked, on ${worked} of the last 7 days${mins ? `, and about ${mTxt(mins)} saved by your own estimate` : ''}. The next step is ${mTxt(mine.buildMinutes)} a week automating one thing you do by hand.`,
      ops: [{path: 'areas.ai.buildDay', to: 6}],
    })
  }
  return out.slice(0, 2)
}

const GAINS = 'In one study of about 5,200 support agents, an AI assistant raised issues resolved per hour by about 14%, and by more for the least experienced. Gains exist on some tasks; the size depends on the task and the person.'
// money is null on each: the price of a tool is the person's to check, and the engine names none.
// No source says how soon the gain shows: FIRST.week for a daily habit (the framework's table).
const PLAYS = [
  {
    // 75 minutes: fifteen on each of five work days, inside work hours
    id: 'ai-daily', t: 'One real task a day with AI', size: 1, field: 'aitask',
    cost: {minutes: 5 * B.taskMinutes, money: null, effort: 2},
    benefit: GAINS,
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'ai').concat(part(def, 'ai').daily === false ? [{path: 'areas.ai.daily', to: true}] : []),
    on: def => isOn(def, 'ai') && read(def).daily,
  },
  {
    id: 'ai-check', t: 'Check it before you use it', size: 1,
    cost: {minutes: 0, money: 0, effort: 1},
    benefit: 'In the experiment where an AI sped up writing, the authors caution the tasks were simpler than real work. What you use is your responsibility, so checking is part of the method.',
    first: FIRST.same, lasts: 'holds', evidence: 'l',
    start: () => [],
  },
  {
    id: 'ai-brief', t: 'State the task precisely', size: 1,
    cost: {minutes: 0, money: 0, effort: 2},
    benefit: 'Say what you want, for whom, in what form, and what a good answer looks like. The size of any gain depends on the task and the person; this is the part you control.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: () => [],
  },
  {
    id: 'ai-build', t: 'A small build or automation each week', size: 1,
    cost: {minutes: 60, money: null, effort: 3},
    benefit: 'Fluency with a tool comes from building small things with it on your own work. Nothing is claimed about what a given build saves: only your own estimate is counted.',
    first: FIRST.month, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'ai').concat(isDow(part(def, 'ai').buildDay) ? [] : [{path: 'areas.ai.buildDay', to: 6}]),
    on: def => isOn(def, 'ai') && read(def).buildDay !== null,
    accrues: def => ({unit: 'minutes', per: 'week', amount: read(def).buildMinutes}),
  },
]

registerArea({
  id: 'ai',
  modelDefs: {
    tools: {t: 'AI tools you use, and for what', kind: 'text', maxLen: 160, def: ''},
    work: {t: 'What your work or study consists of', kind: 'text', maxLen: 200, def: ''},
    handover: {t: 'Tasks you would like to hand over', kind: 'list', max: 6, maxLen: B.task, def: []},
    approved: {t: 'Is a tool approved for your work’s data?', kind: 'choice', options: APPROVED, def: ''},
  },
  // off to start; the tasks the person would hand over start the list, untried
  defaults: person => ({on: false, daily: true, buildDay: 6, buildMinutes: 60, tasks: told(person, 'ai').handover.map(t => ({t: String(t).replace(/[<>]/g, ' ').trim().slice(0, B.task), worked: '', saves: 0})).filter(x => x.t).slice(0, B.tasks)}),
  paths: {
    daily: {label: 'A daily task with AI', hint: 'true | false: one real task a day done with AI and checked', fmt: v => (v ? 'On' : 'Off'), check: bool},
    buildDay: {label: 'Weekly build day', hint: '0 (Sunday) to 6, or null for none', fmt: v => (v === null ? 'None' : DAY_NAMES[v]), check: v => dow(v, {none: true}), options: dayOptions({none: true})},
    buildMinutes: {label: 'Weekly build length', hint: 'minutes, to the nearest 15; 30 to 120', fmt: v => `${v} min`, check: v => num(v, B.buildMinutes, 'minutes')},
    tasks: {
      label: 'Tasks tried with AI',
      hint: `up to ${B.tasks} of {t: the task, up to ${B.task} characters; worked: "" (not tried) | yes | partly | no; saves: minutes a week it saves by your own estimate, 0 to 600}`,
      fmt: v => (Array.isArray(v) && v.length ? v.map(x => `${x.t} (${(WORKED.find(w => w.id === x.worked) || WORKED[0]).t.toLowerCase()}${x.saves ? `, ${hTxt(x.saves / 60)} a week` : ''})`).join('; ') : 'None'),
      check: v => list(v, B.tasks, taskCheck),
      form: {
        kind: 'records', max: B.tasks, empty: [], add: 'Add a task', item: 'Task',
        fields: [
          {id: 't', t: 'The task', kind: 'text', maxLen: B.task, required: true, hint: CAUTION},
          {id: 'worked', t: 'Did it work?', kind: 'choice', options: WORKED, def: ''},
          {id: 'saves', t: 'Time it saves', kind: 'number', unit: 'min a week', min: B.saves.lo, max: B.saves.hi, step: B.saves.step, def: 0, hint: 'Your own estimate. It is the only figure the engine projects from.'},
        ],
      },
    },
  },
  // the daily task an hour into work (it stays work's time); the weekly build as time to find
  blocks(def, dowN, person, ctx) {
    const mine = read(def), out = []
    if (!mine.on) return out
    const task = mine.daily ? taskAt(def, dowN, obj(ctx).day) : null
    if (task) out.push({id: 'aitask', kind: 'step', t: 'One task with AI', at: task.soft ? null : task.at, minutes: B.taskMinutes})
    if (mine.buildDay === dowN) out.push({id: 'aibuild', kind: 'step', t: 'Build something small', at: null, minutes: mine.buildMinutes})
    return out
  },
  steps(def, day, ctx) {
    const mine = read(def), d = dowOf(day), out = [], task = mine.daily ? taskAt(def, d, day, ctx) : null
    const careful = told(obj(ctx).person, 'ai').approved === 'yes' ? '' : ' ' + CAUTION
    const next = mine.tasks.find(x => !x.worked)
    if (task) {
      out.push({
        id: 'ai-task', at: task.at, label: 'One task with AI',
        do: `${next ? `Try: ${next.t.slice(0, 60)}.` : 'Pick one real task from today.'} State it precisely, do it with AI, and check the result before you use it.`,
        why: `AI help raised output on some tasks in studies; the size depends on the task and the person. What you use is your responsibility.${careful}`,
      })
    }
    if (mine.buildDay === d) {
      out.push({
        id: 'ai-build', at: workOn(def, d) ? beforeBed(def, day, ctx, 165) : afterWake(def, day, ctx, 270), label: 'Build something small',
        do: `${mTxt(mine.buildMinutes)}: automate or build one small thing you do by hand each week. Then note on the AI page whether it worked and what it saves.`,
        why: `Fluency comes from building on your own work. Only your own estimate of the time saved is counted.${careful}`,
      })
    }
    return out
  },
  fields: ['aitask', 'aisaved'],
  fieldDefs: {
    aitask: {t: 'AI on a real task', o: [[2, 'Worked, checked'], [1, 'Tried'], [0, 'Not today']]},
    aisaved: {t: 'Time saved, your estimate', o: [[0, 'None'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [90, '90 min or more']]},
  },
  fieldEvery: {aitask: 'day', aisaved: 'day'},
  done: {'ai-task': {field: 'aitask', value: 1, skip: 0}},
  kpis: [{id: 'ai-task', t: 'AI task done and checked', unit: '', from: {field: 'aitask'}, target: def => (read(def).daily ? 2 : null)}],
  simulate,
  review,
  plays: PLAYS,
  limits: 'What you use from an AI is your responsibility. Confidential or other people’s personal data stays out of tools not approved for it.',
})

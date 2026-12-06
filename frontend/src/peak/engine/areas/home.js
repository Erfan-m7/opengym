// Home: where you live and the admin of a life: chores, cooking, errands, paperwork
// (docs/research/life-areas.md section 4).
//
// A weekly rhythm: each recurring task has its day and its minutes, and one slot a week is for
// paperwork and errands. The only thing counted is time; nothing is claimed about effects.
import { registerArea } from './base.js'
import { FIRST } from './plays8.js'
import {
  isObj, r1, plural, mTxt, DAY_NAMES, part, isOn, turnOn, told, isDow, inRange, yes, no,
  text, num, dow, dayOptions, list, shift, afterWake, beforeBed, workOn, dowOf, ticksOf, ticked, reviewDay, busiestDow, lastOn,
} from './kit.js'

export const HOME_BOUNDS = {
  tasks: 8, task: 40,                      // tasks in the rhythm, and the characters of a name
  minutes: {lo: 5, hi: 180, step: 5},
  admin: {lo: 10, hi: 120, step: 5},
}
const B = HOME_BOUNDS
const LIVING = [{id: 'alone', t: 'On my own'}, {id: 'shared', t: 'With flatmates'}, {id: 'partner', t: 'With a partner'}, {id: 'family', t: 'With family'}]
const SHARE = [{id: 'me', t: 'Mostly me'}, {id: 'shared', t: 'We share them'}, {id: 'others', t: 'Mostly someone else'}]
// the rhythm a definition starts with when the person lists no tasks of their own
const RHYTHM = [{t: 'Laundry', day: 6, minutes: 30}, {t: 'Clean', day: 6, minutes: 45}, {t: 'Food shop and cook ahead', day: 0, minutes: 90}]
// the days a person's own tasks are dealt out over, in turn
const ROTA = [6, 0, 3]
const COOK = {t: 'Food shop and cook ahead', day: 0, minutes: 90}

function taskCheck(x) {
  if (!isObj(x)) return no('A task is its name, its day and its minutes.')
  const t = text(x.t, B.task)
  if (!t.ok) return t
  const day = dow(x.day)
  if (!day.ok) return day
  const minutes = num(x.minutes, B.minutes, 'minutes')
  return minutes.ok ? yes({t: t.value, day: day.value, minutes: minutes.value}) : minutes
}
function adminCheck(v) {
  if (v === null) return yes(null)
  if (!isObj(v)) return no('The admin slot is a day and its minutes, or none.')
  const day = dow(v.day)
  if (!day.ok) return day
  const minutes = num(v.minutes, B.admin, 'minutes')
  return minutes.ok ? yes({day: day.value, minutes: minutes.value}) : minutes
}
const okTask = x => isObj(x) && typeof x.t === 'string' && x.t && isDow(x.day) && inRange(B.minutes.lo, B.minutes.hi)(x.minutes)
function read(def) {
  const m = part(def, 'home'), a = m.admin
  return {
    on: m.on === true,
    tasks: (Array.isArray(m.tasks) ? m.tasks : []).filter(okTask).slice(0, B.tasks),
    admin: isObj(a) && isDow(a.day) && inRange(B.admin.lo, B.admin.hi)(a.minutes) ? {day: a.day, minutes: a.minutes} : null,
  }
}
const clean = t => String(t).replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, B.task)
const weekMinutes = mine => mine.tasks.reduce((a, x) => a + x.minutes, 0) + (mine.admin ? mine.admin.minutes : 0)

function simulate(def) {
  const mine = read(def), flags = []
  if (!mine.on) return {flags}
  if (!mine.tasks.length && !mine.admin) flags.push({level: 'note', path: 'areas.home.tasks', text: 'Home is on with no tasks and no admin slot, so it holds no time in your week.'})
  const perDay = [0, 1, 2, 3, 4, 5, 6].map(d => mine.tasks.filter(x => x.day === d).reduce((a, x) => a + x.minutes, 0) + (mine.admin && mine.admin.day === d ? mine.admin.minutes : 0))
  return {outcomes: [{id: 'home.week', label: 'Home a week', value: r1(weekMinutes(mine) / 60), unit: 'hours', perDay}], flags}
}

function review(def, logs, opts) {
  const mine = read(def), out = []
  if (!mine.on) return out
  const e = reviewDay(logs, opts)
  // 1. a task day with nothing ticked three times running, on days the app was in use: move it
  for (const d of [...new Set(mine.tasks.map(x => x.day))]) {
    const ks = lastOn(e, d, 3), done = ks.filter(k => ticksOf(logs, k)['home-task'] === 'd').length, active = ks.filter(k => ticked(logs, k)).length
    if (done > 0 || active < 2) continue
    const to = busiestDow(logs, e, [d])
    if (to === null) continue
    const names = mine.tasks.filter(x => x.day === d).map(x => x.t)
    out.push({
      title: `${names.length === 1 ? names[0] : 'Your ' + DAY_NAMES[d] + ' tasks'} on ${DAY_NAMES[to]}, not ${DAY_NAMES[d]}`,
      why: `Nothing was ticked for Home on the last 3 ${DAY_NAMES[d]}s, and you ticked other steps on ${active} of them. ${DAY_NAMES[to]} is the day you tick the most steps.`,
      ops: [{path: 'areas.home.tasks', to: mine.tasks.map(x => ({t: x.t, day: x.day === d ? to : x.day, minutes: x.minutes}))}],
    })
    break
  }
  // 2. the admin slot not ticked in four weeks: make it shorter
  if (mine.admin && mine.admin.minutes > B.admin.lo) {
    const ks = lastOn(e, mine.admin.day, 4), done = ks.filter(k => ticksOf(logs, k)['home-admin'] === 'd').length, active = ks.filter(k => ticked(logs, k)).length
    const to = Math.max(B.admin.lo, Math.round(mine.admin.minutes / 2 / 5) * 5)
    if (!done && active >= 2 && to < mine.admin.minutes) {
      out.push({
        title: `An admin slot of ${to} minutes, not ${mine.admin.minutes}`,
        why: `The admin slot was not ticked on any of the last 4 ${DAY_NAMES[mine.admin.day]}s, and you ticked other steps on ${active} of them. ${plural(to, 'minute')} is easier to start.`,
        ops: [{path: 'areas.home.admin', to: {day: mine.admin.day, minutes: to}}],
      })
    }
  }
  return out.slice(0, 2)
}

// No evidence rows: the guide does not cover housework. Each play is graded 'l' and says that
// time is all that is counted. No source for how soon: FIRST.week / FIRST.fortnight.
const PLAYS = [
  {
    // 165 minutes: the rhythm a definition starts with (laundry 30, clean 45, shop and cook 90)
    id: 'home-rhythm', t: 'A fixed day for each chore', size: 1, field: 'chores',
    cost: {minutes: 165, money: 0, effort: 2},
    benefit: 'Each chore has a day, so it stops being a daily decision. Time in the week is all that is counted; no effect is claimed.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'home'),
    on: def => isOn(def, 'home') && read(def).tasks.length > 0,
    accrues: def => ({unit: 'minutes', per: 'week', amount: weekMinutes(read(def))}),
  },
  {
    id: 'home-cook', t: 'Shop and cook ahead once a week', size: 1,
    cost: {minutes: COOK.minutes, money: 0, effort: 2},
    benefit: 'Food on hand is what makes a protein or calorie target possible on a work day. That is the engine’s reasoning, not a finding from your guide.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => {
      const mine = read(def), has = mine.tasks.some(x => /cook|shop/i.test(x.t))
      return turnOn(def, 'home').concat(has || mine.tasks.length >= B.tasks ? [] : [{path: 'areas.home.tasks', to: mine.tasks.map(x => ({t: x.t, day: x.day, minutes: x.minutes})).concat(COOK)}])
    },
    on: def => isOn(def, 'home') && read(def).tasks.some(x => /cook|shop/i.test(x.t)),
  },
  {
    id: 'home-admin', t: 'A weekly admin slot', size: 1,
    cost: {minutes: 30, money: 0, effort: 1},
    benefit: 'Paperwork, bills and errands get one fixed half hour instead of interrupting the week. No effect is claimed.',
    first: FIRST.fortnight, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'home').concat(read(def).admin ? [] : [{path: 'areas.home.admin', to: {day: 6, minutes: 30}}]),
    on: def => isOn(def, 'home') && !!read(def).admin,
  },
]

registerArea({
  id: 'home',
  modelDefs: {
    living: {t: 'Where you live', kind: 'choice', options: LIVING, def: ''},
    share: {t: 'Who does the chores', kind: 'choice', options: SHARE, def: ''},
    tasks: {t: 'Recurring tasks that fall to you', kind: 'list', max: B.tasks, maxLen: B.task, def: [], hint: 'One a line: laundry, cleaning, the food shop, bins.'},
  },
  // off to start. The person's own tasks are dealt out over Saturday, Sunday and Wednesday at 30
  // minutes each; with none listed, a plain rhythm (nothing when someone else does the chores)
  defaults(person) {
    const K = told(person, 'home'), own = K.tasks.map(clean).filter(Boolean).slice(0, B.tasks).map((t, i) => ({t, day: ROTA[i % ROTA.length], minutes: 30}))
    return {on: false, tasks: own.length ? own : K.share === 'others' ? [] : RHYTHM.map(x => ({...x})), admin: {day: 6, minutes: 30}}
  },
  paths: {
    tasks: {
      label: 'Weekly rhythm',
      hint: `up to ${B.tasks} of {t: the task, up to ${B.task} characters; day: 0 (Sunday) to 6; minutes: 5 to 180, to the nearest 5}`,
      fmt: v => (Array.isArray(v) && v.length ? v.map(x => `${x.t} (${DAY_NAMES[x.day].slice(0, 3)}, ${x.minutes} min)`).join(', ') : 'None'),
      check: v => list(v, B.tasks, taskCheck),
      form: {
        kind: 'records', max: B.tasks, empty: [], add: 'Add a task', item: 'Task',
        fields: [
          {id: 't', t: 'The task', kind: 'text', maxLen: B.task, required: true},
          {id: 'day', t: 'Day', kind: 'choice', options: dayOptions(), def: 6, required: true},
          {id: 'minutes', t: 'Minutes', kind: 'number', unit: 'min', min: B.minutes.lo, max: B.minutes.hi, step: B.minutes.step, def: 30, required: true},
        ],
      },
    },
    admin: {
      label: 'Admin slot', hint: 'null, or {day: 0 (Sunday) to 6; minutes: 10 to 120, to the nearest 5} for paperwork and errands', fmt: v => (v ? `${DAY_NAMES[v.day]}, ${v.minutes} min` : 'None'), check: adminCheck,
      form: {
        kind: 'record', empty: null, none: 'No admin slot',
        fields: [
          {id: 'day', t: 'Day', kind: 'choice', options: dayOptions(), def: 6, required: true},
          {id: 'minutes', t: 'Minutes', kind: 'number', unit: 'min', min: B.admin.lo, max: B.admin.hi, step: B.admin.step, def: 30, required: true},
        ],
      },
    },
  },
  // each task and the admin slot as time to find on its day
  blocks(def, dowN) {
    const mine = read(def), out = []
    if (!mine.on) return out
    mine.tasks.forEach((x, i) => { if (x.day === dowN) out.push({id: `home${i + 1}`, kind: 'routine', t: x.t, at: null, minutes: x.minutes}) })
    if (mine.admin && mine.admin.day === dowN) out.push({id: 'admin', kind: 'step', t: 'Admin', at: null, minutes: mine.admin.minutes})
    return out
  },
  // the day's tasks as one step, and the admin slot on its day
  steps(def, day, ctx) {
    const mine = read(def), d = dowOf(day), todo = mine.tasks.filter(x => x.day === d), out = []
    const at = workOn(def, d) ? beforeBed(def, day, ctx, 195) : afterWake(def, day, ctx, 150)
    if (todo.length) {
      const total = todo.reduce((a, x) => a + x.minutes, 0)
      out.push({
        id: 'home-task', at, label: todo.length === 1 ? todo[0].t : `Home: ${plural(todo.length, 'task')}`,
        do: todo.length === 1 ? `${mTxt(total)}. Set a timer and stop when it ends.` : `${todo.map(x => `${x.t} (${x.minutes} min)`).join(', ').slice(0, 150)}. ${mTxt(total)} in all.`,
        why: 'It has a day so that it is not a decision. Added by the engine, not from your guide; only the time is counted.',
      })
    }
    if (mine.admin && mine.admin.day === d) {
      out.push({id: 'home-admin', at: shift(at, 15), label: 'Admin slot', do: `${mTxt(mine.admin.minutes)} for paperwork, bills and errands. Start with the oldest thing.`, why: 'One fixed slot keeps admin from interrupting the rest of the week. Added by the engine, not from your guide.'})
    }
    return out
  },
  fields: ['chores'],
  fieldDefs: {chores: {t: 'Home task', o: [[1, 'Done'], [0, 'Not today']]}},
  fieldEvery: {chores: 'day'},
  done: {'home-task': {field: 'chores', value: 1, skip: 0}},
  kpis: [{id: 'home-chores', t: 'Home task done', unit: '', from: {step: 'home-task'}, target: def => (read(def).tasks.length ? true : null)}],
  simulate,
  review,
  plays: PLAYS,
  limits: 'None.',
})

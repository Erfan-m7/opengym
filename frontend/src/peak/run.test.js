import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setL, setToast, L, nums, days, nice } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { LINK_CACHE } from './links.js'
import { dayPlan } from './char.js'
import { sessionFor, sessionTargets } from './gym.js'
import { waterTarget } from './water.js'
import {
  runKey, nextK, nowHM, tclock, MEALS, DONEF, stepState, doStep, undoStep, toastU, dayRun, tally, dayScore, M2S, ruleFor,
  stepRowModel, curStepModel, vRunModel, areaToday, adjCardModel,
  actTick, actUndo, actMovetrain, actTrainadj, actLiftfix, actEnergy, actMoodtap
} from './run.js'

const K = '2026-11-30', NK = '2026-12-01', SUN = '2026-11-29'
const ALL = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks']
const flush = () => {
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  for (const k of Object.keys(LINK_CACHE)) delete LINK_CACHE[k]
}
const at = (h, m = 0, day = 30) => vi.setSystemTime(new Date(2026, 10, day, h, m))
// [hero, mode, pos, done, dueN, doneDue, "id:state …"] for the live day
const R = () => {
  const r = dayRun(nums(), K)
  return [r.hero && r.hero.id, r.mode, r.pos, r.done, r.dueN, r.doneDue, r.items.map(x => x.id + ':' + x.st).join(' ')]
}
const SESSION_B = {
  hinge: { ex: 'Romanian deadlift', kg: 35, reps: 6, sets: 3 },
  press: { ex: 'Overhead press', kg: 20, reps: 6, sets: 3 },
  pull: { ex: 'Pull-up', kg: 0, reps: 9, sets: 3 }
}

let toasts
function start(h, m, areas) {
  at(h, m)
  seed(threeWeeks())
  if (areas) state.areas = areas.slice()
  flush()
  ui.undo = null
  ui.floor = null
  ui.liftFix = false
  ui.day = K
}
beforeEach(() => {
  vi.useFakeTimers()
  start(12, 0)
  toasts = []
  setToast((msg, opts) => toasts.push(opts && opts.undo ? [msg, opts.undo] : msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('clock helpers', () => {
  it('runKey keeps the small hours with the day before', () => {
    expect(runKey()).toBe(K)
    expect(runKey(new Date(2026, 11, 1, 3, 59))).toBe(K)
    expect(runKey(new Date(2026, 11, 1, 4, 0))).toBe(NK)
    at(1, 15, 31)
    expect(runKey()).toBe(K)
  })

  it('nextK steps a day forward across a year', () => {
    expect(nextK(K)).toBe(NK)
    expect(nextK('2026-12-31')).toBe('2027-01-01')
  })

  it('nowHM rounds to five minutes', () => {
    expect(nowHM()).toBe('12:00')
    at(13, 12)
    expect(nowHM()).toBe('13:10')
    at(13, 13)
    expect(nowHM()).toBe('13:15')
    at(23, 58)
    expect(nowHM()).toBe('00:00')
  })

  it('tclock writes minutes as a clock time', () => {
    expect(tclock(1050)).toBe('5:30 pm')
    expect(tclock(0)).toBe('12:00 am')
    expect(tclock(750)).toBe('12:30 pm')
  })
})

describe('stepState', () => {
  const ids = ['wake', 'bed', 'drinks', 'lunch', 'train', 'caf', 'phone']

  it('reads the log before the ticks', () => {
    // Sunday: woke, bedtime for the night not logged yet, no drinks, rest day
    expect(ids.map(id => stepState(SUN, id))).toEqual(['d', '', 'd', '', 's', 'd', 'd'])
    // Saturday: sport counts as trained
    expect(ids.map(id => stepState('2026-11-28', id))).toEqual(['d', 'd', 'd', '', 'd', 'd', 'd'])
    // Friday: 6 drinks is over the limit, phone in bed
    expect(ids.map(id => stepState('2026-11-27', id))).toEqual(['d', 'd', 's', '', 'd', 'd', 's'])
    expect(ids.map(id => stepState(K, id))).toEqual(['', '', '', '', '', '', ''])
  })

  it('falls back to the tick where a step has no log field', () => {
    state.done = { [K]: { lunch: 's', wind: 'd', caf: 's' } }
    expect(stepState(K, 'lunch')).toBe('s')
    expect(stepState(K, 'wind')).toBe('d')
    expect(stepState(K, 'caf')).toBe('s')
    setL(K, 'caf', 1)
    expect(stepState(K, 'caf')).toBe('d')
    setL(K, 'caf', 2)
    expect(stepState(K, 'caf')).toBe('s')
  })

  it('takes a logged session as trained whatever the check-in says', () => {
    setL('2026-11-27', 'train', 'rest')
    expect(stepState('2026-11-27', 'train')).toBe('d')
  })

  it('maps steps to log fields', () => {
    expect(MEALS).toEqual(['breakfast', 'lunch', 'dinner'])
    expect(Object.keys(DONEF)).toEqual(['out', 'train', 'focus', 'caf', 'phone', 'skin', 'social'])
    expect(DONEF.focus[1]({ blocks: 2 })).toBe(2)
    expect(DONEF.out[1]({})).toBe(1)
    expect(DONEF.out[1]({ out: 2 })).toBe(2)
    expect(M2S.protein).toBe('dinner')
  })
})

describe('dayRun', () => {
  it('points at the next step when nothing is due right now', () => {
    expect(R()).toEqual(['lunch', 'next', 300, 0, 3, 0, 'wake: out: breakfast: lunch: caf: dip: train: dinner: wind: phone: bed:'])
  })

  it('opens the step whose time it is', () => {
    start(13, 10, ALL)
    expect(R()).toEqual(['lunch', 'now', 370, 0, 6, 0, 'wake: out: skin: breakfast: focus: lunch: caf: dip: social: train: drinks: dinner: wind: phone: bed:'])
  })

  it('moves on when the next step is within 20 minutes', () => {
    start(7, 5)
    expect(R().slice(0, 3)).toEqual(['out', 'next', 5])
  })

  it('counts before wake-up as negative', () => {
    start(6, 10)
    const r = dayRun(nums(), K)
    expect(r.pos).toBe(-50)
    expect([r.hero.id, r.mode, r.due.length]).toEqual(['wake', 'next', 0])
  })

  it('flags training that slipped more than an hour', () => {
    start(19, 30)
    expect(R().slice(0, 3)).toEqual(['train', 'missed', 750])
    // within the last hour before bed it is too late to offer
    start(22, 30)
    expect(dayRun(nums(), K).mode).not.toBe('missed')
  })

  it('treats a past day as fully due', () => {
    const r = dayRun(nums(), SUN)
    expect([r.hero.id, r.mode, r.pos, r.done, r.dueN, r.doneDue]).toEqual(['bed', 'late', 1e9, 3, 10, 3])
    expect(r.items.map(x => x.id + ':' + x.st).join(' ')).toBe('wake:d out: breakfast: lunch: caf:d dip: dinner: wind: phone:d bed:')
  })

  it('still belongs to yesterday after midnight', () => {
    at(1, 15, 31)
    expect(R().slice(0, 3)).toEqual(['bed', 'late', 1095])
  })

  it('drops the steps from before the app was set up on the first day', () => {
    state.started = K
    state.startedAt = 600
    const r = dayRun(nums(), K)
    expect(r.items.map(x => x.id)).toEqual(['lunch', 'caf', 'dip', 'train', 'dinner', 'wind', 'phone', 'bed'])
    expect([r.hero.id, r.mode]).toEqual(['lunch', 'next'])
  })

  it('tally counts done steps that are due or done ahead', () => {
    const items = [{ st: 'd' }, { st: '' }, { st: 's' }, { st: 'd' }]
    expect(tally(items, items.slice(0, 2), items.slice(2))).toEqual({ done: 2, dueN: 3, doneDue: 2 })
  })
})

describe('dayScore', () => {
  it('is the done steps over the planned ones', () => {
    expect(days(K, 4).map(k => dayScore(k, nums()))).toEqual([{ c: 0, n: 11 }, { c: 3, n: 10 }, { c: 4, n: 11 }, { c: 4, n: 12 }])
  })
})

describe('doStep and undoStep through a day', () => {
  beforeEach(() => start(13, 10, ALL))

  it('logs wake-up at the planned time when ticked late, at the clock when ticked on time', () => {
    doStep(K, 'wake', 'd')
    expect(state.sleep[K]).toEqual({ b: '', w: '07:00' })
    expect(state.done[K]).toEqual({ wake: 'd' })
    expect(R().slice(0, 6)).toEqual(['lunch', 'now', 370, 1, 6, 1])
    expect(toasts).toEqual([['Wake up: done', undoStep]])

    start(7, 5, ALL)
    doStep(K, 'wake', 'd')
    expect(state.sleep[K]).toEqual({ b: '', w: '07:05' })
  })

  it('toggles a step, skips it, and undoes the last change', () => {
    doStep(K, 'wake', 'd')
    actTick(K, 'out')
    expect(L(K)).toEqual({ out: 1 })
    expect(state.done[K]).toEqual({ wake: 'd', out: 'd' })
    actTick(K, 'out')
    expect(state.log[K]).toBeUndefined()
    expect(state.done[K]).toEqual({ wake: 'd' })
    actTick(K, 'out', 's')
    expect(state.done[K]).toEqual({ wake: 'd', out: 's' })
    expect(stepState(K, 'out')).toBe('s')
    expect(ui.undo).toMatchObject({ k: K, nk: NK, id: 'out' })
    actUndo()
    expect(state.done[K]).toEqual({ wake: 'd' })
    expect(ui.undo).toBeNull()
    expect(toasts.map(t => Array.isArray(t) ? t[0] : t)).toEqual(['Wake up: done', 'Get outside: done', 'Cleared', 'Get outside: skipped', 'Undone'])
  })

  it('does nothing on undo with nothing to undo', () => {
    undoStep()
    expect(toasts).toEqual([])
  })

  it('floors the timeline at a step ticked from the opened card', () => {
    actTick(K, 'breakfast', 'd', true)
    expect(ui.floor).toEqual({ k: K, r: 30 })
    // breakfast done also means creatine taken
    expect(L(K)).toEqual({ crea: 1 })
    expect(R().slice(0, 2)).toEqual(['lunch', 'now'])
    actTick(K, 'lunch', 'd')
    expect(L(K)).toEqual({ crea: 1, protein: 1 })
    expect(R().slice(0, 6)).toEqual(['caf', 'next', 370, 2, 6, 2])
    actTick(K, 'dinner', 'd')
    expect(L(K)).toEqual({ crea: 1, protein: 2 })
    // a step done ahead of time counts toward what is due
    expect(R().slice(3, 6)).toEqual([3, 7, 3])
  })

  it('writes each step’s log field', () => {
    actTick(K, 'skin', 'd')
    actTick(K, 'focus', 'd')
    actTick(K, 'focus', '')
    actTick(K, 'focus', 'd')
    actTick(K, 'focus', 's')
    // skipping after one block keeps the block
    expect(L(K)).toEqual({ skin: 1, blocks: 1 })
    expect(state.done[K]).toEqual({ skin: 'd', focus: 's' })
    expect(stepState(K, 'focus')).toBe('d')
    actTick(K, 'caf', 's')
    actTick(K, 'dip', 'd')
    actTick(K, 'social', 'd')
    actTick(K, 'drinks', 'd')
    expect(L(K)).toEqual({ skin: 1, blocks: 1, social: 1 })
    expect(state.done[K]).toEqual({ skin: 'd', focus: 's', caf: 's', dip: 'd', social: 'd', drinks: 'd' })
    actTick(K, 'phone', 'd')
    expect(L(K).phone).toBe(1)
  })

  it('logs the targets as the session when training is done as planned', () => {
    actTick(K, 'train', 'd')
    expect(state.lifts[K]).toEqual(SESSION_B)
    expect(L(K).train).toBe('lift')
    expect(state.done[K]).toEqual({ trainAuto: 1, train: 'd' })
    expect(toasts[0][0]).toBe('Train: done')
    // tomorrow's session follows on from it
    expect(sessionFor(NK)).toBe('A')
    expect(sessionTargets(NK).map(t => [t.kg, t.reps])).toEqual([[70, 5], [40, 8], [25, 8]])

    actTick(K, 'train', 's')
    expect(state.lifts[K]).toBeUndefined()
    expect(L(K).train).toBe('rest')
    expect(state.done[K]).toEqual({ train: 's' })

    actUndo()
    expect(state.lifts[K]).toEqual(SESSION_B)
    expect(L(K).train).toBe('lift')
    expect(state.done[K]).toEqual({ trainAuto: 1, train: 'd' })
  })

  it('keeps a session that was typed in when the step is un-ticked', () => {
    state.lifts[K] = { squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 } }
    actTick(K, 'train', 's')
    expect(state.lifts[K]).toEqual({ squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 } })
    expect(stepState(K, 'train')).toBe('d')
  })

  it('marks a deload session so it does not count as a stall', () => {
    start(13, 10)
    state.lifts['2026-11-27'].hinge = { ex: 'Romanian deadlift', kg: 60, reps: 4, sets: 3 }
    state.lifts['2026-11-25'].hinge = { ex: 'Romanian deadlift', kg: 60, reps: 5, sets: 3 }
    actTick(K, 'train', 'd')
    expect(state.lifts[K].hinge).toEqual({ ex: 'Romanian deadlift', kg: 55, reps: 6, sets: 3, dl: 1 })
  })

  it('logs bedtime on tomorrow’s night and clears it again', () => {
    doStep(K, 'wake', 'd')
    doStep(K, 'bed', 'd')
    expect(state.sleep[NK]).toEqual({ b: '23:00', w: '' })
    expect(stepState(K, 'bed')).toBe('d')
    doStep(K, 'bed', '')
    doStep(K, 'wake', '')
    expect(state.sleep[NK]).toBeUndefined()
    expect(state.sleep[K]).toBeUndefined()

    start(22, 50, ALL)
    doStep(K, 'bed', 'd')
    expect(state.sleep[NK]).toEqual({ b: '22:50', w: '' })
  })

  it('ends the day with everything but the skipped steps done', () => {
    doStep(K, 'wake', 'd')
    for (const id of ['breakfast', 'lunch', 'dinner', 'skin', 'focus', 'dip', 'social', 'drinks', 'train', 'wind', 'phone', 'bed']) actTick(K, id, 'd')
    actTick(K, 'caf', 's')
    expect(R()).toEqual(['out', 'late', 370, 13, 14, 13, 'wake:d out: skin:d breakfast:d focus:d lunch:d caf:s dip:d social:d train:d drinks:d dinner:d wind:d phone:d bed:d'])
    expect(dayScore(K, nums())).toEqual({ c: 13, n: 15 })
  })

  it('toastU offers Undo', () => {
    toastU('x')
    expect(toasts).toEqual([['x', undoStep]])
  })
})

describe('ruleFor', () => {
  it('finds the rule a step keeps, with how it has held', () => {
    expect(ruleFor('wake', K)).toEqual({ t: 'Same wake time every day', h: { c: 9, n: 13 }, wont: false })
    expect(ruleFor('phone', K)).toEqual({ t: 'No phone in bed', h: { c: 9, n: 13 }, wont: true })
    expect(ruleFor('caf', K)).toEqual({ t: 'No caffeine after 2:00 pm', h: { c: 10, n: 13 }, wont: true })
    expect(ruleFor('drinks', K)).toEqual({ t: 'No more than 4 drinks', h: { c: 11, n: 13 }, wont: true })
    expect(ruleFor('dinner', K)).toEqual({ t: 'Protein target most days', h: { c: 4, n: 13 }, wont: false })
    expect(ruleFor('train', K)).toEqual({ t: 'Train three times a week', h: { c: 3, n: 3, wk: 1 }, wont: false })
    expect(ruleFor('bed', K)).toBeNull()
    expect(ruleFor('lunch', K)).toBeNull()
  })
})

describe('areaToday', () => {
  it('says what each area asks today', () => {
    expect(['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks', 'x'].map(id => areaToday(id, nums()))).toEqual([
      'Tonight: in bed 11:00 pm', 'Train today, 5:30 pm', '28 g protein, 4 meals', 'Focus block ', 'One word on how you feel, tonight',
      'Reach out to one person', '4 drinks max', 'SPF before you go out', ''
    ])
  })

  it('names the next training day on a rest day', () => {
    at(12, 0, 29)
    seed(threeWeeks())
    flush()
    expect(areaToday('train', nums())).toBe('Rest day. Next: Mon')
    state.char.trainDays = []
    expect(areaToday('train', nums())).toBe('Pick your training days')
  })
})

describe('stepRowModel', () => {
  it('describes a timeline row', () => {
    const x = dayRun(nums(), K).items[0]
    expect(stepRowModel(x, K)).toEqual({
      id: 'wake', k: K, st: '', time: '7:00 am', label: 'Wake up', adj: false, rule: 'Same wake time every day',
      pressed: false, aria: 'Wake up: Mark done', tick: { act: 'tick', id: 'wake', k: K }, liftFix: false
    })
  })

  it('offers to edit the lifts on a done training step', () => {
    actTick(K, 'train', 'd')
    const x = dayRun(nums(), K).items.find(y => y.id === 'train')
    expect(stepRowModel(x, K)).toMatchObject({ st: 'd', pressed: true, aria: 'Train: Done', liftFix: true })
    actTick(K, 'lunch', 's')
    expect(stepRowModel(dayRun(nums(), K).items.find(y => y.id === 'lunch'), K).aria).toBe('Lunch, then a walk: Skipped')
    // the breakfast step carries today's adjustment
    expect(stepRowModel(dayRun(nums(), K).items.find(y => y.id === 'breakfast'), K).adj).toBe(true)
  })
})

describe('curStepModel', () => {
  const cur = () => curStepModel(dayRun(nums(), K), K, nums())

  it('opens the next step with a countdown', () => {
    expect(cur()).toEqual({
      kind: 'step', mode: 'next', id: 'lunch', k: K, area: 'fuel', aria: 'Next: Lunch, then a walk',
      eyebrow: 'Next · in 30 min', title: 'Lunch, then a walk', do: 'About 28 g of protein, then walk 10 minutes.', adj: '',
      drinkChain: false, rule: null, targets: false, feel: null,
      done: { label: 'Done', act: { act: 'tick', id: 'lunch', k: K, how: 'd' } },
      skip: { label: 'Skip', act: { act: 'tick', id: 'lunch', k: K, how: 's' } },
      why: 'A walk after eating lowers the blood-sugar rise.', trainadj: null
    })
  })

  it('shows the rule behind the step that is due now', () => {
    start(14, 0)
    expect(cur()).toMatchObject({
      mode: 'now', id: 'caf', eyebrow: 'Now · 2:00 pm', aria: 'Now: Last caffeine',
      rule: { label: 'He won’t', text: 'caffeine after 2:00 pm', kept: 'kept 10 of 13 days' }
    })
  })

  it('asks how he feels in the morning until energy is logged', () => {
    start(7, 5)
    const m = cur()
    expect(m).toMatchObject({ id: 'out', eyebrow: 'Next · in 5 min', rule: { label: 'His rule', text: 'Daylight every day', kept: '' } })
    expect(m.feel).toEqual([[1, 'Drained'], [2, 'Low'], [3, 'OK'], [4, 'Good'], [5, 'Sharp']])
    setL(K, 'energy', 4)
    expect(cur().feel).toBeNull()
  })

  it('opens training with its targets and its own buttons', () => {
    start(17, 30)
    expect(cur()).toMatchObject({
      mode: 'now', id: 'train', targets: true,
      done: { label: 'Done, as planned', act: { act: 'tick', id: 'train', k: K, how: 'd' } },
      skip: { label: 'Rest today', act: { act: 'tick', id: 'train', k: K, how: 's' } },
      trainadj: { label: 'Log different numbers', act: { act: 'trainadj', k: K } }
    })
  })

  it('offers a short session or a move when training was missed', () => {
    start(19, 30)
    expect(cur()).toEqual({
      kind: 'missed', id: 'train', k: K, aria: 'Missed: training', eyebrow: 'Missed · 5:30 pm', title: 'Training',
      do: 'Still time for a short one: the first two lifts of Session B, 2 sets each. Or move it to tomorrow.',
      done: { label: 'Doing it now', act: { act: 'tick', id: 'train', k: K, how: 'd' } },
      move: { label: 'Move to tomorrow', act: { act: 'movetrain', k: K } },
      why: 'Three sessions a week is the target. A short session keeps the habit; moving it keeps the week.'
    })
  })

  it('closes the day when nothing is left', () => {
    start(21, 0)
    for (const x of dayPlan(nums(), K).items) doStep(K, x.id, 'd')
    expect(R().slice(0, 6)).toEqual([null, '', 840, 11, 11, 11])
    expect(cur()).toEqual({ kind: 'done', eyebrow: 'Day complete', title: '11 of 11 done', do: 'Close the day below, then in bed by 11:00 pm.' })
  })
})

describe('vRunModel', () => {
  it('lays out the live day around the current step', () => {
    const m = vRunModel(nums(), K)
    expect(m.k).toBe(K)
    expect(m.head).toEqual({
      title: nice(K, { weekday: 'long', day: 'numeric', month: 'long' }),
      weekNo: 4, trainDay: true, dayKind: 'Training day', mode: null, due: '3 still due', done: 0, total: 11,
      ring: { p: 0, c: 's' }, aria: '0 of 11 steps done'
    })
    expect(m.modeWhy).toBe('')
    expect(m.alert).toBeNull()
    expect(m.evening).toBe(false)
    expect(m.timeline.before).toMatchObject({ time: '7:00 am', label: 'Earlier · 0 of 3 done', done: 0 })
    expect(m.timeline.before.rows.map(r => r.id)).toEqual(['wake', 'out', 'breakfast'])
    expect(m.timeline.cur).toMatchObject({ kind: 'step', mode: 'next', id: 'lunch' })
    expect(m.timeline.next.map(r => [r.id, r.time, r.rule])).toEqual([
      ['caf', '2:00 pm', 'No caffeine after 2:00 pm'], ['dip', '3:00 pm', ''], ['train', '5:30 pm', 'Train three times a week']
    ])
    expect(m.timeline.later).toMatchObject({ time: '6:30 pm', label: 'Later · 4 more' })
    expect(m.timeline.later.rows.map(r => r.id)).toEqual(['dinner', 'wind', 'phone', 'bed'])
    expect(m.water).toBe(true)
    expect(m.close).toEqual({
      evening: false, title: 'Describe your day instead', moodTap: null,
      tapFields: ['mood', 'energy', 'water', 'phone', 'caf', 'train', 'steps', 'protein', 'veg', 'crea']
    })
    expect(m.session).toEqual({ title: 'Today’s session · 5:30 pm', time: '5:30 pm' })
    expect(m.review).toBe(true)
  })

  it('leads "For today" with the top insight', () => {
    const m = vRunModel(nums(), K)
    expect(m.adj).toMatchObject({ lead: { tone: 'fix', title: 'Veg and fruit low on 3 days', area: 'fuel' }, props: [], rows: [], more: [] })
  })

  it('explains the capacity mode', () => {
    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    flush()
    let m = vRunModel(nums(), K)
    expect(m.head.mode).toEqual({ mode: 'push', t: 'Push day', c: 'w' })
    expect(m.modeWhy).toBe('Push day: 8 h 00 of sleep, energy sharp. Training aims a rep higher and focus gets a second block.')
    expect(m.adj.rows.map(r => r.t)).toEqual(['Push day: a little more where it counts'])

    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    m = vRunModel(nums(), K)
    expect(m.head.mode).toEqual({ mode: 'recover', t: 'Recover day', c: 'l' })
    expect(m.modeWhy).toBe('Recover day: 5 h 30 of sleep, energy drained. Training and focus are lighter, bed is earlier.')
    expect(m.adj.rows.map(r => r.t)).toEqual(['In bed 10:30 pm tonight', 'Recover day: easier training, bed 30 minutes earlier'])
  })

  it('folds the session into the open step once training is current', () => {
    start(17, 30)
    const m = vRunModel(nums(), K)
    expect(m.session).toBeNull()
    expect(m.head.due).toBe('7 still due')
    expect(m.timeline.before.label).toBe('Earlier · 0 of 6 done')
  })

  it('turns to closing the day in the evening', () => {
    start(21, 0)
    let m = vRunModel(nums(), K)
    expect(m.evening).toBe(true)
    expect(m.close.title).toBe('Close the day')
    expect(m.close.moodTap).toEqual([[1, 'Low'], [2, 'Flat'], [3, 'OK'], [4, 'Good'], [5, 'Great']])
    for (const x of dayPlan(nums(), K).items) doStep(K, x.id, 'd')
    setL(K, 'mood', 4)
    m = vRunModel(nums(), K)
    expect(m.head).toMatchObject({ due: 'on track', done: 11, total: 11, ring: { p: 1, c: 'p' } })
    expect(m.close.moodTap).toBeNull()
    expect(m.timeline.cur.kind).toBe('done')
    expect(m.timeline.before.label).toBe('Earlier · 8 of 8 done')
    expect(m.timeline.next.map(r => [r.id, r.pressed])).toEqual([['wind', true], ['phone', true], ['bed', true]])
    expect(m.timeline.later).toBeNull()
  })
})

describe('adjCardModel', () => {
  it('is null with nothing to show', () => {
    expect(adjCardModel({ notes: [], props: [] }, K, nums(), null)).toBeNull()
  })

  it('shows three adjustments and folds the rest, with proposals as actions', () => {
    const notes = [1, 2, 3, 4, 5].map(i => ({ area: 'sleep', t: 't' + i, why: 'w' + i }))
    const m = adjCardModel({ notes, props: [{ id: 'mv1', from: 1, to: 2, t: 'T', why: 'W' }] }, K, nums(), null)
    expect(m.lead).toBeNull()
    expect(m.rows.map(r => r.t)).toEqual(['t1', 't2', 't3'])
    expect(m.more).toEqual([{ area: 'sleep', t: 't4', why: 'w4' }, { area: 'sleep', t: 't5', why: 'w5' }])
    expect(m.props).toEqual([{
      id: 'mv1', t: 'T', why: 'W',
      yes: { label: 'Move it', act: { act: 'prop', id: 'mv1', from: 1, to: 2 } },
      no: { label: 'Keep it', act: { act: 'propno', id: 'mv1', k: K } }
    }])
  })
})

describe('missed training', () => {
  beforeEach(() => start(19, 30))

  it('actMovetrain makes tomorrow the training day, with Undo', () => {
    actMovetrain(K)
    expect(L(K)).toEqual({ train: 'rest' })
    expect(state.moved).toEqual({ [NK]: 1 })
    expect(ui.undo.mv).toBe(NK)
    expect(R().slice(0, 2)).toEqual(['dinner', 'now'])
    expect(dayPlan(nums(), NK).trainDay).toBe(true)
    expect(waterTarget(NK)).toBe(9)
    expect(toasts).toEqual([[`Training moved to ${nice(NK, { weekday: 'long' })}`, undoStep]])

    actUndo()
    expect(state.moved).toEqual({})
    expect(state.log[K]).toBeUndefined()
    expect(R().slice(0, 2)).toEqual(['train', 'missed'])
  })

  it('actTrainadj logs the targets and opens them for editing', () => {
    ui.day = SUN
    actTrainadj(K)
    expect(state.lifts[K]).toEqual(SESSION_B)
    expect(L(K)).toEqual({ train: 'lift' })
    expect(ui.day).toBe(K)
    expect(ui.liftFix).toBe(true)
  })

  it('actLiftfix opens the live day’s lifts', () => {
    ui.day = SUN
    actLiftfix()
    expect(ui.day).toBe(K)
    expect(ui.liftFix).toBe(true)
  })
})

describe('feel taps', () => {
  it('actEnergy sets the day’s mode', () => {
    state.sleep[K] = { b: '23:00', w: '07:00' }
    actEnergy('5')
    expect(L(K).energy).toBe(5)
    expect(toasts).toEqual(['Push day'])
  })

  it('actEnergy alone gives a steady day', () => {
    actEnergy(5)
    expect(toasts).toEqual(['Steady day'])
  })

  it('actMoodtap logs mood on the day being lived', () => {
    at(1, 15, 31)
    actMoodtap('4')
    expect(L(K).mood).toBe(4)
    expect(L(NK).mood).toBeUndefined()
    expect(toasts).toEqual(['Saved. It feeds your patterns.'])
  })
})

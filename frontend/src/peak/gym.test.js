import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setL, setToast, L, nums } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import {
  DEFAULT_PROGRAM, r25, sessionFor, exTarget, sessionTargets, tgtTxt, tgtListModel, programCardModel, gymTodayModel, gymHistoryModel,
  actLift, actDellift, actGoal,
  normProgram, program, programIsOwn, sessionOf, sessionIds, rotationTxt, rxTxt, accRx, accTxt, workSet, liftRowsOf, liftLast,
  sessionWeek, actProgram, actProgramReset, logPlanned, unlogPlanned,
} from './gym.js'

const K = '2026-11-30'
// the day n days before today
const D = n => {
  const d = new Date(2026, 10, 30 - n)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
const flush = () => { for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k] }
const [A, B] = DEFAULT_PROGRAM.sessions
const START5 = 'Starting estimate. If 3+ reps are left in the tank, add 5 kg next time.'
const START25 = 'Starting estimate. If 3+ reps are left in the tank, add 2.5 kg next time.'

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('r25', () => {
  it('rounds to 2.5 kg and never below one plate pair', () => {
    expect(r25(54)).toBe(55)
    expect(r25(40.5)).toBe(40)
    expect(r25(38.25)).toBe(37.5)
    expect(r25(0.4)).toBe(2.5)
  })
})

describe('sessionFor', () => {
  it('alternates with every lifting day before it', () => {
    // nine sessions in the three weeks before today
    expect(sessionFor(K)).toBe('B')
    expect(sessionFor(D(3))).toBe('A')
    expect(sessionFor(D(21))).toBe('A')
    state.lifts = {}
    expect(sessionFor(K)).toBe('A')
    state.lifts[D(9)] = { squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 } }
    expect(sessionFor(K)).toBe('B')
    expect(sessionFor(D(9))).toBe('A')
  })
})

describe('sessionTargets on the seeded history', () => {
  it('starts lifts never done and adds a rep to pull-ups', () => {
    expect(sessionTargets(K)).toEqual([
      { id: 'hinge', ex: 'Romanian deadlift', sets: 3, lo: 6, hi: 10, kg: 35, reps: 6, start: 1, note: START5 },
      { id: 'press', ex: 'Overhead press', sets: 3, lo: 6, hi: 10, kg: 20, reps: 6, start: 1, note: START25 },
      { id: 'pull', ex: 'Pull-up', sets: 3, lo: 5, hi: 10, kg: 0, reps: 9 }
    ])
    expect(sessionTargets(K).map(tgtTxt)).toEqual(['3 × 6 @ 35 kg', '3 × 6 @ 20 kg', '3 × 9'])
  })

  it('moves session A on from its last numbers', () => {
    const [squat, bench, row] = A.main.map(m => exTarget(m, K, null))
    // 65 kg × 8 was the top of the range: 5 kg more, back to 5 reps
    expect(squat).toEqual({ id: 'squat', ex: 'Back squat', sets: 3, lo: 5, hi: 8, kg: 70, reps: 5, up: 1 })
    // 45 kg × 8 for every session: stalled
    expect(bench).toEqual({ id: 'push', ex: 'Bench press', sets: 3, lo: 6, hi: 10, kg: 40, reps: 8, adj: 'Stalled 3 sessions at 45 kg × 8, so 10% lighter.' })
    // the pull slot only ever held pull-ups, so the row has no history
    expect(row).toEqual({ id: 'pull', ex: 'Barbell row', sets: 3, lo: 8, hi: 12, kg: 25, reps: 8, start: 1, note: START25 })
  })
})

describe('double progression on a built history', () => {
  beforeEach(() => {
    state.lifts = {}
    flush()
  })

  it('estimates the first session from body weight', () => {
    expect(sessionTargets(K)).toEqual([
      { id: 'squat', ex: 'Back squat', sets: 3, lo: 5, hi: 8, kg: 35, reps: 5, start: 1, note: START5 },
      { id: 'push', ex: 'Bench press', sets: 3, lo: 6, hi: 10, kg: 27.5, reps: 6, start: 1, note: START25 },
      { id: 'pull', ex: 'Barbell row', sets: 3, lo: 8, hi: 12, kg: 25, reps: 8, start: 1, note: START25 }
    ])
    state.profile.kg = 92
    expect(sessionTargets(K).map(tgtTxt)).toEqual(['3 × 5 @ 45 kg', '3 × 6 @ 37.5 kg', '3 × 8 @ 32.5 kg'])
    // no profile weight: the logged weights stand in
    state.profile.kg = 0
    expect(nums().kg).toBeCloseTo(70.9)
    expect(sessionTargets(K).map(tgtTxt)).toEqual(['3 × 5 @ 35 kg', '3 × 6 @ 27.5 kg', '3 × 8 @ 25 kg'])
  })

  it('gives a bodyweight lift with no history the bottom of the range and a fallback', () => {
    state.lifts[D(9)] = { squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 } }
    expect(sessionTargets(K)[2]).toEqual({
      id: 'pull', ex: 'Pull-up', sets: 3, lo: 5, hi: 10, kg: 0, reps: 5, start: 1,
      note: "Can't do 5? Use a band, or lat pulldown at about 40% of body weight."
    })
  })

  it('adds a rep, or weight at the top of the range', () => {
    state.lifts[D(9)] = {
      squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 },
      push: { ex: 'Bench press', kg: 40, reps: 10, sets: 3 },
      pull: { ex: 'Barbell row', kg: 40, reps: 12, sets: 3 }
    }
    state.lifts[D(7)] = {
      hinge: { ex: 'Romanian deadlift', kg: 60, reps: 4, sets: 3 },
      press: { ex: 'Overhead press', kg: 30, reps: 7, sets: 3 },
      pull: { ex: 'Pull-up', kg: 0, reps: 10, sets: 3 }
    }
    expect(sessionFor(K)).toBe('A')
    expect(sessionTargets(K)).toEqual([
      { id: 'squat', ex: 'Back squat', sets: 3, lo: 5, hi: 8, kg: 60, reps: 6 },
      { id: 'push', ex: 'Bench press', sets: 3, lo: 6, hi: 10, kg: 42.5, reps: 6, up: 1 },
      { id: 'pull', ex: 'Barbell row', sets: 3, lo: 8, hi: 12, kg: 42.5, reps: 8, up: 1 }
    ])

    state.lifts[D(5)] = {
      squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 },
      push: { ex: 'Bench press', kg: 42.5, reps: 6, sets: 3 },
      pull: { ex: 'Barbell row', kg: 42.5, reps: 7, sets: 3 }
    }
    expect(sessionFor(K)).toBe('B')
    expect(sessionTargets(K)).toEqual([
      // one session below the range is not yet a deload; the target returns to the bottom
      { id: 'hinge', ex: 'Romanian deadlift', sets: 3, lo: 6, hi: 10, kg: 60, reps: 6 },
      { id: 'press', ex: 'Overhead press', sets: 3, lo: 6, hi: 10, kg: 30, reps: 8 },
      // ten bodyweight pull-ups: add load
      { id: 'pull', ex: 'Pull-up', sets: 3, lo: 5, hi: 10, kg: 2.5, reps: 5, up: 1, note: 'Top of the range: add 2.5 kg with a belt or a dumbbell.' }
    ])
  })

  it('deloads 10% after two sessions below the range or three without progress', () => {
    state.lifts[D(9)] = {
      squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 },
      push: { ex: 'Bench press', kg: 40, reps: 10, sets: 3 },
      pull: { ex: 'Barbell row', kg: 40, reps: 12, sets: 3 }
    }
    state.lifts[D(7)] = {
      hinge: { ex: 'Romanian deadlift', kg: 60, reps: 4, sets: 3 },
      press: { ex: 'Overhead press', kg: 30, reps: 7, sets: 3 },
      pull: { ex: 'Pull-up', kg: 0, reps: 10, sets: 3 }
    }
    state.lifts[D(5)] = {
      squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 },
      push: { ex: 'Bench press', kg: 42.5, reps: 6, sets: 3 },
      pull: { ex: 'Barbell row', kg: 42.5, reps: 7, sets: 3 }
    }
    state.lifts[D(3)] = {
      hinge: { ex: 'Romanian deadlift', kg: 60, reps: 5, sets: 3 },
      press: { ex: 'Overhead press', kg: 30, reps: 7, sets: 3 },
      pull: { ex: 'Pull-up', kg: 2.5, reps: 5, sets: 3 }
    }
    state.lifts[D(2)] = {
      squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 },
      push: { ex: 'Bench press', kg: 42.5, reps: 5, sets: 3 },
      pull: { ex: 'Barbell row', kg: 42.5, reps: 7, sets: 3 }
    }
    expect(sessionFor(K)).toBe('B')
    expect(sessionTargets(K)).toEqual([
      { id: 'hinge', ex: 'Romanian deadlift', sets: 3, lo: 6, hi: 10, kg: 55, reps: 6, adj: 'Below 6 reps twice, so 10% lighter to build back.' },
      { id: 'press', ex: 'Overhead press', sets: 3, lo: 6, hi: 10, kg: 30, reps: 8 },
      { id: 'pull', ex: 'Pull-up', sets: 3, lo: 5, hi: 10, kg: 2.5, reps: 6 }
    ])

    // a pulldown in the pull slot is not row history
    state.lifts[D(1)] = {
      hinge: { ex: 'Romanian deadlift', kg: 60, reps: 5, sets: 3 },
      press: { ex: 'Overhead press', kg: 30, reps: 7, sets: 3 },
      pull: { ex: 'Lat pulldown', kg: 40, reps: 9, sets: 3 }
    }
    expect(sessionFor(K)).toBe('A')
    expect(sessionTargets(K)).toEqual([
      { id: 'squat', ex: 'Back squat', sets: 3, lo: 5, hi: 8, kg: 55, reps: 5, adj: 'Stalled 3 sessions at 60 kg × 5, so 10% lighter.' },
      { id: 'push', ex: 'Bench press', sets: 3, lo: 6, hi: 10, kg: 42.5, reps: 6 },
      { id: 'pull', ex: 'Barbell row', sets: 3, lo: 8, hi: 12, kg: 37.5, reps: 8, adj: 'Below 8 reps twice, so 10% lighter to build back.' }
    ])
    expect(sessionTargets(K).map(tgtTxt)).toEqual(['3 × 5 @ 55 kg', '3 × 6 @ 42.5 kg', '3 × 8 @ 37.5 kg'])
  })

  it('drops a set on a recover day and adds a rep to the first lift on a push day', () => {
    state.lifts[D(7)] = {
      hinge: { ex: 'Romanian deadlift', kg: 60, reps: 4, sets: 3 },
      press: { ex: 'Overhead press', kg: 30, reps: 7, sets: 3 },
      pull: { ex: 'Pull-up', kg: 0, reps: 10, sets: 3 }
    }
    state.lifts[D(3)] = {
      hinge: { ex: 'Romanian deadlift', kg: 60, reps: 5, sets: 3 },
      press: { ex: 'Overhead press', kg: 30, reps: 7, sets: 3 },
      pull: { ex: 'Pull-up', kg: 2.5, reps: 5, sets: 3 }
    }
    state.lifts[D(2)] = { squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 } }
    expect(sessionFor(K)).toBe('B')
    const hinge = B.main[0]
    expect(exTarget(hinge, K, 'recover')).toMatchObject({ sets: 2, kg: 55, reps: 6 })
    expect(exTarget(hinge, K, 'push')).toMatchObject({ sets: 3, kg: 55, reps: 6 })

    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    flush()
    expect(sessionTargets(K).map(tgtTxt)).toEqual(['3 × 7 @ 55 kg', '3 × 8 @ 30 kg', '3 × 6 @ 2.5 kg'])

    state.sleep[K] = { b: '02:00', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    expect(sessionTargets(K).map(tgtTxt)).toEqual(['2 × 6 @ 55 kg', '2 × 8 @ 30 kg', '2 × 6 @ 2.5 kg'])
  })
})

describe('tgtTxt', () => {
  it('leaves the weight off bodyweight lifts', () => {
    expect(tgtTxt({ sets: 3, reps: 8, kg: 42.5 })).toBe('3 × 8 @ 42.5 kg')
    expect(tgtTxt({ sets: 2, reps: 9, kg: 0 })).toBe('2 × 9')
  })
})

describe('tgtListModel', () => {
  it('lists the day’s session with ranges, accessories and notes', () => {
    const m = tgtListModel(K, 1)
    expect(m).toMatchObject({ k: K, session: 'B', title: 'Session B', sub: 'Deadlift, press, pull-up', about: 'about 50 minutes', fold: true })
    expect(m.targets.map(t => [t.ex, t.txt, t.range, t.start, t.up])).toEqual([
      ['Romanian deadlift', '3 × 6 @ 35 kg', '6–10 reps · start', true, false],
      ['Overhead press', '3 × 6 @ 20 kg', '6–10 reps · start', true, false],
      ['Pull-up', '3 × 9', '5–10 reps', false, false]
    ])
    expect(m.acc).toEqual([{ name: 'Split squat', sr: '2 × 8–12 each leg', ids: ['2368'] }, { name: 'Curl, then triceps pushdown', sr: '2 × 10–15', ids: ['0294', '0201'] }])
    expect(m.adj).toEqual([])
    expect(m.notes).toEqual([{ ex: 'Romanian deadlift', text: START5 }, { ex: 'Overhead press', text: START25 }])
    expect(m.warm).toMatch(/^Warm up: 5 minutes easy/)
    expect(tgtListModel(K).fold).toBe(false)
  })

  it('collects the deload reasons', () => {
    const m = tgtListModel('2026-11-27')
    expect(m.session).toBe('A')
    expect(m.adj).toEqual([{ ex: 'Bench press', text: 'Stalled 3 sessions at 45 kg × 8, so 10% lighter.' }])
  })
})

describe('programCardModel', () => {
  it('shows the next session first, then the other', () => {
    const m = programCardModel()
    expect(m).toMatchObject({ k: K, mode: null, days: 'Mon, Wed, Fri', sub: 'Mon, Wed, Fri · A and B alternate', rulesTitle: 'How the weights move' })
    expect(m.rules).toHaveLength(5)
    expect(m.next).toMatchObject({ session: 'B', next: true, eyebrow: 'Next', title: 'Session B' })
    expect(m.next.main.map(x => [x.id, x.txt])).toEqual([['hinge', '3 × 6 @ 35 kg'], ['press', '3 × 6 @ 20 kg'], ['pull', '3 × 9']])
    expect(m.then).toMatchObject({ session: 'A', next: false, eyebrow: 'Then', title: 'Session A' })
    expect(m.then.main.map(x => x.txt)).toEqual(['3 × 5 @ 70 kg', '3 × 8 @ 40 kg', '3 × 8 @ 25 kg'])
    expect(m.then.acc).toEqual([{ name: 'Lateral raise', sr: '2 × 12–15', ids: ['0334'] }, { name: 'Plank', sr: '3 × 30–45 s', ids: ['2135'] }])
  })

  it('looks at tomorrow once today is logged', () => {
    state.lifts[K] = { hinge: { ex: 'Romanian deadlift', kg: 35, reps: 6, sets: 3 } }
    const m = programCardModel()
    expect(m.k).toBe('2026-12-01')
    expect(m.next.session).toBe('A')
    expect(m.then.main.map(x => x.txt)).toEqual(['3 × 7 @ 35 kg', '3 × 6 @ 20 kg', '3 × 9'])
  })

  it('applies today’s capacity mode to the targets', () => {
    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    const m = programCardModel()
    expect(m.mode).toBe('recover')
    expect(m.next.main.map(x => x.txt)).toEqual(['2 × 6 @ 35 kg', '2 × 6 @ 20 kg', '2 × 9'])
  })

  it('asks for training days when none are picked', () => {
    state.char.trainDays = []
    expect(programCardModel().days).toBe('Pick training days')
  })
})

describe('gymTodayModel', () => {
  it('shows today’s session on a training day', () => {
    // Monday 30 November is a training day (Mon, Wed, Fri) and nothing is logged yet
    expect(gymTodayModel()).toEqual({
      k: K, logged: false, planned: true, nextDay: 'Wednesday', active: false,
      session: 'B', title: 'Session B', eyebrow: 'Today’s session',
      restNote: '', doneNote: '', startLabel: 'Start workout', cap: null,
    })
  })

  it('says so on a rest day and still offers the session', () => {
    state.char.trainDays = [2, 4]
    expect(gymTodayModel()).toMatchObject({
      planned: false, nextDay: 'Tuesday', eyebrow: 'Next session', session: 'B',
      restNote: 'Not a training day in your plan. Next one: Tuesday.',
    })
    state.char.trainDays = []
    expect(gymTodayModel()).toMatchObject({ planned: false, nextDay: '', restNote: 'Not a training day in your plan.' })
  })

  it('carries the Train step’s wording on a Recover or Push day', () => {
    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    expect(gymTodayModel().cap).toEqual({
      mode: 'recover', title: 'Recover day', c: 'l',
      do: 'Easy session: same weights, 2 sets each, nothing to failure. Or a 30-minute walk.',
      why: 'Recover day (5 h 30 of sleep, energy drained). Training still helps; grinding does not.',
    })
    state.sleep[K] = { b: '22:30', w: '07:00' }
    setL(K, 'energy', 5)
    flush()
    expect(gymTodayModel().cap).toMatchObject({
      mode: 'push', title: 'Push day', c: 'w',
      do: 'Push day: aim for one more rep than the target on your first lift.',
    })
  })

  it('reports a logged session and a workout in progress', () => {
    state.lifts[K] = { hinge: { ex: 'Romanian deadlift', kg: 35, reps: 6, sets: 3 } }
    expect(gymTodayModel()).toMatchObject({
      logged: true, session: 'B', eyebrow: 'Logged today', cap: null,
      doneNote: 'Session B is logged. Session A is next, on Wednesday.',
    })
    state.gym.active = { id: 'w1', d: K, entries: [] }
    expect(gymTodayModel()).toMatchObject({ active: true, eyebrow: 'Workout in progress', startLabel: 'Resume workout' })
  })
})

describe('gymHistoryModel', () => {
  it('maps the lift log onto training days when no workout is stored', () => {
    const m = gymHistoryModel()
    expect(m.sessions).toEqual([])
    expect(m.logDays).toBe(9)
    expect(Object.keys(m.days)).toHaveLength(9)
    expect(m.days[D(3)]).toBe(9)      // three lifts of three sets
  })

  it('lists finished and imported sessions newest first with each exercise’s best set', () => {
    state.gym.workouts = [
      { id: 'i1', d: D(40), name: 'Push day', session: null, imported: 'strong', entries: [
        { id: '0025', sets: [{ w: 40, r: 10, done: true }, { w: 45, r: 8, done: true }] },
        { id: null, name: 'Cable thing', sets: [{ w: 20, r: 12, done: true }] },
        { id: '0652', sets: [{ w: 0, r: 7, done: true }, { w: 0, r: 5, done: true }] },
      ] },
      { id: 'w2', d: D(3), start: 1000, end: 1000 + 52 * 60000, name: 'Session A', session: 'A', entries: [
        { id: '0043', slot: 'squat', ex: 'Back squat', sets: [{ w: 60, r: 8, done: true }, { w: 60, r: 7, done: true }, { w: 60, r: 0, done: false }] },
        { id: '2135', label: 'Plank', timed: true, sets: [{ w: 0, sec: 45, done: true }, { w: 0, sec: 30, done: true }] },
        { id: '0334', label: 'Lateral raise', sets: [{ w: 8, r: 12, done: false }] },
      ] },
    ]
    const m = gymHistoryModel()
    expect(m.sessions.map(s => s.key)).toEqual(['w2', 'i1'])
    expect(m.sessions[0]).toMatchObject({ d: D(3), name: 'Session A', session: 'A', imported: '', sub: '4 sets · 52 min' })
    expect(m.sessions[0].date).toMatch(/Friday/)
    expect(m.sessions[0].entries).toEqual([
      { id: '0043', name: 'Back squat', sets: 2, best: '60 kg × 8' },
      { id: '2135', name: 'Plank', sets: 2, best: '45 s' },
    ])
    expect(m.sessions[1]).toMatchObject({ name: 'Push day', imported: 'strong', sub: '5 sets · Imported' })
    expect(m.sessions[1].entries).toEqual([
      { id: '0025', name: '', sets: 2, best: '45 kg × 8' },
      { id: null, name: 'Cable thing', sets: 1, best: '20 kg × 12' },
      { id: '0652', name: '', sets: 2, best: '7 reps' },
    ])
    // the map takes the fuller count for a day that is in both places
    expect(m.days[D(3)]).toBe(9)
    expect(m.days[D(40)]).toBe(5)
  })
})

describe('actLift', () => {
  it('saves the slots that have reps and remembers the exercise choice', () => {
    ui.liftEdit = true
    const res = actLift(K, {
      squat: { ex: 'Leg press', kg: '100', reps: '9', sets: '' },
      hinge: { ex: 'Deadlift', kg: '', reps: '', sets: '3' },
      push: { ex: 'Push-up', kg: '', reps: '15', sets: '2' },
      pull: { ex: 'Pull-up', kg: '', reps: '0', sets: '3' },
      press: { ex: 'Overhead press', kg: '30', reps: '6', sets: '3' }
    })
    expect(res).toEqual({ ok: true })
    expect(state.lifts[K]).toEqual({
      squat: { ex: 'Leg press', kg: 100, reps: 9, sets: 1 },
      push: { ex: 'Push-up', kg: 0, reps: 15, sets: 2 },
      press: { ex: 'Overhead press', kg: 30, reps: 6, sets: 3 }
    })
    expect(state.ex).toEqual({ squat: 'Leg press', push: 'Push-up', press: 'Overhead press' })
    expect(L(K).train).toBe('lift')
    expect(ui.liftEdit).toBe(false)
    expect(toasts).toEqual(['Session saved'])
  })

  it('refuses a session with no reps', () => {
    expect(actLift(K, { squat: { ex: 'Back squat', kg: '60', reps: '' } })).toEqual({ error: 'Enter reps for at least one lift.' })
    expect(actLift(K)).toEqual({ error: 'Enter reps for at least one lift.' })
    expect(state.lifts[K]).toBeUndefined()
    expect(toasts).toEqual([])
  })
})

describe('actDellift', () => {
  it('removes the session and the lifting mark', () => {
    actDellift('2026-11-27')
    expect(state.lifts['2026-11-27']).toBeUndefined()
    expect(L('2026-11-27').train).toBeUndefined()
    expect(toasts).toEqual(['Session deleted'])
  })

  it('keeps another kind of training logged for the day', () => {
    state.lifts['2026-11-28'] = { squat: { ex: 'Back squat', kg: 60, reps: 5, sets: 3 } }
    actDellift('2026-11-28')
    expect(L('2026-11-28').train).toBe('sport')
  })
})

describe('actGoal', () => {
  it('trims and saves, or clears', () => {
    ui.goalEdit = true
    expect(actGoal('  squat 100 kg for 5 ')).toEqual({ ok: true })
    expect(state.goal).toBe('squat 100 kg for 5')
    expect(ui.goalEdit).toBe(false)
    actGoal('')
    expect(state.goal).toBe('')
    expect(toasts).toEqual(['Goal saved', 'Goal cleared'])
  })
})

/* ---------- the program as data ---------- */

// three sessions in a rotation: lifts with a slot, lifts without one, a slot lift Peak has no name for
const UL = () => ({
  v: 1, split: 'ul4', name: 'Upper / lower', order: ['U', 'L', 'U2'],
  sessions: [
    {
      id: 'U', t: 'Upper', sub: 'Bench press, seated cable row', min: 45,
      main: [
        { id: 'push', slot: 'push', ex: 'Bench press', exId: '0025', sets: 3, lo: 6, hi: 10, inc: 2.5, bw: .4 },
        { id: 'pull2', ex: 'Seated cable row', exId: '0861', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .4, min: 5 },
      ],
      acc: [{ name: 'Cable curl', exIds: ['0868'], sets: 2, lo: 10, hi: 15 }],
    },
    {
      id: 'L', t: 'Lower', sub: 'Split squat, lying leg curl', min: 40,
      main: [
        { id: 'squat', slot: 'squat', ex: 'Split squat', exId: '2368', sets: 3, lo: 8, hi: 12, inc: 0, bw: 0 },
        { id: 'hams', ex: 'Lying leg curl', exId: '0586', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .25, min: 5 },
      ],
      acc: [{ name: 'Plank', exIds: ['2135'], sets: 2, lo: 20, hi: 30, sec: 1 }],
    },
    {
      id: 'U2', t: 'Upper 2', sub: 'Overhead press, inverted row', min: 40,
      main: [
        { id: 'press', slot: 'press', ex: 'Overhead press', exId: '0091', sets: 3, lo: 6, hi: 10, inc: 2.5, bw: .25 },
        { id: 'pull', slot: 'pull', ex: 'Inverted row', exId: '0499', sets: 3, lo: 8, hi: 12, inc: 0, bw: 0 },
      ],
      acc: [],
    },
  ],
})
// a finished workout holding one exercise, as the guided workout files it
const did = (d, id, sets, more) => ({ id: 'w' + d + id, d, start: 1, end: 2, name: 'Upper', session: 'U', entries: [Object.assign({ id, kind: 'main', sets: sets.map(([w, r]) => ({ w, r, done: true })) }, more)] })
const ROW = UL().sessions[0].main[1], CURL = UL().sessions[1].main[1]

describe('the program as data', () => {
  it('is the A/B until one is stored, and the A/B is in the stored format', () => {
    expect(program()).toBe(DEFAULT_PROGRAM)
    expect(programIsOwn()).toBe(false)
    expect(normProgram(DEFAULT_PROGRAM)).toEqual(DEFAULT_PROGRAM)
    expect(DEFAULT_PROGRAM).toMatchObject({ v: 1, split: 'full2', order: ['A', 'B'] })
    expect(sessionIds()).toEqual(['A', 'B'])
    expect(sessionOf('B')).toBe(B)
    expect(sessionOf('C')).toBe(null)
    expect(A.main.map(m => [m.id, m.slot, m.exId])).toEqual([['squat', 'squat', '0043'], ['push', 'push', '0025'], ['pull', 'pull', '0027']])
    expect([...A.acc, ...B.acc].map(accTxt)).toEqual(['2 × 12–15', '3 × 30–45 s', '2 × 8–12 each leg', '2 × 10–15'])
    expect(accRx(A.acc[1])).toEqual({ sets: 3, lo: 30, hi: 45, timed: true, each: '' })
    expect(rxTxt({ sets: 1, lo: 1200, hi: 1200, timed: true, each: '' })).toBe('1 × 20 min')
    expect(rotationTxt()).toBe('A and B alternate')
  })

  it('reads a stored program, and falls back to the A/B when it is unusable', () => {
    state.gym.program = UL()
    expect(programIsOwn()).toBe(true)
    expect(program()).toEqual(UL())
    expect(program()).toBe(program())                 // validated once per stored object
    expect(sessionIds()).toEqual(['U', 'L', 'U2'])
    expect(sessionOf('L').t).toBe('Lower')
    expect(rotationTxt()).toBe('3 sessions in turn')
    for (const bad of [5, 'x', [], { sessions: [] }, { sessions: [{ id: 'A', main: [], acc: [] }] }]) {
      state.gym.program = bad
      expect(program()).toBe(DEFAULT_PROGRAM)
    }
    state.gym.program = { sessions: [{ id: 'X', t: 'Only', main: [A.main[0]] }, { id: 'Y', t: 'Other', main: [B.main[0]] }] }
    expect(rotationTxt()).toBe('Only and Other alternate')
    state.gym.program = { sessions: [{ id: 'X', t: 'Only', main: [A.main[0]] }] }
    expect(rotationTxt()).toBe('Only every time')
    expect(sessionFor(K)).toBe('X')
  })

  it('normProgram keeps what it can and never throws', () => {
    for (const bad of [null, undefined, 0, 'program', [], {}, { sessions: 'x' }, { sessions: [null, 4, {}] }, { sessions: [{ id: 'A' }] }, { sessions: [{ id: 'has space', main: [A.main[0]] }] }]) {
      expect(normProgram(bad)).toBe(null)
    }
    const loop = { sessions: [] }
    loop.self = loop
    expect(normProgram(loop)).toBe(null)
    const p = normProgram({
      v: 9, split: 'nope', name: '  My\n own   program ' + 'x'.repeat(80), extra: 1,
      order: ['B', 'nope', 'A', 'B'],
      sessions: [
        {
          id: 'A', t: '', sub: 7, min: 9999, junk: true,
          main: [
            { id: 'squat', slot: 'squat', ex: 'Back squat', sets: 99, lo: 0, hi: -4, inc: 500, bw: 9, min: -3 },   // no exId: Peak's own
            { id: 'squat', slot: 'squat', ex: 'Leg press', exId: '0739' },        // the slot is taken: it keeps its history by id
            { slot: 'bogus', ex: 'Nordic curl' },                                 // nowhere to keep a history
            { ex: '', exId: '0025' },
            'bench',
            { ex: 'Leg extension', exId: '0585', sets: 2.6, lo: 10, hi: 15, inc: 2.5, bw: .3 },
          ],
          acc: [
            { name: 'Plank', exIds: ['2135', 5, 'bad id!'], sets: 3, lo: 30, hi: 45, sec: 30 },
            { name: 'Stretch', exIds: [], sets: 2, lo: 30, hi: 20, sec: true, each: true },
            { exIds: ['0334'] },
            { name: 'Curl', exIds: ['0294', '0294', '0201', '0868', '0313', '0968'], each: 'each arm, slowly and with care' },
          ],
        },
        { id: 'A', main: [A.main[1]] },                       // the id is taken
        { id: 'B', main: [], acc: [] },                       // nothing in it
        { id: 'C', t: 'Third', main: [B.main[2]], acc: 'x' },
      ],
    })
    expect(p).toEqual({
      v: 1, split: 'custom', name: 'My own program ' + 'x'.repeat(45), order: ['A'],
      sessions: [
        {
          id: 'A', t: 'Session A', sub: '', min: 240,
          main: [
            { id: 'squat', slot: 'squat', ex: 'Back squat', exId: '0043', sets: 10, lo: 1, hi: 1, inc: 20, bw: 3, min: 0 },
            { id: 'squat2', ex: 'Leg press', exId: '0739', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: 0 },
            { id: 'lift6', ex: 'Leg extension', exId: '0585', sets: 3, lo: 10, hi: 15, inc: 2.5, bw: .3 },
          ],
          acc: [
            { name: 'Plank', exIds: ['2135'], sets: 3, lo: 30, hi: 45, sec: 1 },
            { name: 'Stretch', exIds: [], sets: 2, lo: 30, hi: 30, sec: 1, each: 'each side' },
            { name: 'Curl', exIds: ['0294', '0201', '0868'], sets: 2, lo: 10, hi: 10, each: 'each arm, slowly and' },
          ],
        },
        { id: 'C', t: 'Third', sub: '', main: [B.main[2]], acc: [] },
      ],
    })
    expect(normProgram(p)).toEqual(p)
    // more than the bounds: 8 sessions, 8 lifts, 8 accessories, 14 turns
    const big = normProgram({
      order: Array.from({ length: 40 }, () => 'S0'),
      sessions: Array.from({ length: 20 }, (_, i) => ({
        id: 'S' + i,
        main: Array.from({ length: 20 }, (_, j) => ({ ex: 'Lift ' + j, exId: '00' + (10 + j) })),
        acc: Array.from({ length: 20 }, (_, j) => ({ name: 'Acc ' + j })),
      })),
    })
    expect([big.sessions.length, big.sessions[0].main.length, big.sessions[0].acc.length, big.order.length]).toEqual([8, 8, 8, 14])
  })

  it('drops exercises the library does not have, when it is told which those are', () => {
    const known = id => id !== '0861' && id !== '2135' && id !== '0499'
    const p = normProgram(UL(), { known })
    expect(p.sessions.map(s => [s.id, s.main.map(m => m.ex), s.acc.map(a => a.name)])).toEqual([
      ['U', ['Bench press'], ['Cable curl']],
      ['L', ['Split squat', 'Lying leg curl'], []],
      // a slot lift can do without a library id: its history is the lift log
      ['U2', ['Overhead press', 'Inverted row'], []],
    ])
    expect(p.sessions[2].main[1]).toMatchObject({ slot: 'pull', exId: null })
    expect(normProgram(UL(), { known: () => false }).sessions.map(s => s.main.map(m => m.ex))).toEqual([['Bench press'], ['Split squat'], ['Overhead press', 'Inverted row']])
    expect(normProgram(UL(), { known: 'yes' })).toEqual(UL())
  })

  it('moves through the rotation with every lifting day', () => {
    state.gym.program = UL()
    // nine sessions in the three weeks before today
    expect(sessionFor(K)).toBe('U')
    expect([D(21), D(19), D(17), D(14)].map(sessionFor)).toEqual(['U', 'L', 'U2', 'U'])
    state.lifts = {}
    expect(sessionFor(K)).toBe('U')
    state.lifts[D(2)] = { squat: { ex: 'Split squat', kg: 0, reps: 8, sets: 3 } }
    expect(sessionFor(K)).toBe('L')
    // an order can repeat a session
    state.gym.program = Object.assign(UL(), { order: ['U', 'L', 'U', 'U2'] })
    state.lifts = { [D(4)]: {}, [D(3)]: {}, [D(2)]: {} }
    expect([D(4), D(3), D(2), K, '2026-12-01'].map(sessionFor)).toEqual(['U', 'L', 'U', 'U2', 'U2'])
  })

  it('actProgram validates, stores and drops the picks of sessions that are gone', () => {
    state.gym.picks = { A: [{ id: '0334', sets: 2, reps: '12–15' }], B: [], L: [{ id: '0605', sets: 3, reps: '8–12' }] }
    const before = state.updated
    vi.setSystemTime(new Date(2026, 10, 30, 12, 5))
    expect(actProgram(Object.assign(UL(), { junk: 1 }))).toEqual({ ok: true })
    expect(state.gym.program).toEqual(UL())
    expect(state.gym.picks).toEqual({ L: [{ id: '0605', sets: 3, reps: '8–12' }] })
    expect(state.updated).toBeGreaterThan(before)
    expect(program()).toBe(state.gym.program)
    // the library says one exercise is not there
    expect(actProgram(UL(), { known: id => id !== '0861' })).toEqual({ ok: true })
    expect(state.gym.program.sessions[0].main.map(m => m.ex)).toEqual(['Bench press'])
    // an unusable one changes nothing
    expect(actProgram({ sessions: [] })).toEqual({ error: 'That program has no session that can be used.' })
    expect(sessionIds()).toEqual(['U', 'L', 'U2'])
    expect(toasts).toEqual([])

    expect(actProgramReset()).toEqual({ ok: true })
    expect(state.gym.program).toBeUndefined()
    expect(program()).toBe(DEFAULT_PROGRAM)
    expect(state.gym.picks).toEqual({})
  })
})

describe('workSet', () => {
  it('reads sets the way double progression does', () => {
    expect(workSet([{ w: 60, r: 8, done: true }, { w: 60, r: 7, done: true }, { w: 60, r: 9, done: false }])).toEqual({ kg: 60, reps: 7, sets: 2, sec: 0 })
    // the heaviest done set is the working weight; imports may leave `done` out
    expect(workSet([{ w: 100, r: 5 }, { w: 90, r: 8 }])).toEqual({ kg: 100, reps: 5, sets: 2, sec: 0 })
    expect(workSet([{ w: 0, r: 7, done: true }, { w: 0, r: 5, done: true }])).toEqual({ kg: 0, reps: 5, sets: 2, sec: 0 })
    expect(workSet([{ sec: 38, done: true }, { sec: 45, done: true }])).toEqual({ kg: 0, reps: 0, sets: 0, sec: 45 })
    // a ticked set with no reps is not a set, and its weight is not the working weight
    expect(workSet([{ w: 80, r: 0, done: true }, { w: 40, r: 12, done: true }])).toEqual({ kg: 40, reps: 12, sets: 1, sec: 0 })
    expect(workSet([{ w: 40, r: 12, done: false }])).toBe(null)
    expect(workSet([])).toBe(null)
    expect(workSet()).toBe(null)
  })
})

describe('double progression on a lift without a slot', () => {
  beforeEach(() => {
    state.gym.program = UL()
    state.gym.workouts = []
  })

  it('starts from an estimate, with the lift’s own lightest weight', () => {
    expect(liftRowsOf(ROW)).toEqual([])
    expect(exTarget(ROW, K, null)).toEqual({ id: 'pull2', ex: 'Seated cable row', sets: 3, lo: 8, hi: 12, kg: 27.5, reps: 8, start: 1, note: START25 })
    expect(exTarget(CURL, K, null)).toMatchObject({ kg: 17.5, reps: 8, start: 1 })
    state.profile.kg = 12                                  // an estimate under the lift's lightest start
    expect(exTarget(CURL, K, null).kg).toBe(5)
    expect(exTarget(A.main[1], K, null).kg).toBe(40)       // a slot lift still reads the lift log
    state.lifts = {}
    expect(exTarget(A.main[1], K, null).kg).toBe(20)       // an empty bar, as before
  })

  it('reads its history from finished and imported workouts, by library id', () => {
    state.gym.workouts = [
      did(D(9), '0861', [[30, 9], [30, 8], [30, 8]]),
      // imported, out of order, sets without a done flag, under whatever name the import had
      { id: 'i1', d: D(12), imported: 'strong', entries: [{ id: '0861', name: 'Cable Row', sets: [{ w: 27.5, r: 12 }, { w: 27.5, r: 12 }] }, { id: '0586', sets: [{ w: 20, r: 10, done: false }] }] },
      did(K, '0861', [[99, 1]]),                            // today and later do not count for today
      did(D(5), '0025', [[45, 8]]),
    ]
    expect(liftRowsOf(ROW)).toEqual([
      { k: D(12), ex: 'Seated cable row', kg: 27.5, reps: 12, sets: 2 },
      { k: D(9), ex: 'Seated cable row', kg: 30, reps: 8, sets: 3 },
      { k: K, ex: 'Seated cable row', kg: 99, reps: 1, sets: 1 },
    ])
    expect(liftLast(ROW, K)).toEqual({ k: D(9), ex: 'Seated cable row', kg: 30, reps: 8, sets: 3 })
    expect(liftLast(ROW, D(12))).toBe(null)
    expect(liftRowsOf(CURL)).toEqual([])                    // the one set was not done
    // same weight, one more rep
    expect(exTarget(ROW, K, null)).toEqual({ id: 'pull2', ex: 'Seated cable row', sets: 3, lo: 8, hi: 12, kg: 30, reps: 9 })
    // the session before that reached the top of the range: more weight, back to the bottom
    expect(exTarget(ROW, D(9), null)).toEqual({ id: 'pull2', ex: 'Seated cable row', sets: 3, lo: 8, hi: 12, kg: 30, reps: 8, up: 1 })
    expect(exTarget(ROW, K, 'recover').sets).toBe(2)
  })

  it('takes 10% off after two sessions under the range or three without progress', () => {
    state.gym.workouts = [did(D(9), '0861', [[30, 7]]), did(D(7), '0861', [[30, 6]])]
    expect(exTarget(ROW, K, null)).toMatchObject({ kg: 27.5, reps: 8, adj: 'Below 8 reps twice, so 10% lighter to build back.' })
    state.gym.workouts = [did(D(9), '0861', [[30, 9]]), did(D(7), '0861', [[30, 9]]), did(D(5), '0861', [[30, 9]])]
    expect(exTarget(ROW, K, null)).toMatchObject({ kg: 27.5, reps: 9, adj: 'Stalled 3 sessions at 30 kg × 9, so 10% lighter.' })
    // a session done at a 10%-lighter target is a deload, not a stall
    state.gym.workouts[1].entries[0].target = { sets: 3, lo: 8, hi: 12, reps: 9, kg: 30, adj: 'Stalled 3 sessions at 32.5 kg × 9, so 10% lighter.' }
    expect(liftRowsOf(ROW)[1]).toEqual({ k: D(7), ex: 'Seated cable row', kg: 30, reps: 9, sets: 1, dl: 1 })
    expect(exTarget(ROW, K, null)).toEqual({ id: 'pull2', ex: 'Seated cable row', sets: 3, lo: 8, hi: 12, kg: 30, reps: 10 })
  })

  it('keeps a lift that cannot be loaded at the top of its range', () => {
    const squat = UL().sessions[1].main[0], row = UL().sessions[2].main[1]
    state.lifts = {}
    expect(exTarget(squat, K, null)).toEqual({ id: 'squat', ex: 'Split squat', sets: 3, lo: 8, hi: 12, kg: 0, reps: 8, start: 1, note: "Can't do 8? Use an easier variation and build up." })
    state.lifts[D(4)] = { squat: { ex: 'Split squat', kg: 0, reps: 10, sets: 3 }, pull: { ex: 'Inverted row', kg: 0, reps: 12, sets: 3 } }
    expect(exTarget(squat, K, null)).toEqual({ id: 'squat', ex: 'Split squat', sets: 3, lo: 8, hi: 12, kg: 0, reps: 11 })
    expect(exTarget(row, K, null)).toEqual({ id: 'pull', ex: 'Inverted row', sets: 3, lo: 8, hi: 12, kg: 0, reps: 12, note: 'Top of the range. Make it harder: a slower lowering, a pause, or a harder variation.' })
    // the pull-up keeps its own words, with its own bottom of the range
    expect(exTarget(Object.assign({}, B.main[2], { lo: 8, hi: 12 }), K, null).note).toBe("Can't do 8? Use a band, or lat pulldown at about 40% of body weight.")
  })
})

describe('a program with more than two sessions on the page', () => {
  beforeEach(() => {
    state.gym.program = UL()
    state.gym.workouts = [did(D(7), '0861', [[30, 9], [30, 9]])]
  })

  it('lists the day’s session with the library ids behind each row', () => {
    const m = tgtListModel(K)
    expect(m).toMatchObject({ session: 'U', title: 'Upper', sub: 'Bench press, seated cable row', about: 'about 45 minutes' })
    expect(m.targets.map(t => [t.id, t.ex, t.ids, t.txt, t.range])).toEqual([
      ['push', 'Bench press', ['0025'], '3 × 8 @ 40 kg', '6–10 reps'],
      ['pull2', 'Seated cable row', ['0861'], '3 × 10 @ 30 kg', '8–12 reps'],
    ])
    expect(m.acc).toEqual([{ name: 'Cable curl', sr: '2 × 10–15', ids: ['0868'] }])
    expect(tgtListModel(K).targets[0].ids).toEqual(['0025'])
    // the default program's rows carry them too
    state.gym.program = null
    expect(tgtListModel(K).targets.map(t => t.ids)).toEqual([['0085'], ['0091'], ['0652']])
    expect(tgtListModel(K).about).toBe('about 50 minutes')
  })

  it('shows every session, next first, with the day each is due', () => {
    const m = programCardModel()
    expect(m).toMatchObject({ k: K, name: 'Upper / lower', split: 'ul4', own: true, sub: 'Mon, Wed, Fri · 3 sessions in turn' })
    expect(m.sessions.map(c => [c.session, c.title, c.eyebrow, c.when, c.next])).toEqual([
      ['U', 'Upper', 'Next', 'Mon', true], ['L', 'Lower', 'Then', 'Wed', false], ['U2', 'Upper 2', 'Then', 'Fri', false],
    ])
    expect(m.next).toBe(m.sessions[0])
    expect(m.then).toBe(m.sessions[1])
    expect(m.sessions[1].main.map(x => [x.id, x.ex, x.ids, x.txt])).toEqual([
      ['squat', 'Split squat', ['2368'], '3 × 8'], ['hams', 'Lying leg curl', ['0586'], '3 × 8 @ 17.5 kg'],
    ])
    expect(m.sessions[1].acc).toEqual([{ name: 'Plank', sr: '2 × 20–30 s', ids: ['2135'] }])
    expect(m.week).toEqual([
      { k: K, dow: 1, day: 'Mon', session: 'U', title: 'Upper' },
      { k: '2026-12-02', dow: 3, day: 'Wed', session: 'L', title: 'Lower' },
      { k: '2026-12-04', dow: 5, day: 'Fri', session: 'U2', title: 'Upper 2' },
    ])
    // once today is logged the rotation has moved on, and the card looks at tomorrow
    state.lifts[K] = { push: { ex: 'Bench press', kg: 40, reps: 8, sets: 3 } }
    const n = programCardModel()
    expect(n.sessions.map(c => [c.session, c.when])).toEqual([['L', 'Wed'], ['U2', 'Fri'], ['U', 'Mon']])
    expect(sessionWeek('2026-12-01', 5).map(w => w.day + ' ' + w.session)).toEqual(['Wed L', 'Fri U2', 'Mon U', 'Wed L', 'Fri U2'])
    state.char.trainDays = []
    expect(sessionWeek(K)).toEqual([])
    expect(programCardModel().sessions.map(c => c.when)).toEqual(['', '', ''])
  })

  it('keeps the A/B card as it was, with the days added', () => {
    state.gym.program = null
    const m = programCardModel()
    expect(m).toMatchObject({ own: false, name: 'Full body, A and B', sub: 'Mon, Wed, Fri · A and B alternate' })
    expect(m.sessions.map(c => [c.session, c.eyebrow, c.when])).toEqual([['B', 'Next', 'Mon'], ['A', 'Then', 'Wed']])
    expect(m.next.main.map(x => x.ids)).toEqual([['0085'], ['0091'], ['0652']])
  })

  it('names the sessions of the program in force on the Gym page', () => {
    expect(gymTodayModel()).toMatchObject({ session: 'U', title: 'Upper', eyebrow: 'Today’s session' })
    state.lifts[K] = { push: { ex: 'Bench press', kg: 40, reps: 8, sets: 3 } }
    expect(gymTodayModel().doneNote).toBe('Upper is logged. Lower is next, on Wednesday.')
    // a workout filed under a session the program no longer has keeps its own name
    state.gym.workouts = [{ id: 'w1', d: D(3), session: 'A', name: 'Session A', entries: [] }, { id: 'w2', d: D(2), session: 'L', entries: [] }, { id: 'w3', d: D(1), session: 'gone', entries: [] }]
    expect(gymHistoryModel().sessions.map(s => s.name)).toEqual(['Workout', 'Lower', 'Session A'])
  })
})

describe('"Done, as planned" on a program with lifts outside the slots', () => {
  beforeEach(() => {
    state.gym.program = UL()
    state.gym.workouts = [did(D(7), '0861', [[30, 9], [30, 9]])]
  })

  it('logs slot lifts in the lift log and files the session so the others keep their history', () => {
    logPlanned(K)
    expect(state.lifts[K]).toEqual({ push: { ex: 'Bench press', kg: 40, reps: 8, sets: 3, dl: 1 } })
    expect(state.gym.workouts).toHaveLength(2)
    expect(state.gym.workouts[1]).toEqual({
      id: 'auto-' + K, d: K, auto: 1, name: 'Upper', session: 'U',
      entries: [
        { id: '0025', kind: 'main', slot: 'push', ex: 'Bench press', target: { sets: 3, lo: 6, hi: 10, reps: 8, kg: 40, adj: 'Stalled 3 sessions at 45 kg × 8, so 10% lighter.' }, sets: [{ w: 40, r: 8, done: true }, { w: 40, r: 8, done: true }, { w: 40, r: 8, done: true }] },
        { id: '0861', kind: 'main', lift: 'pull2', ex: 'Seated cable row', target: { sets: 3, lo: 8, hi: 12, reps: 10, kg: 30 }, sets: [{ w: 30, r: 10, done: true }, { w: 30, r: 10, done: true }, { w: 30, r: 10, done: true }] },
      ],
    })
    // the row moved on for the next time it comes up
    expect(exTarget(ROW, '2026-12-07', null)).toMatchObject({ kg: 30, reps: 11 })
    expect(gymHistoryModel().sessions[0]).toMatchObject({ name: 'Upper', sub: '6 sets · Done as planned' })
    unlogPlanned(K)
    expect(state.lifts[K]).toBeUndefined()
    expect(state.gym.workouts).toHaveLength(1)
    expect(exTarget(ROW, '2026-12-07', null)).toMatchObject({ kg: 30, reps: 10 })
  })

  it('files nothing extra for a session whose lifts all have a slot', () => {
    state.lifts[K] = { push: { ex: 'Bench press', kg: 40, reps: 8, sets: 3 } }
    state.lifts['2026-12-01'] = { squat: { ex: 'Split squat', kg: 0, reps: 8, sets: 3 } }
    expect(sessionFor('2026-12-02')).toBe('U2')
    logPlanned('2026-12-02')
    expect(state.lifts['2026-12-02']).toEqual({
      press: { ex: 'Overhead press', kg: 20, reps: 6, sets: 3 },
      pull: { ex: 'Inverted row', kg: 0, reps: 8, sets: 3 },
    })
    expect(state.gym.workouts).toHaveLength(1)
    state.gym.program = null
    logPlanned(K)
    expect(Object.keys(state.lifts[K])).toEqual(['hinge', 'press', 'pull'])
    expect(state.gym.workouts).toHaveLength(1)
  })
})

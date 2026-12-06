import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setL, setToast, L, nums } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import {
  DEFAULT_PROGRAM, r25, sessionFor, exTarget, sessionTargets, tgtTxt, tgtListModel, programCardModel, gymTodayModel, gymHistoryModel,
  actLift, actDellift, actGoal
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

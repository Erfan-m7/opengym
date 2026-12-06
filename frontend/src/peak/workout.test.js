import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, setL, setToast, L, exportState } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { DEFAULT_PROGRAM, accTxt, exTarget, sessionFor, sessionTargets, tgtTxt, actLift, actProgram, sessionOf, gymTodayModel } from './gym.js'
import { stepState, doStep } from './run.js'
import { buildProgram } from './mentor/program.js'
import {
  REST_DEFAULT, restSec, setRestSec, isHold, parseRx, liftSpec, lastDone,
  buildSession, rawMinutes, estMinutes, workoutProgress, workoutStartModel, activeWorkout,
  beginWorkout, updateSet, toggleSet, logHold, addSet, removeSet, setCur,
  addExercise, removeEntry, swapOptions, swapExercise, discardWorkout,
  liftRows, workoutToLifts, finishPreview, finishWorkout,
} from './workout.js'

const K = '2026-11-30'   // a Monday; the seeded history makes it a Session B day
// the day n days before today
const D = n => {
  const d = new Date(2026, 10, 30 - n)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
const flush = () => { for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k] }
const START5 = 'Starting estimate. If 3+ reps are left in the tank, add 5 kg next time.'

// one Session A and one Session B behind us, with every A lift one rep short of the top of its range
function nearTop() {
  state.lifts = {
    [D(9)]: {
      squat: { ex: 'Back squat', kg: 60, reps: 7, sets: 3 },
      push: { ex: 'Bench press', kg: 40, reps: 9, sets: 3 },
      pull: { ex: 'Barbell row', kg: 40, reps: 11, sets: 3 },
    },
    [D(7)]: {
      hinge: { ex: 'Romanian deadlift', kg: 60, reps: 7, sets: 3 },
      press: { ex: 'Overhead press', kg: 30, reps: 7, sets: 3 },
      pull: { ex: 'Pull-up', kg: 0, reps: 8, sets: 3 },
    },
  }
  state.log = {}
  state.sleep = {}
  flush()
}
// tick every set of entry ei as it is prefilled
const tickAll = ei => activeWorkout().entries[ei].sets.forEach((_, si) => toggleSet(ei, si))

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

describe('parseRx', () => {
  it('reads the program’s accessory prescriptions', () => {
    expect(parseRx('2 × 12–15')).toEqual({ sets: 2, lo: 12, hi: 15, timed: false, each: '' })
    expect(parseRx('3 × 30–45 s')).toEqual({ sets: 3, lo: 30, hi: 45, timed: true, each: '' })
    expect(parseRx('2 × 8–12 each leg')).toEqual({ sets: 2, lo: 8, hi: 12, timed: false, each: 'each leg' })
    expect(parseRx('3 x 10')).toEqual({ sets: 3, lo: 10, hi: 10, timed: false, each: '' })
    expect(parseRx('to failure')).toBe(null)
  })
  it('covers every accessory in the program', () => {
    for (const S of DEFAULT_PROGRAM.sessions) for (const a of S.acc) expect(parseRx(accTxt(a))).not.toBe(null)
  })
})

describe('buildSession', () => {
  it('turns a Session B day into main lifts with reasons, then accessories', () => {
    const s = buildSession(K)
    expect(s).toMatchObject({ k: K, session: 'B', name: 'Session B', sub: 'Deadlift, press, pull-up', mode: null })
    expect(s.entries.map(e => [e.kind, e.id, e.slot || '', e.ex || e.label || '', e.target.txt])).toEqual([
      ['main', '0085', 'hinge', 'Romanian deadlift', '3 × 6 @ 35 kg'],
      ['main', '0091', 'press', 'Overhead press', '3 × 6 @ 20 kg'],
      ['main', '0652', 'pull', 'Pull-up', '3 × 9'],
      ['acc', '2368', '', 'Split squat', '2 × 8–12 each leg'],
      ['acc', '0294', '', '', '2 × 10–15'],
      ['acc', '0201', '', '', '2 × 10–15'],
    ])
    const [rdl, , pull] = s.entries
    expect(rdl.target).toMatchObject({ sets: 3, reps: 6, kg: 35, lo: 6, hi: 10, start: true, up: false, adj: '', note: START5, range: '6–10 reps', bw: false, last: null })
    expect(rdl.target.why).toEqual({ kind: 'start', text: START5 })
    expect(rdl.sets).toEqual([{ w: 35, r: 6, done: false }, { w: 35, r: 6, done: false }, { w: 35, r: 6, done: false }])
    // pull-ups: 8 last Friday, so 9 today, and no weight
    expect(pull.target).toMatchObject({ kg: 0, reps: 9, bw: true, last: { k: D(3), kg: 0, reps: 8, sets: 3, txt: '8 reps × 3 sets' } })
    expect(pull.target.why).toEqual({ kind: 'rep', text: 'Same weight, one more rep.' })
    expect(pull.sets[0]).toEqual({ w: 0, r: 9, done: false })
    // the accessory "Curl, then triceps pushdown" is two exercises with the same prescription
    expect(s.entries[4].acc).toBe('Curl, then triceps pushdown')
    expect(s.entries[5].sets).toEqual([{ w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }])
  })

  it('turns a Session A day into its lifts, with the plank as a timed entry', () => {
    const s = buildSession(D(3))   // last Friday was a Session A day, and a Push day
    expect(s).toMatchObject({ session: 'A', mode: 'push' })
    expect(s.entries.map(e => [e.id, e.ex || e.label, e.target.txt])).toEqual([
      ['0043', 'Back squat', '3 × 6 @ 70 kg'],
      ['0025', 'Bench press', '3 × 8 @ 40 kg'],
      ['0027', 'Barbell row', '3 × 8 @ 25 kg'],
      ['0334', 'Lateral raise', '2 × 12–15'],
      ['2135', 'Plank', '3 × 30–45 s'],
    ])
    expect(s.entries[0].target.why).toEqual({ kind: 'up', text: 'Every set at the top of the range last time, so 5 kg more and back to 5 reps.' })
    expect(s.entries[0].target.cap).toBe('Push day: one rep higher on this lift.')
    expect(s.entries[1].target.why).toEqual({ kind: 'deload', text: 'Stalled 3 sessions at 45 kg × 8, so 10% lighter.' })
    const plank = s.entries[4]
    expect(plank).toMatchObject({ kind: 'acc', timed: true, label: 'Plank', target: { sets: 3, lo: 30, hi: 45, sec: 30 } })
    expect(plank.note).toMatch(/without it/)
    expect(plank.sets).toEqual([{ sec: 30, done: false }, { sec: 30, done: false }, { sec: 30, done: false }])
  })

  it('drops a set on a Recover day and adds a rep to the first lift on a Push day', () => {
    nearTop()
    state.lifts[D(5)] = { squat: { ex: 'Back squat', kg: 60, reps: 6, sets: 3 } }   // so today is Session B
    expect(sessionFor(K)).toBe('B')
    expect(buildSession(K).entries.slice(0, 3).map(e => e.target.txt)).toEqual(['3 × 8 @ 60 kg', '3 × 8 @ 30 kg', '3 × 9'])

    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    flush()
    let s = buildSession(K)
    expect(s.mode).toBe('push')
    expect(s.entries.slice(0, 3).map(e => [e.target.txt, e.target.cap])).toEqual([
      ['3 × 9 @ 60 kg', 'Push day: one rep higher on this lift.'], ['3 × 8 @ 30 kg', ''], ['3 × 9', ''],
    ])
    // the reason is still about the progression, and the rows carry the extra rep
    expect(s.entries[0].target.why.kind).toBe('rep')
    expect(s.entries[0].sets.map(x => x.r)).toEqual([9, 9, 9])

    state.sleep[K] = { b: '02:00', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    s = buildSession(K)
    expect(s.mode).toBe('recover')
    expect(s.entries.slice(0, 3).map(e => [e.target.txt, e.sets.length, e.target.cap])).toEqual([
      ['2 × 8 @ 60 kg', 2, 'Recover day: one set fewer.'], ['2 × 8 @ 30 kg', 2, 'Recover day: one set fewer.'], ['2 × 9', 2, 'Recover day: one set fewer.'],
    ])
    // accessories are left as prescribed
    expect(s.entries[3].sets).toHaveLength(2)
  })

  it('says to get back into the range when the last session fell short of it', () => {
    nearTop()
    state.lifts[D(9)].squat.reps = 3
    const squat = buildSession(K).entries[0]
    expect(squat.target).toMatchObject({ kg: 60, reps: 5, txt: '3 × 5 @ 60 kg', last: { kg: 60, reps: 3, txt: '60 kg × 3 × 3 sets' } })
    expect(squat.target.why).toEqual({ kind: 'same', text: 'Same weight. First get to 5 reps on every set.' })
  })

  it('appends the picks for that session, once each', () => {
    state.gym = { picks: {
      A: [{ id: '0032', sets: 2, reps: '5–8' }],
      // the shapes gymrec.js pickOf() stores: a rep range, a hold, a stretch, steady cardio; and a bare number
      B: [
        { id: '0334', sets: 3, reps: 12 }, { id: '2135', sets: 2, reps: '30–45 s', sec: 30, rx: '2 × 30–45 s' },
        { id: '0294', sets: 4, reps: '8–12' }, { id: '0032', sets: 2, reps: '5–8', rx: '2 × 5–8' }, null,
        { id: '1512', sets: 2, reps: '30 s each side', sec: 30 }, { id: '3666', sets: 1, reps: '1200 s', sec: 1200 },
      ],
    } }
    const b = buildSession(K).entries.slice(6)
    // the curl is already an accessory of Session B, so its pick is not added twice
    expect(b.map(e => [e.kind, e.id, e.target.txt, e.sets.length])).toEqual([
      ['pick', '0334', '3 × 12', 3], ['pick', '2135', '2 × 30–45 s', 2], ['pick', '0032', '2 × 5–8', 2],
      ['pick', '1512', '2 × 30 s each side', 2], ['pick', '3666', '1 × 20 min', 1],
    ])
    expect(b[4]).toMatchObject({ timed: true, sets: [{ sec: 1200, done: false }] })
    expect(b[1]).toMatchObject({ timed: true, sets: [{ sec: 30, done: false }, { sec: 30, done: false }] })
    // Session B already has a hinge lift, so the picked deadlift is not a second hinge row
    expect(b[2].slot).toBeUndefined()
    // in Session A the hinge slot is free: the deadlift feeds the lift log
    const a = buildSession(D(3)).entries
    expect(a[a.length - 1]).toMatchObject({ kind: 'pick', id: '0032', slot: 'hinge', ex: 'Deadlift' })
  })
})

describe('estimates and the start model', () => {
  it('estimates about 50 minutes for a standard session', () => {
    state.lifts = {}
    expect(estMinutes(buildSession(K).entries)).toBe(50)
    expect(estMinutes([])).toBe(10)
    seed(threeWeeks())
    expect(estMinutes(buildSession(K).entries)).toBe(55)
    expect(estMinutes(buildSession(K).entries, 180)).toBe(75)
  })

  it('shows today’s session on a training day', () => {
    const m = workoutStartModel()
    expect(m).toMatchObject({ k: K, logged: false, rest: false, session: 'B', name: 'Session B', minutes: 55, about: 'about 55 minutes', sets: 15, cap: null, restSec: 90 })
    expect(m.entries).toHaveLength(6)
    expect(m.warm).toMatch(/^Warm up: 5 minutes easy/)
  })

  it('says so on a rest day, and names the next training day', () => {
    vi.setSystemTime(new Date(2026, 11, 1, 12))   // Tuesday
    const m = workoutStartModel()
    expect(m).toMatchObject({ k: '2026-12-01', rest: true, restLine: 'Rest day. Next: Wed', session: 'B' })
    state.char.trainDays = []
    expect(workoutStartModel().restLine).toBe('Pick your training days')
  })

  it('looks at the next session once today is logged', () => {
    state.lifts[K] = { hinge: { ex: 'Romanian deadlift', kg: 35, reps: 6, sets: 3 } }
    const m = workoutStartModel()
    expect(m).toMatchObject({ logged: true, rest: false, session: 'A', todaySession: 'B', todayName: 'Session B' })
    expect(m.today).toEqual([{ slot: 'hinge', ex: 'Romanian deadlift', txt: '35 kg × 6 × 3 sets' }])
  })

  it('carries the capacity note on Recover and Push days', () => {
    state.sleep[K] = { b: '02:00', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    expect(workoutStartModel().cap).toMatchObject({ mode: 'recover', title: 'Recover day', c: 'l', text: 'Easy session: same weights, one set fewer on each lift, nothing to failure.' })
    expect(workoutStartModel().cap.why).toBe('Because of 5 h 00 of sleep, energy drained. Training still helps; grinding does not.')
    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    flush()
    expect(workoutStartModel().cap).toMatchObject({ mode: 'push', title: 'Push day', text: 'The first lift aims one rep higher today.', why: 'Because of 8 h 00 of sleep, energy sharp. Use it on the lift that matters most.' })
  })
})

describe('the workout in progress', () => {
  it('begins once, keeps the session and saves it', () => {
    expect(activeWorkout()).toBe(null)
    const A = beginWorkout()
    expect(A).toMatchObject({ d: K, k: K, name: 'Session B', session: 'B', mode: null, cur: 0, start: Date.now() })
    expect(A.id).toBeTruthy()
    expect(state.gym.active).toBe(A)
    expect(state.gym.workouts).toEqual([])
    expect(state.updated).toBe(Date.now())
    // a second begin does not throw the first away
    toggleSet(0, 0)
    expect(beginWorkout()).toBe(A)
    expect(A.entries[0].sets[0].done).toBe(true)
    expect(toasts).toEqual([])
  })

  it('edits and ticks sets', () => {
    beginWorkout()
    expect(updateSet(0, 1, { w: 37.5, r: 7 })).toEqual({ w: 37.5, r: 7, done: false })
    expect(updateSet(0, 1, { w: -4, r: 6.6 })).toEqual({ w: 0, r: 7, done: false })
    expect(updateSet(9, 0, { w: 1 })).toBe(null)
    expect(toggleSet(0, 0)).toEqual({ done: true, entryDone: false, allDone: false })
    expect(toggleSet(0, 1)).toEqual({ done: true, entryDone: false, allDone: false })
    expect(toggleSet(0, 2)).toEqual({ done: true, entryDone: true, allDone: false })
    expect(toggleSet(0, 2)).toEqual({ done: false, entryDone: false, allDone: false })
    expect(toggleSet(0, 2, true).done).toBe(true)
    expect(toggleSet(0, 7)).toBe(null)
    expect(workoutProgress()).toEqual({ sets: 15, done: 3, left: 12, entries: 6, entriesDone: 1, all: false })
    for (let ei = 1; ei < 6; ei++) tickAll(ei)
    expect(workoutProgress()).toMatchObject({ done: 15, left: 0, entriesDone: 6, all: true })
  })

  it('adds and removes sets and exercises, and moves between them', () => {
    const A = beginWorkout()
    updateSet(0, 2, { w: 40, r: 5 })
    addSet(0)
    expect(A.entries[0].sets).toHaveLength(4)
    expect(A.entries[0].sets[3]).toEqual({ w: 40, r: 5, done: false })
    removeSet(0, 0)
    expect(A.entries[0].sets.map(s => s.w)).toEqual([35, 40, 40])
    removeSet(0)
    removeSet(0)
    expect(removeSet(0)).toBe(null)   // an entry keeps one set
    expect(A.entries[0].sets).toEqual([{ w: 35, r: 6, done: false }])

    expect(setCur(4)).toBe(4)
    expect(setCur(99)).toBe(5)
    expect(setCur(-3)).toBe(0)

    const e = addExercise('0334')
    expect(e).toMatchObject({ id: '0334', kind: 'extra', target: { sets: 3, lo: 10, hi: 10, txt: '3 × 10' } })
    expect(e.sets).toEqual([{ w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }])
    expect(A.cur).toBe(6)
    // adding one that is already there only jumps to it
    expect(addExercise('0091')).toBe(A.entries[1])
    expect(A.entries).toHaveLength(7)
    expect(A.cur).toBe(1)
    // a hold from the library is a timed entry
    expect(isHold('weighted front plank')).toBe(true)
    expect(isHold('barbell bench press')).toBe(false)
    expect(addExercise('2135', { timed: true, sec: 40, sets: 2 })).toMatchObject({ timed: true, sets: [{ sec: 40, done: false }, { sec: 40, done: false }] })
    addSet(7)
    expect(A.entries[7].sets[2]).toEqual({ sec: 40, done: false })

    A.cur = 7
    removeEntry(2)
    expect(A.entries.map(x => x.id)).toEqual(['0085', '0091', '2368', '0294', '0201', '0334', '2135'])
    expect(A.cur).toBe(6)
    removeEntry(6)
    expect(A.cur).toBe(5)
    expect(removeEntry(40)).toBe(null)
  })

  it('swaps a main lift for another option of its slot', () => {
    const A = beginWorkout()
    expect(swapOptions(2)).toEqual([
      { name: 'Barbell row', id: '0027', on: false, txt: '3 × 8 @ 25 kg', start: true },
      { name: 'Pull-up', id: '0652', on: true, txt: '3 × 9', start: false },
      { name: 'Lat pulldown', id: '0150', on: false, txt: '3 × 5 @ 27.5 kg', start: true },
    ])
    expect(swapOptions(3)).toEqual([])
    toggleSet(2, 0)
    const e = swapExercise(2, 'Lat pulldown')
    expect(A.entries[2]).toBe(e)
    expect(e).toMatchObject({ id: '0150', kind: 'main', slot: 'pull', ex: 'Lat pulldown', target: { kg: 27.5, reps: 5, start: true, bw: false } })
    expect(e.sets).toEqual([{ w: 27.5, r: 5, done: false }, { w: 27.5, r: 5, done: false }, { w: 27.5, r: 5, done: false }])
    // not an option of that slot, or not a slot lift at all
    expect(swapExercise(2, 'Bench press')).toBe(null)
    expect(swapExercise(3, 'Back squat')).toBe(null)
    // a dumbbell option starts at half the barbell estimate, a bodyweight one at no weight
    expect(liftSpec('push', 'Dumbbell press', 'A')).toMatchObject({ id: 'push', ex: 'Dumbbell press', lo: 6, hi: 10, inc: 2.5, bw: .2 })
    expect(liftSpec('push', 'Push-up', 'A').bw).toBe(0)
    expect(liftSpec('pull', 'Barbell row', 'B')).toBe(DEFAULT_PROGRAM.sessions[0].main[2])
    expect(liftSpec('hinge', 'Deadlift', null)).toMatchObject({ lo: 6, hi: 10, inc: 5, bw: .5 })
  })

  it('logs the seconds held on a timed set', () => {
    seed(Object.assign(threeWeeks(), { lifts: {} }))
    const A = beginWorkout()
    expect(A.session).toBe('A')
    expect(A.entries[4].timed).toBe(true)
    expect(logHold(4, 0, 38)).toEqual({ done: true, entryDone: false, allDone: false })
    expect(A.entries[4].sets[0]).toEqual({ sec: 38, done: true })
    updateSet(4, 1, { sec: 45 })
    toggleSet(4, 1)
    expect(logHold(4, 2, 0).entryDone).toBe(true)
    expect(A.entries[4].sets[2]).toEqual({ sec: 1, done: true })
    const r = finishWorkout()
    // a hold never becomes a lift row; the day still counts as trained
    expect(r.lifts).toEqual([])
    expect(r.workout.entries).toEqual([{ id: '2135', kind: 'acc', label: 'Plank', timed: true, target: { sets: 3, lo: 30, hi: 45, sec: 30 }, sets: [{ sec: 38, done: true }, { sec: 45, done: true }, { sec: 1, done: true }] }])
    expect(state.lifts[K]).toBeUndefined()
    expect(L(K).train).toBe('lift')
    // next time the hold starts from the longest one, inside the range
    expect(lastDone('2135')).toEqual({ d: K, w: 0, r: 0, sec: 45 })
    expect(buildSession(K).entries[4].sets[0]).toEqual({ sec: 45, done: false })
  })

  it('discards without leaving a trace', () => {
    const before = exportState()
    beginWorkout()
    tickAll(0)
    expect(discardWorkout()).toBe(true)
    expect(state.gym.active).toBe(null)
    expect(state.gym.workouts).toEqual([])
    expect(state.lifts).toEqual(before.lifts)
    expect(state.log).toEqual(before.log)
    expect(discardWorkout()).toBe(false)
    expect(finishWorkout()).toBe(null)
    expect(finishPreview()).toBe(null)
  })

  it('keeps the rest setting within reason', () => {
    expect(REST_DEFAULT).toBe(90)
    expect(restSec()).toBe(90)
    expect(setRestSec(120)).toBe(120)
    expect(restSec()).toBe(120)
    expect(setRestSec(2)).toBe(15)
    expect(setRestSec(5000)).toBe(600)
    state.gym.restSec = 'x'
    expect(restSec()).toBe(90)
  })
})

describe('finishing', () => {
  it('files the workout, writes the lift log and marks the day trained', () => {
    beginWorkout()
    delete state.log[K]
    expect(stepState(K, 'train')).toBe('')
    for (let ei = 0; ei < 4; ei++) tickAll(ei)
    vi.setSystemTime(new Date(2026, 10, 30, 12, 48))
    const pre = finishPreview()
    const snap = JSON.stringify(state.lifts)
    expect(pre).toMatchObject({ left: 4, empty: false, all: false, stats: { sets: 11, exercises: 4, ms: 48 * 60000 } })
    expect(pre.nextTitle).toBe('Goes into your lift log, and what comes next')
    expect(JSON.stringify(state.lifts)).toBe(snap)   // the preview leaves the lift log alone
    expect(state.gym.active).not.toBe(null)

    const r = finishWorkout()
    expect(state.gym.active).toBe(null)
    expect(state.gym.workouts).toEqual([r.workout])
    expect(r.workout).toMatchObject({ d: K, name: 'Session B', session: 'B', start: new Date(2026, 10, 30, 12).getTime(), end: Date.now() })
    expect(r.workout.cur).toBeUndefined()
    // the two accessories nobody touched are not kept
    expect(r.workout.entries.map(e => e.id)).toEqual(['0085', '0091', '0652', '2368'])
    expect(r.workout.entries[0]).toEqual({
      id: '0085', kind: 'main', slot: 'hinge', ex: 'Romanian deadlift',
      target: { sets: 3, lo: 6, hi: 10, reps: 6, kg: 35 },
      sets: [{ w: 35, r: 6, done: true }, { w: 35, r: 6, done: true }, { w: 35, r: 6, done: true }],
    })
    expect(state.lifts[K]).toEqual({
      hinge: { ex: 'Romanian deadlift', kg: 35, reps: 6, sets: 3 },
      press: { ex: 'Overhead press', kg: 20, reps: 6, sets: 3 },
      pull: { ex: 'Pull-up', kg: 0, reps: 9, sets: 3 },
    })
    expect(r.lifts).toEqual([
      { d: K, slot: 'hinge', ex: 'Romanian deadlift', kg: 35, reps: 6, sets: 3 },
      { d: K, slot: 'press', ex: 'Overhead press', kg: 20, reps: 6, sets: 3 },
      { d: K, slot: 'pull', ex: 'Pull-up', kg: 0, reps: 9, sets: 3 },
    ])
    expect(r.lifts).toEqual(pre.lifts)
    expect(r.next.map(n => [n.slot, n.ex, n.id, n.logged, n.txt, n.why.kind])).toEqual([
      ['hinge', 'Romanian deadlift', '0085', '35 kg × 6 × 3 sets', '3 × 7 @ 35 kg', 'rep'],
      ['press', 'Overhead press', '0091', '20 kg × 6 × 3 sets', '3 × 7 @ 20 kg', 'rep'],
      ['pull', 'Pull-up', '0652', '9 reps × 3 sets', '3 × 10', 'rep'],
    ])
    expect(r.next).toEqual(pre.next)
    expect(r.stats).toEqual({ sets: 11, exercises: 4, ms: 48 * 60000 })
    // what the lift form does besides the rows
    expect(L(K).train).toBe('lift')
    expect(stepState(K, 'train')).toBe('d')
    expect(state.ex).toMatchObject({ hinge: 'Romanian deadlift', press: 'Overhead press', pull: 'Pull-up' })
    expect(sessionFor('2026-12-01')).toBe('A')
    expect(toasts).toEqual([])
  })

  it('moves the next target exactly as the same session saved with the lift form', () => {
    const next = () => {
      // a Session B day in between, then the next Session A
      state.lifts['2026-12-01'] = { hinge: { ex: 'Romanian deadlift', kg: 60, reps: 8, sets: 3 } }
      flush()
      return { rows: JSON.parse(JSON.stringify(state.lifts[K])), targets: sessionTargets('2026-12-02'), ex: Object.assign({}, state.ex), train: L(K).train }
    }
    nearTop()
    beginWorkout()
    expect(activeWorkout().entries.slice(0, 3).map(e => e.target.txt)).toEqual(['3 × 8 @ 60 kg', '3 × 10 @ 40 kg', '3 × 12 @ 40 kg'])
    for (let ei = 0; ei < 3; ei++) tickAll(ei)   // every set at the top of the range
    const r = finishWorkout()
    expect(r.next.map(n => [n.txt, n.why.kind])).toEqual([['3 × 5 @ 65 kg', 'up'], ['3 × 6 @ 42.5 kg', 'up'], ['3 × 8 @ 42.5 kg', 'up']])
    expect(r.next[0].why.text).toBe('Every set at the top of the range last time, so 5 kg more and back to 5 reps.')
    const guided = next()

    nearTop()
    state.gym = {}
    actLift(K, {
      squat: { ex: 'Back squat', kg: 60, reps: 8, sets: 3 },
      push: { ex: 'Bench press', kg: 40, reps: 10, sets: 3 },
      pull: { ex: 'Barbell row', kg: 40, reps: 12, sets: 3 },
    })
    const form = next()
    expect(guided).toEqual(form)
    expect(guided.targets.map(tgtTxt)).toEqual(['3 × 5 @ 65 kg', '3 × 6 @ 42.5 kg', '3 × 8 @ 42.5 kg'])
    expect(guided.targets.every(t => t.up)).toBe(true)
  })

  it('logs the lowest reps reached at the working weight', () => {
    nearTop()
    beginWorkout()
    // squat: one set a rep short. bench: a heavier middle set. row: the last set left undone.
    updateSet(0, 1, { r: 7 })
    updateSet(1, 1, { w: 42.5, r: 6 })
    tickAll(0)
    tickAll(1)
    toggleSet(2, 0)
    toggleSet(2, 1)
    // a ticked set with no reps is not a set
    addSet(2)
    updateSet(2, 3, { r: 0 })
    toggleSet(2, 3)
    expect(liftRows(activeWorkout())).toEqual([
      { slot: 'squat', ex: 'Back squat', kg: 60, reps: 7, sets: 3 },
      { slot: 'push', ex: 'Bench press', kg: 42.5, reps: 6, sets: 3 },
      { slot: 'pull', ex: 'Barbell row', kg: 40, reps: 12, sets: 2 },
    ])
    const r = finishWorkout()
    // 7 on one set: not the top of the range yet, so the weight stays and the target is 8 again
    expect(r.next.map(n => [n.txt, n.why.kind])).toEqual([['3 × 8 @ 60 kg', 'rep'], ['3 × 7 @ 42.5 kg', 'rep'], ['3 × 8 @ 42.5 kg', 'up']])
    expect(exTarget(DEFAULT_PROGRAM.sessions[0].main[0], '2026-12-02', null)).toMatchObject({ kg: 60, reps: 8 })
  })

  it('marks a session done at a 10%-lighter target as a deload', () => {
    beginWorkout(D(3))   // last Friday: bench was stalled, so its target is 10% lighter
    const A = activeWorkout()
    expect(A.entries[1].target.adj).toBe('Stalled 3 sessions at 45 kg × 8, so 10% lighter.')
    tickAll(1)
    const r = finishWorkout()
    expect(r.lifts).toEqual([{ d: D(3), slot: 'push', ex: 'Bench press', kg: 40, reps: 8, sets: 3, dl: 1 }])
    expect(state.lifts[D(3)].push).toEqual({ ex: 'Bench press', kg: 40, reps: 8, sets: 3, dl: 1 })
    // only the bench was done: the squat and pull-up rows of that day are still there
    expect(Object.keys(state.lifts[D(3)]).sort()).toEqual(['pull', 'push', 'squat'])
  })

  it('drops a workout with nothing ticked', () => {
    const lifts = JSON.stringify(state.lifts), log = JSON.stringify(state.log)
    beginWorkout()
    expect(finishPreview()).toMatchObject({ empty: true, left: 15, lifts: [], next: [] })
    expect(finishWorkout()).toEqual({ workout: null, lifts: [], next: [], stats: { sets: 0, exercises: 0, ms: 0 } })
    expect(state.gym.active).toBe(null)
    expect(state.gym.workouts).toEqual([])
    expect(JSON.stringify(state.lifts)).toBe(lifts)
    expect(JSON.stringify(state.log)).toBe(log)
  })

  it('prefills an accessory from the last time it was done', () => {
    beginWorkout()
    updateSet(3, 0, { w: 12.5, r: 11 })
    updateSet(3, 1, { w: 12.5, r: 9 })
    tickAll(3)
    finishWorkout()
    expect(lastDone('2368')).toEqual({ d: K, w: 12.5, r: 9, sec: 0 })
    expect(lastDone('0294')).toBe(null)
    expect(buildSession(K).entries[3].sets).toEqual([{ w: 12.5, r: 9, done: false }, { w: 12.5, r: 9, done: false }])
    // an exercise added from the library starts from it too
    state.gym.workouts[0].entries.push({ id: '0334', sets: [{ w: 8, r: 15, done: true }] })
    beginWorkout()
    expect(addExercise('0334').sets[0]).toEqual({ w: 8, r: 10, done: false })
  })
})

describe('workoutToLifts', () => {
  const W = () => ({
    id: 'w1', d: D(2), start: 0, end: 0, name: 'Imported', session: null, imported: 'strong',
    entries: [
      { id: '0025', sets: [{ w: 50, r: 8, done: true }, { w: 50, r: 6, done: true }, { w: 50, r: 9, done: false }] },
      { id: '0289', sets: [{ w: 20, r: 10, done: true }] },                // dumbbell press: the push slot is taken
      { id: '0032', sets: [{ w: 100, r: 5 }, { w: 90, r: 8 }] },            // deadlift, sets without a done flag
      { id: null, name: 'Pull-up', sets: [{ w: 0, r: 7, done: true }, { w: 0, r: 6, done: true }] },
      { id: '0334', sets: [{ w: 8, r: 12, done: true }] },                 // not a Peak lift
      { id: '2135', timed: true, sets: [{ sec: 60, done: true }] },
    ],
  })

  it('writes one row per slot in the double-progression convention', () => {
    expect(state.lifts[D(2)]).toBeUndefined()   // a Saturday: nothing logged
    expect(L(D(2)).train).toBe('sport')
    const rows = workoutToLifts(W())
    expect(rows).toEqual([
      { d: D(2), slot: 'push', ex: 'Bench press', kg: 50, reps: 6, sets: 2 },
      { d: D(2), slot: 'hinge', ex: 'Deadlift', kg: 100, reps: 5, sets: 2 },
      { d: D(2), slot: 'pull', ex: 'Pull-up', kg: 0, reps: 6, sets: 2 },
    ])
    expect(state.lifts[D(2)]).toEqual({
      push: { ex: 'Bench press', kg: 50, reps: 6, sets: 2 },
      hinge: { ex: 'Deadlift', kg: 100, reps: 5, sets: 2 },
      pull: { ex: 'Pull-up', kg: 0, reps: 6, sets: 2 },
    })
    // without overwrite the day's own training answer is kept, and nothing is saved or announced
    expect(L(D(2)).train).toBe('sport')
    expect(state.ex.hinge).toBe('Deadlift')
    expect(toasts).toEqual([])
  })

  it('leaves rows that are already there unless told to overwrite', () => {
    const d = D(3)   // Friday: squat, bench and pull-ups are logged
    const before = JSON.parse(JSON.stringify(state.lifts[d]))
    const w = Object.assign(W(), { d })
    expect(workoutToLifts(w)).toEqual([{ d, slot: 'hinge', ex: 'Deadlift', kg: 100, reps: 5, sets: 2 }])
    expect(state.lifts[d]).toEqual(Object.assign({}, before, { hinge: { ex: 'Deadlift', kg: 100, reps: 5, sets: 2 } }))
    expect(workoutToLifts(w)).toEqual([])

    expect(workoutToLifts(w, { overwrite: true }).map(r => r.slot)).toEqual(['push', 'hinge', 'pull'])
    expect(state.lifts[d]).toEqual({
      squat: before.squat,
      push: { ex: 'Bench press', kg: 50, reps: 6, sets: 2 },
      hinge: { ex: 'Deadlift', kg: 100, reps: 5, sets: 2 },
      pull: { ex: 'Pull-up', kg: 0, reps: 6, sets: 2 },
    })
  })

  it('sets the training answer when it is missing, or always with overwrite', () => {
    const w = W()
    delete state.log[D(2)]
    workoutToLifts(w)
    expect(L(D(2)).train).toBe('lift')
    setL(D(2), 'train', 'cardio')
    workoutToLifts(w)
    expect(L(D(2)).train).toBe('cardio')
    workoutToLifts(w, { overwrite: true })
    expect(L(D(2)).train).toBe('lift')
    // nothing done: nothing to mark
    delete state.log[D(1)]
    expect(workoutToLifts({ d: D(1), entries: [{ id: '0025', sets: [{ w: 50, r: 8, done: false }] }] })).toEqual([])
    expect(L(D(1)).train).toBeUndefined()
    expect(workoutToLifts({ entries: [] })).toEqual([])
    expect(workoutToLifts(null)).toEqual([])
  })

  it('does not let an old import change the slot’s remembered exercise', () => {
    state.ex.pull = 'Pull-up'
    workoutToLifts({ d: D(20), entries: [{ id: '0150', sets: [{ w: 40, r: 10, done: true }] }] }, { overwrite: true })
    expect(state.lifts[D(20)].pull).toEqual({ ex: 'Lat pulldown', kg: 40, reps: 10, sets: 1 })
    expect(state.ex.pull).toBe('Pull-up')
  })

  it('replaces a day that "Done, as planned" filled in with its targets', () => {
    state.lifts[K] = {
      hinge: { ex: 'Romanian deadlift', kg: 35, reps: 6, sets: 3 },
      press: { ex: 'Overhead press', kg: 20, reps: 6, sets: 3 },
      pull: { ex: 'Pull-up', kg: 0, reps: 9, sets: 3 },
    }
    state.done[K] = { train: 'd', trainAuto: 1 }
    const w = { d: K, entries: [{ id: '0085', sets: [{ w: 40, r: 6, done: true }] }] }
    // an import never touches it
    expect(workoutToLifts(w)).toEqual([])
    expect(state.done[K].trainAuto).toBe(1)
    // a finished guided workout is what really happened
    workoutToLifts(w, { overwrite: true })
    expect(state.lifts[K]).toEqual({ hinge: { ex: 'Romanian deadlift', kg: 40, reps: 6, sets: 1 } })
    expect(state.done[K]).toEqual({ train: 'd' })
  })
})

/* ---------- a generated program ---------- */

describe('the guided workout on a generated program', () => {
  const UL4 = () => buildProgram({ days: [1, 2, 4, 5], split: 'ul4', goal: 'muscle', equip: 'gym', level: 'regular', minutes: 60, avoid: [], cardio: null })
  beforeEach(() => {
    state.log = {}
    state.sleep = {}
    state.char.trainDays = [1, 2, 4, 5]
    flush()
    actProgram(UL4())
  })

  it('builds the session of the day: slot lifts, a lift without a slot, accessories by id', () => {
    // nine lifting days behind us: the rotation of four is on its second session
    expect(sessionFor(K)).toBe('lowerA')
    state.lifts = {}
    const s = buildSession(K)
    expect(s).toMatchObject({ session: 'upperA', name: 'Upper A', sub: 'Bench press, barbell row, overhead press' })
    expect(s.entries.map(e => [e.kind, e.id, e.slot || '', e.lift || '', e.ex || e.label || '', e.target.txt])).toEqual([
      ['main', '0025', 'push', '', 'Bench press', '3 × 8 @ 27.5 kg'],
      ['main', '0027', 'pull', '', 'Barbell row', '3 × 8 @ 25 kg'],
      ['main', '0091', 'press', '', 'Overhead press', '3 × 8 @ 20 kg'],
      ['main', '0150', '', 'pull2', 'Lat pulldown', '3 × 8 @ 27.5 kg'],
      ['acc', '0868', '', '', 'Cable curl', '3 × 8–12'],
      ['acc', '0201', '', '', 'Triceps pushdown', '3 × 8–12'],
    ])
    expect(s.entries[3].target).toMatchObject({ start: true, bw: false, last: null, why: { kind: 'start' } })
    expect(estMinutes(s.entries, 90)).toBe(sessionOf('upperA').min)
    expect(workoutStartModel()).toMatchObject({ session: 'upperA', name: 'Upper A', todayName: 'Upper A', sets: 18 })
  })

  it('logs slot lifts in the lift log and moves the lift without a slot on from the workout', () => {
    state.lifts = {}
    const A = beginWorkout()
    expect(A).toMatchObject({ name: 'Upper A', session: 'upperA' })
    // the pulldown: every set at the top of the range. The bench: as prefilled.
    A.entries[3].sets.forEach((_, si) => updateSet(3, si, { r: 12 }))
    tickAll(0)
    tickAll(3)
    const pre = finishPreview()
    const r = finishWorkout()
    expect(state.lifts[K]).toEqual({ push: { ex: 'Bench press', kg: 27.5, reps: 8, sets: 3 } })
    expect(r.lifts).toEqual([{ d: K, slot: 'push', ex: 'Bench press', kg: 27.5, reps: 8, sets: 3 }])
    expect(r.workout.entries[1]).toEqual({
      id: '0150', kind: 'main', lift: 'pull2', ex: 'Lat pulldown',
      target: { sets: 3, lo: 8, hi: 12, reps: 8, kg: 27.5 },
      sets: [{ w: 27.5, r: 12, done: true }, { w: 27.5, r: 12, done: true }, { w: 27.5, r: 12, done: true }],
    })
    expect(r.next.map(n => [n.key, n.slot, n.lift, n.ex, n.id, n.logged, n.txt, n.why.kind])).toEqual([
      ['push', 'push', undefined, 'Bench press', '0025', '27.5 kg × 8 × 3 sets', '3 × 9 @ 27.5 kg', 'rep'],
      ['x-pull2', undefined, 'pull2', 'Lat pulldown', '0150', '27.5 kg × 12 × 3 sets', '3 × 8 @ 30 kg', 'up'],
    ])
    expect(r.next[1].why.text).toBe('Every set at the top of the range last time, so 2.5 kg more and back to 8 reps.')
    expect(r.next).toEqual(pre.next)
    expect(pre.workout.entries).toEqual(r.workout.entries)
    // the rotation moved on, and the next Upper A asks for the new numbers
    expect(sessionFor('2026-12-01')).toBe('lowerA')
    state.lifts['2026-12-01'] = { squat: { ex: 'Back squat', kg: 35, reps: 8, sets: 3 } }
    state.lifts['2026-12-03'] = { press: { ex: 'Dumbbell shoulder press', kg: 10, reps: 8, sets: 3 } }
    state.lifts['2026-12-04'] = { hinge: { ex: 'Deadlift', kg: 35, reps: 8, sets: 3 } }
    flush()
    const next = buildSession('2026-12-07')
    expect(next.session).toBe('upperA')
    expect(next.entries[0].target).toMatchObject({ kg: 27.5, reps: 9, why: { kind: 'rep' } })
    expect(next.entries[3].target).toMatchObject({ kg: 30, reps: 8, up: true, last: { k: K, kg: 27.5, reps: 12, sets: 3, txt: '27.5 kg × 12 × 3 sets' } })
    expect(next.entries[3].sets[0]).toEqual({ w: 30, r: 8, done: false })
    // a lift never done stays on its estimate
    expect(next.entries[1].target).toMatchObject({ kg: 25, reps: 8, start: true })
  })

  it('leaves the preview without a trace in the history', () => {
    state.lifts = {}
    beginWorkout()
    tickAll(3)
    const lifts = JSON.stringify(state.lifts)
    expect(finishPreview().next.map(n => n.key)).toEqual(['x-pull2'])
    expect(finishPreview().nextTitle).toBe('What you logged, and what comes next')
    expect(state.gym.workouts).toEqual([])
    expect(JSON.stringify(state.lifts)).toBe(lifts)
    // only a lift without a slot was done: the day is still a lifting day, so the rotation moves
    finishWorkout()
    expect(state.lifts[K]).toEqual({})
    expect(L(K).train).toBe('lift')
    expect(sessionFor('2026-12-01')).toBe('lowerA')
    expect(gymTodayModel()).toMatchObject({ logged: true, doneNote: 'Upper A is logged. Lower A is next, on Tuesday.' })
  })

  it('lets a real session replace one that was filed as "Done, as planned"', () => {
    state.lifts = {}
    doStep(K, 'train', 'd')
    expect(state.done[K]).toMatchObject({ train: 'd', trainAuto: 1 })
    expect(Object.keys(state.lifts[K])).toEqual(['push', 'pull', 'press'])
    expect(state.gym.workouts.map(w => [w.id, w.auto, w.entries.length])).toEqual([['auto-' + K, 1, 4]])
    expect(exTarget(sessionOf('upperA').main[3], '2026-12-07', null)).toMatchObject({ kg: 27.5, reps: 9 })
    // undoing the step takes both away
    doStep(K, 'train', '')
    expect(state.lifts[K]).toBeUndefined()
    expect(state.gym.workouts).toEqual([])
    // and a guided workout the same day replaces the planned one
    doStep(K, 'train', 'd')
    beginWorkout()
    tickAll(0)
    const r = finishWorkout()
    expect(state.gym.workouts).toEqual([r.workout])
    expect(state.lifts[K]).toEqual({ push: { ex: 'Bench press', kg: 27.5, reps: 8, sets: 3 } })
    expect(state.done[K].trainAuto).toBeUndefined()
  })

  it('swaps within a slot, offering the program’s own lifts first', () => {
    actProgram(buildProgram({ split: 'full3', goal: 'muscle', equip: 'home', level: 'regular', minutes: 60 }))
    state.lifts = {}
    const A = beginWorkout()
    expect(A.entries.slice(0, 3).map(e => [e.slot, e.ex, e.target.txt, e.target.bw])).toEqual([
      ['squat', 'Split squat', '3 × 8', true], ['push', 'Push-up', '3 × 8', true], ['pull', 'Inverted row', '3 × 8', true],
    ])
    expect(swapOptions(0).map(o => [o.name, o.id, o.on])).toEqual([
      ['Split squat', '2368', true], ['Walking lunge', '1460', false],
      ['Back squat', '0043', false], ['Leg press', '0739', false], ['Goblet squat', '1760', false],
    ])
    // a lift Peak has no name for is still logged under its slot, by the name the program gives it
    tickAll(0)
    expect(liftRows(activeWorkout())).toEqual([{ slot: 'squat', ex: 'Split squat', kg: 0, reps: 8, sets: 3 }])
    const e = swapExercise(0, 'Walking lunge')
    expect(e).toMatchObject({ id: '1460', slot: 'squat', ex: 'Walking lunge' })
    expect(swapExercise(0, 'Bench press')).toBe(null)
    expect(swapExercise(0, 'Goblet squat')).toMatchObject({ id: '1760', ex: 'Goblet squat', target: { kg: 20, start: true } })
    tickAll(1)
    const r = finishWorkout()
    expect(state.lifts[K]).toEqual({ push: { ex: 'Push-up', kg: 0, reps: 8, sets: 3 } })
    expect(r.next.map(n => [n.ex, n.id, n.txt])).toEqual([['Push-up', '0662', '3 × 9']])
    // the slot remembers a name outside Peak's own options
    beginWorkout('2026-12-07')
  })

  it('finds a lift’s parameters whatever the program', () => {
    // the program's own row for a lift it prescribes, from any session
    expect(liftSpec('pull', 'Pull-up', 'upperA')).toBe(sessionOf('upperB').main[1])
    // a swap takes the session's lift for the slot, and never the base lift's lightest start
    expect(liftSpec('squat', 'Goblet squat', 'lowerB')).toMatchObject({ slot: 'squat', ex: 'Goblet squat', exId: '1760', inc: 5, bw: .25 })
    expect(liftSpec('squat', 'Goblet squat', 'lowerB').min).toBeUndefined()
    // a slot the program does not use falls back to the default program's lift
    actProgram(buildProgram({ split: 'full2', avoid: ['hinge'] }))
    expect(liftSpec('hinge', 'Deadlift', 'A')).toMatchObject({ ex: 'Deadlift', exId: '0032', lo: 6, hi: 10, inc: 5, bw: .5 })
    expect(liftSpec('nope', 'Deadlift', 'A')).toBe(null)
  })

  it('keeps picks for the sessions the program has, and ignores the rest', () => {
    state.lifts = {}
    state.gym.picks = { upperA: [{ id: '0334', sets: 2, reps: '12–15' }, { id: '0868', sets: 3, reps: '8–12' }], A: [{ id: '0032', sets: 2, reps: '5–8' }], lowerA: 'x' }
    const e = buildSession(K).entries
    // the curl is already an accessory of Upper A
    expect(e.slice(6).map(x => [x.kind, x.id, x.target.txt])).toEqual([['pick', '0334', '2 × 12–15']])
    state.lifts[K] = { push: { ex: 'Bench press', kg: 27.5, reps: 8, sets: 3 } }
    expect(buildSession('2026-12-01').entries.some(x => x.kind === 'pick')).toBe(false)
  })

  it('times a session with each exercise’s own rest when it has one', () => {
    const sets = n => Array.from({ length: n }, () => ({}))
    expect(rawMinutes([])).toBe(8)
    expect(rawMinutes([{ sets: sets(3) }], 90)).toBeCloseTo(8 + 2 + 3 * 2.25)
    expect(rawMinutes([{ sets: sets(4), rest: 150 }, { sets: sets(2) }], 90)).toBeCloseTo(8 + 4 + 4 * 3.25 + 2 * 2.25)
    expect(rawMinutes([{ timed: true, sets: [{ sec: 30 }, { sec: 30 }], rest: 60 }], 90)).toBeCloseTo(8 + 2 + 2 * 1.5)
  })
})

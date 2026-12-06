import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, exportState, onSave } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { parseWorkoutCSV, parseBodyweight } from '../lib/import-csv.js'
import { KEEP_DAYS, keepFrom, sessionSig, previewImport, applyImport, importSummary } from './importer.js'

// the day n days before "today" (2026-11-30, a Monday)
const D = n => {
  const d = new Date(2026, 10, 30 - n)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
})
afterEach(() => { vi.useRealTimers() })

const STRONG = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE'
const row = (d, ex, order, w, r, sec = 0) => `${d} 18:00:00,Evening,50m,${ex},${order},${w},${r},0,${sec},,,`

// Four days: two with no lift row yet (2 and 4 days ago: Saturday and Thursday), one that already
// has one (3 days ago, a Friday of the seeded history) and one from before Peak's logs keep.
function strong(assume) {
  return parseWorkoutCSV([
    STRONG,
    row(D(500), 'Squat (Barbell)', 1, 60, 5),
    row(D(4), 'Squat (Barbell)', 'W', 40, 5),
    row(D(4), 'Squat (Barbell)', 1, 80, 6),
    row(D(4), 'Squat (Barbell)', 2, 80, 5),
    row(D(4), 'Overhead Press (Barbell)', 1, 35, 8),
    row(D(4), 'Sandbag Shouldering', 1, 40, 8),
    row(D(3), 'Squat (Barbell)', 1, 100, 5),
    row(D(3), 'Romanian Deadlift (Barbell)', 1, 70, 8),
    row(D(2), 'Running', 1, 0, 0, 1800),
  ].join('\n'), { assume })
}

describe('the pruning window', () => {
  it('is the 400 days save() keeps', () => {
    expect(KEEP_DAYS).toBe(400)
    expect(keepFrom()).toBe(D(400))
    // save() really prunes at that line: one day inside stays, one day outside goes
    state.w[D(400)] = 80
    state.w[D(401)] = 80
    delete state.w[D(1)]
    applyImport(parseBodyweight(`Date,Weight (kg)\n${D(1)},79`))
    expect(state.w[D(400)]).toBe(80)
    expect(state.w[D(401)]).toBeUndefined()
  })
})

describe('previewImport', () => {
  it('counts what the file holds and what importing it would write, without writing', () => {
    const before = JSON.stringify(exportState())
    const p = previewImport(strong())
    expect(p).toEqual({
      kind: 'workouts', source: 'Strong', from: D(500), to: D(2),
      sessions: 4, sets: 9, newSessions: 4, newSets: 9, duplicates: 0,
      // the library has too many kinds of running to pick one, so the run keeps its name too
      matched: 3, unmatched: ['Running', 'Sandbag Shouldering'],
      // D(4): squat + press. D(3): the seeded day has squat, push and pull, so only the hinge row is new.
      liftDays: 2, liftRows: 3,
      // D(4) is a Thursday the fixture logged as rest and D(3), D(2) have answers too: nothing to fill in
      trainDays: 0,
      weighIns: 0, newWeighIns: 0,
      older: 1, keepFrom: D(400), keepDays: 400, nothing: false,
    })
    expect(JSON.stringify(exportState())).toBe(before)
  })

  it('returns null for a parse error', () => {
    expect(previewImport({ error: 'empty' })).toBe(null)
    expect(previewImport(null)).toBe(null)
  })
})

describe('applyImport: workouts', () => {
  it('files the sessions oldest first, in Peak’s shape and in kg', () => {
    const saves = []
    const off = onSave(() => saves.push(1))
    state.gym = { goal: 'muscle', workouts: [{ id: 'w1', d: D(10), start: 1, end: 2, name: 'Session A', session: 'A', entries: [{ id: '0043', kind: 'main', slot: 'squat', sets: [{ w: 60, r: 8, done: true }] }] }] }
    const r = applyImport(strong('lb'))
    off()
    expect(saves).toHaveLength(1)                      // one save for the whole import
    expect(r).toMatchObject({ newSessions: 4, duplicates: 0, liftDays: 2, liftRows: 3, older: 1 })
    expect(state.gym.goal).toBe('muscle')
    expect(state.gym.workouts.map(w => w.d)).toEqual([D(500), D(10), D(4), D(3), D(2)])
    const w = state.gym.workouts[2]
    expect(w).toMatchObject({ d: D(4), name: 'Evening', session: null, imported: 'strong' })
    expect(w.end - w.start).toBe(50 * 60000)
    expect(w.entries).toEqual([
      { id: '0043', slot: 'squat', sets: [
        { w: 18.1, r: 5, done: true, warm: 1 }, { w: 36.3, r: 6, done: true }, { w: 36.3, r: 5, done: true }] },
      { id: '0091', slot: 'press', sets: [{ w: 15.9, r: 8, done: true }] },
      { id: null, name: 'Sandbag Shouldering', sets: [{ w: 18.1, r: 8, done: true }] },      // kept by name
    ])
  })

  it('feeds the lift log from the working sets, and never touches a row that is there', () => {
    const had = JSON.parse(JSON.stringify(state.lifts[D(3)]))
    applyImport(strong())
    // working weight, lowest reps at it, sets done; the warm-up is not one of them
    expect(state.lifts[D(4)]).toEqual({
      squat: { ex: 'Back squat', kg: 80, reps: 5, sets: 2 },
      press: { ex: 'Overhead press', kg: 35, reps: 8, sets: 1 },
    })
    // the seeded Friday keeps its squat (not the file's 100 kg), and gains the hinge it did not have
    expect(state.lifts[D(3)].squat).toEqual(had.squat)
    expect(state.lifts[D(3)].push).toEqual(had.push)
    expect(state.lifts[D(3)].pull).toEqual(had.pull)
    expect(state.lifts[D(3)].hinge).toEqual({ ex: 'Romanian deadlift', kg: 70, reps: 8, sets: 1 })
    // the session from before the window is in the Gym history but not in the lift log
    expect(state.lifts[D(500)]).toBeUndefined()
    expect(state.log[D(500)]).toBeUndefined()
    expect(state.gym.workouts[0].d).toBe(D(500))
  })

  it('fills in the Training answer only where there is none', () => {
    delete state.log[D(4)].train
    delete state.log[D(2)]
    expect(previewImport(strong()).trainDays).toBe(2)
    const r = applyImport(strong())
    expect(r.trainDays).toBe(2)
    expect(state.log[D(4)].train).toBe('lift')
    expect(state.log[D(2)].train).toBe('cardio')        // a run: time only, no rep sets
    expect(state.lifts[D(2)]).toBeUndefined()
    expect(state.log[D(3)].train).toBe('lift')
    // an answer that is there stays, whatever the file says
    seed(threeWeeks())
    state.log[D(4)].train = 'sport'
    applyImport(strong())
    expect(state.log[D(4)].train).toBe('sport')
  })

  it('changes nothing when the same file is imported again', () => {
    applyImport(strong())
    const saves = []
    const off = onSave(() => saves.push(1))
    const before = JSON.stringify(exportState())
    const p = previewImport(strong())
    expect(p).toMatchObject({ sessions: 4, newSessions: 0, duplicates: 4, liftDays: 0, liftRows: 0, nothing: true })
    const r = applyImport(strong())
    off()
    expect(r).toMatchObject({ newSessions: 0, duplicates: 4 })
    expect(JSON.stringify(exportState())).toBe(before)
    expect(saves).toHaveLength(0)
    expect(state.gym.workouts).toHaveLength(4)
    expect(importSummary(r)).toBe('Nothing new in that file')
  })

  it('adds only the new days of a longer export, and a day whose exercises changed', () => {
    applyImport(strong())
    const more = parseWorkoutCSV([
      STRONG,
      row(D(4), 'Squat (Barbell)', 1, 80, 6), row(D(4), 'Overhead Press (Barbell)', 1, 35, 8), row(D(4), 'Sandbag Shouldering', 1, 40, 8),
      row(D(1), 'Bench Press (Barbell)', 1, 60, 8),
    ].join('\n'))
    expect(previewImport(more)).toMatchObject({ sessions: 2, newSessions: 1, duplicates: 1 })
    applyImport(more)
    expect(state.gym.workouts.map(w => w.d)).toEqual([D(500), D(4), D(3), D(2), D(1)])
    // same day and source but other exercises is another session
    const other = parseWorkoutCSV([STRONG, row(D(4), 'Bench Press (Barbell)', 1, 60, 8)].join('\n'))
    expect(sessionSig(other.workouts[0])).toBe(`${D(4)}|strong|0025`)
    expect(previewImport(other).newSessions).toBe(1)
    // and the same exercises from another app are not a duplicate either
    const hevy = Object.assign({}, more, { workouts: more.workouts.map(w => Object.assign({}, w, { imported: 'hevy' })) })
    expect(previewImport(hevy).newSessions).toBe(2)
  })

  it('does not treat a session logged in Peak as a duplicate of an imported one', () => {
    state.gym = { workouts: [{ id: 'w1', d: D(4), start: 1, end: 2, name: 'Session A', session: 'A', entries: [{ id: '0043', sets: [{ w: 60, r: 8, done: true }] }] }] }
    const one = parseWorkoutCSV([STRONG, row(D(4), 'Squat (Barbell)', 1, 80, 6)].join('\n'))
    expect(applyImport(one).newSessions).toBe(1)
    expect(state.gym.workouts).toHaveLength(2)
  })

  it('says what happened in one line', () => {
    expect(importSummary(applyImport(strong()))).toBe('4 sessions imported, 2 days added to your lift log')
    expect(importSummary(null)).toBe('Nothing was imported')
  })
})

describe('applyImport: body weight', () => {
  const health = recs => '<HealthData>' + recs.map(([d, v, u = 'kg']) =>
    `<Record type="HKQuantityTypeIdentifierBodyMass" unit="${u}" startDate="${d} 07:00:00 +0100" value="${v}"/>`).join('\n') + '</HealthData>'

  it('writes kg into days that have no weight, one value a day, and leaves the rest alone', () => {
    const had = state.w[D(2)]
    delete state.w[D(5)]
    const parsed = parseBodyweight(health([[D(500), '82'], [D(30), '176.4', 'lb'], [D(5), '80.2'], [D(5), '80.44'], [D(2), '99']]))
    expect(previewImport(parsed)).toMatchObject({
      kind: 'bodyweight', source: 'Apple Health', weighIns: 4, newWeighIns: 2, duplicates: 1, older: 1, nothing: false,
    })
    const r = applyImport(parsed)
    expect(r).toMatchObject({ newWeighIns: 2, duplicates: 1, older: 1 })
    expect(state.w[D(30)]).toBe(80)
    expect(state.w[D(5)]).toBe(80.4)
    expect(state.w[D(2)]).toBe(had)                     // an existing weigh-in wins
    expect(state.w[D(500)]).toBeUndefined()             // older than Peak keeps
    expect(importSummary(r)).toBe('2 weigh-ins imported')
    // again: nothing new, nothing written
    const before = JSON.stringify(exportState())
    expect(applyImport(parsed)).toMatchObject({ newWeighIns: 0, nothing: true })
    expect(JSON.stringify(exportState())).toBe(before)
    expect(importSummary(applyImport(parsed))).toBe('No new weigh-ins in that file')
  })
})

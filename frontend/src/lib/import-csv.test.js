import { describe, it, expect } from 'vitest'
import {
  parseCSV, detectSource, matchExercise, parseWhen,
  parseWorkoutCSV, parseBodyweight, parseImport, readImportFile, IMPORT_ERRORS,
} from './import-csv.js'
import { EXIDX } from './exercises.js'
import { LIFT_EX, exIdOf, slotOfEx } from '../peak/gymmap.js'

// Headers as the real exports write them.
const HEVY = 'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe'
const STRONG = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE'
const FITNOTES = 'Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time,Comment'
const FITNOTES_IOS = 'Date,Exercise,Category,Weight (kg),Weight (lbs),Reps,Distance,Distance Unit,Time,Notes,Kind'

const rows = (head, ...lines) => parseWorkoutCSV([head, ...lines].join('\n'))
const setsOf = p => p.workouts.flatMap(w => w.entries.flatMap(e => e.sets))

describe('parseCSV', () => {
  it('reads quoted fields, embedded commas and newlines, doubled quotes, BOM and CRLF', () => {
    const t = '﻿a,b,c\r\n"Bench Press, Close Grip","say ""hi""","two\nlines"\r\n\r\n1,2,3'
    expect(parseCSV(t)).toEqual([
      ['a', 'b', 'c'],
      ['Bench Press, Close Grip', 'say "hi"', 'two\nlines'],
      ['1', '2', '3'],
    ])
  })
})

describe('detectSource', () => {
  it('names the app a header looks like', () => {
    expect(detectSource(HEVY.split(','))).toBe('Hevy')
    expect(detectSource(STRONG.split(','))).toBe('Strong')
    expect(detectSource(FITNOTES.split(','))).toBe('FitNotes')
    expect(detectSource(FITNOTES_IOS.split(','))).toBe('FitNotes (iOS)')
    expect(detectSource(['Date', 'Exercise', 'Weight', 'Reps'])).toBe(null)
  })
})

describe('parseWhen', () => {
  it('reads the date shapes the exporters write', () => {
    expect(parseWhen('2020-12-30 18:51:52')).toEqual({ d: '2020-12-30', t: 18 * 3600000 + 51 * 60000 })
    expect(parseWhen('2024-03-07')).toEqual({ d: '2024-03-07', t: null })
    expect(parseWhen('22 Dec 2025, 08:00')).toEqual({ d: '2025-12-22', t: 8 * 3600000 })
    expect(parseWhen('Dec 22, 2025')).toEqual({ d: '2025-12-22', t: null })
    expect(parseWhen('07/03/2024').d).toBe('2024-03-07')       // day first when ambiguous
    expect(parseWhen('03/25/2024').d).toBe('2024-03-25')       // unless that cannot be a month
    expect(parseWhen('yesterday')).toBe(null)
  })
})

describe('matchExercise', () => {
  it('resolves every Peak lift name to the library exercise Peak uses for it', () => {
    for (const [name, id] of Object.entries(LIFT_EX)) expect([name, matchExercise(name)]).toEqual([name, id])
  })

  it('resolves the names Strong and Hevy give Peak’s lifts, wherever they put the equipment', () => {
    const want = {
      'Squat (Barbell)': 'Back squat', 'Bench Press (Barbell)': 'Bench press', 'Bent Over Row (Barbell)': 'Barbell row',
      'Romanian Deadlift (Barbell)': 'Romanian deadlift', 'Deadlift (Barbell)': 'Deadlift',
      'Overhead Press (Barbell)': 'Overhead press', 'Pull Up': 'Pull-up', 'Push Up': 'Push-up',
      'Lat Pulldown (Cable)': 'Lat pulldown', 'Leg Press (Machine)': 'Leg press', 'Leg Press': 'Leg press',
      'Bench Press (Dumbbell)': 'Dumbbell press', 'Shoulder Press (Dumbbell)': 'Dumbbell shoulder press',
      'Hip Thrust (Barbell)': 'Hip thrust', 'Goblet Squat': 'Goblet squat', 'OHP': 'Overhead press', 'RDL': 'Romanian deadlift',
    }
    for (const [name, lift] of Object.entries(want)) expect([name, matchExercise(name)]).toEqual([name, exIdOf(lift)])
  })

  it('uses the curated table and the library for everything else', () => {
    expect(matchExercise('Incline Bench Press')).toBe('0047')
    expect(matchExercise('Lateral Raise')).toBe('0334')
    expect(matchExercise('Triceps Pushdown')).toBe('0241')
    expect(EXIDX[matchExercise('barbell deadlift')].n).toBe('barbell deadlift')
  })

  it('returns null instead of guessing', () => {
    expect(matchExercise('Zercher Carry Medley')).toBe(null)
    expect(matchExercise('')).toBe(null)
    expect(matchExercise('()')).toBe(null)
  })
})

describe('parseWorkoutCSV: the Peak shape', () => {
  it('reads a Hevy export into one workout a day with entries per exercise', () => {
    const p = rows(HEVY,
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:05",,Bench Press (Barbell),,,0,warmup,40,10,,,',
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:05",,Bench Press (Barbell),,,1,normal,60,10,,,8',
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:05",,Bench Press (Barbell),,,2,normal,60,8,,,9.5',
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:05",,Zercher Carry Medley,,,0,normal,50,12,,,',
      'Pull,"14 Jan 2026, 07:30","14 Jan 2026, 08:15",,Pull Up,,,0,normal,0,6,,,')
    expect(p.error).toBeUndefined()
    expect(p).toMatchObject({
      kind: 'workouts', source: 'Hevy', sourceId: 'hevy', sets: 5, skipped: 0, warmups: 1,
      matched: 2, unmatchedNames: ['Zercher Carry Medley'], fileUnit: 'kg', askUnit: false, converted: false,
      from: '2026-01-12', to: '2026-01-14',
    })
    expect(p.workouts).toHaveLength(2)
    const [a, b] = p.workouts
    expect(a).toEqual({
      id: expect.stringMatching(/^iw/), d: '2026-01-12', name: 'Push', session: null, imported: 'hevy',
      start: new Date(2026, 0, 12, 18, 0).getTime(), end: new Date(2026, 0, 12, 19, 5).getTime(),
      entries: [
        { id: '0025', slot: 'push', sets: [
          { w: 40, r: 10, done: true, warm: 1 }, { w: 60, r: 10, done: true }, { w: 60, r: 8, done: true }] },
        { id: null, name: 'Zercher Carry Medley', sets: [{ w: 50, r: 12, done: true }] },
      ],
    })
    expect(b.entries).toEqual([{ id: exIdOf('Pull-up'), slot: 'pull', sets: [{ w: 0, r: 6, done: true }] }])
    expect(a.id).not.toBe(b.id)
  })

  it('does not read effort: RPE and RIR columns leave no trace on a set', () => {
    const p = rows('Date,Exercise,Weight,Reps,RPE,RIR', '2026-01-12,Bench Press,60,10,8,2')
    expect(setsOf(p)).toEqual([{ w: 60, r: 10, done: true }])
  })

  it('reads a Strong export: rest-timer rows are skipped, W marks a warm-up, Duration is the session’s', () => {
    const p = rows(STRONG,
      '2026-01-12 18:00:00,Evening Workout,1h 5m,Squat (Barbell),W,40,5,0,0,,,',
      '2026-01-12 18:00:00,Evening Workout,1h 5m,Squat (Barbell),1,80,5,0,0,,,',
      '2026-01-12 18:00:00,Evening Workout,1h 5m,Squat (Barbell),Rest Timer,,,,120,,,',
      '2026-01-12 18:00:00,Evening Workout,1h 5m,Squat (Barbell),2,80,5,0,0,,,7.5',
      '2026-01-12 18:00:00,Evening Workout,1h 5m,Plank,1,0,0,0,60,,,',
      '2026-01-12 18:00:00,Evening Workout,1h 5m,Squat (Barbell),3,0,0,0,0,,,')      // an empty set
    expect(p).toMatchObject({ source: 'Strong', sourceId: 'strong', sets: 4, skipped: 2, warmups: 1 })
    const w = p.workouts[0]
    expect(w.name).toBe('Evening Workout')
    expect(w.end - w.start).toBe(65 * 60000)
    expect(w.entries[0]).toEqual({ id: '0043', slot: 'squat', sets: [
      { w: 40, r: 5, done: true, warm: 1 }, { w: 80, r: 5, done: true }, { w: 80, r: 5, done: true }] })
    // a hold: time only, flagged the way the guided workout flags its holds
    expect(w.entries[1].timed).toBe(true)
    expect(w.entries[1].sets).toEqual([{ w: 0, r: 0, done: true, sec: 60 }])
  })

  it('reads FitNotes: unit next to every set, Time per set, distance for cardio', () => {
    const p = rows(FITNOTES,
      '2026-01-12,Flat Barbell Bench Press,Chest,60.0,kgs,10,,,,',
      '2026-01-12,Running (Treadmill),Cardio,,,,5.0,km,0:30:00,easy')
    expect(p).toMatchObject({ source: 'FitNotes', sourceId: 'fitnotes', fileUnit: 'kg', askUnit: false })
    const w = p.workouts[0]
    expect(w.start).toBeUndefined()         // the file has no clock, so the workout has none
    expect(w.end).toBeUndefined()
    expect(w.name).toBe('Imported')
    expect(w.entries[0]).toEqual({ id: '0025', slot: 'push', sets: [{ w: 60, r: 10, done: true }] })
    expect(w.entries[1].sets).toEqual([{ w: 0, r: 0, done: true, sec: 1800, km: 5 }])
    expect(w.entries[1].timed).toBe(true)
  })

  it('reads FitNotes for iOS from whichever weight column is filled', () => {
    const p = rows(FITNOTES_IOS,
      '2026-01-12,Deadlift,Back,100,,5,,,,,Weight and Reps',
      '2026-01-13,Deadlift,Back,,225,5,,,,,Weight and Reps')
    expect(p).toMatchObject({ source: 'FitNotes (iOS)', sourceId: 'fitnotes', mixedUnits: true, converted: true })
    expect(setsOf(p).map(s => s.w)).toEqual([100, 102.1])
  })

  it('reads a loose spreadsheet as long as it has a date, an exercise and something measured', () => {
    const p = rows('Workout Date,Exercise,Weight,Reps', '07/03/2024,Barbell Curl,30,12', ',Barbell Curl,30,12', '2024-13-45,Barbell Curl,30,12')
    expect(p).toMatchObject({ source: null, sourceId: 'csv', sets: 1, skipped: 2 })
    expect(p.workouts[0]).toMatchObject({ d: '2024-03-07', imported: 'csv' })
  })

  it('reports what it cannot use', () => {
    expect(parseWorkoutCSV('')).toEqual({ error: 'empty' })
    expect(parseWorkoutCSV('Date,Exercise\n')).toEqual({ error: 'empty' })
    expect(parseWorkoutCSV('a,b\n1,2')).toEqual({ error: 'unrecognised' })
  })
})

describe('parseWorkoutCSV: weights come out in kg', () => {
  it('converts a row that says lbs and drops the unit marker', () => {
    const p = rows('Date,Exercise,Weight,Weight Unit,Reps', '2026-01-12,Bench Press,135,lbs,10')
    expect(setsOf(p)).toEqual([{ w: 61.2, r: 10, done: true }])
    expect(p).toMatchObject({ fileUnit: 'lb', converted: true, askUnit: false })
  })

  it('converts per row when a history is partly in lb and partly in kg', () => {
    const p = rows('Date,Exercise,Weight,Weight Unit,Reps',
      '2026-01-12,Bench Press,185,lbs,5',
      '2026-01-14,Bench Press,85,kgs,5')
    expect(setsOf(p).map(s => s.w)).toEqual([83.9, 85])
    expect(p.mixedUnits).toBe(true)
  })

  it('asks when the file does not say, and reads it in the unit it is told', () => {
    const csv = [STRONG, '2026-01-12 18:00:00,Push,45m,Bench Press (Barbell),1,135,10,0,0,,,'].join('\n')
    const asKg = parseWorkoutCSV(csv)
    expect(asKg).toMatchObject({ askUnit: true, assumed: 'kg', converted: false, fileUnit: '' })
    expect(setsOf(asKg)[0].w).toBe(135)
    const asLb = parseWorkoutCSV(csv, { assume: 'lb' })
    expect(asLb).toMatchObject({ askUnit: true, assumed: 'lb', converted: true })
    expect(setsOf(asLb)[0].w).toBe(61.2)
  })

  it('does not ask about a file with no weights at all', () => {
    const p = rows('Date,Exercise,Reps', '2026-01-12,Push Up,20')
    expect(p.askUnit).toBe(false)
    expect(p.workouts[0].entries[0]).toEqual({ id: exIdOf('Push-up'), slot: 'push', sets: [{ w: 0, r: 20, done: true }] })
  })
})

describe('parseWorkoutCSV: nothing in the file is dropped', () => {
  it('keeps an exercise the library does not know, under the name the file used', () => {
    const p = rows('Date,Exercise,Weight,Reps',
      '2026-01-12,Sandbag Shouldering,40,8',
      '2026-01-12,sandbag shouldering,40,6',
      '2026-01-13,Sandbag Shouldering,45,8')
    expect(p.matched).toBe(0)
    expect(p.unmatchedNames).toEqual(['Sandbag Shouldering'])
    expect(p.workouts.map(w => w.entries)).toEqual([
      [{ id: null, name: 'Sandbag Shouldering', sets: [{ w: 40, r: 8, done: true }, { w: 40, r: 6, done: true }] }],
      [{ id: null, name: 'Sandbag Shouldering', sets: [{ w: 45, r: 8, done: true }] }],
    ])
  })

  it('files two spellings of one library exercise under one entry', () => {
    const p = rows('Date,Exercise,Weight,Reps', '2026-01-12,Bench Press,60,8', '2026-01-12,Barbell Bench Press,60,8')
    expect(p.workouts[0].entries).toHaveLength(1)
    expect(p.matched).toBe(1)
  })

  it('gives every Peak slot its entry', () => {
    const p = rows('Date,Exercise,Weight,Reps',
      '2026-01-12,Back Squat,80,5', '2026-01-12,Romanian Deadlift,70,8', '2026-01-12,Bench Press,60,8',
      '2026-01-12,Barbell Row,50,10', '2026-01-12,Overhead Press,35,8', '2026-01-12,Leg Extension,40,12')
    expect(p.workouts[0].entries.map(e => e.slot)).toEqual(['squat', 'hinge', 'push', 'pull', 'press', undefined])
    for (const e of p.workouts[0].entries) if (e.slot) expect(slotOfEx(e.id)).toBe(e.slot)
  })
})

describe('parseBodyweight', () => {
  const health = (...recs) => '<?xml version="1.0"?>\n<HealthData>\n' + recs.join('\n') + '\n</HealthData>'
  const rec = (date, value, unit = 'kg') =>
    `<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="${unit}" creationDate="${date} 07:01:00 +0100" startDate="${date} 07:00:00 +0100" endDate="${date} 07:00:00 +0100" value="${value}"/>`

  it('scans Apple Health body-mass records, one weight a day, the last one winning', () => {
    const p = parseBodyweight(health(
      '<Record type="HKQuantityTypeIdentifierStepCount" unit="count" startDate="2026-01-12 07:00:00 +0100" value="1200"/>',
      rec('2026-01-12', '80.25'), rec('2026-01-12', '79.96'), rec('2026-01-14', '79.5')))
    expect(p).toEqual({
      kind: 'bodyweight', source: 'Apple Health', sourceId: 'apple-health',
      weights: [{ d: '2026-01-12', kg: 80 }, { d: '2026-01-14', kg: 79.5 }],
      fileUnit: 'kg', askUnit: false, assumed: 'kg', converted: false, from: '2026-01-12', to: '2026-01-14',
    })
  })

  it('converts records written in lb, each by its own unit', () => {
    const p = parseBodyweight(health(rec('2026-01-12', '176.4', 'lb'), rec('2026-01-13', '80', 'kg')))
    expect(p.weights).toEqual([{ d: '2026-01-12', kg: 80 }, { d: '2026-01-13', kg: 80 }])
    expect(p.converted).toBe(true)
  })

  it('reads a date and weight CSV, and leaves out values no person weighs', () => {
    const p = parseBodyweight('Date,Weight (kg)\n2026-01-12,80.04\n2026-01-13,8\n2026-01-14,79.6')
    expect(p).toMatchObject({ source: 'CSV', sourceId: 'csv', fileUnit: 'kg', askUnit: false })
    expect(p.weights).toEqual([{ d: '2026-01-12', kg: 80 }, { d: '2026-01-14', kg: 79.6 }])
    const bare = 'Date,Weight\n2026-01-12,176.4'
    expect(parseBodyweight(bare)).toMatchObject({ askUnit: true, weights: [{ d: '2026-01-12', kg: 176.4 }] })
    expect(parseBodyweight(bare, { assume: 'lb' }).weights).toEqual([{ d: '2026-01-12', kg: 80 }])
  })

  it('reports a file with nothing in it', () => {
    expect(parseBodyweight(health('<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg"/>'))).toEqual({ error: 'nothing' })
    expect(parseBodyweight('Date,Steps\n2026-01-12,9000')).toEqual({ error: 'unrecognised' })
  })
})

describe('parseImport', () => {
  it('sniffs what the text is', () => {
    expect(parseImport('Date,Exercise,Weight,Reps\n2026-01-12,Bench Press,60,8').kind).toBe('workouts')
    expect(parseImport('Date,Weight (kg)\n2026-01-12,80').kind).toBe('bodyweight')
    expect(parseImport('<HealthData></HealthData>')).toEqual({ error: 'nothing' })
    expect(parseImport('Date,Exercise,Weight,Reps\n,Bench Press,60,8')).toEqual({ error: 'nothing' })
    expect(parseImport('hello')).toEqual({ error: 'empty' })
    expect(parseImport('a,b\n1,2')).toEqual({ error: 'unrecognised' })
  })
})

describe('readImportFile', () => {
  const file = (name, text, type = '') => new File([text], name, { type })

  it('reads a CSV and keeps its text for a second parse', async () => {
    const text = 'Date,Exercise,Weight,Reps\n2026-01-12,Bench Press,135,8'
    const p = await readImportFile(file('strong.csv', text), { assume: 'lb' })
    expect(p.kind).toBe('workouts')
    expect(p.text).toBe(text)
    expect(p.workouts[0].entries[0].sets[0].w).toBe(61.2)
  })

  it('pulls the body-mass records out of a Health export without keeping the rest', async () => {
    const noise = '<Record type="HKQuantityTypeIdentifierHeartRate" unit="count/min" startDate="2026-01-12 07:00:00 +0100" value="61"/>\n'
    const bm = d => `<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-${d} 07:00:00 +0100" value="80.${d}"/>\n`
    // large enough to arrive in several chunks, so records straddle chunk boundaries
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="en_GB">\n'
    for (let d = 10; d <= 28; d++) xml += noise.repeat(900) + bm(d)
    xml += '</HealthData>'
    const p = await readImportFile(file('export.xml', xml, 'text/xml'))
    expect(p.kind).toBe('bodyweight')
    expect(p.source).toBe('Apple Health')
    expect(p.weights).toHaveLength(19)
    expect(p.weights[0]).toEqual({ d: '2026-01-10', kg: 80.1 })
    expect(p.text.length).toBeLessThan(4000)
    expect(p.text).not.toContain('HeartRate')
  })

  it('says why a file cannot be used', async () => {
    expect(await readImportFile(file('export.zip', 'PK\u0003\u0004'))).toEqual({ error: 'zip' })
    expect(await readImportFile(file('notes.csv', ''))).toEqual({ error: 'empty' })
    expect(await readImportFile(file('photo.csv', 'a,b\n1,2'))).toEqual({ error: 'unrecognised' })
    expect(await readImportFile(file('page.xml', '<html><body>hi</body></html>'))).toEqual({ error: 'nothing' })
    expect(await readImportFile({ name: 'gone.csv', size: 10, slice: () => { throw new Error('gone') } })).toEqual({ error: 'unreadable' })
    for (const code of ['zip', 'big', 'unreadable', 'empty', 'unrecognised', 'nothing']) expect(IMPORT_ERRORS[code]).toMatch(/\.$/)
  })
})

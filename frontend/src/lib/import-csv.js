// Read a training history exported from another app (from openGym, adapted to Peak System).
//
// Every one of these apps exports the same thing in a different dialect: one row per
// *set*, carrying a date, an exercise name and some mix of weight/reps/distance/time.
// So this reads a column MAP built from the header rather than fixed positions, which
// means a new app is usually a few header aliases rather than another importer.
//
// Column headers handled (from the apps' documented export formats):
//   FitNotes (Android) Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time,Comment
//   FitNotes 2 (iOS)   Date,Exercise,Category,Weight (kg),Weight (lbs),Reps,Distance,Distance Unit,Time,Notes,Kind
//   Strong             Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
//   Hevy               title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe
// Anything else falls through to loose header matching, which covers Lyfta and the
// spreadsheet round-trips people actually have on disk, as long as the file has a
// date, an exercise name and something measured.
//
// Apple Health is a different animal — an XML dump, often hundreds of MB — and only its
// body-weight records are interesting here. They are pulled out with a scan, without
// building a DOM (parseBodyweight), and without holding the file in memory (readImportFile).
//
// What comes out is Peak's shape (docs/ARCHITECTURE.md, "state.gym"), and nothing here touches the state:
//   workouts  {id, d, start?, end?, name, session: null, imported: 'strong' | 'hevy' | 'fitnotes' | 'csv',
//              entries: [{id, slot?, timed?, sets} | {id: null, name, timed?, sets}]}
//              sets: {w (kg), r, sec?, km?, warm?, done: true}
//   weights   [{d, kg}]
// An exercise the library cannot match keeps `id: null` and the name the file used, so nothing in
// the file is dropped. Peak has no per-set effort and no pace, so RPE/RIR columns are not read and
// a cardio row keeps its time (`sec`) and distance (`km`) only. peak/importer.js does the merge.
//
// This module imports the exercise dataset (888 KB): load it with import(), never statically
// from a view in the first chunk.

import { EXDB, EXIDX } from './exercises.js'
import { uid } from './format.js'
import { exIdOf, slotOfEx } from '../peak/gymmap.js'

/* ----------------------------------------------------------------- CSV ---- */

/**
 * A real CSV reader: quoted fields, embedded commas and newlines, doubled quotes, BOM
 * and CRLF. Splitting on commas breaks on the first exercise named "Bench Press, Close
 * Grip" — and a whole history would import shifted by one column without ever erroring.
 */
export function parseCSV(text) {
  const rows = []
  let row = [], field = '', quoted = false
  const s = String(text).replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++ } else quoted = false }
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(x => x !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some(x => x !== '')) rows.push(row)
  return rows
}

const norm = h => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// header text -> the field we care about. Specific names first; first match wins.
const COLUMNS = [
  ['exercise', ['exercise', 'exercise name', 'exercise title']],
  ['date', ['date', 'workout date']],
  ['startTime', ['start time']],
  ['endTime', ['end time']],
  ['workoutName', ['workout name', 'title']],
  ['weightKg', ['weight kg']],
  ['weightLb', ['weight lbs', 'weight lb']],
  ['weight', ['weight']],
  ['weightUnit', ['weight unit', 'unit']],
  ['reps', ['reps', 'repetitions']],
  ['distanceKm', ['distance km']],
  ['distance', ['distance']],
  ['distanceUnit', ['distance unit']],
  ['seconds', ['seconds', 'duration seconds']],
  ['time', ['time', 'duration']],
  ['setType', ['set type']],
  ['setOrder', ['set order']],
]

function mapHeader(header) {
  const map = {}
  header.forEach((h, i) => {
    const n = norm(h)
    for (const [field, names] of COLUMNS) {
      if (map[field] === undefined && names.includes(n)) { map[field] = i; return }
    }
  })
  return map
}

/** Name of the app a header looks like — shown back to the user so they can sanity-check. */
export function detectSource(header) {
  const h = header.map(norm)
  if (h.includes('exercise title') && h.includes('set index')) return 'Hevy'
  if (h.includes('exercise name') && h.includes('set order')) return 'Strong'
  if (h.includes('exercise') && h.includes('kind')) return 'FitNotes (iOS)'
  if (h.includes('exercise') && h.includes('weight unit')) return 'FitNotes'
  if (h.includes('exercise') && h.includes('category')) return 'FitNotes'
  return null
}
// the short id stored on each workout as `imported`
const SOURCE_ID = { Hevy: 'hevy', Strong: 'strong', 'FitNotes (iOS)': 'fitnotes', FitNotes: 'fitnotes' }

/* ------------------------------------------------------ exercise matching -- */

// Other apps bolt qualifiers onto names — Hevy writes "Leg Press (Machine)", Strong
// "Snatch (Barbell)", FitNotes "Lat Pulldown (Pulley)" — while the dataset writes
// "barbell snatch". Strip the parentheses, expand the shorthand, then compare as a
// sorted bag of words so word order stops mattering.
const SYN = [
  [/\bbb\b/g, 'barbell'], [/\bdb\b/g, 'dumbbell'], [/\bkb\b/g, 'kettlebell'],
  [/\bohp\b/g, 'overhead press'], [/\bbw\b/g, 'body weight'], [/\bbodyweight\b/g, 'body weight'],
  [/\bmachine\b/g, 'lever'], [/\bsmith machine\b/g, 'smith'], [/\bez bar\b/g, 'ez barbell'],
  [/\bpull ups?\b/g, 'pull up'], [/\bchin ups?\b/g, 'chin up'], [/\bpush ups?\b/g, 'push up'],
  [/\bsit ups?\b/g, 'sit up'], [/\bdips?\b/g, 'dip'], [/\braises?\b/g, 'raise'],
  [/\bcurls?\b/g, 'curl'], [/\bpresses\b/g, 'press'], [/\bextensions?\b/g, 'extension'],
  [/\bcables?\b/g, 'cable'], [/\bseated\b/g, 'seated'], [/\bassisted\b/g, 'assisted'],
]
// Words that say nothing about which exercise this is, so they shouldn't stop a match.
const FILLER = new Set(['the', 'a', 'with', 'and', 'v', 'variation', 'version', 'pulley', 'weighted'])

function wordsOf(name) {
  // Parentheses are unwrapped rather than dropped: "Bench Press (Barbell)" carries its
  // equipment in there, and the dataset writes that as "barbell bench press".
  let k = String(name || '').toLowerCase()
    .replace(/[()[\]]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  SYN.forEach(([re, to]) => { k = k.replace(re, to) })
  return k.split(' ').filter(w => w && !FILLER.has(w))
}
const keyOf = name => wordsOf(name).sort().join(' ')

let INDEX = null
function buildIndex() {
  if (INDEX) return INDEX
  INDEX = { exact: new Map(), all: [] }
  EXDB.forEach(e => {
    const w = wordsOf(e.n)
    const k = w.slice().sort().join(' ')
    if (!INDEX.exact.has(k)) INDEX.exact.set(k, e.id)
    INDEX.all.push({ id: e.id, set: new Set(w), n: w.length })
  })
  return INDEX
}

// Curated: the names people actually log, mapped by hand to the dataset id they mean.
//
// Other apps let you name a lift "Bench Press"; the dataset only has qualified names
// like "barbell bench press". Word-overlap alone can't resolve that — "bench press" sits
// inside thirty-three entries — and where it *is* unique it tends to be wrong, happily
// resolving "Squat" to "weighted squat" and "Leg Press" to "smith leg press". So the
// common vocabulary is spelled out. The convention is that an unqualified name means the
// canonical barbell version, which is what these apps assume when they show it to you.
// Extending this table is the intended way to improve import accuracy.
const ALIAS_EX = {
  'bench press': '0025', 'barbell bench press': '0025', 'flat bench press': '0025',
  'incline bench press': '0047', 'decline bench press': '0033',
  'close grip bench press': '0030', 'close-grip bench press': '0030',
  squat: '0043', 'back squat': '0043', 'barbell squat': '0043', 'front squat': '0042',
  deadlift: '0032', 'romanian deadlift': '0085', rdl: '0085', 'sumo deadlift': '0117',
  'lat pulldown': '2330', 'lat pull down': '2330', pulldown: '2330',
  shrug: '0095', shrugs: '0095',
  'overhead press': '0091', 'military press': '0091', 'shoulder press': '0091', ohp: '0091',
  'barbell row': '0027', 'bent over row': '0027', 'bent-over row': '0027',
  'dumbbell row': '0292', 'one arm dumbbell row': '0292',
  'leg curl': '0586', 'lying leg curl': '0586', 'seated leg curl': '0586',
  'leg press': '0739', 'leg extension': '0585',
  'calf raise': '1372', 'standing calf raise': '1372', 'seated calf raise': '0088',
  'lateral raise': '0334', 'side raise': '0334', 'reverse fly': '0348', 'rear delt fly': '0348',
  'bicep curl': '0294', 'biceps curl': '0294', 'dumbbell curl': '0294',
  'preacher curl': '0070', 'barbell curl': '0031',
  'tricep pushdown': '0241', 'triceps pushdown': '0241', pushdown: '0241',
  skullcrusher: '0060', 'skull crusher': '0060', 'lying triceps extension': '0061',
  lunge: '0054', lunges: '0054', 'cable crossover': '1269', 'cable cross over': '1269',
}

// Peak's own lifts, by the names the other apps give them. These resolve through
// peak/gymmap.js, so an imported "Squat (Barbell)" lands on the exact library exercise
// Peak's program uses for its slot, and the session can feed the lift log. They are
// checked before the general table above (which, for one, files "lat pulldown" under a
// different pulldown than the one Peak's Pull slot demonstrates).
const PEAK_ALIAS = {
  'Back squat': ['squat', 'back squat', 'barbell squat', 'barbell back squat', 'high bar squat', 'low bar squat'],
  'Leg press': ['leg press', 'leg press machine', 'sled leg press', '45 degree leg press'],
  'Goblet squat': ['goblet squat', 'dumbbell goblet squat'],
  'Romanian deadlift': ['romanian deadlift', 'rdl', 'barbell romanian deadlift', 'barbell rdl'],
  'Deadlift': ['deadlift', 'barbell deadlift', 'conventional deadlift'],
  'Hip thrust': ['hip thrust', 'hip thrusts', 'barbell hip thrust'],
  'Bench press': ['bench press', 'barbell bench press', 'flat bench press', 'flat barbell bench press'],
  'Dumbbell press': ['dumbbell press', 'dumbbell bench press', 'flat dumbbell press', 'flat dumbbell bench press'],
  'Push-up': ['push up', 'pushup', 'pushups'],
  'Barbell row': ['barbell row', 'bent over row', 'bent over barbell row', 'barbell bent over row'],
  'Pull-up': ['pull up', 'pullup', 'pullups'],
  'Lat pulldown': ['lat pulldown', 'lat pull down', 'pulldown', 'cable lat pulldown', 'lat pulldown machine'],
  'Overhead press': ['overhead press', 'military press', 'shoulder press', 'barbell overhead press', 'barbell shoulder press', 'standing overhead press'],
  'Dumbbell shoulder press': ['dumbbell shoulder press', 'dumbbell overhead press', 'seated dumbbell shoulder press', 'seated dumbbell press'],
}

let ALIAS_IDX = null
const aliasIndex = () => {
  if (!ALIAS_IDX) {
    ALIAS_IDX = new Map()
    for (const k in ALIAS_EX) ALIAS_IDX.set(keyOf(k), ALIAS_EX[k])
    for (const lift in PEAK_ALIAS) {
      const id = exIdOf(lift)
      if (!id) continue
      ALIAS_IDX.set(keyOf(lift), id)
      for (const k of PEAK_ALIAS[lift]) ALIAS_IDX.set(keyOf(k), id)
    }
  }
  return ALIAS_IDX
}

/**
 * Find the dataset exercise a foreign name refers to, or null.
 *
 * Curated alias first, then an exact word-bag match, then entries that contain every
 * word of the query — but only when exactly one candidate is that close. Guessing
 * between "barbell bench press" and "dumbbell bench press" would file years of training
 * under the wrong lift, which is worse than keeping the name the file used, which the
 * person can see and recognise.
 */
export function matchExercise(name) {
  const idx = buildIndex()
  const w = wordsOf(name)
  if (!w.length) return null
  // Compared as a sorted bag of words, so "Squat (Barbell)" finds the 'barbell squat'
  // alias — the exporters disagree about whether the equipment leads or trails.
  const sorted = w.slice().sort().join(' ')
  const aliased = aliasIndex().get(sorted)
  if (aliased && EXIDX[aliased]) return aliased
  const exact = idx.exact.get(sorted)
  if (exact) return exact
  const q = new Set(w)
  let best = null, bestExtra = Infinity, ties = 0
  for (const c of idx.all) {
    let ok = true
    for (const word of q) if (!c.set.has(word)) { ok = false; break }
    if (!ok) continue
    const extra = c.n - q.size
    if (extra > 2) continue
    if (extra < bestExtra) { best = c.id; bestExtra = extra; ties = 1 }
    else if (extra === bestExtra) ties++
  }
  return ties === 1 ? best : null
}

/* ----------------------------------------------------------- conversion --- */

const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0 }
const LB_TO_KG = 0.45359237
const lbToKg = x => Math.round(x * LB_TO_KG * 10) / 10
const r2 = x => Math.round(x * 100) / 100
const p2 = n => String(n).padStart(2, '0')
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

/** "2020-12-30 18:51:52" · "2024-03-07" · "22 Dec 2025, 08:00" · "07/03/2024" -> { d, t } */
export function parseWhen(s) {
  const v = String(s || '').trim()
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/)
  if (m) return { d: `${m[1]}-${p2(m[2])}-${p2(m[3])}`, t: hm(m[4], m[5]) }
  m = v.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?/)
  if (m && MON[m[2].toLowerCase()]) return { d: `${m[3]}-${p2(MON[m[2].toLowerCase()])}-${p2(m[1])}`, t: hm(m[4], m[5]) }
  m = v.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?/)
  if (m && MON[m[1].toLowerCase()]) return { d: `${m[3]}-${p2(MON[m[1].toLowerCase()])}-${p2(m[2])}`, t: hm(m[4], m[5]) }
  // Day-first when ambiguous: FitNotes/Strong/Hevy all write unambiguous dates, so a
  // bare numeric one came through a spreadsheet, and those are usually European.
  m = v.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[, ]+(\d{1,2}):(\d{2}))?/)
  if (m) {
    const [, a, b, y] = m
    const day = +a > 12 ? a : +b > 12 ? b : a
    const mon = day === a ? b : a
    return { d: `${y}-${p2(mon)}-${p2(day)}`, t: hm(m[4], m[5]) }
  }
  return null
}
const hm = (h, mi) => (h === undefined ? null : (parseInt(h, 10) || 0) * 3600000 + (parseInt(mi, 10) || 0) * 60000)
// a date that exists: "2024-13-45" parses as text but is no day
const realDay = d => {
  const [y, m, dd] = d.split('-').map(Number), x = new Date(y, m - 1, dd)
  return y >= 1990 && y <= 2100 && x.getMonth() === m - 1 && x.getDate() === dd
}

/** "HH:MM:SS" · "MM:SS" · "2h 38m" · "90" (minutes) -> seconds */
function toSeconds(v) {
  const s = String(v ?? '').trim()
  if (!s) return 0
  if (s.includes(':')) {
    const p = s.split(':').map(x => parseInt(x, 10) || 0)
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]
  }
  const h = s.match(/(\d+)\s*h/i), m = s.match(/(\d+)\s*m/i)      // Strong's "2h 38m"
  if (h || m) return (h ? +h[1] * 3600 : 0) + (m ? +m[1] * 60 : 0)
  return Math.round(num(s) * 60)
}
const KM = { m: 0.001, km: 1, cm: 0.00001, in: 0.0000254, ft: 0.0003048, yd: 0.0009144, mi: 1.609344 }
const toKm = (v, unit) => num(v) * (KM[String(unit || 'km').toLowerCase().trim()] ?? 1)

/* --------------------------------------------------------------- parse ---- */

/**
 * Read an export into Peak workouts, WITHOUT touching state — the caller shows the summary
 * for confirmation first. Nothing here throws on a bad row: a history of several thousand
 * sets will contain oddities, and losing the file over one of them helps nobody. Bad rows
 * are counted and reported instead.
 *
 * Weights come out in kg. A row that names its unit (FitNotes writes one next to every
 * set, Hevy and FitNotes iOS have a kg or lbs column) is converted on its own, so a history
 * recorded partly in lb and partly in kg comes out right. A file that says nothing (Strong)
 * is read in `assume`; `askUnit` is then true so the caller can ask which it is.
 */
export function parseWorkoutCSV(text, { assume = 'kg' } = {}) {
  const rows = parseCSV(text)
  if (rows.length < 2) return { error: 'empty' }
  const map = mapHeader(rows[0])
  const source = detectSource(rows[0])
  const sourceId = SOURCE_ID[source] || 'csv'
  const dateCol = map.date !== undefined ? 'date' : map.startTime !== undefined ? 'startTime' : null
  if (!dateCol || map.exercise === undefined) return { error: 'unrecognised' }
  // Strong has both: Seconds is the set's own time and Duration the whole workout's.
  // Everywhere else a Time column is per set (FitNotes).
  const sessionTime = map.seconds !== undefined && map.time !== undefined

  const resolved = new Map()          // exercise name key -> dataset id | null, resolved once
  const byDate = new Map()
  const matchedNames = new Set()
  const unmatched = new Map()         // name key -> the first spelling the file used
  let sets = 0, skipped = 0, warmups = 0
  let sawLb = false, sawKg = false, sawBare = false

  const cell = (r, f) => (map[f] === undefined ? '' : String(r[map[f]] ?? '').trim())

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]
    const name = cell(r, 'exercise')
    const when = parseWhen(cell(r, dateCol))
    if (!name || !when || !realDay(when.d)) { skipped++; continue }
    // Strong writes the rest between sets as rows of their own
    if (/rest/i.test(cell(r, 'setOrder'))) { skipped++; continue }

    // explicit kg/lb columns beat a generic column plus a unit column
    let w = 0, rowUnit = ''
    if (map.weightKg !== undefined && cell(r, 'weightKg')) { w = num(cell(r, 'weightKg')); rowUnit = 'kg' }
    else if (map.weightLb !== undefined && cell(r, 'weightLb')) { w = num(cell(r, 'weightLb')); rowUnit = 'lb' }
    else {
      w = num(cell(r, 'weight'))
      const u = cell(r, 'weightUnit').toLowerCase()
      rowUnit = u.startsWith('lb') ? 'lb' : u.startsWith('kg') ? 'kg' : ''
    }
    w = Math.max(0, w)
    if (w) {
      if (rowUnit === 'lb') sawLb = true
      else if (rowUnit === 'kg') sawKg = true
      else sawBare = true
    }

    const reps = Math.max(0, Math.round(num(cell(r, 'reps'))))
    const secs = map.seconds !== undefined ? Math.max(0, Math.round(num(cell(r, 'seconds')))) : toSeconds(cell(r, 'time'))
    const km = Math.max(0, map.distanceKm !== undefined && cell(r, 'distanceKm')
      ? num(cell(r, 'distanceKm'))
      : toKm(cell(r, 'distance'), cell(r, 'distanceUnit')))
    if (!w && !reps && !secs && !km) { skipped++; continue }
    const warm = /warm/i.test(cell(r, 'setType')) || /^w$/i.test(cell(r, 'setOrder'))
    if (warm) warmups++

    const key = keyOf(name) || name.toLowerCase()
    let id = resolved.get(key)
    if (id === undefined) { id = matchExercise(name); resolved.set(key, id) }
    if (id) matchedNames.add(name)
    else if (!unmatched.has(key)) unmatched.set(key, name.slice(0, 80))

    // `u` carries the row's own unit into the conversion pass below and is dropped there —
    // it never reaches the stored set.
    const set = { w, r: reps, done: true, u: rowUnit }
    // time and distance only where there are no reps: FitNotes fills Time on a held or cardio
    // set, and a rep set's stopwatch reading is not something Peak has a place for
    if (!reps && secs) set.sec = secs
    if (!reps && km) set.km = r2(km)
    if (warm) set.warm = 1

    let day = byDate.get(when.d)
    if (!day) {
      day = { ex: new Map(), name: '', start: when.t, end: null, dur: 0 }
      byDate.set(when.d, day)
    }
    if (!day.name) day.name = cell(r, 'workoutName').slice(0, 60)
    if (day.start == null && when.t != null) day.start = when.t
    if (map.endTime !== undefined) { const e = parseWhen(cell(r, 'endTime')); if (e && e.t != null) day.end = e.t }
    else if (sessionTime && !day.dur && /[hm:]/i.test(cell(r, 'time'))) day.dur = toSeconds(cell(r, 'time'))
    const ek = id || 'n:' + key
    if (!day.ex.has(ek)) day.ex.set(ek, id ? { id, sets: [] } : { id: null, name: unmatched.get(key), sets: [] })
    day.ex.get(ek).sets.push(set)
    sets++
  }

  // A row without its own unit follows the file's; a file that says nothing is read in `assume`.
  const fileUnit = sawLb && !sawKg ? 'lb' : sawKg && !sawLb ? 'kg' : ''
  const mixedUnits = sawLb && sawKg
  const bare = fileUnit || (assume === 'lb' ? 'lb' : 'kg')
  const kgOf = s => ((s.u || bare) === 'lb' ? lbToKg(s.w) : r2(s.w))

  const dates = [...byDate.keys()].sort()
  const workouts = dates.map(d => {
    const day = byDate.get(d)
    const entries = [...day.ex.values()].map(e => {
      const slot = e.id ? slotOfEx(e.id) : null
      const ss = e.sets.map(({ u, ...s }) => ({ ...s, w: kgOf({ w: s.w, u }) }))
      // held or cardio work: no reps anywhere, only time (the guided workout marks its holds the same way)
      const timed = ss.every(x => !x.r) && ss.some(x => x.sec) ? { timed: true } : {}
      return e.id ? { id: e.id, ...(slot ? { slot } : {}), ...timed, sets: ss } : { id: null, name: e.name, ...timed, sets: ss }
    })
    const w = { id: 'iw' + uid(), d, name: day.name || 'Imported', session: null, imported: sourceId, entries }
    // Only a clock the file actually had: an imported day without one has no start or end.
    if (day.start != null) {
      const [y, m, dd] = d.split('-').map(Number)
      w.start = new Date(y, m - 1, dd).getTime() + day.start
      const end = day.end != null ? new Date(y, m - 1, dd).getTime() + day.end : day.dur ? w.start + day.dur * 1000 : 0
      if (end > w.start) w.end = end
      else if (day.end != null && day.end < day.start) w.end = end + 86400000      // finished after midnight
    }
    return w
  })

  return {
    kind: 'workouts', source, sourceId, workouts,
    // distinct library exercises behind the matched rows — the summary calls this
    // "exercises matched", and counting rows there made three exercises read as five
    matched: new Set([...resolved.values()].filter(Boolean)).size,
    matchedNames: [...matchedNames].sort(),
    unmatchedNames: [...unmatched.values()].sort(),
    sets, skipped, warmups,
    fileUnit, mixedUnits, askUnit: sawBare && !fileUnit, assumed: bare,
    converted: sawLb || (sawBare && bare === 'lb'),
    from: dates[0] || null, to: dates[dates.length - 1] || null,
  }
}

/* ------------------------------------------------------- body weight ------ */

const HEALTH_MARK = 'HKQuantityTypeIdentifierBodyMass'
// the range Peak's own weight form accepts; anything else is a typo or a different quantity
const BW_OK = kg => kg >= 40 && kg <= 200

/**
 * Body-weight history from Apple Health, or any CSV with a date and a weight.
 *
 * Health's own export is one big `export.xml` — often several hundred MB, nearly all of
 * it step counts and heart rate. Building a DOM would blow up the tab, so the body-mass
 * records are pulled out with a scan instead. Health writes weights in the unit the
 * phone is set to and labels each record, so the unit is read per record.
 * Comes out in kg, one value per day (the last weigh-in of the day).
 */
export function parseBodyweight(text, { assume = 'kg' } = {}) {
  const s = String(text)
  const out = new Map()          // iso date -> weight as written (the day's last record wins)
  const unitOf = new Map()       // iso date -> the unit that record named
  let fileUnit = '', source = 'CSV', sourceId = 'csv', askUnit = false

  // markup is a Health export (or nothing usable), never a CSV
  if (s.includes(HEALTH_MARK) || /^\uFEFF?\s*</.test(s)) {
    source = 'Apple Health'; sourceId = 'apple-health'
    const re = /<Record[^>]*type="HKQuantityTypeIdentifierBodyMass"[^>]*>/g
    let m
    while ((m = re.exec(s))) {
      const tag = m[0]
      const val = /value="([\d.]+)"/.exec(tag)
      const dt = /startDate="([^"]+)"/.exec(tag) || /creationDate="([^"]+)"/.exec(tag)
      const u = /unit="([^"]+)"/.exec(tag)
      if (!val || !dt) continue
      const when = parseWhen(dt[1])
      if (!when || !realDay(when.d)) continue
      const ru = u ? (/lb/i.test(u[1]) ? 'lb' : /^st/i.test(u[1]) ? 'st' : 'kg') : ''
      if (ru) fileUnit = ru
      out.set(when.d, parseFloat(val[1]))
      unitOf.set(when.d, ru)
    }
  } else {
    const rows = parseCSV(s)
    if (rows.length < 2) return { error: 'empty' }
    const map = mapHeader(rows[0])
    // a weight-only CSV: whichever weight column it has
    const wCol = map.weightKg ?? map.weightLb ?? map.weight
    const dCol = map.date ?? map.startTime
    if (wCol === undefined || dCol === undefined) return { error: 'unrecognised' }
    if (map.weightKg !== undefined) fileUnit = 'kg'
    else if (map.weightLb !== undefined) fileUnit = 'lb'
    else askUnit = true
    for (let i = 1; i < rows.length; i++) {
      const when = parseWhen(String(rows[i][dCol] ?? ''))
      const w = num(rows[i][wCol])
      if (!when || !realDay(when.d) || !w) continue
      out.set(when.d, w)
    }
  }

  const bare = fileUnit || (assume === 'lb' ? 'lb' : 'kg')
  let converted = false
  const kgOf = d => {
    const u = unitOf.get(d) || bare, w = out.get(d)
    if (u !== 'kg') converted = true
    return Math.round(w * (u === 'lb' ? LB_TO_KG : u === 'st' ? 6.35029318 : 1) * 10) / 10
  }
  const weights = [...out.keys()].sort().map(d => ({ d, kg: kgOf(d) })).filter(x => BW_OK(x.kg))
  if (!weights.length) return { error: sourceId === 'csv' ? 'unrecognised' : 'nothing' }
  return {
    kind: 'bodyweight', source, sourceId, weights,
    fileUnit, askUnit, assumed: bare, converted,
    from: weights[0].d, to: weights[weights.length - 1].d,
  }
}

/** Sniff the text and parse it as whatever it is. */
export function parseImport(text, opts) {
  const s = String(text)
  if (s.includes('HKQuantityTypeIdentifier') || /^\s*</.test(s)) return parseBodyweight(s, opts)
  const asWorkouts = parseWorkoutCSV(s, opts)
  if (!asWorkouts.error) return asWorkouts.workouts.length ? asWorkouts : { error: 'nothing' }
  const asWeights = parseBodyweight(s, opts)
  return asWeights.error ? asWorkouts : asWeights
}

/* ---------------------------------------------------------------- files --- */

const CSV_MAX = 40 * 1024 * 1024     // a decade of sets is a few MB; past this it is not a set log
const TAG_MAX = 4096

// Pull the body-mass <Record> tags out of a Health export chunk by chunk, so a 700 MB
// export.xml never has to exist as one string. Returns the tags joined, ready for parseBodyweight.
async function scanHealth(file) {
  const dec = new TextDecoder()
  const reader = file.stream().getReader()
  const tags = []
  let tail = ''
  for (;;) {
    const { done, value } = await reader.read()
    const s = tail + (done ? dec.decode() : dec.decode(value, { stream: true }))
    const re = /<Record[^>]*type="HKQuantityTypeIdentifierBodyMass"[^>]*>/g
    let m, end = 0
    while ((m = re.exec(s))) { tags.push(m[0]); end = re.lastIndex }
    // whatever follows the last '>' may be the start of a tag cut by the chunk boundary
    tail = s.slice(Math.max(end, s.lastIndexOf('>') + 1)).slice(-TAG_MAX)
    if (done) break
  }
  return tags.join('\n')
}

/**
 * Read a chosen file and parse it. Resolves to a parse result, or to {error} with one of
 *   'zip' | 'big' | 'unreadable' | 'empty' | 'unrecognised' | 'nothing'.
 * The result carries `text` (the CSV text, or the few Health records that mattered) so the
 * caller can parse again with another `assume` unit without reading the file twice.
 */
export async function readImportFile(file, opts) {
  try {
    const name = String(file.name || '').toLowerCase()
    if (name.endsWith('.zip') || /zip/.test(file.type || '')) return { error: 'zip' }
    const head = await file.slice(0, 2048).text()
    let text
    if (/^﻿?\s*</.test(head)) {
      text = await scanHealth(file)
      if (!text) return { error: 'nothing' }
    } else {
      if (file.size > CSV_MAX) return { error: 'big' }
      text = await file.text()
    }
    const parsed = parseImport(text, opts)
    return parsed.error ? parsed : { ...parsed, text }
  } catch {
    return { error: 'unreadable' }
  }
}

/** What to tell the person for each error code. */
export const IMPORT_ERRORS = {
  zip: 'That is a zip archive. Unzip it first, then choose the CSV inside it (for Apple Health: export.xml).',
  big: 'That file is too large to be a workout export.',
  unreadable: 'That file could not be read. Export it again and try once more.',
  empty: 'That file is empty.',
  unrecognised: 'The columns in that file are not recognised. It needs a date, an exercise name and weight, reps or time. FitNotes, Strong and Hevy exports work as they are.',
  nothing: 'There is nothing to import in that file: no sets, and no body-weight records.',
}

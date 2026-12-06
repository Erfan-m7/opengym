// Seeded states for tests. Dates are relative to the (possibly faked) current day, so freeze the
// clock first: vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 30, 12)).
import { replaceState } from '../store.js'
import { setPerson, draft, goLive } from '../engine/commands.js'
import v14raw from './fixture-v14.json' with { type: 'json' }

// A realistic, imperfect 22-year-old over the 21 days before today: weekend late nights, protein
// misses, Friday drinks, lifts on Monday, Wednesday and Friday. offset shifts "today" by that many days.
export function threeWeeks(offset = 0) {
  const day = n => { const x = new Date(); x.setDate(x.getDate() + offset - n); return x }
  const k = n => { const x = day(n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0') }
  const s = {
    v: 3, updated: Date.now(), setup: true, started: k(21), profile: {kg: 70, cm: 180, bed: '23:00', wake: '07:00'},
    areas: ['sleep', 'train', 'fuel'], goals: {}, plans: {}, log: {}, once: ['bp'], w: {}, sleep: {}, lifts: {}, ex: {},
    goal: 'Bench 60 kg for 8 by March', reviewed: ''
  }
  for (let i = 1; i <= 21; i++) {
    const dow = day(i).getDay(), wkend = dow === 0 || dow === 6, key = k(i)
    s.sleep[key] = {b: wkend ? '01:10' : (i % 4 ? '23:15' : '23:50'), w: wkend ? '09:20' : '07:05'}
    s.w[key] = +(70.2 + (21 - i) * 0.03 + ((i * 7) % 5) * 0.08).toFixed(1)
    const lift = [1, 3, 5].includes(dow)
    s.log[key] = {
      mood: wkend ? 4 : (i % 5 ? 3 : 2), energy: wkend ? 3 : (s.sleep[key].b === '23:50' ? 2 : 4),
      train: lift ? 'lift' : (dow === 6 ? 'sport' : 'rest'),
      steps: lift ? 3 : 2, protein: i % 3 ? 1 : 2, veg: i % 2 ? 1 : 2, crea: i % 3 ? 1 : 0, caf: i % 4 ? 1 : 2, phone: i % 3 ? 1 : 0,
      drinks: dow === 5 ? 6 : (dow === 6 ? 3 : 0)
    }
    if (lift) {
      s.lifts[key] = {
        squat: {ex: 'Back squat', kg: 55 + Math.floor((21 - i) / 4) * 2.5, reps: 8, sets: 3},
        push: {ex: 'Bench press', kg: 45, reps: 8, sets: 3},
        pull: {ex: 'Pull-up', kg: 0, reps: 6 + Math.floor((21 - i) / 7), sets: 3}
      }
    }
  }
  return s
}

// A state saved by build 14 of the prototype (2026-11-09 to 2026-11-29), as it sat in localStorage.
export function v14() { return JSON.parse(JSON.stringify(v14raw)) }

// Make raw the live state without touching localStorage. Returns the normalized state.
export function seed(raw) { return replaceState(raw, {persist: false}) }

// A complete person for engine tests: a 22-year-old 70 kg man leaning out, office hours 09:00 to
// 17:00 with a 30-minute commute, three training days, 20 minutes of reading in the evening.
export const PERSON = {body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}}

// Seed a state (default: three weeks of logs) and take the engine live for a person.
// Returns the result of goLive().
export function startEngine(person = {}, raw = threeWeeks()) {
  seed(raw)
  setPerson({...PERSON, ...person})
  draft()
  return goLive()
}

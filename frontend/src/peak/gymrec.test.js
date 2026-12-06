import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, setL, setToast, HABITS, VERDICTS } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { EXIDX } from '../lib/exercises.js'
import { loadOf, musclesOf } from '../lib/muscles.js'
import { parseRx } from './workout.js'
import {
  GOALS, EQUIPS, LEVELS, EQUIP_OK, GROUPS, GOAL_GROUPS, MAJOR, MUSCLE_EX, ISOLATION, PLAIN, plainName,
  fitsEquip, rxFor, pickOf, kindOfEx, rxForEx,
  guessGoal, guessEquip, guessLevel, liftDays, gymPrefs, actGymPrefs,
  weekItems, weekLoad, stalledLifts, recommend,
  picksOf, pickedIn, actPick, actUnpick, pickSessions, pickedTxt, pickHow,
} from './gymrec.js'
import { LIFT_EX } from './gymmap.js'
import { actProgram } from './gym.js'
import { buildProgram } from './mentor/program.js'

const K = '2026-11-30'
const D = n => {
  const d = new Date(2026, 10, 30 - n)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
const flush = () => { for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k] }
const prefs = (goal, equip, level) => { state.gym.goal = goal; state.gym.equip = equip; state.gym.level = level }
const ids = g => g.items.map(x => x.id)

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
  toasts = []
  setToast((msg, opts) => toasts.push([msg, opts]))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('the curated exercises', () => {
  it('all exist in the library and fit the equipment they are listed for', () => {
    let n = 0
    for (const [gid, G] of Object.entries(GROUPS)) {
      for (const [equip] of EQUIPS) {
        const list = G.ex[equip]
        expect(list.length, `${gid}/${equip}`).toBeGreaterThanOrEqual(3)
        expect(new Set(list.map(x => x.id)).size, `${gid}/${equip} has a duplicate`).toBe(list.length)
        // beginners and Recover days need something lighter in every list
        expect(list.some(x => x.easy), `${gid}/${equip} has no easy option`).toBe(true)
        for (const x of list) {
          const ex = EXIDX[x.id]
          expect(ex, `${gid}/${equip} ${x.id}`).toBeTruthy()
          expect(fitsEquip(ex, equip), `${gid}/${equip} ${x.id} ${ex.n} is ${ex.eq}`).toBe(true)
          n++
        }
      }
    }
    expect(n).toBeGreaterThan(90)
  })

  it('keeps cardio, holds and stretches in the groups meant for them', () => {
    for (const G of Object.values(GROUPS)) {
      for (const [equip] of EQUIPS) {
        for (const x of G.ex[equip]) {
          const ex = EXIDX[x.id]
          if (G.kind === 'cond') {
            expect(ex.bp, ex.n).toBe('cardio')
            expect(['steady', 'interval'], ex.n).toContain(x.kind)
          } else if (G.kind === 'mob') expect(x.kind, ex.n).toBe('stretch')
          else if (G.kind === 'lift') expect(x.kind, ex.n).toBe('lift')
          else expect(['lift', 'hold'], ex.n).toContain(x.kind)
        }
      }
    }
  })

  it('offers two exercises per major muscle that really train it', () => {
    expect(Object.keys(MUSCLE_EX).sort()).toEqual(MAJOR.slice().sort())
    for (const m of MAJOR) {
      for (const [equip] of EQUIPS) {
        const list = MUSCLE_EX[m][equip]
        expect(list, `${m}/${equip}`).toHaveLength(2)
        for (const x of list) {
          const ex = EXIDX[x.id]
          expect(ex, `${m}/${equip} ${x.id}`).toBeTruthy()
          expect(fitsEquip(ex, equip), `${m}/${equip} ${ex.n} is ${ex.eq}`).toBe(true)
          expect(musclesOf(ex)[m], `${ex.n} does not train ${m}`).toBeGreaterThan(0)
        }
      }
    }
  })

  it('gives every goal groups that exist', () => {
    expect(Object.keys(GOAL_GROUPS)).toEqual(GOALS.map(g => g[0]))
    for (const list of Object.values(GOAL_GROUPS)) for (const id of list) expect(GROUPS[id], id).toBeTruthy()
    expect(GOAL_GROUPS.lean).toContain('cond')
    expect(GOAL_GROUPS.fitness).toEqual(expect.arrayContaining(['cond', 'hips']))
    expect(GOAL_GROUPS.mobility.slice(0, 2)).toEqual(['hips', 'upper'])
  })
})

describe('the tables the program generator reads', () => {
  it('has isolation work for every equipment choice, each training the muscle it is listed under', () => {
    expect(Object.keys(ISOLATION)).toEqual(['quads', 'hams', 'calves', 'chest', 'side', 'rear', 'biceps', 'triceps'])
    for (const [key, G] of Object.entries(ISOLATION)) {
      expect(MAJOR, key).toContain(G.muscle)
      for (const [equip] of EQUIPS) {
        const list = G.ex[equip]
        expect(list.length, `${key}/${equip}`).toBeGreaterThanOrEqual(2)
        expect(new Set(list.map(x => x.id)).size, `${key}/${equip} has a duplicate`).toBe(list.length)
        for (const x of list) {
          const ex = EXIDX[x.id]
          expect(ex, `${key}/${equip} ${x.id}`).toBeTruthy()
          expect(fitsEquip(ex, equip), `${key}/${equip} ${ex.n} is ${ex.eq}`).toBe(true)
          expect(musclesOf(ex)[G.muscle], `${ex.n} does not train ${G.muscle}`).toBeGreaterThan(0)
          expect(x.kind, ex.n).toBe('lift')
        }
        // the first one is the one a program reaches for: it has to train that muscle first
        expect(musclesOf(EXIDX[list[0].id])[G.muscle], `${key}/${equip} ${EXIDX[list[0].id].n}`).toBe(1)
      }
    }
  })

  it('has a plain name for every curated exercise', () => {
    const ids = new Set()
    for (const G of [...Object.values(GROUPS), ...Object.values(MUSCLE_EX).map(ex => ({ ex })), ...Object.values(ISOLATION)]) {
      for (const [equip] of EQUIPS) for (const x of G.ex[equip]) ids.add(x.id)
    }
    expect(ids.size).toBeGreaterThan(100)
    for (const id of ids) expect(plainName(id), `${id} ${EXIDX[id].n}`).toBeTruthy()
    // no name for an exercise nobody lists, and none that hides one of Peak's own lift names
    for (const id of Object.keys(PLAIN)) {
      expect(ids.has(id), `${id} ${PLAIN[id]}`).toBe(true)
      expect(Object.values(LIFT_EX), PLAIN[id]).not.toContain(id)
    }
    expect(new Set(Object.values(PLAIN)).size).toBe(Object.keys(PLAIN).length)
    expect(plainName('0043')).toBe('Back squat')
    expect(plainName('0586')).toBe('Lying leg curl')
    expect(plainName('9999')).toBe('')
  })

  it('marks the small moves that are never a movement’s main lift', () => {
    const small = Object.entries(GROUPS).flatMap(([gid, G]) => EQUIPS.flatMap(([equip]) => G.ex[equip].filter(x => x.small).map(x => `${gid}/${equip} ${plainName(x.id)}`)))
    expect(small).toEqual([
      'hinge/gym Lying leg curl', 'hinge/gym Back extension',
      'press/gym Lateral raise', 'press/dumbbells Lateral raise', 'press/home Band lateral raise',
    ])
    // what is left can carry a session: two or more real lifts per movement and equipment
    for (const slot of ['squat', 'hinge', 'push', 'pull', 'press']) {
      for (const [equip] of EQUIPS) expect(GROUPS[slot].ex[equip].filter(x => !x.small).length, `${slot}/${equip}`).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('fitsEquip', () => {
  it('filters by the library’s equipment field', () => {
    expect(EQUIP_OK.gym).toBe(null)
    expect(fitsEquip(EXIDX['0043'], 'gym')).toBe(true)          // barbell squat
    expect(fitsEquip(EXIDX['0043'], 'dumbbells')).toBe(false)
    expect(fitsEquip(EXIDX['1760'], 'dumbbells')).toBe(true)    // goblet squat
    expect(fitsEquip(EXIDX['1760'], 'home')).toBe(false)
    expect(fitsEquip(EXIDX['0662'], 'home')).toBe(true)         // push-up
    expect(fitsEquip(EXIDX['1254'], 'home')).toBe(true)         // band bench press
    expect(fitsEquip(EXIDX['1254'], 'dumbbells')).toBe(false)
    expect(fitsEquip(null, 'gym')).toBe(false)
    expect(fitsEquip(EXIDX['0043'], 'garage')).toBe(false)
  })
})

describe('rxFor', () => {
  const lift = { kind: 'lift', high: false }
  it('fits sets, reps and rest to the goal and level', () => {
    expect(rxFor(lift, 'muscle', 'regular')).toEqual({ sets: 3, lo: 8, hi: 12, unit: 'reps', each: false, rest: '90 s', txt: '3 × 8–12' })
    expect(rxFor(lift, 'muscle', 'new').txt).toBe('2 × 8–12')
    expect(rxFor(lift, 'strength', 'regular')).toMatchObject({ txt: '4 × 4–6', rest: '2–3 min' })
    expect(rxFor(lift, 'strength', 'new')).toMatchObject({ txt: '3 × 6–8', rest: '2 min' })
    expect(rxFor(lift, 'lean', 'regular').txt).toBe('3 × 8–12')
    expect(rxFor(lift, 'fitness', 'regular').txt).toBe('3 × 10–15')
    expect(rxFor(lift, 'mobility', 'regular').txt).toBe('2 × 10–15')
  })

  it('keeps moves that cannot be loaded heavy at moderate reps under the strength goal', () => {
    expect(rxFor({ kind: 'lift', high: true }, 'strength', 'regular').txt).toBe('3 × 8–12')
    expect(rxFor({ kind: 'lift', high: true }, 'muscle', 'regular').txt).toBe('3 × 8–12')
  })

  it('times holds, cardio and stretches', () => {
    expect(rxFor({ kind: 'hold' }, 'muscle', 'regular')).toMatchObject({ txt: '3 × 30–45 s', unit: 's', rest: '60 s' })
    expect(rxFor({ kind: 'hold' }, 'muscle', 'new').txt).toBe('2 × 20–30 s')
    expect(rxFor({ kind: 'steady' }, 'lean', 'regular')).toMatchObject({ txt: '20–30 min, steady', unit: 'min', sets: 1 })
    expect(rxFor({ kind: 'steady' }, 'lean', 'new').txt).toBe('10–15 min, steady')
    expect(rxFor({ kind: 'interval' }, 'fitness', 'regular')).toMatchObject({ txt: '6 × 30 s hard', rest: '60 s easy' })
    expect(rxFor({ kind: 'stretch' }, 'mobility', 'new')).toMatchObject({ txt: '2 × 30 s each side', each: true, rest: '' })
  })

  it('drops a set on a Recover day, never below two, and shortens steady cardio', () => {
    expect(rxFor(lift, 'muscle', 'regular', true).txt).toBe('2 × 8–12')
    expect(rxFor(lift, 'strength', 'regular', true).txt).toBe('3 × 4–6')
    expect(rxFor(lift, 'muscle', 'new', true).txt).toBe('2 × 8–12')
    expect(rxFor({ kind: 'steady' }, 'lean', 'regular', true).txt).toBe('10–15 min, steady')
    expect(rxFor({ kind: 'interval' }, 'fitness', 'regular', true).txt).toBe('5 × 30 s hard')
  })
})

describe('pickOf', () => {
  it('stores sets and reps as the workout builder reads them, plus seconds for timed work', () => {
    expect(pickOf('0043', rxFor({ kind: 'lift' }, 'muscle', 'regular'))).toEqual({ id: '0043', sets: 3, reps: '8–12', rx: '3 × 8–12' })
    expect(pickOf('2135', rxFor({ kind: 'hold' }, 'muscle', 'regular'))).toEqual({ id: '2135', sets: 3, reps: '30–45 s', sec: 30, rx: '3 × 30–45 s' })
    expect(pickOf('1511', rxFor({ kind: 'stretch' }, 'mobility', 'new'))).toEqual({ id: '1511', sets: 2, reps: '30 s each side', sec: 30, rx: '2 × 30 s each side' })
    expect(pickOf('0630', rxFor({ kind: 'interval' }, 'fitness', 'regular'))).toEqual({ id: '0630', sets: 6, reps: '30 s', sec: 30, rx: '6 × 30 s hard' })
    expect(pickOf('0685', rxFor({ kind: 'steady' }, 'lean', 'regular'))).toEqual({ id: '0685', sets: 1, reps: '1200 s', sec: 1200, rx: '20–30 min, steady' })
  })

  it('writes picks the workout builder can parse', () => {
    for (const kind of ['lift', 'hold', 'stretch', 'interval', 'steady']) {
      const p = pickOf('x', rxFor({ kind }, 'muscle', 'regular'))
      const rx = parseRx(`${p.sets} × ${p.reps}`)
      expect(rx, kind).toBeTruthy()
      expect(rx.sets, kind).toBe(p.sets)
      expect(rx.timed, kind).toBe(kind !== 'lift')
    }
  })
})

describe('kindOfEx and rxForEx', () => {
  it('reads the kind of movement from the library entry', () => {
    expect(kindOfEx(EXIDX['0043'])).toBe('lift')
    expect(kindOfEx(EXIDX['0685'])).toBe('steady')      // run
    expect(kindOfEx(EXIDX['1160'])).toBe('interval')    // burpee
    expect(kindOfEx(EXIDX['1511'])).toBe('stretch')     // hamstring stretch
    expect(kindOfEx(EXIDX['2135'])).toBe('hold')        // weighted front plank
    expect(kindOfEx(null)).toBe('lift')
  })

  it('prescribes any library exercise for the current goal and level', () => {
    prefs('strength', 'gym', 'regular')
    expect(rxForEx(EXIDX['0043']).txt).toBe('4 × 4–6')     // barbell: heavy
    expect(rxForEx(EXIDX['0662']).txt).toBe('3 × 8–12')    // push-up: cannot be loaded heavy
    expect(rxForEx(EXIDX['1511']).txt).toBe('2 × 30 s each side')
    prefs('muscle', 'gym', 'new')
    expect(rxForEx(EXIDX['0043']).txt).toBe('2 × 8–12')
  })
})

describe('defaults from what Peak already knows', () => {
  it('reads the goal from the lifting-goal text first', () => {
    expect(state.goal).toBe('Bench 60 kg for 8 by March')
    expect(guessGoal()).toBe('strength')
    state.goal = 'Lose fat before summer'
    expect(guessGoal()).toBe('lean')
    state.goal = 'Put on muscle'
    expect(guessGoal()).toBe('muscle')
    state.goal = 'Touch my toes, less stiff'
    expect(guessGoal()).toBe('mobility')
    state.goal = 'Run 5 km'
    expect(guessGoal()).toBe('fitness')
    state.goal = 'Pull-up 12 reps'
    expect(guessGoal()).toBe('strength')
  })

  it('falls back to the Training goal and the areas in use', () => {
    state.goal = ''
    expect(guessGoal()).toBe('muscle')            // lifts are logged
    state.goals.train = 'cardio'
    expect(guessGoal()).toBe('fitness')
    state.goals.train = 'steps'
    expect(guessGoal()).toBe('fitness')
    state.goals.train = 'lift3'
    state.lifts = {}
    expect(guessGoal()).toBe('muscle')
    delete state.goals.train
    state.areas = ['sleep', 'fuel']
    expect(guessGoal()).toBe('muscle')            // eating to grow
    state.areas = ['sleep', 'focus']
    expect(guessGoal()).toBe('fitness')           // not working on training at all
    state.areas = ['sleep', 'train']
    expect(guessGoal()).toBe('muscle')
  })

  it('guesses equipment and level from the lift log', () => {
    expect(guessEquip()).toBe('gym')
    expect(liftDays()).toBe(9)
    expect(guessLevel()).toBe('regular')
    state.lifts = { [D(2)]: { squat: { ex: 'Goblet squat', kg: 20, reps: 10, sets: 3 }, push: { ex: 'Push-up', kg: 0, reps: 12, sets: 3 } } }
    expect(guessEquip()).toBe('dumbbells')
    expect(guessLevel()).toBe('new')
    state.gym.workouts = [1, 2, 3, 4, 5, 6, 7].map(i => ({ id: 'w' + i, d: D(10 + i), entries: [] }))
    expect(liftDays()).toBe(8)
    expect(guessLevel()).toBe('regular')
    state.lifts = {}
    state.gym.workouts = []
    expect(guessEquip()).toBe('gym')
  })
})

describe('gymPrefs and actGymPrefs', () => {
  it('reports the guesses until all three are chosen', () => {
    expect(gymPrefs()).toEqual({
      set: false, goal: 'strength', equip: 'gym', level: 'regular',
      goalT: 'Get stronger', equipT: 'Full gym', levelT: 'Training regularly',
    })
    expect(actGymPrefs({ goal: 'lean', equip: 'home' })).toEqual({ ok: true })
    expect(gymPrefs()).toMatchObject({ set: false, goal: 'lean', equip: 'home', level: 'regular' })
    actGymPrefs({ level: 'new' })
    expect(gymPrefs()).toMatchObject({ set: true, goal: 'lean', equip: 'home', level: 'new', goalT: 'Lose fat, keep muscle', equipT: 'Bodyweight and bands', levelT: 'New to lifting' })
    expect(state.gym).toMatchObject({ goal: 'lean', equip: 'home', level: 'new' })
  })

  it('ignores values it does not know', () => {
    actGymPrefs({ goal: 'huge', equip: 'yacht', level: 'pro' })
    expect(state.gym.goal).toBeUndefined()
    expect(state.gym.equip).toBeUndefined()
    expect(state.gym.level).toBeUndefined()
    expect(LEVELS.map(l => l[0])).toEqual(['new', 'regular'])
  })
})

describe('the last 7 days', () => {
  it('turns the lift log into library ids and set counts', () => {
    // the seeded week has sessions on Wednesday and Friday
    expect(weekItems(K)).toEqual([
      { id: '0043', sets: 3 }, { id: '0025', sets: 3 }, { id: '0652', sets: 3 },
      { id: '0043', sets: 3 }, { id: '0025', sets: 3 }, { id: '0652', sets: 3 },
    ])
    const w = weekLoad(K, loadOf)
    expect(w.trained).toBe(true)
    expect(w.days).toBe(2)
    expect(w.load.chest).toBe(6)
    expect(w.load.gluteal).toBe(6)
    expect(w.load.triceps).toBeCloseTo(2.4)
    expect(w.missed).toEqual([])
    expect(w.missedTxt).toBe('Every major muscle got some work in the last 7 days.')
  })

  it('names the major muscles with no sets', () => {
    state.lifts = { [D(1)]: { push: { ex: 'Bench press', kg: 50, reps: 8, sets: 3 } } }
    const w = weekLoad(K, loadOf)
    expect(w.missed).toEqual(['quadriceps', 'gluteal', 'hamstring', 'upper-back', 'abs', 'biceps', 'calves'])
    expect(w.worked).toEqual(['chest', 'deltoids', 'triceps'])
    expect(w.missedTxt).toBe('No sets for quads, glutes, hamstrings, upper back, abs, biceps and calves in the last 7 days.')
  })

  it('has no gap to point at when nothing was trained', () => {
    state.lifts = { [D(9)]: { push: { ex: 'Bench press', kg: 50, reps: 8, sets: 3 } } }
    const w = weekLoad(K, loadOf)
    expect(w).toMatchObject({ trained: false, days: 0, missed: [], missedTxt: 'Nothing logged in the last 7 days.' })
  })

  it('counts a finished or imported workout instead of that day’s lift rows', () => {
    state.lifts = { [D(1)]: { push: { ex: 'Bench press', kg: 50, reps: 8, sets: 3 } } }
    state.gym.workouts = [{
      id: 'w1', d: D(1), name: 'Session A', session: 'A',
      entries: [
        { id: '0025', slot: 'push', sets: [{ w: 50, r: 8, done: true }, { w: 50, r: 8, done: true }, { w: 50, r: 6, done: false }] },
        { id: '0334', sets: [{ w: 8, r: 12, done: true }] },                 // lateral raise
        { id: null, name: 'Mystery machine', sets: [{ w: 30, r: 10, done: true }] },
        { id: null, slot: 'squat', name: 'High-bar squat', sets: [{ w: 60, r: 5, done: true }] },
      ],
    }, { id: 'w0', d: D(20), entries: [{ id: '0032', sets: [{ w: 100, r: 5, done: true }] }] }]
    expect(weekItems(K)).toEqual([{ id: '0025', sets: 2 }, { id: '0334', sets: 1 }, { id: '0043', sets: 1 }])
    expect(weekLoad(K, loadOf).days).toBe(1)
  })

  it('names no gap without muscle data', () => {
    expect(weekLoad(K)).toMatchObject({ load: {}, trained: true, days: 2, missed: [], missedTxt: '' })
    state.lifts = { [D(1)]: { push: { ex: 'Bench press', kg: 50, reps: 8, sets: 3 } } }
    expect(recommend(K).groups[0].id).not.toBe('missed')
  })
})

describe('recommend', () => {
  it('returns two or three fitting exercises per group for every combination', () => {
    state.lifts = {}
    for (const [goal] of GOALS) for (const [equip] of EQUIPS) for (const [level] of LEVELS) {
      prefs(goal, equip, level)
      const r = recommend(K, { loadOf })
      expect(r.groups.map(g => g.id), `${goal}/${equip}/${level}`).toEqual(GOAL_GROUPS[goal])
      for (const g of r.groups) {
        const tag = `${goal}/${equip}/${level}/${g.id}`
        expect(g.items.length, tag).toBeGreaterThanOrEqual(2)
        expect(g.items.length, tag).toBeLessThanOrEqual(3)
        expect(g.title && g.why, tag).toBeTruthy()
        for (const x of g.items) {
          expect(fitsEquip(EXIDX[x.id], equip), `${tag} ${x.id}`).toBe(true)
          expect(x.rx.txt, tag).toBeTruthy()
          expect(x.pick).toMatchObject({ id: x.id, sets: x.rx.sets })
        }
      }
    }
  })

  it('orders for someone training regularly, and puts the easier options first for a beginner', () => {
    state.lifts = {}
    prefs('muscle', 'gym', 'regular')
    let r = recommend(K, { loadOf })
    expect(r).toMatchObject({ set: true, goal: 'muscle', equip: 'gym', level: 'regular', mode: null, notes: [] })
    expect(ids(r.groups[0])).toEqual(['0043', '0739', '1760'])      // back squat, leg press, goblet squat
    expect(r.groups[0]).toMatchObject({ id: 'squat', title: 'Squat', sub: 'Quads and glutes', rest: 'Rest 90 s', signal: null })
    expect(r.groups[0].items[0]).toMatchObject({ easy: false, rx: { txt: '3 × 8–12' }, pick: { id: '0043', sets: 3, reps: '8–12' } })
    expect(r.groups[0].why).toBe('Any rep range grows muscle when the sets are hard. Stop 1 to 2 reps short of failure.')

    prefs('muscle', 'gym', 'new')
    r = recommend(K, { loadOf })
    expect(ids(r.groups[0])).toEqual(['0739', '1760', '0043'])      // leg press and goblet squat first
    expect(r.groups[0].items[0].rx.txt).toBe('2 × 8–12')
    expect(r.notes).toEqual([{ kind: 'level', text: 'New to lifting: start lighter than you think and build load gradually. Beginners get hurt more often in the first six months.' }])
  })

  it('changes exercises with the equipment and prescriptions with the goal', () => {
    state.lifts = {}
    prefs('strength', 'dumbbells', 'regular')
    let r = recommend(K, { loadOf })
    expect(ids(r.groups[2])).toEqual(['0289', '0314', '0662'])      // dumbbell bench, incline dumbbell press, push-up
    expect(r.groups[2].items.map(x => x.rx.txt)).toEqual(['4 × 4–6', '4 × 4–6', '3 × 8–12'])
    expect(r.groups[2].rest).toBe('Rest 2–3 min')
    prefs('lean', 'home', 'regular')
    r = recommend(K, { loadOf })
    const cond = r.groups.find(g => g.id === 'cond')
    expect(ids(cond)).toEqual(['0685', '0630', '3672'])             // run, mountain climber, back and forth step
    expect(cond.items.map(x => x.rx.txt)).toEqual(['20–30 min, steady', '6 × 30 s hard', '20–30 min, steady'])
    expect(cond.why).toMatch(/43 studies/)
    prefs('mobility', 'home', 'new')
    r = recommend(K, { loadOf })
    expect(r.groups[0]).toMatchObject({ id: 'hips', title: 'Hips and legs', rest: '' })
    expect(r.groups[0].items[0].rx.txt).toBe('2 × 30 s each side')
  })

  it('leads with the muscles that got no work this week', () => {
    state.lifts = { [D(1)]: { push: { ex: 'Bench press', kg: 50, reps: 8, sets: 3 } } }
    prefs('muscle', 'gym', 'regular')
    const r = recommend(K, { loadOf })
    const g = r.groups[0]
    expect(g.id).toBe('missed')
    expect(g.title).toBe('You haven’t trained quads, glutes or hamstrings this week')
    expect(g.sub).toBe('And 4 more: upper back, abs, biceps and calves')
    expect(g.signal).toEqual({ kind: 'missed', text: 'No sets for quads, glutes, hamstrings, upper back, abs, biceps and calves in the last 7 days.' })
    expect(ids(g)).toEqual(['0739', '1409', '0586'])                 // leg press, glute bridge, leg curl
    expect(r.groups.slice(1).map(x => x.id)).toEqual(GOAL_GROUPS.muscle)

    // dumbbells: the Romanian deadlift is first for glutes and for hamstrings, and is offered once
    prefs('muscle', 'dumbbells', 'regular')
    const rd = recommend(K, { loadOf })
    expect(ids(rd.groups[0])).toEqual(['1760', '1459', '1757'])       // goblet squat, dumbbell RDL, single-leg deadlift
    for (const [goal] of GOALS) for (const [equip] of EQUIPS) {
      prefs(goal, equip, 'regular')
      const g0 = recommend(K, { loadOf }).groups[0]
      expect(g0.id).toBe('missed')
      expect(new Set(ids(g0)).size, `${goal}/${equip}`).toBe(g0.items.length)
    }
    prefs('muscle', 'gym', 'regular')

    // one muscle missed: both of its exercises
    state.lifts = { [D(1)]: {
      squat: { ex: 'Back squat', kg: 60, reps: 8, sets: 3 }, push: { ex: 'Bench press', kg: 50, reps: 8, sets: 3 },
      pull: { ex: 'Barbell row', kg: 40, reps: 8, sets: 3 },
    } }
    const r2 = recommend(K, { loadOf })
    expect(r2.week.missed).toEqual([])
    expect(r2.groups[0].id).toBe('squat')
    state.lifts = { [D(1)]: { push: { ex: 'Bench press', kg: 50, reps: 8, sets: 3 }, squat: { ex: 'Back squat', kg: 60, reps: 8, sets: 3 } } }
    prefs('muscle', 'home', 'regular')
    const r3 = recommend(K, { loadOf })
    expect(r3.week.missed).toEqual(['upper-back', 'biceps'])
    expect(r3.groups[0].title).toBe('You haven’t trained upper back or biceps this week')
    expect(ids(r3.groups[0])).toEqual(['3144', '0968'])              // band row, band curl
  })

  it('says nothing about missed muscles without muscle data or without training', () => {
    prefs('muscle', 'gym', 'regular')
    state.lifts = {}
    expect(recommend(K, { loadOf }).groups[0].id).toBe('squat')
  })

  it('puts the lighter options first and drops a set on a Recover day', () => {
    state.lifts = {}
    prefs('muscle', 'gym', 'regular')
    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    const r = recommend(K, { loadOf })
    expect(r.mode).toBe('recover')
    expect(ids(r.groups[0])).toEqual(['0739', '1760', '0043'])
    expect(r.groups[0].items.every(x => x.rx.txt === '2 × 8–12')).toBe(true)
    expect(r.groups[0].items.map(x => x.easy)).toEqual([true, true, false])
    expect(r.notes).toHaveLength(1)
    expect(r.notes[0].kind).toBe('recover')
    expect(r.notes[0].text).toMatch(/^Recover day \(5 h 30 of sleep, energy drained\): the lighter options are first and each drops a set\./)
  })

  it('offers a variation for a stalled lift', () => {
    prefs('muscle', 'gym', 'regular')
    // the seeded bench press has sat at 45 kg × 8 for every session
    expect(stalledLifts()).toEqual([
      { slot: 'push', ex: 'Bench press', at: '45 kg × 8', loaded: true },
      { slot: 'pull', ex: 'Pull-up', at: '8 reps', loaded: false },
    ])
    const r = recommend(K, { loadOf })
    const g = r.groups.find(x => x.id === 'push')
    expect(g.signal.kind).toBe('stalled')
    expect(g.signal.text).toBe('Bench press has stalled at 45 kg × 8. Your program takes 10% off and builds back; meanwhile a close variation trains the same movement.')
    expect(ids(g)).toEqual(['0289', '0577', '0047'])                 // dumbbell bench, machine press, incline bench: no barbell bench
    // bodyweight pull-ups are not deloaded by the program, so the note does not say they are
    const pull = r.groups.find(x => x.id === 'pull')
    expect(pull.signal.text).toBe('Pull-up has stalled at 8 reps. A close variation trains the same movement while the reps come back.')
    expect(ids(pull)).toEqual(['0027', '0150', '0861'])              // barbell row, lat pulldown, seated row: no pull-up
    // signal groups come before the rest, and no group appears twice
    expect(r.groups.findIndex(x => x.id === 'push')).toBeLessThan(r.groups.findIndex(x => x.id === 'squat'))
    expect(new Set(r.groups.map(x => x.id)).size).toBe(r.groups.length)
    // a goal without that movement still gets the group
    prefs('mobility', 'gym', 'regular')
    expect(recommend(K, { loadOf }).groups.map(x => x.id)).toContain('push')
  })
})

describe('reasons', () => {
  it('cite only numbers that are in the guide data', () => {
    const guide = JSON.stringify([HABITS, VERDICTS])
    for (const phrase of ['across 43 studies', '1 to 2 reps short', 'first six months', '10 or more hard sets', 'One hard set', 'two or three times a week', 'Heavier loads build more strength', 'about as much as stretching', 'higher intensities doing somewhat more']) {
      expect(guide, phrase).toContain(phrase)
    }
  })
})

describe('picks', () => {
  const squat = { id: '0043', sets: 3, reps: '8–12', rx: '3 × 8–12' }
  it('adds to a session, once per exercise', () => {
    expect(picksOf('A')).toEqual([])
    expect(pickedIn('0043')).toEqual([])
    expect(actPick('B', squat)).toEqual({ ok: true })
    expect(state.gym.picks).toEqual({ A: [], B: [squat] })
    expect(pickedIn('0043')).toEqual(['B'])
    actPick('B', { ...squat, sets: 4, rx: '4 × 4–6' })
    expect(picksOf('B')).toEqual([{ ...squat, sets: 4, rx: '4 × 4–6' }])
    actPick('A', squat)
    expect(pickedIn('0043')).toEqual(['A', 'B'])
    expect(toasts.map(t => t[0])).toEqual(['Added to Session B', 'Added to Session B', 'Added to Session A'])
    expect(actPick('C', squat)).toEqual({ error: 'Pick a session.' })
    expect(actPick('A', null)).toEqual({ error: 'Pick a session.' })
  })

  it('removes a pick and can undo it', () => {
    actPick('B', squat)
    actPick('B', { id: '0334', sets: 2, reps: '12–15', rx: '2 × 12–15' })
    expect(actUnpick('B', '0043')).toEqual({ ok: true })
    expect(picksOf('B').map(x => x.id)).toEqual(['0334'])
    expect(toasts[2][0]).toBe('Removed from Session B')
    toasts[2][1].undo()
    expect(picksOf('B').map(x => x.id)).toEqual(['0043', '0334'])
    // the undo on an add takes it back out
    toasts[1][1].undo()
    expect(picksOf('B').map(x => x.id)).toEqual(['0043'])
    expect(actUnpick('B', 'nope')).toEqual({ ok: true })
    expect(toasts).toHaveLength(3)
  })

  it('repairs a broken picks object', () => {
    state.gym.picks = { A: 'x' }
    actPick('A', squat)
    expect(state.gym.picks).toEqual({ A: [squat], B: [] })
  })
})

describe('picks on a program with more sessions', () => {
  const curl = { id: '0294', sets: 3, reps: '8–12', rx: '3 × 8–12' }
  it('describes the A/B buttons as before', () => {
    expect(pickSessions('0043')).toEqual({
      sessions: [{ id: 'A', title: 'Session A', short: 'A', on: false }, { id: 'B', title: 'Session B', short: 'B', on: false }],
      n: 0, menu: false, many: false,
    })
    actPick('B', curl)
    expect(pickSessions('0294')).toMatchObject({ n: 1, sessions: [{ on: false }, { on: true }] })
    expect(pickedTxt('0294')).toBe('Session B')
    actPick('A', curl)
    expect(pickedTxt('0294')).toBe('Session A and B')
    expect(pickedTxt('0043')).toBe('')
    expect(pickHow()).toBe('A and B add it to that session of your program.')
  })

  it('follows the sessions of the program in force', () => {
    state.gym.picks = { A: [curl], B: [] }
    actProgram(buildProgram({ split: 'ppl6', equip: 'gym', level: 'regular', goal: 'muscle', minutes: 60 }))
    // picks for sessions that are gone went with them
    expect(state.gym.picks).toEqual({})
    expect(pickedIn('0294')).toEqual([])
    const m = pickSessions('0294')
    expect(m.sessions.map(s => [s.id, s.title, s.short])).toEqual([
      ['pushA', 'Push A', 'Push A'], ['pullA', 'Pull A', 'Pull A'], ['legsA', 'Legs A', 'Legs A'],
      ['pushB', 'Push B', 'Push B'], ['pullB', 'Pull B', 'Pull B'], ['legsB', 'Legs B', 'Legs B'],
    ])
    expect([m.menu, m.many]).toEqual([true, true])
    expect(pickHow()).toBe('The plus button adds it to a session of your program.')
    expect(actPick('A', curl)).toEqual({ error: 'Pick a session.' })
    expect(actPick('pullB', curl)).toEqual({ ok: true })
    expect(actPick('pullA', curl)).toEqual({ ok: true })
    expect(Object.keys(state.gym.picks)).toEqual(['pushA', 'pullA', 'legsA', 'pushB', 'pullB', 'legsB'])
    expect(pickedIn('0294')).toEqual(['pullA', 'pullB'])
    expect(pickedTxt('0294')).toBe('Pull A, Pull B')
    expect(pickSessions('0294').n).toBe(2)
    expect(actUnpick('pullA', '0294')).toEqual({ ok: true })
    expect(toasts.map(t => t[0])).toEqual(['Added to Pull B', 'Added to Pull A', 'Removed from Pull A'])
    // three sessions fit in a row of full-size buttons, but not as small ones beside a name
    actProgram(buildProgram({ split: 'full3' }))
    expect(pickSessions('0294')).toMatchObject({ menu: true, many: false, n: 0 })
    expect(pickSessions('0294').sessions.map(s => s.short)).toEqual(['A', 'B', 'C'])
    expect(pickHow()).toBe('The plus button adds it to a session of your program.')
  })
})

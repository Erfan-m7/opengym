import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, setL, nums, days } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { LINK_CACHE } from './links.js'
import { med, r15, prevK, wkndNight, DNL, stepRate, LITE, GROW, adapt } from './adapt.js'

const K = '2026-11-30', SUN = '2026-11-29', SAT = '2026-11-28', FRI = '2026-11-27'
const ALL = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks']
const flush = () => {
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  for (const k of Object.keys(LINK_CACHE)) delete LINK_CACHE[k]
}
const BREAKFAST = '28 g of protein: 3 eggs, or 200 g Greek yoghurt with milk.'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
})
afterEach(() => { vi.useRealTimers() })

describe('helpers', () => {
  it('med is the median, null for nothing', () => {
    expect(med([])).toBeNull()
    expect(med([5])).toBe(5)
    expect(med([9, 1, 4])).toBe(4)
    expect(med([10, 1, 4, 6])).toBe(5)
  })

  it('r15 rounds minutes to a quarter hour', () => {
    expect(r15(130)).toBe(135)
    expect(r15(127)).toBe(120)
    expect(r15(-8)).toBe(-15)
  })

  it('prevK steps back a day across a month', () => {
    expect(prevK(K)).toBe(SUN)
    expect(prevK('2026-12-01')).toBe(K)
    expect(prevK('2026-03-01')).toBe('2026-02-28')
  })

  it('wkndNight is true for Friday and Saturday', () => {
    expect([FRI, SAT, SUN, K].map(wkndNight)).toEqual([true, true, false, false])
    expect(DNL[1]).toBe('Monday')
  })
})

describe('stepRate', () => {
  it('counts done and skipped over the days before', () => {
    // caffeine: late (skipped) on every fourth day of the fixture, so once in the last seven
    expect(stepRate(K, 'caf', 7)).toEqual({ d: 6, s: 1, n: 7 })
    // training: three lifting days and Saturday sport done, three rest days skipped
    expect(stepRate(K, 'train', 7)).toEqual({ d: 4, s: 3, n: 7 })
    expect(stepRate(K, 'wind', 7)).toEqual({ d: 0, s: 0, n: 0 })
  })

  it('reads ticks where a step has no log field', () => {
    state.done = { [SUN]: { wind: 'd' }, [SAT]: { wind: 's' }, [FRI]: { wind: 's' } }
    expect(stepRate(K, 'wind', 7)).toEqual({ d: 1, s: 2, n: 3 })
    expect(stepRate(K, 'wind', 1)).toEqual({ d: 1, s: 0, n: 1 })
  })
})

describe('adapt on the seeded weeks', () => {
  it('rewrites breakfast on a Monday short on protein', () => {
    expect(adapt(K, nums())).toEqual({
      bed: 0, wake: 0,
      items: { breakfast: { do: BREAKFAST, adj: 'Protein hit on 2 of your last 6 days. Breakfast is the easiest meal to fix.' } },
      add: [], notes: [], props: [],
      cap: { mode: null, score: 0, why: [], inputs: 0 }
    })
  })

  it('caps the Sunday lie-in at an hour', () => {
    const A = adapt(SUN, nums())
    expect(A.wake).toBe(60)
    expect(A.bed).toBe(0)
    expect(A.items.wake).toEqual({ do: 'Up by 8:00 am, even after a late night.' })
    expect(A.notes).toEqual([{
      area: 'sleep',
      t: 'Up by 8:00 am at the latest',
      why: 'Your weekend wake-ups have been about 9:15 am. Sleeping in 2 hours shifts your body clock like a time-zone change; an hour is the compromise.'
    }])
    expect(A.cap.mode).toBe('steady')
  })

  it('meets a late Saturday night, adds a recovery step after Friday’s drinks', () => {
    const A = adapt(SAT, nums())
    expect(A.bed).toBe(60)
    expect(A.wake).toBe(60)
    expect(A.bedWhy).toEqual(['your recent Friday and Saturday nights ran about 1:15 am, so tonight is capped at an hour past your goal'])
    expect(A.items.train).toEqual({ do: 'Keep the weights, stop 3 reps short of failure.', adj: '6 drinks last night. Train, but leave more in the tank.' })
    expect(A.add).toEqual([{
      id: 'recover', label: 'Recover', area: 'limits', off: 20,
      do: 'A big glass of water, protein at breakfast, then a walk.',
      why: 'Heavy drinking cuts deep sleep, so today runs on less.',
      adj: '6 drinks last night.'
    }])
    expect(A.notes.map(x => x.t)).toEqual(['In bed 12:00 am tonight', 'Up by 8:00 am at the latest', 'Recovery day'])
    expect(A.notes[0].why).toBe('Your goal is 11:00 pm. Tonight: your recent Friday and Saturday nights ran about 1:15 am, so tonight is capped at an hour past your goal. Wind-down and phone-down move with it.')
  })

  it('sets a drink limit on the weekday that keeps going over', () => {
    const A = adapt(FRI, nums())
    expect(A.add).toEqual([{
      id: 'drinks', label: 'Set your drink limit', area: 'limits', off: 660,
      do: '4 drinks at most tonight, water between each.',
      why: 'Choosing the number before you start works better than deciding after the third drink.',
      adj: 'Your Fridays have averaged 6 drinks.'
    }])
    expect(A.notes.find(x => x.area === 'limits')).toEqual({
      area: 'limits', t: 'Drink limit tonight: 4', why: 'Your last 2 Fridays averaged 6 drinks. 4 is a step down you can hold.'
    })
    for (const k of ['2026-11-20', '2026-11-13']) setL(k, 'drinks', 9)
    flush()
    expect(adapt(FRI, nums()).add[0].do).toBe('7 drinks at most tonight, water between each.')
  })

  it('steps a late weeknight bedtime back 15 minutes at a time', () => {
    // weeknights at 11:40 pm: 40 minutes past the goal -> meet it at 45, then 15 earlier
    for (const k of days(K, 15)) if (state.sleep[k] && !wkndNight(prevK(k))) state.sleep[k].b = '23:40'
    flush()
    const A = adapt(K, nums())
    expect(A.bed).toBe(30)
    expect(A.bedWhy).toEqual(['your recent weeknight nights ran about 11:45 pm, so tonight steps back 15 minutes from that'])
    expect(A.notes[0].t).toBe('In bed 11:30 pm tonight')
  })
})

describe('adapt: steps that shrink and grow', () => {
  beforeEach(() => {
    state.areas = ALL.slice()
    state.done = {}
    for (const k of days(SUN, 7)) {
      state.done[k] = { wind: 's', lunch: 's', dip: 'd' }
      setL(k, 'out', 0)
      setL(k, 'blocks', 2)
      setL(k, 'skin', 0)
      setL(k, 'social', 0)
      setL(k, 'mood', 2)
    }
    flush()
  })

  it('makes skipped steps smaller and a step never missed harder', () => {
    const A = adapt(K, nums())
    expect(A.items).toEqual({
      breakfast: { do: BREAKFAST, adj: 'Protein hit on 2 of your last 6 days. Breakfast is the easiest meal to fix.' },
      // low mood overrides the smaller "outside" step
      out: { do: '20 minutes outside, moving.', adj: 'Mood low 3 days running. Daylight and movement help most.' },
      focus: { do: GROW.focus, adj: 'Done 7 of the last 7 days. Time to raise it.' },
      wind: { do: LITE.wind, adj: 'Skipped 7 of 7 times, so it is smaller for now.' },
      skin: { do: LITE.skin, adj: 'Skipped 7 of 7 times, so it is smaller for now.' },
      social: { do: LITE.social, adj: 'Skipped 7 of 7 times, so it is smaller for now.' },
      lunch: { do: LITE.lunch, adj: 'Skipped 7 of 7 times, so it is smaller for now.' }
    })
    expect(A.notes.map(x => x.t)).toEqual([
      'Get outside: smaller for now', 'Focus block: levelled up', 'Wind: smaller for now', 'Skin: smaller for now',
      'Social: smaller for now', 'Lunch: smaller for now', 'Low stretch: outside and people'
    ])
    expect(A.notes[0].why).toBe('Skipped 7 of 7 times. A version you will do beats one you skip.')
    expect(A.notes[1].why).toBe('Done 7 of the last 7 days.')
    // with the people area on, the plan already holds the social step
    expect(A.add).toEqual([])
  })

  it('adds a social step on a low stretch when the people area is off', () => {
    state.areas = ['mood']
    flush()
    const A = adapt(K, nums())
    expect(A.add).toEqual([{
      id: 'social', area: 'people', off: 600, label: 'Reach out to one person',
      do: 'Message, call or see a friend. Add your people on the People page; you need a close friend most.',
      why: 'Regular contact with people is one of the strongest predictors of mood.',
      adj: 'Mood low 3 days running.'
    }])
  })
})

describe('adapt: proposals to move a training day', () => {
  beforeEach(() => {
    for (const k of days(SUN, 28)) {
      if ([1, 5].includes(new Date(k + 'T12:00').getDay())) {
        delete state.lifts[k]
        setL(k, 'train', 'rest')
      }
    }
    flush()
  })

  it('proposes the next free weekday for a day missed two times in three', () => {
    expect(adapt(K, nums()).props).toEqual([
      { id: 'mv1', from: 1, to: 2, t: 'Move Monday training to Tuesday?', why: 'You missed 3 of the last 3 Monday sessions.' },
      { id: 'mv5', from: 5, to: 6, t: 'Move Friday training to Saturday?', why: 'You missed 3 of the last 3 Friday sessions.' }
    ])
  })

  it('stays quiet for two weeks after a proposal is declined', () => {
    state.dismiss = { mv1: '2026-11-25' }
    expect(adapt(K, nums()).props.map(p => p.id)).toEqual(['mv5'])
    state.dismiss = { mv1: '2026-11-10' }
    expect(adapt(K, nums()).props.map(p => p.id)).toEqual(['mv1', 'mv5'])
  })

  it('has nowhere to move to when every day is a training day', () => {
    state.char.trainDays = [0, 1, 2, 3, 4, 5, 6]
    expect(adapt(K, nums()).props).toEqual([])
  })
})

describe('adapt: capacity and the bedtime shift', () => {
  it('moves bed 30 minutes earlier on a recover day', () => {
    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    const A = adapt(K, nums())
    expect(A.cap.mode).toBe('recover')
    expect(A.bed).toBe(-30)
    expect(A.cafNoon).toBe(true)
    expect(A.items.caf.do).toBe('Last coffee by noon today.')
    expect(A.notes.map(x => x.t)).toEqual(['In bed 10:30 pm tonight', 'Recover day: easier training, bed 30 minutes earlier'])
    expect(A.notes[0].why).toBe('Your goal is 11:00 pm. Tonight: recover day, 30 minutes earlier. Wind-down and phone-down move with it.')
  })

  it('marks a push day', () => {
    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    flush()
    const A = adapt(K, nums())
    expect(A.cap).toEqual({ mode: 'push', score: 4, why: ['8 h 00 of sleep', 'energy sharp'], inputs: 2 })
    expect(A.items.train).toEqual({
      do: 'Push day: aim for one more rep than the target on your first lift.',
      adj: 'Push day (8 h 00 of sleep, energy sharp). Use it on the lift that matters most.'
    })
    expect(A.notes[0].t).toBe('Push day: a little more where it counts')
  })

  it('keeps the heavy-night training note off a day that is already a recover day', () => {
    setL(SUN, 'stress', 3)
    setL(SUN, 'drinks', 7)
    state.sleep[K] = { b: '23:45', w: '07:00' }
    setL(K, 'energy', 3)
    setL(K, 'mood', 2)
    flush()
    const A = adapt(K, nums())
    expect(A.cap.mode).toBe('recover')
    expect(A.add.map(x => x.id)).toEqual(['recover'])
    expect(A.items.train.do).toBe('Easy session: same weights, 2 sets each, nothing to failure. Or a 30-minute walk.')
    expect(A.notes.some(x => x.t === 'Recovery day')).toBe(false)
  })
})

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, save, setL, nums, days } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE, MODES, capacity, applyCapacity } from './cap.js'

const K = '2026-11-30', SUN = '2026-11-29'

// results are cached per day and state.updated; a direct edit of state needs the cache emptied
const flush = () => { for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k] }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
})
afterEach(() => { vi.useRealTimers() })

describe('capacity', () => {
  it('has no mode until sleep or energy is logged for the day', () => {
    expect(capacity(K)).toEqual({ mode: null, score: 0, why: [], inputs: 0 })
  })

  it('reads the seeded days', () => {
    expect(days(K, 6).slice(1).map(k => capacity(k))).toEqual([
      { mode: 'steady', score: 0, why: ['8 h 10 of sleep', '3 drinks last night', 'two training days in a row'], inputs: 2 },
      { mode: 'steady', score: 0, why: ['8 h 10 of sleep', '6 drinks last night'], inputs: 2 },
      { mode: 'push', score: 3, why: ['7 h 50 of sleep', 'energy good'], inputs: 2 },
      { mode: 'steady', score: 0, why: ['energy low'], inputs: 2 },
      { mode: 'steady', score: 2, why: ['7 h 50 of sleep', 'energy good', 'mood low'], inputs: 2 }
    ])
  })

  it('is a push day after a long night with sharp energy', () => {
    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    expect(capacity(K)).toEqual({ mode: 'push', score: 4, why: ['8 h 00 of sleep', 'energy sharp'], inputs: 2 })
  })

  it('is a recover day after a short night with no energy', () => {
    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    expect(capacity(K)).toEqual({ mode: 'recover', score: -4, why: ['5 h 30 of sleep', 'energy drained'], inputs: 2 })
  })

  it('counts low mood, and yesterday’s drinks and stress', () => {
    state.sleep[K] = { b: '23:45', w: '07:00' }
    setL(K, 'energy', 3)
    setL(K, 'mood', 2)
    // 7 h 15 scores +1 without being worth a mention; OK energy scores 0
    expect(capacity(K)).toEqual({ mode: 'steady', score: 0, why: ['mood low'], inputs: 2 })

    setL(SUN, 'stress', 3)
    setL(SUN, 'drinks', 3)
    flush()
    expect(capacity(K)).toEqual({ mode: 'recover', score: -2, why: ['3 drinks last night', 'high stress yesterday', 'mood low'], inputs: 2 })

    setL(SUN, 'drinks', 7)
    flush()
    expect(capacity(K)).toMatchObject({ mode: 'recover', score: -3, why: ['7 drinks last night', 'high stress yesterday', 'mood low'] })
  })

  it('keeps the score but gives no mode when only yesterday is known', () => {
    setL(SUN, 'stress', 3)
    setL(SUN, 'drinks', 7)
    expect(capacity(K)).toEqual({ mode: null, score: -3, why: ['7 drinks last night', 'high stress yesterday'], inputs: 0 })
  })

  it('takes two training days in a row off the score', () => {
    // Saturday sport and Friday lifting come before Sunday
    expect(capacity(SUN).why).toContain('two training days in a row')
    setL('2026-11-28', 'train', 'rest')
    flush()
    expect(capacity(SUN)).toEqual({ mode: 'steady', score: 1, why: ['8 h 10 of sleep', '3 drinks last night'], inputs: 2 })
  })

  it('caches a day until the next save', () => {
    const first = capacity(K)
    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    expect(capacity(K)).toBe(first)
    vi.advanceTimersByTime(1000)
    save()
    expect(capacity(K).mode).toBe('push')
  })
})

describe('applyCapacity', () => {
  const blank = () => ({ bed: 0, wake: 0, items: {}, add: [], notes: [], props: [] })

  it('only records the reading on a steady day', () => {
    const A = blank()
    applyCapacity(A, SUN, nums())
    expect(A.cap.mode).toBe('steady')
    expect(A.items).toEqual({})
    expect(A.notes).toEqual([])
    expect(A.bed).toBe(0)
  })

  it('lightens a recover day and brings bed forward', () => {
    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    const A = blank()
    applyCapacity(A, K, nums())
    expect(A.bed).toBe(-30)
    expect(A.cafNoon).toBe(true)
    expect(A.bedWhy).toEqual(['recover day, 30 minutes earlier'])
    expect(A.items.caf).toEqual({ do: 'Last coffee by noon today.', adj: 'Recover day (5 h 30 of sleep, energy drained). Caffeine now would cost tonight too.' })
    expect(A.items.dip.do).toBe('A 20-minute nap before 3 pm, or a walk outside.')
    expect(A.items.train.do).toBe('Easy session: same weights, 2 sets each, nothing to failure. Or a 30-minute walk.')
    expect(A.items.focus.do).toBe('45 minutes on the one thing that matters most.')
    expect(A.notes[0]).toEqual({
      area: 'sleep',
      t: 'Recover day: easier training, bed 30 minutes earlier',
      why: 'Because of 5 h 30 of sleep, energy drained. Coffee stops at noon, a nap slot goes in, training and focus get lighter.'
    })
  })

  it('raises a push day and leaves an existing focus step alone', () => {
    state.sleep[K] = { b: '23:00', w: '07:00' }
    setL(K, 'energy', 5)
    const A = blank()
    A.items.train = { do: 'x', adj: 'y', keep: 1 }
    applyCapacity(A, K, nums())
    expect(A.bed).toBe(0)
    expect(A.items.train).toEqual({
      do: 'Push day: aim for one more rep than the target on your first lift.',
      adj: 'Push day (8 h 00 of sleep, energy sharp). Use it on the lift that matters most.',
      keep: 1
    })
    expect(A.items.focus).toEqual({
      do: 'Two blocks: 90 minutes now, 60 after lunch.',
      adj: 'Push day (8 h 00 of sleep, energy sharp). Spend the good energy on deep work.'
    })
    expect(A.notes[0].t).toBe('Push day: a little more where it counts')

    const B = blank()
    B.items.focus = { do: 'mine' }
    applyCapacity(B, K, nums())
    expect(B.items.focus).toEqual({ do: 'mine' })
  })
})

describe('MODES', () => {
  it('names the three modes', () => {
    expect(MODES).toEqual({
      recover: { t: 'Recover day', c: 'l' },
      steady: { t: 'Steady day', c: 's' },
      push: { t: 'Push day', c: 'w' }
    })
  })
})

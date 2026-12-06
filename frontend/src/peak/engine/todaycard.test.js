import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { seed, threeWeeks } from '../testing/fixture.js'
import { key, setL } from '../core.js'
import { targetsCardModel } from './todaycard.js'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
})
afterEach(() => { vi.useRealTimers() })

const N = {kcal: 2412.4, protein: 154, fat: 70, carbs: 290, steps: 9000}

describe('targetsCardModel', () => {
  it('is null until there is a calorie target', () => {
    const k = key(new Date())
    expect(targetsCardModel(null, k)).toBe(null)
    expect(targetsCardModel({protein: 112}, k)).toBe(null)
    expect(targetsCardModel({kcal: 0, protein: 112}, k)).toBe(null)
  })
  it('shows energy, protein and steps, with fat and carbs in the note', () => {
    const m = targetsCardModel(N, key(new Date()))
    expect(m.title).toBe('Today’s targets')
    expect(m.facts).toEqual([['2,412', 'kcal', 'Energy'], ['154', 'g', 'Protein'], ['9,000', '', 'Steps']])
    expect(m.note).toBe('Fat 70 g · carbs 290 g')
    expect(m.answer).toBe(null)
  })
  it('puts carbs in the third place when there is no step target', () => {
    const m = targetsCardModel({...N, steps: undefined}, key(new Date()))
    expect(m.facts[2]).toEqual(['290', 'g', 'Carbs'])
    expect(m.note).toBe('Fat 70 g')
  })
  it('copes with a target that has calories only', () => {
    const m = targetsCardModel({kcal: 2000}, key(new Date()))
    expect(m.facts).toEqual([['2,000', 'kcal', 'Energy']])
    expect(m.note).toBe('')
  })
  it('carries the day’s protein answer from the check-in', () => {
    const k = key(new Date())
    setL(k, 'protein', 2)
    expect(targetsCardModel(N, k).answer).toEqual({t: 'Protein: hit', c: 'w'})
    setL(k, 'protein', 1)
    expect(targetsCardModel(N, k).answer).toEqual({t: 'Protein: close', c: 'l'})
    setL(k, 'protein', 0)
    expect(targetsCardModel(N, k).answer).toEqual({t: 'Protein: missed', c: 'a'})
  })
})

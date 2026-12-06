import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setToast, subscribe, HABITS, STOP } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { vProtocolModel, actAcc, actGoto, actAreaOn } from './lib.js'

let toasts
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  ui.acc = null
  toasts = []
  setToast(m => toasts.push(m))
  seed(threeWeeks())
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('vProtocolModel', () => {
  it('ranks the habits, each with its life area', () => {
    const m = vProtocolModel()
    expect(m.open).toBe(null)
    expect(m.habits.map(h => [h.rank, h.id, h.area.id, h.working])).toEqual([
      ['01', 'sleep', 'sleep', true], ['02', 'lift', 'train', true], ['03', 'eat', 'fuel', true], ['04', 'food', 'fuel', true],
      ['05', 'move', 'train', true], ['06', 'caffeine', 'focus', false], ['07', 'limit', 'limits', false], ['08', 'phone', 'sleep', true],
      ['09', 'protect', 'looks', false], ['10', 'creatine', 'fuel', true]
    ])
    expect(m.habits.map(h => h.t).slice(0, 3)).toEqual(['Sleep', 'Lift', 'Eat enough'])
    expect(m.habits[5].area).toEqual({ id: 'focus', t: 'Focus and energy' })
    for (const h of m.habits) {
      expect(h.why).toBeTruthy()
      expect(h.pts.length).toBeGreaterThan(0)
      expect(h.open).toBe(false)
    }
  })

  it('fills targets with his own numbers', () => {
    const t = Object.fromEntries(vProtocolModel().habits.map(h => [h.id, h.target]))
    expect(t.eat).toBe('A small surplus, about 113 g of protein a day')
    expect(t.caffeine).toBe('Last coffee by 2:00 pm; pre-workout mornings only')
    // the cut-off moves with his bedtime
    state.profile.bed = '22:00'
    expect(vProtocolModel().habits[5].target).toBe('Last coffee by 1:00 pm; pre-workout mornings only')
    expect(Object.values(t).some(x => /[{}]/.test(x))).toBe(false)
  })

  it('lists what sits outside the ranking, what to stop and the other areas', () => {
    const m = vProtocolModel()
    expect(m.outside.map(x => [x.title, x.tone, x.area, x.act])).toEqual([
      ['Keep up your friendships', 'pattern', 'people', ['Open People', { act: 'go', v: 'people' }]],
      ['Write each habit as an if-then plan', 'pattern', 'focus', null]
    ])
    expect(m.outside[0].body).toBe('People with stronger relationships lived longer across 148 studies. Make one standing plan a week.')
    expect(m.stop).toBe(STOP)
    expect(m.stop).toHaveLength(11)
    expect(m.areas.map(a => a.id)).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'])
    expect([m.areas[0].t, m.areas[7].t]).toEqual(['Testosterone', 'Books and free resources'])
    expect(m.habits).toHaveLength(HABITS.length)
  })
})

describe('protocol actions', () => {
  it('opens one section at a time', () => {
    let n = 0
    const off = subscribe(() => n++)
    actAcc('lift')
    let m = vProtocolModel()
    expect([m.open, m.habits.filter(h => h.open).map(h => h.id), m.areas.some(a => a.open)]).toEqual(['lift', ['lift'], false])
    actAcc('a3')
    m = vProtocolModel()
    expect([m.open, m.habits.some(h => h.open), m.areas.filter(a => a.open).map(a => a.id)]).toEqual(['a3', false, ['a3']])
    actAcc('a3')
    expect(vProtocolModel().open).toBe(null)
    // a link from elsewhere always opens, never toggles
    actGoto('sleep')
    actGoto('sleep')
    expect(vProtocolModel().open).toBe('sleep')
    expect(n).toBe(5)
    off()
  })

  it('adds a life area to the check-in in page order', () => {
    actAreaOn('fuel')
    expect(state.areas).toEqual(['sleep', 'train', 'fuel'])
    expect(toasts).toEqual(['Added Food to your check-in'])
    actAreaOn('looks')
    actAreaOn('focus')
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'focus', 'looks'])
    expect(toasts.slice(1)).toEqual([
      'Added Skin and looks. That is 4 areas; three at a time holds better',
      'Added Focus and energy. That is 5 areas; three at a time holds better'
    ])
    expect(vProtocolModel().habits.filter(h => !h.working).map(h => h.id)).toEqual(['limit'])
  })
})

import { describe, it, expect } from 'vitest'
import { EXIDX } from '../lib/exercises.js'
import { SLOTS } from './store.js'
import { DEFAULT_PROGRAM } from './gym.js'
import { LIFT_EX, ACC_EX, exIdOf, accIds, nameOfEx, slotOfEx, slotOfName } from './gymmap.js'

describe('gymmap', () => {
  it('maps every lift a slot can hold to a library exercise that exists', () => {
    for (const [, , names] of SLOTS) {
      for (const n of names) {
        expect(exIdOf(n), n).toBeTruthy()
        expect(EXIDX[exIdOf(n)], n).toBeTruthy()
      }
    }
    expect(Object.keys(LIFT_EX).sort()).toEqual(SLOTS.flatMap(s => s[2]).sort())
  })

  it('maps every program lift and accessory', () => {
    for (const S of DEFAULT_PROGRAM.sessions) {
      for (const m of S.main) {
        expect(EXIDX[exIdOf(m.ex)], m.ex).toBeTruthy()
        expect(m.exId, m.ex).toBe(exIdOf(m.ex))
      }
      for (const { name, exIds } of S.acc) {
        expect(accIds(name).length, name).toBeGreaterThan(0)
        expect(exIds, name).toEqual(accIds(name))
        for (const id of accIds(name)) expect(EXIDX[id], name).toBeTruthy()
      }
    }
    expect(Object.keys(ACC_EX).length).toBe(4)
  })

  it('round-trips ids to names and slots', () => {
    expect(nameOfEx('0043')).toBe('Back squat')
    expect(slotOfEx('0043')).toBe('squat')
    expect(slotOfEx('0652')).toBe('pull')
    expect(slotOfName('Overhead press')).toBe('press')
    expect(nameOfEx('0001')).toBeNull()
    expect(slotOfEx('0001')).toBeNull()
    expect(exIdOf('Nordic curl')).toBeNull()
    expect(accIds('Nope')).toEqual([])
  })

  it('never maps two lifts to the same exercise', () => {
    const ids = Object.values(LIFT_EX)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

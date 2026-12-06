import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state } from './core.js'
import { runKey } from './run.js'
import { threeWeeks, seed } from './testing/fixture.js'
import {
  LEVERS, OUTCOMES, PAIRS, LINK_CACHE, linkStats, linkTxt, linkStrength, linkRows, linkRowsModel, linkMapModel, drinkChainModel
} from './links.js'

const key = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')

// The synthetic 49-day states of the prototype's linktest.js: pure noise, a planted sleep -> energy
// effect, and a weekend confound (drinks and good mood both happen on weekends).
function linkSeed(kind, n) {
  let z = n >>> 0
  const r = () => { z = (z * 1664525 + 1013904223) >>> 0; return z / 4294967296 }
  const s = threeWeeks()
  s.started = key(new Date(Date.now() - 50 * 864e5))
  s.log = {}
  s.sleep = {}
  s.lifts = {}
  s.areas = ['sleep', 'limits', 'mood']
  const hh = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
  for (let i = 1; i <= 49; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const k = key(d), we = [0, 6].includes(d.getDay())
    const sleepH = 6 + r() * 2.5, bedM = 23 * 60 + Math.round(r() * 90)
    const b = bedM % 1440, wk = (bedM + Math.round(sleepH * 60)) % 1440
    s.sleep[k] = { b: hh(b), w: hh(wk) }
    const sh = ((wk - b + 1440) % 1440) / 60
    let energy = 1 + Math.floor(r() * 5), mood = 1 + Math.floor(r() * 5), drinks = r() < .3 ? Math.floor(r() * 6) : 0
    if (kind === 'planted') energy = Math.max(1, Math.min(5, Math.round(sh >= 7 ? 4 + r() : 2 + r())))
    if (kind === 'confound') {
      drinks = we ? 4 + Math.floor(r() * 3) : 0
      mood = we ? 4 + Math.round(r()) : 2 + Math.round(r())
      energy = 2 + Math.round(r() * 2)
    }
    s.log[k] = { energy, mood, drinks, caf: r() < .3 ? 2 : 1, phone: r() < .5 ? 1 : 0, out: r() < .5 ? 2 : 0, social: r() < .5 ? 1 : 0, stress: 1 + Math.floor(r() * 3) }
  }
  return s
}

// the planted state, plus mood that follows daylight exactly: two strong levers
function twoLevers() {
  const s = linkSeed('planted', 11)
  for (const k of Object.keys(s.log)) s.log[k].mood = s.log[k].out >= 1 ? 5 : 2
  return s
}

const stats = raw => {
  for (const k in LINK_CACHE) delete LINK_CACHE[k]
  seed(raw)
  return linkStats(runKey())
}
const names = L0 => L0.shown.map(x => `${x.lv}>${x.oc}`)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 30, 12))
})
afterEach(() => { vi.useRealTimers() })

describe('link tables', () => {
  it('pairs only known levers with known outcomes', () => {
    expect(PAIRS).toHaveLength(17)
    for (const [lv, oc] of PAIRS) {
      expect(LEVERS[lv]).toBeTruthy()
      expect(OUTCOMES[oc]).toBeTruthy()
    }
    expect(OUTCOMES.sleepH.fmt(7.5)).toBe('7 h 30')
    expect(OUTCOMES.energy.fmt(3.25)).toBe('3.3 of 5')
  })
})

describe('linkStats on three weeks of real-looking days', () => {
  it('finds one pooled early sign and no keystone', () => {
    const L0 = stats(threeWeeks())
    expect(names(L0)).toEqual(['dry>energy'])
    const x = L0.shown[0]
    expect(x.pooled).toBe(1)
    expect(x.t).toBeCloseTo(2.5106, 3)
    expect(x.diff).toBeCloseTo(0.5714, 3)
    expect([x.nA, x.nB]).toEqual([14, 6])
    expect(x.a).toBeCloseTo(3.5714, 3)
    expect(x.b).toBe(3)
    expect(L0.keystone).toBe(null)
    expect(L0.daysIn).toBe(21)
    expect(L0.all).toHaveLength(7)
    expect(state.ksPrev).toBeUndefined()
    expect(linkTxt(x)).toBe('energy 3.6 vs 3.0 of 5')
    expect(linkStrength(x)).toBe('early sign, may overlap with weekends')
  })

  it('caches per end day and state.updated', () => {
    const L0 = stats(threeWeeks())
    expect(linkStats(runKey())).toBe(L0)
    state.updated++
    expect(linkStats(runKey())).not.toBe(L0)
  })

  it('words the drink chain from the dry-night link', () => {
    stats(threeWeeks())
    expect(drinkChainModel(runKey()).txt).toBe('In your days: after a dry night, energy 3.6 vs 3.0 of 5 after 3+ drinks.')
    stats(linkSeed('noise', 2))
    expect(drinkChainModel(runKey())).toBe(null)
  })
})

describe('linkStats on synthetic data', () => {
  it('finds nothing in pure noise', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const L0 = stats(linkSeed('noise', n))
      expect(L0.shown).toEqual([])
      expect(L0.keystone).toBe(null)
      expect(L0.daysIn).toBe(49)
    }
    // one seed brushes the threshold: an early sign at most, never a keystone
    const L1 = stats(linkSeed('noise', 1))
    expect(names(L1)).toEqual(['people>mood'])
    expect(L1.shown[0].t).toBeCloseTo(2.0017, 3)
    expect(linkStrength(L1.shown[0])).toBe('early sign')
    expect(L1.keystone).toBe(null)
  })

  it('finds a planted sleep -> energy link and makes it the keystone', () => {
    const want = { 11: 15.44, 12: 12.77, 13: 15.31 }
    for (const n of [11, 12, 13]) {
      const L0 = stats(linkSeed('planted', n))
      expect(names(L0)[0]).toBe('sleep>energy')
      expect(L0.shown[0].t).toBeCloseTo(want[n], 2)
      expect(linkStrength(L0.shown[0])).toBe('clear')
      expect(L0.keystone.lv).toBe('sleep')
      expect(L0.keystone.score).toBe(5)
      expect(state.ksPrev).toBe('sleep')
    }
    const L0 = stats(linkSeed('planted', 11))
    expect(names(L0)).toEqual(['sleep>energy', 'dry>mood', 'out>mood'])
    expect(L0.ranked.map(r => r.lv)).toEqual(['sleep', 'dry', 'out'])
    expect(L0.ranked[1].score).toBeCloseTo(2.4051, 3)
  })

  it('does not let a weekend effect pass as a link to mood', () => {
    const shown = {}
    for (const n of [21, 22, 23]) {
      const L0 = stats(linkSeed('confound', n))
      expect(L0.shown.some(x => x.oc === 'mood')).toBe(false)
      shown[n] = names(L0)
    }
    expect(shown).toEqual({ 21: [], 22: ['dry>energy'], 23: ['calm>sleepH'] })
  })
})

describe('keystone hysteresis', () => {
  it('picks the top-ranked clear lever when there is no history', () => {
    const L0 = stats(twoLevers())
    expect(L0.ranked.slice(0, 2).map(r => [r.lv, r.score])).toEqual([['sleep', 5], ['out', 5]])
    // identical answers on every day leave no spread: the score is pinned at 9
    expect(L0.ranked[1].links[0].t).toBe(9)
    expect(L0.keystone.lv).toBe('sleep')
    expect(state.ksPrev).toBe('sleep')
  })

  it('keeps the previous keystone while the challenger is not clearly ahead', () => {
    const L0 = stats(Object.assign(twoLevers(), { ksPrev: 'out' }))
    expect(L0.keystone.lv).toBe('out')
    expect(state.ksPrev).toBe('out')
  })

  it('lets a previous keystone go once its own link is weak', () => {
    // dry -> mood is only an early sign here (t 2.23 < 2.5)
    const L0 = stats(Object.assign(twoLevers(), { ksPrev: 'dry' }))
    expect(L0.ranked[2].lv).toBe('dry')
    expect(L0.ranked[2].links[0].t).toBeCloseTo(2.229, 2)
    expect(L0.keystone.lv).toBe('sleep')
    expect(state.ksPrev).toBe('sleep')
  })

  it('leaves the remembered keystone alone when nothing is clear', () => {
    const L0 = stats(Object.assign(linkSeed('noise', 2), { ksPrev: 'sleep' }))
    expect(L0.keystone).toBe(null)
    expect(state.ksPrev).toBe('sleep')
  })
})

describe('link models', () => {
  it('merges rows that come from the same days', () => {
    const x = { lv: 'sleep', oc: 'energy', a: 4, b: 3, nA: 10, nB: 9, t: 3.2 }
    const rows = linkRows([x, Object.assign({}, x, { lv: 'bed' }), Object.assign({}, x, { lv: 'dry', a: 4.1 })])
    expect(rows.map(r => r.lbl)).toEqual(['7+ hours of sleep / in bed on time', 'No drinks the night before'])
    expect(linkRowsModel([x])).toEqual([{
      lv: 'sleep', oc: 'energy', lbl: '7+ hours of sleep', outcome: 'energy', txt: 'energy 4.0 vs 3.0 of 5',
      nA: 10, nB: 9, days: '10+9 days', strength: 'clear'
    }])
  })

  it('lays the map out on a ring with the keystone marked', () => {
    const m = linkMapModel(stats(linkSeed('planted', 11)))
    expect(m.viewBox).toBe('0 0 300 270')
    expect(m.nodes).toHaveLength(12)
    expect(m.nodes[0]).toEqual({ name: 'Sleep', x: 150, y: 37, r: 9, on: true, key: true, ty: 23 })
    expect(m.nodes.filter(n => n.on).map(n => n.name)).toEqual(['Sleep', 'Energy', 'Mood', 'Daylight', 'Alcohol'])
    expect(m.edges.map(e => [e.from, e.to, e.cls, e.width])).toEqual([
      ['Sleep', 'Energy', 'clr', 4.5], ['Alcohol', 'Mood', 'erl', 2.7], ['Daylight', 'Mood', 'erl', 2.5]
    ])
    expect(m.edges[0].d).toBe('M150.0 37.0 Q202.1 36.5 207.5 50.4')
    expect(m.label).toBe('Links found in your data: 7+ hours of sleep with energy; No drinks the night before with mood; Daylight with mood')
    expect(linkMapModel(stats(linkSeed('noise', 2))).label).toBe('No links found yet')
  })
})

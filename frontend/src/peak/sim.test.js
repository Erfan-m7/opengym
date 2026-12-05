import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { LINK_CACHE } from './links.js'
import { SYS_CACHE } from './system.js'
import { SIMS, SIM, sat, simBase, simRun, simChartModel, vSimModel, actSimTog, actSimH, actSimM, actSimSup } from './sim.js'

const near = (got, want) => {
  for (const m of Object.keys(want)) {
    expect(got[m][0]).toBeCloseTo(want[m][0], 9)
    expect(got[m][1]).toBeCloseTo(want[m][1], 9)
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  for (const C of [LINK_CACHE, SYS_CACHE]) for (const k in C) delete C[k]
  for (const k of ['sim', 'simT', 'simM', 'simSup']) delete ui[k]
  seed(threeWeeks())
})
afterEach(() => { vi.useRealTimers() })

describe('simBase', () => {
  it('reads the baseline from the last 14 days', () => {
    const B = simBase()
    expect(B.sleep).toBeCloseTo(7.846154, 6)
    expect(B.sleepN).toBe(13)
    expect(B.energy).toBeCloseTo(3.384615, 6)
    expect(B.mood).toBeCloseTo(3.153846, 6)
    expect([B.enN, B.moN]).toEqual([13, 13])
    expect(B.drinksWk).toBeCloseTo(9.692308, 6)
    expect(B.lateCaf).toBeCloseTo(0.230769, 6)
    expect(B.kg).toBeCloseTo(70.9, 6)
    expect(B.sessions).toBeCloseTo(2.666667, 6)
    expect(B.novice).toBe(true)
    expect(B.sys).toBe(68)
    // logged lifts give an estimated max; the others are guessed from body weight
    expect(B.lifts.squat).toEqual({ v: 65 * (1 + 8 / 30), est: 0 })
    expect(B.lifts.bench).toEqual({ v: 57, est: 0 })
    expect(B.lifts.dead.est).toBe(1)
    expect(B.lifts.dead.v).toBeCloseTo(44.3125, 6)
    expect(B.lifts.ohp.v).toBeCloseTo(22.15625, 6)
  })

  it('assumes averages when nothing is logged', () => {
    state.log = {}
    state.sleep = {}
    state.w = {}
    state.lifts = {}
    state.updated++
    const B = simBase()
    expect(B).toMatchObject({ sleep: 7, sleepN: 0, energy: 3, enN: 0, mood: 3.3, moN: 0, drinksWk: 0, lateCaf: .2, kg: 70, sessions: 0, novice: true, sys: null })
    expect(B.lifts.squat).toEqual({ v: 43.75, est: 1 })
  })
})

describe('simRun', () => {
  it('projects training plus creatine over 90 days', () => {
    const R = simRun(new Set(['train3', 'creatine']), 90)
    near(R.d, {
      strength: [0.1629831554, 0.3151220353], kg: [1.5998765902, 3.7997531804], sleep: [0, 0],
      energy: [0.0986236213, 0.3944944853], mood: [0.147935432, 0.4931181066]
    })
    expect(R.lines).toEqual([
      ['train3', 'You already train about 3 times a week. This is what keeping it up looks like: early-stage gains stay fast for the first few months, then slow.'],
      ['creatine', '3 to 5 g a day. About 4 kg more upper-body and 11 kg more lower-body strength than placebo with training. Expect 1 to 2 kg on the scale in 2 to 4 weeks: water in muscle, not fat.']
    ])
    // the curve saturates: half the horizon gives more than half the strength gain
    expect(R.at(45).strength[1]).toBeCloseTo(0.1934831693, 9)
    expect(R.at(0)).toEqual({ strength: [0, 0], kg: [0, 0], sleep: [0, 0], energy: [0, 0], mood: [0, 0] })
  })

  it('projects sleep, alcohol and caffeine changes over 30 days from his own numbers', () => {
    const R = simRun(new Set(['sleep8', 'nodrink', 'cafnoon']), 30)
    near(R.d, {
      strength: [0, 0], kg: [-0.4855144855, -0.2157842158], sleep: [0.1290284634, 0.5744111582],
      energy: [0.1638669401, 0.3823561935], mood: [0.0882680834, 0.3530723336]
    })
    expect(R.lines).toEqual([
      ['sleep8', 'You already average 7 h 51, so more sleep changes little. Keep the times regular.'],
      ['nodrink', 'You average about 10 drinks a week. Dropping them saves about 969 kcal a week and improves sleep quality, especially after heavier nights.'],
      ['cafnoon', 'Late caffeine on 23% of your logged days. Caffeine costs about 45 minutes of sleep on average.']
    ])
  })

  it('projects daily training, protein, light and steps over 180 days', () => {
    const R = simRun(new Set(['train30', 'protein', 'light', 'steps']), 180)
    near(R.d, {
      strength: [0.2028641071, 0.3755313694], kg: [-1, 4.4], sleep: [0, 0.2499526395],
      energy: [0.1499715837, 0.9998666085], mood: [0.2499619813, 0.9998479251]
    })
    expect(R.lines.map(l => l[0])).toEqual(['train30', 'protein', 'light', 'steps'])
    expect(R.lines[0][1]).toMatch(/^After the first 30 days the model assumes 4 lifting days a week\. Lifting hard every day/)
    expect(R.lines[1][1]).toBe('About 113 g a day adds a little more muscle and strength on top of training. On its own it changes little.')
  })

  it('changes nothing with no lever, and says so for levers that do not apply', () => {
    const R = simRun(new Set(), 90)
    expect(R.d).toEqual({ strength: [0, 0], kg: [0, 0], sleep: [0, 0], energy: [0, 0], mood: [0, 0] })
    expect(R.lines).toEqual([])
    for (const k of Object.keys(state.log)) {
      state.log[k].drinks = 0
      state.log[k].caf = 1
    }
    state.updated++
    expect(simRun(new Set(['nodrink', 'cafnoon', 'protein', 'creatine']), 90).lines).toEqual([
      ['creatine', '3 to 5 g a day. About 4 kg more upper-body and 11 kg more lower-body strength than placebo with training. Expect 1 to 2 kg on the scale in 2 to 4 weeks: water in muscle, not fat. Without training it does very little.'],
      ['protein', 'Without training, extra protein changes little. Pair it with Train 3× a week.'],
      ['nodrink', 'You log almost no drinks, so the model shows little change.'],
      ['cafnoon', 'You rarely have late caffeine, so little changes.']
    ])
  })

  it('saturates along 1 - e^(-t/tau)', () => {
    expect(sat(0, 10)).toBe(0)
    expect(sat(10, 10)).toBeCloseTo(0.6321205588, 9)
    expect(SIMS).toHaveLength(9)
    expect(SIM.sleep8.exp).toBe('earlybed')
  })
})

describe('simulator models', () => {
  it('defaults to training plus creatine, 90 days, strength', () => {
    const m = vSimModel()
    expect(m.sel).toEqual(['train3', 'creatine'])
    expect([m.T, m.metric, m.empty]).toEqual([90, 'strength', false])
    expect(m.tiles.map(t => [t.m, t.v, t.s, t.on])).toEqual([
      ['strength', '+16% to +32%', 'Squat 82→102 · Bench 57→71 kg', true],
      ['kg', '+1.6 kg to +3.8 kg', '70.9 kg now', false],
      ['sleep', '+0 min to +0 min', '7 h 51 now', false],
      ['energy', '+0.1 to +0.4', '3.4 of 5 now', false],
      ['mood', '+0.1 to +0.5', '3.2 of 5 now', false]
    ])
    expect(m.sims.filter(s => s.on).map(s => s.id)).toEqual(['train3', 'creatine'])
    expect(m.horizons).toEqual([{ v: 30, on: false }, { v: 90, on: true }, { v: 180, on: false }])
    expect(m.lines.map(l => [l.id, l.t, l.g, l.exp])).toEqual([['train3', 'Train 3× a week', 'Strong evidence', null], ['creatine', 'Creatine 3–5 g a day', 'Holds up', null]])
    expect(m.sup.options).toHaveLength(35)
    expect(m.sup.verdict).toBe(null)
    expect(m.chart.value).toBe('Strength +24%')
  })

  it('follows the chosen levers, horizon, metric and supplement', () => {
    ui.sim = ['sleep8', 'nodrink', 'cafnoon']
    actSimH(30)
    actSimM('sleep')
    actSimSup('Vitamin D')
    const m = vSimModel()
    expect(m.tiles.map(t => t.v)).toEqual(['+0% to +0%', '−0.5 kg to −0.2 kg', '+8 min to +34 min', '+0.2 to +0.4', '+0.1 to +0.4'])
    expect(m.tiles.find(t => t.on).m).toBe('sleep')
    expect(m.lines.map(l => l.exp)).toEqual(['earlybed', 'weekdaydry', 'cafnoon'])
    expect(m.sup.verdict).toEqual({
      name: 'Vitamin D', v: 'l', label: 'Partly',
      detail: 'Only if you get little sun or test low. Does not prevent major disease in healthy adults.',
      note: 'Maybe a small effect for some people. Not modelled.'
    })
    expect(m.chart).toMatchObject({ value: 'Sleep 8 h 12', baseY: 114.6, valueY: 52, label: 'Projected sleep over 30 days', x1: 28, x2: 312 })
    expect(m.chart.rows).toHaveLength(25)
    expect(m.chart.rows[24].mid).toBeCloseTo(8.1978736569, 9)
    expect(m.chart.line.startsWith('28.0,114.6 39.8,106.1 51.7,99.0')).toBe(true)
  })

  it('gives every chart point its place and its wording, and a short table', () => {
    ui.sim = ['sleep8', 'nodrink', 'cafnoon']
    actSimH(30)
    actSimM('sleep')
    const c = vSimModel().chart
    expect(c.baseTxt).toBe('7 h 51')
    expect(c.rows[0]).toMatchObject({ t: 0, x: 28, yLo: 114.6, yHi: 114.6, yMid: 114.6, day: 'Now', loTxt: '7 h 51', hiTxt: '7 h 51', midTxt: '7 h 51' })
    expect(c.rows[24]).toMatchObject({ t: 30, x: 312, yMid: c.endY, day: 'Day 30', midTxt: '8 h 12' })
    // the points are the ones the band and the line are drawn through
    expect(c.line).toBe(c.rows.map(r => `${r.x.toFixed(1)},${r.yMid.toFixed(1)}`).join(' '))
    expect(c.band.split(' ').slice(0, 25)).toEqual(c.rows.map(r => `${r.x.toFixed(1)},${r.yHi.toFixed(1)}`))
    expect(c.table.map(r => r.day)).toEqual(['Now', 'Day 5', 'Day 10', 'Day 15', 'Day 20', 'Day 25', 'Day 30'])
    expect(c.table[6]).toBe(c.rows[24])

    const R = simRun(new Set(['train3', 'creatine']), 90)
    expect(['strength', 'kg', 'energy'].map(m => { const r = simChartModel(R, m, 90).rows[24]; return [r.loTxt, r.midTxt, r.hiTxt] })).toEqual([
      ['+16%', '+24%', '+32%'], ['72.5 kg', '73.6 kg', '74.7 kg'], ['3.5', '3.6', '3.8']
    ])
    expect(simChartModel(R, 'strength', 90).table.map(r => r.day)).toEqual(['Now', 'Day 15', 'Day 30', 'Day 45', 'Day 60', 'Day 75', 'Day 90'])
    expect(simChartModel(R, 'strength', 90).baseTxt).toBe('+0%')
  })

  it('offers no experiment while one is running', () => {
    ui.sim = ['sleep8']
    state.exps = [{ id: 'cafnoon', start: '2026-11-28' }]
    expect(vSimModel().lines[0].exp).toBe(null)
  })

  it('labels each metric at the end of its line', () => {
    const R = simRun(new Set(['train3', 'creatine']), 90)
    expect(['strength', 'kg', 'sleep', 'energy', 'mood'].map(m => simChartModel(R, m, 90).value)).toEqual([
      'Strength +24%', '73.6 kg', 'Sleep 7 h 51', 'Energy 3.6', 'Mood 3.5'
    ])
    // a flat line still gets a visible band of padding around it
    const c = simChartModel(R, 'sleep', 90)
    expect([c.y0, c.y1]).toEqual([R.B.sleep - .5, R.B.sleep + .5])
  })

  it('shows only the picker when nothing is chosen, and no page before setup', () => {
    ui.sim = []
    const m = vSimModel()
    expect([m.empty, m.tiles, m.lines, m.chart]).toEqual([true, [], [], null])
    state.setup = false
    expect(vSimModel()).toBe(null)
  })
})

describe('simulator actions', () => {
  it('toggles levers, keeping the two training plans exclusive', () => {
    actSimTog('sleep8')
    expect(ui.sim).toEqual(['train3', 'creatine', 'sleep8'])
    actSimTog('train30')
    expect(ui.sim).toEqual(['creatine', 'sleep8', 'train30'])
    actSimTog('train3')
    expect(ui.sim).toEqual(['creatine', 'sleep8', 'train3'])
    actSimTog('creatine')
    expect(ui.sim).toEqual(['sleep8', 'train3'])
  })

  it('stores horizon, metric and supplement on ui', () => {
    actSimH('180')
    actSimM('mood')
    actSimSup('Creatine monohydrate')
    expect([ui.simT, ui.simM, ui.simSup]).toEqual([180, 'mood', 'Creatine monohydrate'])
    expect(vSimModel().sup.verdict.note).toBe('Add it to the simulation above to see the effect.')
  })
})

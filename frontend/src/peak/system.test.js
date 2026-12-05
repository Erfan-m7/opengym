import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setToast } from './core.js'
import { runKey } from './run.js'
import { threeWeeks, seed } from './testing/fixture.js'
import {
  DOMAINS, SCORE_WORD, SCORE_CLS, SYS_CACHE, sysScores, weekAgo, sysNav, sparkLineModel, radarModel, rhythmModel,
  sleepPanelModel, sinceCardModel, vSystemModel, actSeasonEdit, actSeasonCancel, actSeason,
  actGedit, actSetGoal, actPedit, actPlan, actWaistOpen
} from './system.js'

let toasts
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  for (const k in SYS_CACHE) delete SYS_CACHE[k]
  delete ui.seasonEdit
  delete ui.gedit
  delete ui.pedit
  delete ui.waist
  toasts = []
  setToast(m => toasts.push(m))
  seed(threeWeeks())
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('sysScores', () => {
  it('scores each domain from the last 7 days', () => {
    const sc = sysScores(runKey())
    expect(sc.d).toEqual({
      sleep: { s: 79, m: ['7 h 51 average', '3 of 6 nights on time'] },
      energy: { s: 58, m: ['3.3 of 5 average', '3 good days'] },
      mind: { s: 66, m: ['Mood 3.2 of 5', 'Stress not logged'] },
      move: { s: 80, m: ['3 sessions this week', '2 lift patterns missing'] },
      food: { s: 67, m: ['Protein hit 2 of 6 days', '113 g a day target'] },
      focus: null,
      people: null,
      limits: { s: 60, m: ['9 drinks this week', '6 most in a day'] }
    })
    expect(sc.total).toBe(68)
    expect(sc.n).toBe(6)
  })

  it('scores earlier weeks, and nothing outside the logged span', () => {
    expect(weekAgo('2026-11-30', 1)).toBe('2026-11-23')
    expect(sysScores('2026-11-23').total).toBe(69)
    expect(sysScores('2026-11-12').total).toBe(72)
    // before the start day, and a week that is mostly in the future
    expect(sysScores('2026-11-08')).toEqual({ d: Object.fromEntries(DOMAINS.map(D => [D.id, null])), total: null, n: 0 })
    expect(sysScores('2026-12-05').total).toBe(null)
  })

  it('needs two scored domains for a total', () => {
    for (const k of Object.keys(state.log)) state.log[k] = { energy: state.log[k].energy }
    state.sleep = {}
    state.lifts = {}
    state.updated++
    const sc = sysScores(runKey())
    expect(sc.n).toBe(1)
    expect(sc.d.energy.s).toBe(58)
    expect(sc.total).toBe(null)
  })

  it('words and colours a score', () => {
    expect([80, 79, 65, 64, 50, 49].map(SCORE_WORD)).toEqual(['Strong', 'Good', 'Good', 'Fair', 'Fair', 'Low'])
    expect([65, 64, 50, 49].map(SCORE_CLS)).toEqual(['sg', 'sf', 'sf', 'sl'])
  })
})

describe('system models', () => {
  it('draws a sparkline over gaps', () => {
    expect(sparkLineModel([0, 50, null, 100])).toEqual({ w: 120, h: 28, pts: [[0, 26], [40, 14], [120, 2]], points: '0.0,26.0 40.0,14.0 120.0,2.0' })
    expect(sparkLineModel([null, 5])).toBe(null)
  })

  it('builds the balance radar from the scored domains', () => {
    const r = radarModel(sysScores(runKey()))
    expect(r.label).toBe('Balance: Sleep 79, Energy 58, Mind 66, Movement 80, Nutrition 67, Limits 60')
    expect(r.axes.map(a => [a.id, a.s, a.x, a.y])).toEqual([
      ['sleep', 79, 110, 43.4], ['energy', 58, 149.2, 82.4], ['mind', 66, 154.6, 130.7],
      ['move', 80, 110, 167.4], ['food', 67, 64.7, 131.1], ['limits', 60, 69.5, 81.6]
    ])
    expect(r.shape).toBe('110.0,43.4 149.2,82.4 154.6,130.7 110.0,167.4 64.7,131.1 69.5,81.6')
    expect(r.rings[3]).toBe('110.0,27.0 177.5,66.0 177.5,144.0 110.0,183.0 42.5,144.0 42.5,66.0')
    expect(r.labels[1]).toEqual({ t: 'Energy', x: 192.4, y: 61.4 })
    expect(radarModel({ d: { sleep: { s: 50 }, energy: { s: 50 } } })).toBe(null)
  })

  it('lists energy, mood and sleep for the week', () => {
    expect(rhythmModel(runKey()).map(c => [c.d, c.energy, c.mood, c.e, c.m, c.s])).toEqual([
      ['2026-11-24', 4, 3, 80, 60, 87], ['2026-11-25', 4, 2, 80, 40, 87], ['2026-11-26', 2, 3, 40, 60, 81],
      ['2026-11-27', 4, 3, 80, 60, 87], ['2026-11-28', 3, 4, 60, 80, 91], ['2026-11-29', 3, 4, 60, 80, 91],
      ['2026-11-30', undefined, undefined, 0, 0, 0]
    ])
  })

  it('summarises the week of sleep', () => {
    const p = sleepPanelModel(runKey())
    expect([p.avg, p.bedtime, p.spread]).toEqual(['7 h 51', '11:59 pm', '±57 min'])
    expect(p.bars.map(b => b.pct)).toEqual([64, 64, 54, 64, 69, 69, 0])
    expect(p.bars.some(b => b.lo)).toBe(false)
    state.sleep = {}
    expect(sleepPanelModel(runKey())).toBe(null)
  })

  it('looks back from the first two weeks to the last two', () => {
    expect(sinceCardModel(runKey())).toEqual({
      rows: [
        { t: 'Sleep', a: '7 h 51', b: '7 h 51', d: '+0 min', up: true, down: false },
        { t: 'Energy', a: '3.4', b: '3.4', d: '−0.0', up: false, down: true },
        { t: 'Mood', a: '3.1', b: '3.2', d: '+0.0', up: true, down: false },
        { t: 'Drinks a week', a: '9', b: '10', d: '+1', up: false, down: true }
      ],
      lifts: [
        { t: 'Back squat', a: '70 kg', b: '82 kg', d: '+18%', up: true, down: false },
        { t: 'Bench press', a: '57 kg', b: '57 kg', d: '+0%', up: false, down: false }
      ],
      kept: []
    })
    // hidden for the first three weeks
    expect(sinceCardModel('2026-11-29')).toBe(null)
  })

  it('assembles the overview', () => {
    const m = vSystemModel()
    expect(m.e).toBe('2026-11-30')
    expect(m.score.total).toBe(68)
    expect(m.score.deltaTxt).toBe('▼ −1 vs last 7 days')
    expect(m.daily).toEqual([71, 70, 69, 69, 70, 69, 69, 70, 71, 68, 70, 69, 69, 68])
    expect(m.mom).toEqual([69, 69, 68])
    expect(m.momentum.label).toBe('3 weeks')
    expect(m.momentum.spark.points).toBe('0.0,18.1 100.0,18.1 200.0,18.6')
    expect(m.momentum.series).toEqual([{ k: '2026-11-16', v: 69 }, { k: '2026-11-23', v: 69 }, { k: '2026-11-30', v: 68 }])
    expect(m.score.series).toHaveLength(14)
    expect(m.score.series[0]).toEqual({ k: '2026-11-17', v: 71 })
    expect(m.score.series[13]).toEqual({ k: '2026-11-30', v: 68 })
    expect(m.season).toMatchObject({ editing: false, name: 'Build momentum', start: '2026-11-09', week: 4, prio: [], editLabel: 'Set 3 priorities' })
    expect(m.balance.map(b => b.s)).toEqual([79, 58, 66, 80, 67, null, null, 60])
    expect(m.domains.map(d => [d.id, d.area, d.word, d.cls, d.m])).toEqual([
      ['sleep', 'sleep', 'Good', 'sg', '7 h 51 average'], ['energy', 'focus', 'Fair', 'sf', '3.3 of 5 average'],
      ['mind', 'mood', 'Good', 'sg', 'Mood 3.2 of 5'], ['move', 'train', 'Strong', 'sg', '3 sessions this week'],
      ['food', 'fuel', 'Good', 'sg', 'Protein hit 2 of 6 days'], ['focus', 'focus', '', '', 'No data this week'],
      ['people', 'people', '', '', 'No data this week'], ['limits', 'limits', 'Fair', 'sf', '9 drinks this week']
    ])
    expect(m.exps).toEqual({ summary: 'None yet. Start one on Week.', running: false, rows: [] })
    expect(m.map.capKind).toBe('early')
    expect(m.map.cap).toBe('Early signs only. Lines firm up as you run more days.')
    expect(m.map.model.edges).toHaveLength(1)
    expect(m.links).toEqual([{
      lv: 'dry', oc: 'energy', lbl: 'No drinks the night before', outcome: 'energy', txt: 'energy 3.6 vs 3.0 of 5',
      nA: 14, nB: 6, days: '14+6 days', strength: 'early sign, may overlap with weekends'
    }])
    expect(m.since.rows).toHaveLength(4)
    expect(m.radar.axes).toHaveLength(6)
  })

  it('shows nothing before setup', () => {
    state.setup = false
    expect(vSystemModel()).toBe(null)
  })

  it('marks the current section in the switcher', () => {
    expect(sysNav('simulate')).toEqual([
      { v: 'system', t: 'Overview', on: false }, { v: 'simulate', t: 'Simulate', on: true },
      { v: 'character', t: 'Him', on: false }, { v: 'areas', t: 'Areas', on: false }
    ])
  })
})

describe('season', () => {
  it('opens the form and saves name and priorities', () => {
    actSeasonEdit()
    expect(vSystemModel().season.editing).toBe(true)
    expect(actSeason({ name: '  Lean and strong  ', p0: 'Sleep by 11', p1: '', p2: ' Bench 60 ' })).toEqual({ ok: true })
    expect(state.season).toEqual({ name: 'Lean and strong', start: '2026-11-30', prio: ['Sleep by 11', '', 'Bench 60'] })
    expect(toasts).toEqual(['Season saved'])
    const s = vSystemModel().season
    expect(s).toMatchObject({ editing: false, name: 'Lean and strong', week: 1, prio: ['Sleep by 11', 'Bench 60'], editLabel: 'Edit season' })
    expect(s.form.prio).toEqual(['Sleep by 11', '', 'Bench 60'])
  })

  it('cancels the form without touching the season', () => {
    state.season = { name: 'Old', start: '2026-11-16', prio: ['a', '', ''] }
    actSeasonEdit()
    actSeasonCancel()
    expect(vSystemModel().season).toMatchObject({ editing: false, name: 'Old', prio: ['a'] })
    expect(toasts).toEqual([])
  })

  it('falls back to the default name and keeps the start day', () => {
    state.season = { name: 'Old', start: '2026-11-16', prio: [] }
    actSeason({ name: '', p0: 'x'.repeat(80), p1: undefined, p2: null })
    expect(state.season.name).toBe('Build momentum')
    expect(state.season.start).toBe('2026-11-16')
    expect(state.season.prio).toEqual(['x'.repeat(60), '', ''])
  })
})

describe('series for charts', () => {
  it('leaves out days and weeks without a total', () => {
    state.started = '2026-11-25'
    for (const k in SYS_CACHE) delete SYS_CACHE[k]
    const m = vSystemModel()
    expect(m.score.series.map(p => p.k)).toEqual(m.daily.map((v, i) => v === null ? null : `2026-11-${17 + i}`).filter(Boolean))
    expect(m.score.series.every(p => p.v !== null)).toBe(true)
    expect(m.momentum.series).toEqual([{ k: '2026-11-30', v: m.sc.total }])
  })
})

describe('area page actions', () => {
  it('opens and closes the goal choices, one area at a time', () => {
    actGedit('sleep')
    expect(ui.gedit).toBe('sleep')
    actGedit('fuel')
    expect(ui.gedit).toBe('fuel')
    actGedit('fuel')
    expect(ui.gedit).toBeNull()
  })

  it('changes the goal and closes the choices', () => {
    actGedit('sleep')
    actSetGoal('sleep', 'avg')
    expect(state.goals.sleep).toBe('avg')
    expect(ui.gedit).toBeNull()
    expect(toasts).toEqual(['Goal changed'])
  })

  it('toggles the plan editor', () => {
    actPedit('train')
    expect(ui.pedit).toBe('train')
    actPedit('train')
    expect(ui.pedit).toBeNull()
  })

  it('saves a plan, and removes it when the text is empty', () => {
    ui.pedit = 'sleep'
    expect(actPlan('sleep', '  If it is 10 pm, then I plug my phone in the hall  ')).toEqual({ ok: true, msg: 'Plan saved' })
    expect(state.plans.sleep).toBe('If it is 10 pm, then I plug my phone in the hall')
    expect(ui.pedit).toBeNull()
    expect(state.xf).toEqual([])
    actPlan('sleep', '   ')
    expect('sleep' in state.plans).toBe(false)
    expect(toasts).toEqual(['Plan saved', 'Plan saved'])
  })

  it('adds the questions of an area he is not working on to the check-in', () => {
    const r = actPlan('limits', 'If it is Friday, then I stop at four')
    expect(state.xf).toEqual(['drinks', 'vice'])
    expect(r.msg).toBe('Plan saved. Added standard drinks and nicotine, cannabis or betting to your check-in')
    expect(toasts).toEqual([r.msg])
    // the second time there is nothing left to add
    expect(actPlan('limits', 'If it is Friday, then I stop at three').msg).toBe('Plan saved')
    expect(state.xf).toEqual(['drinks', 'vice'])
  })

  it('fills the clock time in a question it names', () => {
    state.areas = ['train']
    const r = actPlan('sleep', 'If it is late, then I go to bed')
    expect(state.xf).toEqual(['phone', 'caf'])
    expect(r.msg).toMatch(/^Plan saved\. Added phone down by \d.* and last caffeine to your check-in$/)
    expect(r.msg).not.toContain('{')
  })

  it('opens the waist form', () => {
    actWaistOpen()
    expect(ui.waist).toBe(true)
    actWaistOpen(false)
    expect(ui.waist).toBe(false)
  })
})

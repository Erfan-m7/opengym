import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setL, setToast, nums, days, nice } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { LINK_CACHE } from './links.js'
import { dayPlan } from './char.js'
import { AREA_STEPS, areaDay, vWeekModel, actWeekok, actPriedit, actPri, actMoney, actRvopen, actReviewed } from './week.js'

const K = '2026-11-30'
const ALL = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks']
const WEEK = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', K]
const flush = () => {
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  for (const k of Object.keys(LINK_CACHE)) delete LINK_CACHE[k]
}

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
  ui.priEdit = false
  ui.rvOpen = false
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('areaDay', () => {
  it('scores an area from the steps it owns', () => {
    expect(AREA_STEPS.sleep).toEqual(['wake', 'phone', 'bed'])
    // wake logged, phone down, in bed logged: Wednesday all three, Tuesday phone in bed
    expect(WEEK.map(k => areaDay('sleep', k, nums()))).toEqual([2 / 3, 1, 1, 2 / 3, 1, 2 / 3, null])
    // training only counts on days that ask for it
    expect(WEEK.map(k => areaDay('train', k, nums()))).toEqual([null, 1, null, 1, null, null, null])
  })

  it('reads food, mood, drinks and people straight from the log', () => {
    expect(WEEK.map(k => areaDay('fuel', k, nums()))).toEqual([1, .5, .5, 1, .5, .5, null])
    expect(WEEK.map(k => areaDay('mood', k, nums()))).toEqual([.5, 0, .5, .5, 1, 1, null])
    // Friday: 6 drinks
    expect(WEEK.map(k => areaDay('limits', k, nums()))).toEqual([1, 1, 1, 0, 1, 1, null])
    expect(areaDay('people', K, nums())).toBeNull()
    setL(K, 'protein', 1)
    setL(K, 'mood', 3)
    setL(K, 'drinks', 2)
    setL(K, 'vice', 1)
    setL(K, 'social', 2)
    expect(['fuel', 'mood', 'limits', 'people'].map(a => areaDay(a, K, nums()))).toEqual([.5, .5, 0, 1])
  })

  it('is null for the future, before the start and for areas with no step that day', () => {
    expect(['sleep', 'train', 'fuel'].map(a => areaDay(a, '2026-12-01', nums()))).toEqual([null, null, null])
    expect(['sleep', 'train', 'fuel'].map(a => areaDay(a, '2026-11-08', nums()))).toEqual([null, null, null])
    expect(areaDay('looks', K, nums())).toBeNull()
    expect(areaDay('nothing', K, nums())).toBeNull()
  })

  it('counts a past day with nothing ticked as missed, today as open', () => {
    state.areas = ALL.slice()
    flush()
    expect(areaDay('looks', '2026-11-29', nums())).toBe(0)
    expect(areaDay('looks', K, nums())).toBeNull()
    state.done = { [K]: { wake: 'd' } }
    expect(areaDay('sleep', K, nums())).toBeCloseTo(1 / 3)
  })
})

describe('vWeekModel', () => {
  it('shows setup instead until the app is set up', () => {
    seed({})
    expect(vWeekModel()).toEqual({ setup: false })
  })

  it('heads the page with the last seven days', () => {
    const m = vWeekModel()
    expect(m).toMatchObject({ setup: true, k: K, mk: K, ks: WEEK })
    expect(m.head).toEqual({
      title: 'This week', sub: 'Week 4 · last 7 days', c: 22, t: 75,
      ring: { p: 22 / 75, c: 'p' }, aria: '22 of 75 steps done in the last 7 days'
    })
    expect(m.grid.days.map(d => d.today)).toEqual([false, false, false, false, false, false, true])
    expect(m.grid.days[0]).toEqual({ dk: '2026-11-24', label: nice('2026-11-24', { weekday: 'short' }).slice(0, 2), name: nice('2026-11-24', { weekday: 'long' }), today: false })
    expect(m.grid.days.map(d => d.name)).toEqual(['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday'])
  })

  it('has one scorecard row per area and one cell per day', () => {
    const m = vWeekModel()
    expect(m.grid.rows.map(r => [r.id, r.label, r.cells.map(c => c.cls).join(' ')])).toEqual([
      ['sleep', 'Sleep', 'half full full half full half na'],
      ['train', 'Training', 'na full na full na na na'],
      ['fuel', 'Food', 'full half half full half half na']
    ])
    expect(m.grid.rows[0].cells[1]).toEqual({ dk: '2026-11-25', v: 1, cls: 'full', aria: `${nice('2026-11-25', { weekday: 'long' })}: done` })
    expect(m.grid.rows[0].cells[0].aria).toMatch(/: partly$/)
    expect(m.grid.rows[1].cells[0].aria).toMatch(/: nothing yet$/)
    expect(m.grid.legend).toEqual([['full', 'Done'], ['half', 'Partly'], ['none', 'Missed'], ['na', 'Nothing asked']])
  })

  it('scores every area that is on', () => {
    state.areas = ALL.slice()
    flush()
    expect(vWeekModel().grid.rows.map(r => [r.label, r.cells.map(c => c.cls).join(' ')])).toEqual([
      ['Sleep', 'half full full half full half na'],
      ['Training', 'na full na full na na na'],
      ['Food', 'full half half full half half na'],
      ['Focus', 'half half none half half half na'],
      ['Mood', 'half none half half full full na'],
      ['People', 'none none none none none none na'],
      ['Drinks', 'full full full none full full na'],
      ['Skin', 'none none none none none none na']
    ])
  })

  it('totals each day under the grid', () => {
    const row = vWeekModel().grid.dayRow
    expect(row.map(d => [d.dk, d.s, d.pct])).toEqual([
      ['2026-11-24', { c: 3, n: 10 }, 30],
      ['2026-11-25', { c: 5, n: 11 }, 45],
      ['2026-11-26', { c: 3, n: 10 }, 30],
      ['2026-11-27', { c: 4, n: 12 }, 33],
      ['2026-11-28', { c: 4, n: 11 }, 36],
      ['2026-11-29', { c: 3, n: 10 }, 30],
      [K, { c: 0, n: 11 }, 0]
    ])
    expect(row[0].disabled).toBe(false)
    expect(row[0].act).toEqual({ act: 'day', k: '2026-11-24' })
    expect(row[1].aria).toBe(`${nice('2026-11-25', { weekday: 'long' })}: 5 of 11 steps. Open this day`)
  })

  it('leaves out days before the start', () => {
    state.started = '2026-11-28'
    const m = vWeekModel()
    expect(m.head).toMatchObject({ c: 7, t: 32 })
    expect(m.grid.dayRow.map(d => d.disabled)).toEqual([true, true, true, true, false, false, false])
    expect(m.grid.dayRow[0]).toMatchObject({ s: null, pct: 0, aria: nice('2026-11-24', { weekday: 'long' }) })
    expect(m.grid.rows[0].cells.slice(0, 4).map(c => c.cls)).toEqual(['na', 'na', 'na', 'na'])
  })

  it('prefills the plan from the template and the patterns', () => {
    const m = vWeekModel()
    expect(m.plan).toEqual({
      ok: false,
      rows: [
        { icon: 'train', t: 'Training', v: 'Mon, Wed, Fri at 5:30 pm', act: { act: 'go', v: 'character' } },
        { icon: 'sleep', t: 'In bed', v: '11:00 pm every night', act: { act: 'go', v: 'character' } },
        // Fridays have averaged 6 drinks, so Friday's plan carries a limit
        { icon: 'limits', t: 'Drinks', v: '4 drinks at most on Friday', act: { act: 'go', v: 'limits' } }
      ],
      pri: '', priEdit: false,
      okAct: { act: 'weekok', k: K }
    })
  })

  it('shows tonight’s bedtime while it is stepping back', () => {
    for (const k of days(K, 15)) if (state.sleep[k] && ![6, 0].includes(new Date(k + 'T12:00').getDay())) state.sleep[k].b = '23:40'
    flush()
    expect(vWeekModel().plan.rows[1].v).toBe('11:30 pm tonight, stepping toward 11:00 pm')
  })

  it('falls back to the standing drink limit when Fridays are fine', () => {
    for (const k of ['2026-11-27', '2026-11-20', '2026-11-13']) setL(k, 'drinks', 2)
    flush()
    expect(vWeekModel().plan.rows[2].v).toBe('Under 10 a week, 4 a day at most')
  })

  it('carries proposals to move a training day', () => {
    for (const k of days('2026-11-29', 28)) {
      if ([1, 5].includes(new Date(k + 'T12:00').getDay())) {
        delete state.lifts[k]
        setL(k, 'train', 'rest')
      }
    }
    flush()
    const m = vWeekModel()
    expect(m.head).toMatchObject({ c: 21, t: 75 })
    expect(m.props).toEqual([
      {
        id: 'mv1', t: 'Move Monday training to Tuesday?', why: 'You missed 3 of the last 3 Monday sessions.',
        yes: { label: 'Move it', act: { act: 'prop', id: 'mv1', from: 1, to: 2 } },
        no: { label: 'Keep it', act: { act: 'propno', id: 'mv1', k: K } }
      },
      {
        id: 'mv5', t: 'Move Friday training to Saturday?', why: 'You missed 3 of the last 3 Friday sessions.',
        yes: { label: 'Move it', act: { act: 'prop', id: 'mv5', from: 5, to: 6 } },
        no: { label: 'Keep it', act: { act: 'propno', id: 'mv5', k: K } }
      }
    ])
  })

  it('has the review due on a Monday and the money check off', () => {
    const m = vWeekModel()
    expect(m.review.show).toBe(true)
    expect(m.reviewNext).toBe('Review opens Sunday.')
    expect(m.money).toEqual({ on: false, text: 'Off. 10 minutes on Sunday: what came in, what went out', label: 'Add' })
  })
})

describe('actions', () => {
  it('actWeekok marks the week as set', () => {
    actWeekok(K)
    expect(state.week).toEqual({ [K]: { ok: 1 } })
    expect(vWeekModel().plan).toMatchObject({ ok: true, okAct: null })
    expect(toasts).toEqual(['Week set'])
  })

  it('actPri names the week’s priority, and the focus block takes it', () => {
    state.areas = ALL.slice()
    flush()
    actWeekok(K)
    actPriedit()
    expect(vWeekModel().plan.priEdit).toBe(true)
    expect(actPri('  finish the assignment  ')).toEqual({ ok: true })
    expect(state.week).toEqual({ [K]: { ok: 1, pri: 'finish the assignment' } })
    expect(ui.priEdit).toBe(false)
    expect(vWeekModel().plan.pri).toBe('finish the assignment')
    expect(dayPlan(nums(), K).items.find(x => x.id === 'focus').do).toBe('90 minutes on this week’s priority: finish the assignment.')
    actPri('')
    expect(state.week[K]).toEqual({ ok: 1, pri: '' })
    expect(toasts).toEqual(['Week set', 'Priority set. Focus blocks go to it.', 'Priority cleared'])
  })

  it('actPri keeps 60 characters and files it under the week’s Monday', () => {
    vi.setSystemTime(new Date(2026, 11, 3, 12))
    actPri('x'.repeat(80))
    expect(state.week[K].pri).toBe('x'.repeat(60))
  })

  it('actMoney switches the Sunday money check', () => {
    actMoney()
    expect(state.money).toBe(true)
    expect(vWeekModel().money).toEqual({ on: true, text: 'Sunday evening, 10 minutes', label: 'Turn off' })
    expect(dayPlan(nums(), '2026-11-29').items.some(x => x.id === 'money')).toBe(true)
    expect(dayPlan(nums(), K).items.some(x => x.id === 'money')).toBe(false)
    actMoney()
    expect(state.money).toBe(false)
    expect(toasts).toEqual(['Money check added to Sundays', 'Money check off'])
  })

  it('actRvopen opens the review and actReviewed closes it for the week', () => {
    actRvopen()
    expect(ui.rvOpen).toBe(true)
    actReviewed()
    expect(state.reviewed).toBe(K)
    expect(vWeekModel().review.show).toBe(false)
    expect(toasts).toEqual(['Plans kept. Next review on Sunday evening'])
  })

  it('actReviewed can close quietly', () => {
    actReviewed(true)
    expect(state.reviewed).toBe(K)
    expect(toasts).toEqual([])
  })
})

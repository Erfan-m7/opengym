import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setL, setToast, nums, days } from './core.js'
import * as store from './store.js'
import * as util from './util.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { LINK_CACHE } from './links.js'
import {
  charDefaults, charRename, normChar, CMKEYS_, toMin, dMin,
  CMKEYS, f1, CM, held, heldTag, cfill, weakest, on0, dayPlan, nextItem, listViewModel, vCharModel, readList,
  actCedit, actWho, actCdel, actCadd, actClist, actTday, actCday, actProp, actPropno, actSeason, SETUP_MAX_MSG, actSetup, actProfile
} from './char.js'

const K = '2026-11-30', SUN = '2026-11-29', SAT = '2026-11-28'
const ALL = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks']
const flush = () => {
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  for (const k of Object.keys(LINK_CACHE)) delete LINK_CACHE[k]
}
const plan = k => dayPlan(nums(), k).items.map(x => [x.id, x.m])

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
  ui.cedit = null
  ui.seasonEdit = false
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('the shared pieces', () => {
  it('passes on the state-shape helpers from the store and the clock maths from util', () => {
    expect(charDefaults).toBe(store.charDefaults)
    expect(charRename).toBe(store.charRename)
    expect(normChar).toBe(store.normChar)
    expect(CMKEYS_).toBe(store.CMKEYS_)
    expect(toMin).toBe(util.toMin)
    expect(dMin).toBe(util.dMin)
  })

  it('has a measure for every key', () => {
    expect(CMKEYS).toEqual([
      'none', 'wake', 'bed', 'sleep7', 'phone', 'caf', 'drinks4', 'dry', 'vice', 'protein', 'veg', 'crea', 'out', 'social', 'steps',
      'blocks', 'sun', 'skin', 'train3'
    ])
    expect(CMKEYS.every(m => CM[m] && typeof CM[m][0] === 'string')).toBe(true)
    expect(CM.sleep7[0]).toBe('Slept 7+ hours')
  })
})

describe('f1 and the measures', () => {
  it('f1 is null without an answer', () => {
    expect(f1(K, 'phone', v => v === 1)).toBeNull()
    expect(f1(SUN, 'phone', v => v === 1)).toBe(true)
    expect(f1('2026-11-27', 'drinks', v => v <= 4)).toBe(false)
  })

  it('judge one day each', () => {
    // Sunday: up at 9:20 against a 7:00 plan, in bed at 1:10
    expect(CM.wake[1](SUN)).toBe(false)
    expect(CM.bed[1](SUN)).toBe(false)
    expect(CM.sleep7[1](SUN)).toBe(true)
    expect(CM.wake[1]('2026-11-27')).toBe(true)
    expect(CM.wake[1](K)).toBeNull()
    expect(CM.dry[1](SAT)).toBe(false)
    expect(CM.drinks4[1](SAT)).toBe(true)
    // sunscreen: "UV low" is no answer either way
    setL(K, 'sun', 0)
    expect(CM.sun[1](K)).toBeNull()
    setL(K, 'sun', 2)
    expect(CM.sun[1](K)).toBe(false)
  })
})

describe('held', () => {
  it('counts the days a rule was kept over the last 14', () => {
    expect(CMKEYS.map(m => held(m, K))).toEqual([
      null, { c: 9, n: 13 }, { c: 7, n: 13 }, { c: 13, n: 13 }, { c: 9, n: 13 }, { c: 10, n: 13 }, { c: 11, n: 13 }, { c: 9, n: 13 },
      { c: 0, n: 0 }, { c: 4, n: 13 }, { c: 6, n: 13 }, { c: 9, n: 13 }, { c: 0, n: 0 }, { c: 0, n: 0 }, { c: 5, n: 13 }, { c: 0, n: 0 },
      { c: 0, n: 0 }, { c: 0, n: 0 }, { c: 3, n: 3, wk: 1 }
    ])
    expect(held('nonsense', K)).toBeNull()
  })

  it('heldTag words it', () => {
    expect(heldTag(null)).toBe('')
    expect(heldTag({ c: 9, n: 13 })).toBe('<span class="held l">Held 9 of 13 days</span>')
    expect(heldTag({ c: 7, n: 13 })).toBe('<span class="held a">Held 7 of 13 days</span>')
    expect(heldTag({ c: 13, n: 13 })).toBe('<span class="held w">Held 13 of 13 days</span>')
    expect(heldTag({ c: 0, n: 0 })).toBe('<span class="held s">Check in to track</span>')
    expect(heldTag({ c: 3, n: 3, wk: 1 })).toBe('<span class="held w">3 of 3 sessions this week</span>')
    expect(heldTag({ c: 2, n: 3, wk: 1 })).toBe('<span class="held l">2 of 3 sessions this week</span>')
    expect(heldTag({ c: 1, n: 3, wk: 1 })).toBe('<span class="held a">1 of 3 sessions this week</span>')
  })
})

describe('cfill and weakest', () => {
  it('cfill puts his numbers into a line', () => {
    expect(cfill('No caffeine after {coffee}.', nums())).toBe('No caffeine after 2:00 pm.')
    expect(cfill('Train at {train}.', nums())).toBe('Train at 5:30 pm.')
  })

  it('weakest is the tracked line kept least often', () => {
    const w = weakest(K, nums())
    expect(w.r).toEqual({ t: 'Protein target most days.', m: 'protein' })
    expect(w.kind).toBe('rule')
    expect(w.h).toEqual({ c: 4, n: 13 })
    expect(w.p).toBeCloseTo(4 / 13)
    expect(weakest(K, nums(), 14)).toBeNull()
  })

  it('on0 says whether an area is on', () => {
    expect(on0('train')).toBe(true)
    expect(on0('looks')).toBe(false)
  })
})

describe('dayPlan', () => {
  it('orders a training Monday from wake-up', () => {
    const p = dayPlan(nums(), K)
    expect(p.items.map(x => [x.id, x.m])).toEqual([
      ['wake', 420], ['out', 430], ['breakfast', 450], ['lunch', 750], ['caf', 840], ['dip', 900], ['train', 1050], ['dinner', 1110],
      ['wind', 1320], ['phone', 1350], ['bed', 1380]
    ])
    expect([p.win, p.trainDay, p.wm, p.bedM]).toEqual([8, true, 420, 1380])
    expect(p.adapt.items.breakfast.adj).toBe('Protein hit on 2 of your last 6 days. Breakfast is the easiest meal to fix.')
    const b = p.items[2]
    expect(b).toEqual({
      m: 450, id: 'breakfast', label: 'Breakfast with protein', area: 'fuel',
      do: '28 g of protein: 3 eggs, or 200 g Greek yoghurt with milk.',
      why: 'Spreading protein over 3 to 4 meals supports muscle growth better than one big serve.',
      note: '28 g of protein: 3 eggs, or 200 g Greek yoghurt with milk. Spreading protein over 3 to 4 meals supports muscle growth better than one big serve.',
      adj: 'Protein hit on 2 of your last 6 days. Breakfast is the easiest meal to fix.'
    })
    expect(p.items[0].do).toBe('Up at 7:00 am, then a glass of water. Same time on weekends.')
    expect(p.items[10].do).toBe('8 h 00 before your 7:00 am wake-up.')
  })

  it('shifts a Sunday by the capped lie-in', () => {
    const p = dayPlan(nums(), SUN)
    expect(p.items.map(x => [x.id, x.m])).toEqual([
      ['wake', 480], ['out', 490], ['breakfast', 510], ['lunch', 810], ['caf', 840], ['dip', 960], ['dinner', 1170], ['wind', 1320],
      ['phone', 1350], ['bed', 1380]
    ])
    expect([p.win, p.trainDay, p.wm, p.bedM]).toEqual([9, false, 480, 1380])
  })

  it('adds a recovery step and a later bedtime on the Saturday after drinks', () => {
    const p = dayPlan(nums(), SAT)
    expect(p.items.map(x => [x.id, x.m])).toEqual([
      ['wake', 480], ['out', 490], ['recover', 500], ['breakfast', 510], ['lunch', 810], ['caf', 840], ['dip', 960], ['dinner', 1170],
      ['wind', 1380], ['phone', 1410], ['bed', 0]
    ])
    expect([p.bedM, p.wm, p.win]).toEqual([0, 480, 8])
    expect(p.items[2]).toMatchObject({ label: 'Recover', area: 'limits', adj: '6 drinks last night.' })
  })

  it('has every step when every area is on', () => {
    state.areas = ALL.slice()
    flush()
    expect(dayPlan(nums(), K).items.map(x => x.id)).toEqual([
      'wake', 'out', 'skin', 'breakfast', 'focus', 'lunch', 'caf', 'dip', 'social', 'train', 'drinks', 'dinner', 'wind', 'phone', 'bed'
    ])
  })

  it('keeps only the base steps with food and training off', () => {
    state.areas = ['mood']
    flush()
    expect(dayPlan(nums(), K).items.map(x => [x.id, x.m, x.label])).toEqual([
      ['wake', 420, 'Wake up'], ['out', 430, 'Get outside'], ['lunch', 750, 'Walk after lunch'], ['caf', 840, 'Last caffeine'],
      ['dip', 900, 'Afternoon dip'], ['wind', 1320, 'Wind down'], ['phone', 1350, 'Phone down'], ['bed', 1380, 'In bed']
    ])
  })

  it('puts breakfast and focus after a morning session', () => {
    state.char.trainAt = '08:00'
    state.areas.push('focus')
    flush()
    expect(plan(K).slice(0, 6)).toEqual([['wake', 420], ['out', 430], ['train', 480], ['breakfast', 555], ['focus', 600], ['lunch', 750]])
  })

  it('trains on a day the session was moved to', () => {
    expect(dayPlan(nums(), '2026-12-01').trainDay).toBe(false)
    state.moved = { '2026-12-01': 1 }
    const p = dayPlan(nums(), '2026-12-01')
    expect(p.trainDay).toBe(true)
    expect(p.items.map(x => x.id).join(' ')).toBe('wake out breakfast lunch caf dip train dinner wind phone bed')
  })

  it('moves the last coffee to noon on a recover day', () => {
    state.sleep[K] = { b: '01:30', w: '07:00' }
    setL(K, 'energy', 1)
    flush()
    const p = dayPlan(nums(), K)
    expect(p.items.map(x => [x.id, x.m]).slice(3, 5)).toEqual([['caf', 720], ['lunch', 750]])
    // bed 30 minutes earlier, and the steps before it move too
    expect(p.bedM).toBe(1350)
    expect(p.items.slice(-3).map(x => [x.id, x.m])).toEqual([['wind', 1290], ['phone', 1320], ['bed', 1350]])
    expect(p.items.find(x => x.id === 'caf')).toMatchObject({
      do: 'Last coffee by noon today.', adj: 'Recover day (5 h 30 of sleep, energy drained). Caffeine now would cost tonight too.'
    })
  })
})

describe('nextItem', () => {
  it('is the first step from now on', () => {
    expect(nextItem(nums())).toMatchObject({ m: 750, id: 'lunch', label: 'Lunch, then a walk', area: 'fuel' })
    vi.setSystemTime(new Date(2026, 10, 30, 8, 10))
    expect(nextItem(nums()).id).toBe('lunch')
    vi.setSystemTime(new Date(2026, 10, 30, 21, 40))
    expect(nextItem(nums()).id).toBe('wind')
    // the day is measured from wake-up, so nothing is ahead after bedtime or before the alarm
    vi.setSystemTime(new Date(2026, 10, 30, 23, 55))
    expect(nextItem(nums())).toBeNull()
    vi.setSystemTime(new Date(2026, 10, 30, 6, 10))
    expect(nextItem(nums())).toBeNull()
  })
})

describe('listViewModel', () => {
  it('hides default lines whose area is off and shows three up front', () => {
    const m = listViewModel('rules', nums(), K)
    expect(m).toMatchObject({ kind: 'rules', title: 'His rules', no: false, edit: false, empty: false })
    // line 4, "Plans with people every week", belongs to the people area
    expect(m.lines.map(l => l.i)).toEqual([0, 1, 2, 3, 5, 6, 7])
    expect(m.shown.map(l => l.i)).toEqual([0, 1, 2])
    expect(m.more.map(l => l.i)).toEqual([3, 5, 6, 7])
    expect(m.lines[1]).toEqual({ i: 1, t: 'Train three times a week.', text: 'Train three times a week.', m: 'train3', own: 0, held: { c: 3, n: 3, wk: 1 } })
    expect(m.lines[4].held).toBeNull()
    expect(m.options[0]).toEqual({ m: 'none', label: 'Not tracked' })
    expect(m.options).toHaveLength(19)
  })

  it('fills the templates in "What he won’t do"', () => {
    const m = listViewModel('wont', nums(), K)
    expect(m).toMatchObject({ kind: 'wont', title: 'What he won’t do', no: true })
    expect(m.lines.map(l => l.i)).toEqual([0, 1, 5, 6, 7])
    expect(m.shown.map(l => l.i)).toEqual([0, 1, 5])
    expect(m.more.map(l => l.i)).toEqual([6, 7])
    expect(m.lines[1]).toEqual({ i: 1, t: 'No caffeine after {coffee}.', text: 'No caffeine after 2:00 pm.', m: 'caf', own: 0, held: { c: 10, n: 13 } })
  })

  it('lists every line while editing', () => {
    ui.cedit = 'rules'
    const m = listViewModel('rules', nums(), K)
    expect(m.edit).toBe(true)
    expect(m.lines.map(l => l.i)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(listViewModel('wont', nums(), K).edit).toBe(false)
  })

  it('says when the list is empty', () => {
    state.char.rules = []
    expect(listViewModel('rules', nums(), K)).toMatchObject({ empty: true, lines: [], shown: [], more: [] })
  })
})

describe('vCharModel', () => {
  it('describes him from the areas, with how the rules have held', () => {
    const m = vCharModel()
    expect(m.e).toBe(K)
    expect(m.who).toBe('Sleeps on schedule. Trains three times a week. Eats to grow.')
    expect(m.whoEdit).toBe(false)
    expect(m.kept).toEqual({
      c: 43, n: 65, p: 43 / 65, cls: 'l', label: '66%',
      weakest: { text: 'Protein target most days', c: 4, n: 13, kind: 'rule' }, note: '', allHolding: false
    })
    expect(m.times).toEqual({ wake: '07:00', bed: '23:00', train: '17:30' })
    expect(m.windowWarn).toBe('')
    expect(m.rules.kind).toBe('rules')
    expect(m.wont.kind).toBe('wont')
  })

  it('walks through his day, marking what is past and what is next', () => {
    const m = vCharModel()
    expect(m.day.map(d => d.id)).toEqual(['wake', 'out', 'breakfast', 'lunch', 'caf', 'dip', 'train', 'dinner', 'wind', 'phone', 'bed'])
    expect(m.day.filter(d => d.past).map(d => d.id)).toEqual(['wake', 'out', 'breakfast'])
    expect(m.day[3]).toEqual({
      id: 'lunch', m: 750, area: 'fuel', label: 'Lunch, then a walk', do: 'About 28 g of protein, then walk 10 minutes.',
      time: '12:30 pm', next: true, past: false
    })
  })

  it('lays out his week', () => {
    const m = vCharModel()
    expect(m.trainDays).toEqual([
      { d: 1, label: 'Mon', on: true }, { d: 2, label: 'Tue', on: false }, { d: 3, label: 'Wed', on: true }, { d: 4, label: 'Thu', on: false },
      { d: 5, label: 'Fri', on: true }, { d: 6, label: 'Sat', on: false }, { d: 0, label: 'Sun', on: false }
    ])
    expect(m.week.map(w => w.text)).toEqual(['Train', '', 'Train', '', 'Train', '', 'Review'])
    expect(m.week[6]).toEqual({ d: 0, label: 'Sun', train: false, review: true, text: 'Review' })
  })

  it('uses his own words when he wrote them, and drops training without the area', () => {
    state.char.who = 'Shows up.'
    state.areas = ['sleep']
    flush()
    const m = vCharModel()
    expect(m.who).toBe('Shows up.')
    expect(m.week.map(w => w.text)).toEqual(['', '', '', '', '', '', 'Review'])
  })

  it('warns about a sleep window that is too short or too long', () => {
    state.profile.wake = '05:00'
    state.profile.bed = '23:30'
    expect(vCharModel().windowWarn).toBe('Only 5 h 30 between bed and wake. He needs 7 to 9.')
    state.profile.wake = '10:00'
    expect(vCharModel().windowWarn).toBe('Over 9 hours between bed and wake.')
  })

  it('has nothing to score before the first check-in', () => {
    state.log = {}
    state.sleep = {}
    state.lifts = {}
    flush()
    expect(vCharModel().kept).toEqual({ c: 0, n: 0, p: 0, cls: 's', label: '–', weakest: null, note: 'Tick Today to fill these.', allHolding: false })
  })

  it('asks for a harder rule when all of them hold', () => {
    for (const k of days(K, 14)) {
      setL(k, 'phone', 1)
      setL(k, 'caf', 1)
      setL(k, 'drinks', 0)
      setL(k, 'protein', 2)
      if (state.sleep[k]) state.sleep[k].w = '07:00'
    }
    flush()
    expect(vCharModel().kept).toEqual({ c: 69, n: 69, p: 1, cls: 'w', label: '100%', weakest: null, note: 'All holding. Add a harder one.', allHolding: true })
  })
})

describe('editing the lists', () => {
  const rows = kind => state.char[kind].map(r => ({ t: cfill(r.t, nums()), m: r.m }))

  it('readList keeps a template whose text was not touched', () => {
    const r = rows('wont')
    r[2] = { t: 'No more than 3 drinks.', m: 'dry' }
    readList('wont', r.slice(0, 3))
    expect(state.char.wont).toEqual([
      { t: 'No phone in bed.', m: 'phone', own: 0 },
      { t: 'No caffeine after {coffee}.', m: 'caf', own: 0 },
      { t: 'No more than 3 drinks.', m: 'dry', own: 1 }
    ])
  })

  it('readList drops blank lines and lines with no row, and repairs an unknown measure', () => {
    readList('rules', [{ t: 'Same wake time every day.', m: 'wake' }, null, { t: ' ', m: 'x' }, { t: 'Daylight most days.', m: 'bogus' }])
    expect(state.char.rules).toEqual([
      { t: 'Same wake time every day.', m: 'wake', own: 0 },
      { t: 'Daylight most days.', m: 'none', own: 1 }
    ])
  })

  it('actClist saves the list and closes the editor', () => {
    ui.cedit = 'rules'
    const r = rows('rules')
    r[1].t = 'Train four times a week.'
    r[2].t = '  '
    expect(actClist('rules', r)).toEqual({ ok: true })
    expect(state.char.rules).toHaveLength(7)
    expect(state.char.rules[1]).toEqual({ t: 'Train four times a week.', m: 'train3', own: 1 })
    expect(state.char.rules.some(x => x.m === 'protein')).toBe(false)
    expect(ui.cedit).toBeNull()
    expect(toasts).toEqual(['Saved'])
  })

  it('actCdel removes one line and keeps the half-edited rest', () => {
    const r = rows('rules')
    r[0].t = 'Up at seven.'
    actCdel('rules', '1', r)
    expect(state.char.rules).toHaveLength(7)
    expect(state.char.rules[0]).toEqual({ t: 'Up at seven.', m: 'wake', own: 1 })
    expect(state.char.rules[1].m).toBe('protein')
    expect(toasts).toEqual([])
  })

  it('actCadd appends an empty line, starting "No " for what he won’t do', () => {
    actCadd('wont', rows('wont'))
    expect(state.char.wont).toHaveLength(9)
    expect(state.char.wont[8]).toEqual({ t: 'No ', m: 'none' })
    actCadd('rules', rows('rules'))
    expect(state.char.rules[8]).toEqual({ t: '', m: 'none' })
  })

  it('actCedit puts the list back when its editor is left without saving', () => {
    actCedit('rules')
    const before = JSON.parse(JSON.stringify(state.char.rules))
    const r = rows('rules')
    r[0].t = 'Up at seven.'
    actCdel('rules', '1', r)
    actCadd('rules', rows('rules'))
    expect(state.char.rules).not.toEqual(before)
    actCedit('rules')                     // Cancel
    expect(ui.cedit).toBeNull()
    expect(state.char.rules).toEqual(before)
    // a saved list stays as saved
    actCedit('wont')
    actCdel('wont', '0', rows('wont'))
    actClist('wont', rows('wont'))
    expect(state.char.wont).toHaveLength(7)
    actCedit('wont')
    actCedit('wont')
    expect(state.char.wont).toHaveLength(7)
  })

  it('actCedit opens one editor at a time and toggles it', () => {
    actCedit('who')
    expect(ui.cedit).toBe('who')
    expect(vCharModel().whoEdit).toBe(true)
    actCedit('rules')
    expect(ui.cedit).toBe('rules')
    actCedit('rules')
    expect(ui.cedit).toBeNull()
  })

  it('actWho saves his description', () => {
    ui.cedit = 'who'
    expect(actWho('  Shows up.  ')).toEqual({ ok: true })
    expect(state.char.who).toBe('Shows up.')
    expect(ui.cedit).toBeNull()
    actWho('x'.repeat(200))
    expect(state.char.who).toHaveLength(160)
  })
})

describe('times and training days', () => {
  it('actTday toggles a weekday', () => {
    actTday('2')
    actTday('1')
    expect(state.char.trainDays).toEqual([3, 5, 2])
  })

  it('actProp moves a training day and actPropno silences the proposal', () => {
    actProp('5', '6')
    expect(state.char.trainDays).toEqual([1, 3, 6])
    actPropno('mv3', K)
    expect(state.dismiss).toEqual({ mv3: K })
    expect(toasts).toEqual([
      'Training moved from Friday to Saturday. Change it any time on Character.',
      'Kept as it is. Asking again in 2 weeks.'
    ])
  })

  it('actCday applies each valid time and the plan follows', () => {
    state.char.trainDays = [2, 3, 6]
    expect(actCday({ wake: '06:30', bed: '22:45', train: '07:00' })).toEqual({ ok: true })
    expect(state.profile).toEqual({ kg: 70, cm: 180, bed: '22:45', wake: '06:30' })
    expect(state.char.trainAt).toBe('07:00')
    expect(plan(K)).toEqual([
      ['wake', 390], ['out', 400], ['breakfast', 420], ['lunch', 720], ['caf', 825], ['dip', 870], ['dinner', 1080], ['wind', 1305],
      ['phone', 1335], ['bed', 1365]
    ])
    actCday({ wake: '', bed: 'x', train: '18:00' })
    expect(state.profile).toEqual({ kg: 70, cm: 180, bed: '22:45', wake: '06:30' })
    expect(state.char.trainAt).toBe('18:00')
  })

  it('actProfile takes weight, height and bedtime within their ranges', () => {
    expect(actProfile({ kg: '82.5', cm: '100', bed: '23:30' })).toEqual({ ok: true })
    expect(state.profile).toEqual({ kg: 82.5, cm: 180, bed: '23:30', wake: '07:00' })
    actProfile({ kg: '20', cm: '175', bed: '' })
    expect(state.profile).toEqual({ kg: 82.5, cm: 175, bed: '23:30', wake: '07:00' })
  })
})

describe('actSeason', () => {
  it('names the season, starting on this week’s Monday', () => {
    ui.seasonEdit = true
    expect(actSeason({ name: '', p0: ' Squat 100 ', p1: '', p2: 'Sleep by 11' })).toEqual({ ok: true })
    expect(state.season).toEqual({ name: 'Build momentum', start: K, prio: ['Squat 100', '', 'Sleep by 11'] })
    expect(ui.seasonEdit).toBe(false)
    expect(toasts).toEqual(['Season saved'])
  })

  it('keeps the start of a season already running', () => {
    state.season = { name: 'Cut', start: '2026-10-05', prio: [] }
    actSeason({ name: 'Bulk', p0: 'a', p1: 'b', p2: 'c' })
    expect(state.season).toEqual({ name: 'Bulk', start: '2026-10-05', prio: ['a', 'b', 'c'] })
  })
})

describe('actSetup', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 10, 30, 9, 40))
    seed({})
    flush()
  })

  it('needs at least one area', () => {
    expect(actSetup({ picks: [], kg: '', cm: '', bed: '23:00', wake: '07:00' })).toEqual({ error: 'Pick at least one area to start.' })
    expect(actSetup()).toEqual({ error: 'Pick at least one area to start.' })
    expect(state.setup).toBe(false)
    expect(state.areas).toEqual(['sleep'])
    expect(SETUP_MAX_MSG).toBe('Three at most to start. Add more once these hold.')
  })

  it('starts the app from the picks and the valid details', () => {
    expect(actSetup({ picks: ['sleep', 'focus', 'people'], kg: '81', cm: '', bed: '22:30', wake: '06:45' })).toEqual({ ok: true })
    expect(state.setup).toBe(true)
    expect(state.started).toBe(K)
    expect(state.startedAt).toBe(580)
    expect(state.areas).toEqual(['sleep', 'focus', 'people'])
    expect(state.profile).toEqual({ kg: 81, cm: 180, bed: '22:30', wake: '06:45' })
    expect(dayPlan(nums(), K).items.slice(0, 4).map(x => [x.id, x.m, x.label])).toEqual([
      ['wake', 405, 'Wake up'], ['out', 415, 'Get outside'], ['focus', 525, 'Focus block'], ['lunch', 735, 'Walk after lunch']
    ])
  })
})

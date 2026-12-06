import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as core from './core.js'
import * as util from './util.js'
import * as data from './data.js'
import * as storeMod from './store.js'
import {
  state, ui, nums, AREA_IDS, FIELDS,
  H, VLABEL, LIFE, AREA, GROUPS, I, planAct, youNav, knowNav,
  goalOf, areaStatus, status, logged, patterns, safety, todayNotes, coach, TONE, TONE_ORDER,
  barsModel, sparkModel, ringTxt, reviewDue, reviewCardModel, ciFields, ciCount, ciOn, ciSet, ciStep,
  vTodayModel, tileModel, vAreasModel, vAreaModel, liftLogModel, dots14Model
} from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'

// Expected values were read from the prototype (app_a.js, part_vis.js) running in a browser with the
// same three-week fixture and the clock fixed at the same moment.
const TODAY = '2026-11-30'   // a Monday

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12, 0, 0))
  seed(threeWeeks())
  Object.assign(ui, {day: TODAY, allf: false, rvOpen: false, liftEdit: false, goalEdit: false})
})
afterEach(() => { vi.useRealTimers() })

const brief = x => [x.pri, x.tone, x.area || null, x.title]

describe('module surface', () => {
  it('re-exports everything from util, data and store', () => {
    for (const m of [util, data, storeMod]) for (const k of Object.keys(m)) expect(core).toHaveProperty(k)
    expect(core.state).toBe(storeMod.state)
  })
  it('LIFE lines up with the store tables', () => {
    expect(LIFE.map(a => a.id)).toEqual(AREA_IDS)
    expect(Object.keys(AREA)).toEqual(AREA_IDS)
    expect(GROUPS.flatMap(g => g[1]).sort()).toEqual([...AREA_IDS].sort())
    for (const a of LIFE) {
      for (const f of a.fields) expect(FIELDS).toHaveProperty(f)
      expect(a.goals.length).toBeGreaterThan(1)
      expect(a.learn().length).toBeGreaterThan(0)
    }
  })
  it('H ranks the habits in protocol order', () => {
    expect(Object.keys(H)).toEqual(['sleep', 'lift', 'eat', 'food', 'move', 'caffeine', 'limit', 'phone', 'protect', 'creatine'])
    expect([H.sleep.rank, H.protect.rank]).toEqual([1, 9])
    expect(VLABEL.w).toBe('Holds up')
  })
  it('no action is an attribute string any more', () => {
    const acts = coach(AREA_IDS, TODAY, nums(), 1).flatMap(x => (x.act ? [x.act] : []).concat(x.acts || []))
    expect(acts.length).toBeGreaterThan(0)
    for (const [label, a] of acts) {
      expect(typeof label).toBe('string')
      expect(typeof a).toBe('object')
      expect(typeof a.act).toBe('string')
    }
    expect(planAct('sleep')).toEqual(['Make a plan', {act: 'plan', id: 'sleep'}])
    state.plans.sleep = 'If it is 10 pm, then phone down'
    expect(planAct('sleep')).toEqual(['Planned ✓ · Edit', {act: 'plan', id: 'sleep'}])
    expect(I(1, 'fix', 't', 'b', null)).toEqual({pri: 1, tone: 'fix', title: 't', body: 'b', act: null})
  })
  it('navs are data', () => {
    expect(youNav('areas')).toEqual([{v: 'system', t: 'Overview', on: false}, {v: 'simulate', t: 'Simulate', on: false}, {v: 'character', t: 'Him', on: false}, {v: 'areas', t: 'Areas', on: true}])
    expect(knowNav('protocol')).toEqual([{v: 'protocol', t: 'Protocol', on: true}, {v: 'verdicts', t: 'Claims', on: false}])
  })
})

describe('goals and status', () => {
  it('every goal measure on the fixture', () => {
    const got = LIFE.map(a => a.goals.map(g => { const m = g[2](TODAY); return [g[0], m && +m.p.toFixed(4), m && m.now] }))
    expect(got).toEqual([
      [['regular', 0.5, '3 of 6 nights on time'], ['avg', 1, '7 h 51 average'], ['phone', 0.6667, '4 of 6 nights']],
      [['sessions', 1, '3 sessions in 7 days'], ['lift3', 0.6667, '2 lifting sessions in 7 days'], ['steps', 0.4, '2 days at 7,000+'], ['cardio', 1, '1 cardio or sport day']],
      [['gain', 1, '+0.20 kg on last week'], ['protein', 0.3333, '2 of 6 days'], ['veg', 0.5, '3 of 6 days']],
      [['caf', 0.8333, '1 late day of 6'], ['out', null, null], ['energy', 0.6, '3 days Good or better'], ['blocks', null, null]],
      [['mood', 0.5, '2 good days'], ['stress', null, null]],
      [['people', null, null], ['inperson', null, null]],
      [['ten', 0.6667, '9 drinks, 6 most in a day'], ['free', 1, '4 alcohol-free days'], ['clean', null, null]],
      [['sun', null, null], ['skin', null, null], ['sleep7', 1, '7 h 51 average']]
    ])
    expect(AREA.sleep.goals[0][2](TODAY).ring).toBe('3/6')
  })
  it('areaStatus per area', () => {
    const n = nums()
    const got = LIFE.map(a => { const x = areaStatus(a, TODAY, n); return [a.id, x.g[0], x.lg, x.st.c, x.st.t, x.fixes] })
    expect(got).toEqual([
      ['sleep', 'regular', 6, 'l', 'Getting there', 1],
      ['train', 'sessions', 6, 'w', 'Goal met', 2],
      ['fuel', 'gain', 6, 'w', 'Goal met', 2],
      ['focus', 'caf', 6, 'l', 'Getting there', 0],
      ['mood', 'mood', 6, 'l', 'Getting there', 0],
      ['people', 'people', 0, 's', 'First read in 3 days', 0],
      ['limits', 'ten', 6, 'l', 'Getting there', 1],
      ['looks', 'sun', 0, 's', 'First read in 3 days', 0]
    ])
  })
  it('goalOf follows the chosen goal', () => {
    expect(goalOf(AREA.sleep)[0]).toBe('regular')
    state.goals.sleep = 'avg'
    expect(goalOf(AREA.sleep)[0]).toBe('avg')
    state.goals.sleep = 'gone'
    expect(goalOf(AREA.sleep)[0]).toBe('regular')
  })
  it('status wording', () => {
    expect(status(null, 2)).toEqual({c: 's', t: 'First read in 1 day'})
    expect(status(null, 5)).toEqual({c: 's', t: 'Not enough data for this goal'})
    expect(status(null)).toEqual({c: 's', t: 'Not enough data'})
    expect(status({p: .9}, 5)).toEqual({c: 'w', t: 'On track'})
    expect(status({p: .6}, 5)).toEqual({c: 'l', t: 'Getting there'})
    expect(status({p: .2}, 5)).toEqual({c: 'a', t: 'Off track'})
  })
  it('logged counts days with anything for the area', () => {
    expect(LIFE.map(a => logged(a, TODAY))).toEqual([6, 6, 6, 6, 6, 0, 6, 0])
  })
})

describe('coach', () => {
  it('home list for the three areas, most urgent first', () => {
    const out = coach(state.areas, TODAY, nums(), 1)
    expect(out.map(brief)).toEqual([
      [1, 'fix', 'sleep', 'Weekend drinks push bedtime late'],
      [3, 'fix', 'train', 'No hinge or press sets in 7 days'],
      [3, 'fix', 'train', 'Bench press has stalled at 45 kg × 8'],
      [3, 'fix', 'fuel', 'Protein hit on 2 of 6 days'],
      [4, 'fix', 'fuel', 'Veg and fruit low on 3 days'],
      [8, 'win', 'train', 'Your lifts are going up']
    ])
    expect(out[0].act).toEqual(['Plan Friday', {act: 'plan', id: 'limits'}])
    expect(out[0].body).toBe('4 of 4 late nights followed 3+ drinks. Set a drink limit before Friday; past it, switch to water.')
    // the lift log is on the Gym view now
    expect(out[2].act).toEqual(['Log a session', {act: 'go', v: 'gym', to: 'k-squat'}])
    expect(out[5].body).toBe('Back squat: 55 kg × 8 to 65 kg × 8. Pull-up: 6 reps to 8 reps.')
  })
  it('per area', () => {
    const n = nums(), titles = id => coach([id], TODAY, n).map(brief)
    expect(titles('focus')).toEqual([])
    expect(titles('mood')).toEqual([])
    expect(titles('people')).toEqual([[6, 'start', 'people', 'People: three days to your first read']])
    expect(titles('limits')).toEqual([
      [1, 'fix', 'limits', 'Over 4 drinks most Fridays'],
      [4, 'pattern', 'limits', 'So far: energy 3.6 of 5 after a night without drinks, 3.0 after 3 or more']])
    expect(titles('looks')).toEqual([[6, 'start', 'looks', 'Skin and looks: three days to your first read']])
    expect(coach(['train'], TODAY, n)[1].body).toMatch(/^Three sessions without progress, but your weight is rising on target/)
  })
  it('patterns come from the person\'s own days', () => {
    expect(patterns(TODAY).map(x => [x.area, x.tone, x.title, x.body])).toEqual([
      ['limits', 'pattern', 'So far: energy 3.6 of 5 after a night without drinks, 3.0 after 3 or more', 'From 20 of your check-ins. It could still be chance; it firms up as you log.']])
  })
  it('todayNotes', () => {
    const n = nums()
    expect(todayNotes('2026-11-26', n).map(x => [x.pri, x.area, x.title])).toEqual([[1, 'focus', 'Caffeine after 2:00 pm today']])
    expect(todayNotes('2026-11-27', n).map(x => [x.pri, x.area, x.title])).toEqual([[1, 'limits', '6 drinks today']])
    expect(todayNotes(TODAY, n)).toEqual([])
  })
  it('tone tables', () => {
    expect(TONE_ORDER).toEqual({alert: 0, fix: 1, pattern: 2, start: 3, win: 4})
    expect(TONE.alert).toEqual(['a', 'Act now'])
    expect(Object.keys(TONE).sort()).toEqual(Object.keys(TONE_ORDER).sort())
  })
})

describe('safety', () => {
  it('is quiet on an ordinary fortnight', () => {
    expect(safety(TODAY)).toEqual([])
  })
  it('a risk note in the last three days comes first, with a call action', () => {
    state.log['2026-11-29'].risk = 1
    const [a] = safety(TODAY)
    expect([a.pri, a.tone, a.area, a.title]).toEqual([0, 'alert', 'mood', 'You mentioned not wanting to be here'])
    expect(a.act).toEqual(['Call Lifeline', {act: 'tel', v: '131114'}])
    expect(a.acts).toEqual([['Call Lifeline 13 11 14', {act: 'tel', v: '131114'}]])
    expect(coach(['sleep'], TODAY, nums(), 1)[0].title).toBe(a.title)
    expect(coach(['sleep'], TODAY, nums()).some(x => x.tone === 'alert')).toBe(false)
  })
  it('two weeks of low mood raises the GP alert, and "I\'ve talked to someone" quiets it for a week', () => {
    for (const k of util.days('2026-11-29', 12)) state.log[k].mood = 2
    const [a] = safety(TODAY)
    expect([a.pri, a.tone, a.title]).toEqual([0, 'alert', 'Mood was low on 10 of your last 10 check-ins'])
    expect(a.act).toEqual(['I’ve talked to someone', {act: 'ack'}])
    state.ack = '2026-11-28'
    expect(safety(TODAY)).toEqual([])
    state.ack = '2026-11-20'
    expect(safety(TODAY)).toHaveLength(1)
  })
})

describe('check-in', () => {
  it('ciFields: the basics, then each area\'s fields', () => {
    expect(ciFields()).toEqual(['mood', 'energy', 'water', 'phone', 'caf', 'train', 'steps', 'protein', 'veg', 'crea'])
    state.xf = ['stress']
    expect(ciFields()).toContain('stress')
    ui.allf = true
    expect(ciFields()).toEqual(Object.keys(FIELDS))
  })
  it('ciCount', () => {
    expect(ciCount('2026-11-29')).toEqual({c: 10, n: 10})
    expect(ciCount(TODAY)).toEqual({c: 0, n: 10})
  })
  it('ciSet toggles a single choice and a bit set; ciOn reads them', () => {
    ciSet('mood', TODAY, 4)
    expect(state.log[TODAY].mood).toBe(4)
    expect(ciOn('mood', TODAY, 4)).toBe(true)
    ciSet('mood', TODAY, 4)
    expect(state.log[TODAY]).not.toHaveProperty('mood')
    ciSet('vice', TODAY, 1)
    ciSet('vice', TODAY, 4)
    expect(state.log[TODAY].vice).toBe(5)
    expect([ciOn('vice', TODAY, 1), ciOn('vice', TODAY, 2), ciOn('vice', TODAY, 4), ciOn('vice', TODAY, 0)]).toEqual([true, false, true, false])
    ciSet('vice', TODAY, 1)
    ciSet('vice', TODAY, 4)
    expect(state.log[TODAY].vice).toBe(0)        // every bit off reads as "None"
    expect(ciOn('vice', TODAY, 0)).toBe(true)
    ciSet('vice', TODAY, 0)
    expect(state.log[TODAY]).not.toHaveProperty('vice')
  })
  it('ciStep starts at 1 or 0 and stays within 0..30', () => {
    ciStep('drinks', TODAY, 1)
    expect(state.log[TODAY].drinks).toBe(1)
    ciStep('drinks', TODAY, -1)
    ciStep('drinks', TODAY, -1)
    expect(state.log[TODAY].drinks).toBe(0)
    delete state.log[TODAY].drinks
    ciStep('drinks', TODAY, -1)
    expect(state.log[TODAY].drinks).toBe(0)
    state.log[TODAY].water = 30
    ciStep('water', TODAY, 1)
    expect(state.log[TODAY].water).toBe(30)
  })
})

describe('weekly review', () => {
  it('reviewDue: Monday to Saturday review the week before; Sunday reviews its own week', () => {
    expect(reviewDue()).toEqual({due: '2026-11-30', end: '2026-11-29', start: '2026-11-23', sun: false})
    vi.setSystemTime(new Date(2026, 10, 29, 20, 0, 0))
    expect(reviewDue()).toEqual({due: '2026-11-30', end: '2026-11-29', start: '2026-11-23', sun: true})
    vi.setSystemTime(new Date(2026, 11, 5, 9, 0, 0))
    expect(reviewDue()).toEqual({due: '2026-11-30', end: '2026-11-29', start: '2026-11-23', sun: false})
  })
  it('reviewCardModel for last week', () => {
    const m = reviewCardModel(nums())
    expect(m.show).toBe(true)
    expect(m.open).toBe(false)
    expect(m.title).toBe('Last week')
    expect(m.rows.map(r => [r.a.id, r.c, r.txt, +r.p.toFixed(4)])).toEqual([['sleep', 'l', '4/7', 0.6667], ['train', 'w', 'Met', 1], ['fuel', 'w', 'Met', 1]])
    expect(m.summary).toBe('1 change suggested')
    expect(m.focus).toBe('Weekend drinks push bedtime late')
    expect([m.icon, m.planId, m.planLabel]).toEqual(['limits', 'limits', 'Plan alcohol and vices'])
    expect(m.next).toBeNull()
    ui.rvOpen = true
    expect(reviewCardModel(nums()).open).toBe(true)
  })
  it('is not shown once reviewed, in the first week, or with no areas', () => {
    state.reviewed = '2026-11-30'
    expect(reviewCardModel(nums())).toEqual({show: false, focus: null})
    state.reviewed = ''
    state.started = '2026-11-24'
    expect(reviewCardModel(nums()).show).toBe(false)
    state.started = '2026-11-09'
    state.areas = []
    expect(reviewCardModel(nums()).show).toBe(false)
  })
  it('ringTxt', () => {
    expect(ringTxt(null)).toBe('–')
    expect(ringTxt({p: 1})).toBe('Met')
    expect(ringTxt({p: .456})).toBe('46%')
    expect(ringTxt({p: .5, ring: '3/6'})).toBe('3/6')
  })
})

describe('chart models', () => {
  it('barsModel scales 14 values and marks warnings', () => {
    const c = AREA.focus.chartModel(TODAY, nums())
    expect(c.kind).toBe('bars')
    expect(c.o.t).toBe('Energy, last 14 days')
    expect(c.o.now).toBe('3.4 of 5')
    const m = barsModel(c.vals, c.o)
    expect(m.k0).toBe('2026-11-17')
    expect(m.got).toBe(13)
    expect(m.line).toBe(80)
    expect(m.bars.map(b => b.h)).toEqual([80, 40, 80, 80, 60, 60, 80, 80, 80, 40, 80, 60, 60, 3])
    expect(m.bars.map(b => b.cls)).toEqual(['', 'warn', '', '', '', '', '', '', '', 'warn', '', '', '', 'none'])
  })
  it('each area\'s chartModel', () => {
    const n = nums()
    const bed = AREA.sleep.chartModel(TODAY, n)
    expect([bed.kind, bed.got, bed.on]).toEqual(['bed', 13, 7])
    state.goals.sleep = 'avg'
    const hrs = AREA.sleep.chartModel(TODAY, n)
    expect([hrs.kind, hrs.o.t, hrs.o.now]).toEqual(['bars', 'Hours slept, last 14 nights', '7 h 51 over 14 nights'])
    expect(barsModel(hrs.vals, hrs.o).bars.map(b => b.h)).toEqual([78.3, 72.5, 78.3, 78.3, 81.7, 81.7, 78.3, 78.3, 78.3, 72.5, 78.3, 81.7, 81.7, 3])
    expect(AREA.train.chartModel(TODAY, n)).toEqual({
      kind: 'days14', now: '7 sessions',
      cells: ['rest', 'lift', 'rest', 'lift', 'cardio', 'rest', 'lift', 'rest', 'lift', 'rest', 'lift', 'cardio', 'rest', null]
    })
    const mood = AREA.mood.chartModel(TODAY, n)
    expect(mood.o.now).toBe('3.2 of 5')
    const drinks = AREA.limits.chartModel(TODAY, n)
    expect([drinks.o.max, drinks.o.now]).toEqual([6, '9 drinks in 7 days'])
    expect(barsModel(drinks.vals, drinks.o).line).toBe(66.7)
    const ppl = AREA.people.chartModel(TODAY, n)
    expect(barsModel(ppl.vals, ppl.o)).toEqual({need: 3, empty: 'days'})
    expect(AREA.looks.chartModel).toBeUndefined()
  })
  it('sparkModel lists the weigh-ins', () => {
    const m = sparkModel(TODAY)
    expect(m.big).toBe('70.9 kg')
    expect(m.ws).toHaveLength(21)
    expect(m.ws[0]).toEqual({k: '2026-11-09', v: 70.4})
    expect(m.ws[20]).toEqual({k: '2026-11-29', v: 71})
    expect(m.label).toBe('Weight over 21 weigh-ins, 70.4 to 71 kg')
    expect(AREA.fuel.chartModel(TODAY, nums()).kind).toBe('spark')
    state.w = {}
    expect(sparkModel(TODAY)).toEqual({ws: [], big: '—', label: ''})
  })
  it('extraModel: tonight, fuel targets, looks routine', () => {
    const n = nums()
    expect(AREA.sleep.extraModel(TODAY, n)).toEqual({kind: 'tonight', facts: [['2:00 pm', '', 'last caffeine'], ['10:30 pm', '', 'phone down'], ['11:00 pm', '', 'in bed']], note: ''})
    const f = AREA.fuel.extraModel(TODAY, n)
    expect(f.facts).toEqual([['{p}', 'g', 'protein a day'], ['28', 'g', 'at each of 4 meals'], ['177–354', 'g', 'gained a week']])
    expect(f.waist).toEqual({last: null, first: null, closed: 'No waist logged yet', open: ''})
    expect(f.nutrients).toHaveLength(7)
    expect(f.nutrients[0]).toEqual({name: 'Calcium', amount: '1,000 mg', txt: '57% fall short. Milk, yoghurt, cheese, canned fish with bones, fortified soy.'})
    expect(f.nutrients[5].txt).toBe('Most fall short. Oats, wholegrain bread, legumes, fruit, vegetables.')
    expect(f.nutrients[6].txt).toBe('88% eat too much. Cut processed meats, takeaway, chips and sauces.')
    state.waist = {'2026-11-10': 82, '2026-11-24': 81}
    const w = AREA.fuel.extraModel(TODAY, n).waist
    expect(w.closed).toBe('Last 81 cm')
    expect(w.open).toBe(`Last 81 cm · −1 cm since ${util.nice('2026-11-10', {day: 'numeric', month: 'short'})}`)
    expect(AREA.looks.extraModel(TODAY, n)).toEqual({kind: 'looks', facts: [['AM', '', 'cleanse, moisturise, SPF 50'], ['PM', '', 'cleanse, moisturise'], ['21.9', 'BMI', 'waist under 94 cm']]})
    expect(AREA.train.extraModel()).toEqual({kind: 'train'})
  })
})

describe('view models', () => {
  it('tileModel: line and class per area', () => {
    const n = nums()
    expect(LIFE.map(a => { const t = tileModel(a, TODAY, n); return [a.id, t.line, t.cls, t.c, +t.p.toFixed(3)] })).toEqual([
      ['sleep', '1 change to make', 'l', 'l', 0.5],
      ['train', 'On track · 2 tips', 'w', 'w', 1],
      ['fuel', 'On track · 2 tips', 'w', 'w', 1],
      ['focus', 'Getting there', 'l', 'l', 0.833],
      ['mood', 'Getting there', 'l', 'l', 0.5],
      ['people', 'Reach out to one person', 's', 's', 0],
      ['limits', '1 change to make', 'l', 'l', 0.667],
      ['looks', 'SPF before you go out', 's', 's', 0]
    ])
  })
  it('vAreasModel splits the areas being worked on from the rest, by group', () => {
    const m = vAreasModel()
    expect(m.on.map(a => a.id)).toEqual(['sleep', 'train', 'fuel'])
    expect(m.grp.map(([g, l]) => [g, l.map(a => a.id)])).toEqual([['Body', ['looks']], ['Mind', ['focus', 'mood', 'limits']], ['Life', ['people']]])
    expect(m.note).toBe('Targets use your 7-day average, 70.9 kg. General information, not medical advice.')
  })
  it('vAreaModel for sleep and for an area with no data', () => {
    const s = vAreaModel(AREA.sleep)
    expect(s.on).toBe(true)
    expect(s.ring).toEqual({p: 0.5, c: 'l', txt: '3/6'})
    expect(s.goalTxt).toBe('In bed on time, 6 nights a week')
    expect(s.now).toBe('3 of 6 nights on time')
    expect(s.tag).toEqual({c: 'l', t: 'Getting there'})
    expect(s.plan).toBe('If it is 10:30 pm, then my phone goes on the charger outside the bedroom')
    expect(s.facts).toHaveLength(4)
    expect(s.ins.map(x => x.title)).toEqual(['Weekend drinks push bedtime late'])
    const p = vAreaModel(AREA.people)
    expect(p.on).toBe(false)
    expect(p.ring).toEqual({p: 0, c: 's', txt: '0/3'})
    expect(p.now).toBe('First read in 3 days')
    expect(p.tag).toBeNull()
    expect(p.facts).toEqual([])
  })
  it('vTodayModel builds the coach list: one insight per area unless urgent, then a win', () => {
    ui.day = '2026-11-29'
    const m = vTodayModel(nums())
    expect([m.today, m.sel, m.gap, m.welcome, m.alert]).toEqual([TODAY, '2026-11-29', 1, false, null])
    expect(m.cc).toEqual({c: 10, n: 10})
    expect(m.rv.focus).toBe('Weekend drinks push bedtime late')
    // the review's focus is left out of the list
    expect(m.top.map(brief)).toEqual([
      [3, 'fix', 'train', 'No hinge or press sets in 7 days'],
      [3, 'fix', 'fuel', 'Protein hit on 2 of 6 days'],
      [8, 'win', 'train', 'Your lifts are going up']
    ])
  })
  it('liftLogModel for today: targets from the last session', () => {
    const m = liftLogModel()
    expect([m.sel, m.isToday, m.title, m.saved, m.editing, m.goalEdit]).toEqual([TODAY, true, 'Today’s lifts', false, false, false])
    expect(m.goal).toMatchObject({p: 0.75, ex: 'Bench press'})
    expect(m.goalTxt).toBe('Bench 60 kg for 8 by March')
    expect(m.rows).toEqual([])
    expect(m.slots.map(s => [s.id, s.ex, s.kgLabel, s.kg, s.kgHint, s.reps, s.repsHint, s.sets, s.shown])).toEqual([
      ['squat', 'Back squat', 'kg', '', 65, '', 8, 3, true],
      ['hinge', 'Romanian deadlift', 'kg', '', '', '', '6–12', 3, true],
      ['push', 'Bench press', 'kg', '', 45, '', 8, 3, true],
      ['pull', 'Pull-up', 'Added kg', '', '', '', 8, 3, true],
      ['press', 'Overhead press', 'kg', '', '', '', '6–12', 3, true]
    ])
    expect(m.slots[0].hint).toBe(`Last: Back squat 65 kg × 8 × 3 sets, ${util.nice('2026-11-27', {day: 'numeric', month: 'short'})}. <b>Beat it: 9 reps.</b>`)
    expect(m.slots[1].hint).toBe('First time: pick a weight you could lift for 8 to 10 clean reps.')
    expect(m.sets.map(s => [s.label, s.c, s.cls, s.h])).toEqual([['Squat', 6, '', 50], ['Hinge', 0, 'zero', 0], ['Push', 6, '', 50], ['Pull', 6, '', 50], ['Press', 0, 'zero', 0]])
    expect(m.hist.map(h => h.k)).toEqual(['2026-11-27', '2026-11-25', '2026-11-23', '2026-11-20'])
    expect(m.hist[0].txt).toBe('Back squat 65 kg × 8 × 3 sets · Bench press 45 kg × 8 × 3 sets · Pull-up 8 reps × 3 sets')
  })
  it('liftLogModel for a saved day: summary rows and "next session" hints', () => {
    ui.day = '2026-11-27'
    const m = liftLogModel()
    expect([m.isToday, m.saved]).toEqual([false, true])
    expect(m.title).toBe('Lifts on ' + util.nice('2026-11-27'))
    expect(m.rows).toEqual([
      {id: 'squat', name: 'Back squat', txt: '65 kg × 8 × 3 sets', next: '65 kg × 9'},
      {id: 'push', name: 'Bench press', txt: '45 kg × 8 × 3 sets', next: '45 kg × 9'},
      {id: 'pull', name: 'Pull-up', txt: '8 reps × 3 sets', next: '9 reps'}
    ])
    expect(m.slots.map(s => s.hint)).toEqual([
      'Saved. <b>Next session: 65 kg for 9 reps.</b>',
      'First time: pick a weight you could lift for 8 to 10 clean reps.',
      'Saved. <b>Next session: 45 kg for 9 reps.</b>',
      'Saved. <b>Next session: 9 reps.</b>',
      'First time: pick a weight you could lift for 8 to 10 clean reps.'
    ])
    expect(m.sets.map(s => [s.c, s.cls, s.h])).toEqual([[9, 'ok', 75], [0, 'zero', 0], [9, 'ok', 75], [9, 'ok', 75], [0, 'zero', 0]])
  })
  it('dots14Model: 14 days of a character measure', () => {
    const cells = m => { const d = dots14Model(m, TODAY); return d.cells.map(c => (c === null ? '-' : c ? '1' : '0')).join('') }
    expect(cells('wake')).toBe('1111001111100-')
    expect(cells('bed')).toBe('1011001110100-')
    expect(cells('sleep7')).toBe('1111111111111-')
    expect(cells('phone')).toBe('1011011011011-')
    expect(cells('caf')).toBe('1011101110111-')
    expect(cells('drinks4')).toBe('1110111111011-')
    expect(cells('dry')).toBe('1110011111001-')
    expect(cells('protein')).toBe('0100100100100-')
    expect(cells('veg')).toBe('0101010101010-')
    expect(cells('steps')).toBe('0101001010100-')
    expect(dots14Model('wake', TODAY)).toMatchObject({kind: 'days', c: 9, n: 13, title: 'Held 9 of 13 logged days'})
    expect(dots14Model('train3', TODAY)).toEqual({kind: 'week', c: 3, cells: [true, true, true], title: '3 of 3 sessions this week'})
    for (const m of ['vice', 'out', 'social', 'blocks', 'sun', 'skin']) expect(dots14Model(m, TODAY)).toEqual({kind: 'empty', text: 'Not in your check-in yet'})
    state.areas.push('limits')
    expect(dots14Model('vice', TODAY)).toEqual({kind: 'empty', text: 'Not answered yet'})
    expect(dots14Model('none', TODAY)).toBeNull()
    expect(dots14Model('zzz', TODAY)).toBeNull()
  })
})

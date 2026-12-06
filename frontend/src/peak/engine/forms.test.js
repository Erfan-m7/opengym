// Forms: every value that holds an object or a list of objects has an editor declared as data on
// its path, and every save still goes through the path's own check.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setToast } from '../store.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import './index.js'
import { PATHS, buildConfig, getPath } from './config.js'
import { config, person, edit, changesModel, engineStatus, revert } from './commands.js'
import { AREAS } from './areas/base.js'
import { editKind, areaPageModel, EDIT_AT } from './areas/page.js'
import { formOf, newRecord, newDraft, formValue, formModel, formLive, actForm, actFormClear, formActions } from './forms.js'
import { coursesWorth, COURSE_FORM } from './areas/career.js'
import { worthIt, COURSE_CONFIRM } from './areas/courses.js'
import { SURVIVORSHIP, STRETCH_HINT, GOAL_FORM } from './areas/direction.js'
import { intakeModel, actGoal } from '../mentor/intake.js'
import { mentorHomeModel } from '../mentor/home.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
let said = []
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  said = []
  setToast(msg => said.push(msg))
})
afterEach(() => { vi.useRealTimers(); setToast(null) })

const FORM_PATHS = () => Object.keys(PATHS).filter(p => PATHS[p].form)
const isScalar = v => v === null || ['string', 'number', 'boolean'].includes(typeof v) || (Array.isArray(v) && v.every(x => typeof x === 'string' || Number.isInteger(x)))

// a value a person could type for a field the record still lacks
function sample(f) {
  switch (f.kind) {
    case 'text': case 'long': return 'Something plain'
    case 'date': return f.def || f.min || '2027-01-15'
    case 'time': return f.def || '08:00'
    case 'number': case 'money': return f.def ?? f.min ?? 1
    case 'choice': return f.def ?? (f.options[0] || {}).id
    default: return f.def
  }
}
// a record of a form (or of a list inside one) from its starting values, with every needed field filled
function filled(form) {
  const r = newRecord(form)
  for (const f of form.fields) {
    if (f.kind === 'records') r[f.id] = [filled(f)]
    else if (f.required && (r[f.id] === '' || r[f.id] === null || r[f.id] === undefined)) r[f.id] = sample(f)
  }
  return r
}
const wrap = (form, rec) => formValue(form, form.kind === 'records' ? [rec] : rec)

describe('every value that holds objects has a declared form', () => {
  it('no value of the definition is left without an editor, with every area on, for different people', () => {
    startEngine()
    const people = [person(), {body: {age: 35, sex: 'f', cm: 165, kg: 60}, objectives: ['career', 'mind'], training: {daysPerWeek: 4}, mind: {read: true}}]
    for (const p of people) {
      const cfg = buildConfig(p, {now: NOW})
      for (const a of AREAS) cfg.areas[a.id].on = true
      for (const [path, d] of Object.entries(PATHS)) {
        const v = getPath(cfg, path), kind = editKind({path, value: v, options: d.options ? d.options() : undefined})
        // the program, the rules, the won'ts and the season have editors of their own pages
        if (Object.hasOwn(EDIT_AT, path) || path === 'policy.sleepFloor') continue
        if (!isScalar(v) || (Array.isArray(v) && !v.length && !d.options)) expect(kind, path).toMatch(/^(form|days|wardrobe|list)$/)
        expect(kind, path).not.toBe('fixed')
      }
    }
    expect(FORM_PATHS().sort()).toEqual([
      'areas.career.courses', 'areas.comms.rehearse', 'areas.direction.goals', 'areas.direction.paths', 'areas.health.routines',
      'areas.home.admin', 'areas.home.tasks', 'areas.ai.tasks', 'day.focus', 'day.read', 'sleep.trade', 'train.cardio',
    ].sort())
  })
  it('editKind is "form" for each of them, and their rows on the area pages can be changed while live', () => {
    startEngine()
    for (const path of FORM_PATHS()) expect(editKind({path, value: getPath(config(), path)}), path).toBe('form')
    for (const id of ['health', 'ai', 'career', 'home', 'comms', 'direction']) edit(`areas.${id}.on`, true)
    for (const [id, path] of [['health', 'areas.health.routines'], ['ai', 'areas.ai.tasks'], ['career', 'areas.career.courses'], ['home', 'areas.home.admin'], ['comms', 'areas.comms.rehearse'], ['direction', 'areas.direction.paths'], ['train', 'train.cardio'], ['focus', 'day.focus'], ['focus', 'day.read'], ['sleep', 'sleep.trade']]) {
      expect(areaPageModel(id).decided.rows.find(r => r.path === path), path).toMatchObject({kind: 'form', can: true})
    }
    expect(areaPageModel('career').decided.rows.find(r => r.path === 'areas.career.goalDays')).toMatchObject({kind: 'days', can: true})
  })
})

describe('each form agrees with its check', () => {
  it('a record built from the form’s starting values passes the check; leaving out a needed field is refused', () => {
    startEngine()
    for (const path of FORM_PATHS()) {
      const form = formOf(path), cfg = config(), p = person(), rec = filled(form)
      const ok = PATHS[path].check(wrap(form, rec), cfg, p)
      expect(ok, `${path}: ${ok.why}`).toMatchObject({ok: true})
      for (const f of form.fields.filter(x => x.required)) {
        const without = Object.assign({}, rec)
        delete without[f.id]
        expect(PATHS[path].check(wrap(form, without), cfg, p).ok, `${path} without ${f.id}`).toBe(false)
        if (f.kind === 'text' || f.kind === 'long') expect(PATHS[path].check(wrap(form, Object.assign({}, rec, {[f.id]: ''})), cfg, p).ok, `${path} with an empty ${f.id}`).toBe(false)
      }
      // a field that is not needed can be left out
      for (const f of form.fields.filter(x => !x.required)) {
        const without = Object.assign({}, rec)
        delete without[f.id]
        expect(PATHS[path].check(wrap(form, without), cfg, p).ok, `${path} without ${f.id} (optional)`).toBe(true)
      }
      // the lists inside a record: their needed fields too
      for (const f of form.fields.filter(x => x.kind === 'records')) {
        const inner = filled(f)
        for (const g of f.fields.filter(x => x.required)) {
          const bad = Object.assign({}, inner, {[g.id]: ''})
          expect(PATHS[path].check(wrap(form, Object.assign({}, rec, {[f.id]: [bad]})), cfg, p).ok, `${path}.${f.id} without ${g.id}`).toBe(false)
        }
        expect(PATHS[path].check(wrap(form, Object.assign({}, rec, {[f.id]: Array.from({length: f.max + 1}, () => inner)})), cfg, p).ok, `${path}.${f.id} over its max`).toBe(false)
      }
      // a list holds what the check allows, and no more
      if (form.kind === 'records' && form.fields[0].kind === 'text') {
        expect(PATHS[path].check(Array.from({length: form.max}, (_, i) => Object.assign({}, formValue(form, [rec])[0], i ? {[form.fields[0].id]: `${rec[form.fields[0].id]} ${i}`} : null)), cfg, p).ok, `${path} at its max`).toBe(true)
        expect(PATHS[path].check(Array.from({length: form.max + 1}, (_, i) => Object.assign({}, formValue(form, [rec])[0], {[form.fields[0].id]: `${rec[form.fields[0].id]} ${i}`})), cfg, p).ok, `${path} over its max`).toBe(false)
      }
      if (path === 'day.focus') {
        expect(PATHS[path].check([{at: '09:00', minutes: 90}, {at: '14:00', minutes: 90}], cfg, p).ok).toBe(true)
        expect(PATHS[path].check([{at: '09:00', minutes: 90}, {at: '14:00', minutes: 90}, {at: '16:00', minutes: 30}], cfg, p).ok).toBe(false)
      }
      // what "none" saves passes too
      expect(PATHS[path].check(form.empty, cfg, p).ok, `${path} empty`).toBe(true)
    }
  })
  it('numbers keep the check’s bounds: the form’s min and max are accepted, a step beyond is refused', () => {
    startEngine()
    for (const path of FORM_PATHS()) {
      const form = formOf(path), cfg = config(), p = person(), rec = filled(form)
      if (path === 'day.read') rec.at = '18:00'          // early enough for its longest block to end before the phone goes down
      for (const f of form.fields.filter(x => x.kind === 'number' && typeof x.min === 'number' && typeof x.max === 'number')) {
        const at = v => PATHS[path].check(wrap(form, Object.assign({}, rec, {[f.id]: v})), cfg, p).ok
        expect(at(f.min), `${path}.${f.id} at ${f.min}`).toBe(true)
        expect(at(f.max), `${path}.${f.id} at ${f.max}`).toBe(true)
        expect(at(f.max + (f.step || 1)), `${path}.${f.id} over`).toBe(false)
        if (f.min - (f.step || 1) > 0) expect(at(f.min - (f.step || 1)), `${path}.${f.id} under`).toBe(false)
      }
    }
  })
  it('the draft keeps what the form does not show, and turns lines of text into a list', () => {
    startEngine()
    edit('areas.direction.goals', [{t: 'Run a marathon', by: '2027-10-01', stretch: true, area: 'train', measure: 'train.sessions'}])
    const m = formModel('areas.direction.goals')
    expect(m.draft).toEqual([{t: 'Run a marathon', by: '2027-10-01', stretch: true, area: 'train', measure: 'train.sessions'}])
    m.draft[0].t = 'Run a marathon under 4 hours'
    expect(actForm('areas.direction.goals', m.draft)).toEqual({ok: true})
    expect(config().areas.direction.goals).toEqual([{t: 'Run a marathon under 4 hours', by: '2027-10-01', stretch: true, area: 'train', measure: 'train.sessions'}])
    const c = formModel('areas.career.courses', {adding: true})
    expect(typeof c.draft[0].verify).toBe('string')
    expect(newDraft(c.form).verify).toBe('Current price\nStart dates\nWhether it is recognised where I want to use it')
    expect(newRecord(c.form).verify).toEqual(['Current price', 'Start dates', 'Whether it is recognised where I want to use it'])
    expect(formValue(c.form, [{...c.draft[0], verify: 'Price\n\n  Dates  \n'}])[0].verify).toEqual(['Price', 'Dates'])
    expect(formValue(c.form, [{...c.draft[0], firstBenefit: null}])[0]).not.toHaveProperty('firstBenefit')
  })
})

describe('saving', () => {
  it('an ordinary form is an edit: recorded as your change and revertable from the history', () => {
    startEngine()
    edit('areas.home.on', true)
    const m = formModel('areas.home.tasks', {adding: true})
    expect(m).toMatchObject({mode: 'edit', can: true, title: 'Weekly rhythm', saveLabel: 'Save', clear: null})
    expect(m.draft).toHaveLength(4)
    expect(m.draft[3]).toEqual({t: '', day: 6, minutes: 30})
    // refused by the check, with its reason: nothing changes
    expect(actForm('areas.home.tasks', m.draft)).toEqual({error: 'Empty.'})
    expect(config().areas.home.tasks).toHaveLength(3)
    m.draft[3].t = 'Bins out'
    m.draft[3].day = 2
    expect(actForm('areas.home.tasks', m.draft)).toEqual({ok: true})
    expect(config().areas.home.tasks[3]).toEqual({t: 'Bins out', day: 2, minutes: 30})
    const c = changesModel().history[0]
    expect(c).toMatchObject({source: 'you', status: 'accepted', canRevert: true})
    expect(revert(c.id)).toEqual({ok: true})
    expect(config().areas.home.tasks).toHaveLength(3)
  })
  it('a record that can be none: its button saves the empty value', () => {
    startEngine()
    edit('areas.home.on', true)
    expect(formModel('areas.home.admin')).toMatchObject({clear: {label: 'No admin slot'}, running: true})
    expect(actFormClear('areas.home.admin')).toEqual({ok: true})
    expect(config().areas.home.admin).toBeNull()
    const m = formModel('areas.home.admin')
    expect(m).toMatchObject({clear: null, running: false, draft: {day: 6, minutes: 30}})
    expect(actForm('areas.home.admin', {day: 3, minutes: 45})).toEqual({ok: true})
    expect(config().areas.home.admin).toEqual({day: 3, minutes: 45})
  })
  it('the reading block starts from the time that ends it as the phone goes down', () => {
    startEngine()
    edit('day.read', null)
    expect(formModel('day.read').draft).toEqual({at: '22:40', minutes: 20})
    expect(config().sleep.bed).toBe('23:30')
    expect(actForm('day.read', formModel('day.read').draft)).toEqual({ok: true})
  })
  it('with no plan running nothing can be saved, and nothing changes', () => {
    seed(threeWeeks())
    expect(engineStatus()).toBe('default')
    expect(formModel('areas.home.tasks')).toMatchObject({can: false})
    expect(formModel('areas.home.tasks').blocked).toMatch(/Start one with your Mentor/)
    expect(actForm('areas.home.tasks', [{t: 'Laundry', day: 6, minutes: 30}]).error).toMatch(/Start one with your Mentor/)
    expect(formActions()).toEqual([])
    expect(changesModel().history).toEqual([])
  })
})

describe('a sleep trade: a proposal, never a bare edit', () => {
  it('the form starts an hour under the usual night, two weeks long, inside the check’s bounds', () => {
    startEngine()
    const m = formModel('sleep.trade')
    expect(m).toMatchObject({mode: 'propose', title: 'Trade sleep for a deadline', saveLabel: 'File it as a proposal', clear: null})
    expect(m.draft).toEqual({hours: 7, until: '2026-12-14', play: '', why: ''})
    const f = Object.fromEntries(m.form.fields.map(x => [x.id, x]))
    expect(f.hours).toMatchObject({min: 6, max: 7.75, step: .25, required: true})
    expect(f.until).toMatchObject({min: '2026-11-30', max: '2026-12-28', required: true})
    expect(f.play).toMatchObject({maxLen: 80, required: true})
  })
  it('saving files an open proposal from you, simulated and priced, and changes nothing yet', () => {
    startEngine()
    const before = changesModel().history.length
    const d = Object.assign(formModel('sleep.trade').draft, {hours: 6.5, play: 'the portfolio', why: 'The deadline is the 15th.'})
    const r = actForm('sleep.trade', d)
    expect(r).toMatchObject({ok: true})
    expect(config().sleep.trade).toBeNull()                                   // not an edit
    expect(changesModel().history).toHaveLength(before)
    const c = changesModel().open.find(x => x.id === r.proposal)
    expect(c).toMatchObject({source: 'you', title: 'Sleep trade: 6 h 30 a night until 2026-12-14', why: 'For the portfolio. The deadline is the 15th.'})
    expect(c.ops).toMatchObject([{path: 'sleep.trade', to: {hours: 6.5, until: '2026-12-14', play: 'the portfolio', why: 'The deadline is the 15th.'}}])
    expect(c.sim).not.toBeNull()                                               // simulated at once
    const card = mentorHomeModel().open.find(x => x.id === r.proposal)
    expect(card).toMatchObject({kind: 'trade', acceptLabel: 'Start the trade'})
    expect(card.trade.boughtTxt).toMatch(/hours for the portfolio/)
    expect(card.trade.cost.length).toBeGreaterThan(0)
    // a pending trade: the Mentor's button says where it is
    expect(formActions().find(a => a.path === 'sleep.trade')).toMatchObject({can: false, sub: 'A trade is waiting for you below.'})
  })
  it('the check’s refusal comes back, and nothing is filed', () => {
    startEngine()
    const open = changesModel().open.length
    expect(actForm('sleep.trade', {hours: 5.5, until: '2026-12-10', play: 'x', why: ''}).error).toMatch(/Under the floor of 6 hours/)
    expect(actForm('sleep.trade', {hours: 7, until: '2026-12-10', play: '', why: ''}).error).toBe('Say what the bought time is for.')
    expect(actForm('sleep.trade', {hours: 7, until: '2027-02-01', play: 'x', why: ''}).error).toMatch(/28 days at most/)
    expect(changesModel().open).toHaveLength(open)
  })
  it('none under 18', () => {
    startEngine({body: {age: 16, sex: 'm', cm: 175, kg: 62}})
    expect(actForm('sleep.trade', Object.assign(formModel('sleep.trade').draft, {play: 'exams'})).error).toMatch(/No sleep trades under 18/)
  })
  it('a running trade is ended directly, as your change', () => {
    startEngine()
    edit('sleep.trade', {hours: 7, until: '2026-12-10', play: 'the portfolio', why: ''})
    expect(areaPageModel('sleep').decided.rows.find(r => r.path === 'sleep.trade')).toMatchObject({set: true, action: {kind: 'clear', label: 'End the trade'}})
    expect(actFormClear('sleep.trade')).toEqual({ok: true})
    expect(config().sleep.trade).toBeNull()
  })
})

describe('courses: weighing is a direct edit, with the worth-it arithmetic as it is filled in', () => {
  const COURSE = {name: 'Statistics', provider: '', unlocks: 'the analyst role', cost: 400, hoursPerWeek: 4, weeks: 12, alternatives: [{name: 'Free textbook', cost: 0, hoursPerWeek: 4, weeks: 16}], verify: 'Current price\nStart date', status: 'weighing', confirmed: false, days: []}
  it('the live lines are worthIt on the person’s own week and budget', () => {
    startEngine()
    edit('areas.money.selfInvest', 100)
    const live = formLive('areas.career.courses', [COURSE])
    expect(formOf('areas.career.courses').fields.map(f => f.id)).toEqual(COURSE_FORM.fields.map(f => f.id))
    const want = coursesWorth(formValue(formOf('areas.career.courses'), [COURSE]), config(), person())[0]
    expect(live.records[0]).toEqual(want.notes)
    expect(live.records[0]).toContain('Free textbook is free (64 hours in all). If it gets you the same thing, it is the one to take.')
    expect(live.records[0].some(t => /It costs 400: 4 months of your self-investment budget of 100 a month/.test(t))).toBe(true)
    expect(live.records[0].at(-1)).toBe('Before paying, confirm: Current price; Start date.')
    // a half-filled course is worked out too, without throwing
    expect(formLive('areas.career.courses', [{name: '', cost: null, hoursPerWeek: null}]).records[0][0]).toMatch(/^0 h a week for 0 weeks/)
  })
  it('coursesWorth: a course being taken holds its own hours; the budget is what the other courses leave', () => {
    startEngine()
    edit('areas.money.selfInvest', 200)
    const v = formValue(formOf('areas.career.courses'), [COURSE])[0]
    const taken = Object.assign({}, v, {name: 'Taken', status: 'accepted', confirmed: true, cost: 300, weeks: 13})   // 100 a month
    const [w1, w2] = coursesWorth([v, taken], config(), person())
    expect(w1.fitsTime).not.toBeNull()
    expect(w2.totalHours).toBe(worthIt(taken).totalHours)
    expect(w1.notes.join(' ')).toMatch(/4 months of your self-investment budget of 100 a month/)   // 200 less the 100 the other one uses
    expect(w2.notes.join(' ')).toMatch(/1.5 months of your self-investment budget of 200 a month/)
  })
  it('added through the form as weighing; a priced one needs what to verify; taking it needs the confirmation', () => {
    startEngine()
    edit('areas.career.on', true)
    const m = formModel('areas.career.courses', {adding: true})
    expect(m.form.fields.find(f => f.id === 'confirmed')).toMatchObject({t: COURSE_CONFIRM.label, hint: COURSE_CONFIRM.why})
    expect(actForm('areas.career.courses', [Object.assign({}, COURSE, {verify: ''})]).error).toMatch(/lists what to verify before paying/)
    expect(actForm('areas.career.courses', [COURSE])).toEqual({ok: true})
    expect(config().areas.career.courses[0]).toMatchObject({name: 'Statistics', status: 'weighing', confirmed: false, verify: ['Current price', 'Start date'], firstBenefit: 12})
    // moving it to "taking it" without the confirmation is refused by the check, with its reason
    const d = formModel('areas.career.courses').draft
    d[0].status = 'accepted'
    expect(actForm('areas.career.courses', d).error).toBe('Confirm the price, the dates and the recognition first (what to verify), then take it.')
    expect(config().areas.career.courses[0].status).toBe('weighing')
    d[0].confirmed = true
    expect(actForm('areas.career.courses', d)).toEqual({ok: true})
    expect(config().areas.career.courses[0]).toMatchObject({status: 'accepted', confirmed: true})
    // the Mentor's card asks with the same words
    expect(COURSE_CONFIRM.label).toBe('I have checked these myself, with the provider, today.')
  })
})

describe('goals and goal paths', () => {
  it('a goal path is always shown with the survivorship line, and is a direct edit', () => {
    startEngine()
    const m = formModel('areas.direction.paths', {adding: true})
    expect(m.note).toBe(SURVIVORSHIP)
    expect(m.draft).toEqual([{goal: '', milestones: [], note: ''}])
    const ms = m.form.fields.find(f => f.id === 'milestones')
    expect(ms).toMatchObject({kind: 'records', max: 8, add: 'Add a milestone'})
    m.draft[0] = {goal: 'Senior analyst', milestones: [{t: 'First analyst job', by: '2027-09-01'}, {t: 'Lead a project', by: ''}], note: 'About four years for most.'}
    expect(actForm('areas.direction.paths', m.draft)).toEqual({ok: true})
    expect(config().areas.direction.paths).toEqual([m.draft[0]])
    expect(changesModel().history[0]).toMatchObject({source: 'you', status: 'accepted'})
  })
  it('the Direction page’s goals and the intake’s agree: the same fields and limits, either way round', () => {
    startEngine()
    expect(GOAL_FORM.note).toBe(STRETCH_HINT)
    const form = formOf('areas.direction.goals'), g = intakeModel().goals
    expect(form.fields.map(f => f.id)).toEqual(['t', 'by', 'stretch'])
    expect(form.fields.every(f => Object.hasOwn(g.rows[0], f.id))).toBe(true)
    expect(form.fields.find(f => f.id === 't').maxLen).toBe(g.maxLen)
    expect(form.max).toBe(5)
    // a goal added in the form shows in the intake, and one changed in the intake shows in the form
    expect(actForm('areas.direction.goals', [{t: 'Run a marathon', by: '', stretch: true}])).toEqual({ok: true})
    expect(intakeModel().goals.rows[0]).toMatchObject({t: 'Run a marathon', stretch: true, set: true})
    expect(actGoal(0, {by: '2027-10-01'})).toEqual({ok: true})
    expect(formModel('areas.direction.goals').draft).toEqual([{t: 'Run a marathon', by: '2027-10-01', stretch: true}])
    // a goal is never refused for its size
    expect(actForm('areas.direction.goals', [{t: 'Win an Olympic gold medal at 45', by: '2027-01-01', stretch: true}])).toEqual({ok: true})
  })
})

describe('the Mentor’s buttons', () => {
  it('what the conversation can file, as forms, while a plan runs', () => {
    startEngine()
    expect(formActions().map(a => [a.path, a.t, a.adding, a.can])).toEqual([
      ['sleep.trade', 'Trade sleep for a deadline', false, true],
      ['areas.career.courses', 'Weigh a course', true, true],
      ['areas.direction.paths', 'Lay out a path to a goal', true, true],
    ])
    expect(mentorHomeModel().forms).toEqual(formActions())
    edit('sleep.trade', {hours: 7, until: '2026-12-10', play: 'x', why: ''})
    expect(formActions()[0]).toMatchObject({can: false, sub: 'A trade is running. End it from Your plan first.'})
  })
})

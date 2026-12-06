// A made-up area for the framework's tests: every face of the interface (engine/areas/base.js)
// filled in with small, checkable values. registerFake() puts it in the registry under an id of
// one of the ten newer areas (vitest gives each test file its own registry, so nothing leaks).
import { registerArea } from '../engine/areas/base.js'

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const part = (def, id) => obj(obj(obj(def).areas)[id])

export function fakeArea(id = 'leisure') {
  return {
    id, built: true,
    modelDefs: {
      hobby: {t: 'A hobby', kind: 'text', maxLen: 20, def: ''},
      hours: {t: 'Hours a week', kind: 'number', min: 0, max: 20, step: .5, def: 2, unit: 'hours', hint: 'What you can give it.'},
      budget: {t: 'Budget a month', kind: 'money', def: null},
      when: {t: 'When', kind: 'choice', options: [{id: 'am', t: 'Morning'}, {id: 'pm', t: 'Evening', sub: 'After work'}], def: 'pm'},
      at: {t: 'Starts at', kind: 'time', def: ''},
      solo: {t: 'On your own', kind: 'bool', def: false},
      kit: {t: 'What you need', kind: 'list', max: 3, maxLen: 10, def: []},
      bad: {t: 'Not a kind', kind: 'nope'},
    },
    defaults: () => ({on: false, minutes: 30, day: 6, note: ''}),
    paths: {
      minutes: {
        label: 'Hobby block', hint: 'minutes, 10 to 120', fmt: v => `${v} min`,
        check: v => (typeof v === 'number' && v >= 10 && v <= 120 ? {ok: true, value: Math.round(v)} : {ok: false, why: 'Between 10 and 120 minutes.'}),
        why: 'Half an hour to start.',
      },
      day: {
        label: 'Hobby day', hint: '0 (Sunday) to 6', fmt: v => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][v],
        check: v => (Number.isInteger(v) && v >= 0 && v <= 6 ? {ok: true, value: v} : {ok: false, why: 'A day of the week.'}),
        options: () => [0, 1, 2, 3, 4, 5, 6].map(d => ({id: d, t: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]})),
      },
      note: {label: 'Note', hint: 'up to 40 characters', fmt: v => v || 'None', check: v => (typeof v === 'string' && v.length <= 40 ? {ok: true, value: v} : {ok: false, why: 'Too long.'})},
    },
    blocks(def, dow) {
      const m = part(def, id)
      return m.on && dow === m.day ? [{id: 'hobby', kind: 'step', t: 'Hobby', at: '15:00', minutes: m.minutes}] : []
    },
    steps(def, day, ctx) {
      return [
        {id: `${id}-hobby`, at: '15:00', label: 'Hobby block', do: `${part(def, id).minutes} minutes on the hobby.`, why: 'Rest that restores is planned, not left over.'},
        {id: 'wake', at: '06:00', label: 'A second wake-up', do: 'x', why: 'x'},                 // an id the day already has: dropped
        {id: 'Not An Id', at: '10:00', label: 'Bad id', do: 'x', why: 'x'},                     // dropped
        {id: `${id}-late`, at: 'soon', label: 'No real time', do: `Bed is ${ctx.bed}.`, why: 'x'},   // sits two hours before bed
        {id: `${id}-nolabel`, at: '11:00', do: 'x', why: 'x'},                                 // dropped
      ]
    },
    fields: ['fun', 'rested'],
    fieldDefs: {
      fun: {t: 'Did the hobby', o: [[1, 'Yes'], [0, 'No']]},
      rested: {t: 'Minutes of real rest', step: 5, unit: 'minute', max: 60},
      mood: {t: 'A clash with a core field', o: [[1, 'a'], [2, 'b']]},        // ignored: the core field stays
      'Bad Id': {t: 'x', o: [[1, 'a'], [2, 'b']]},                              // ignored
      one: {t: 'One option only', o: [[1, 'a']]},                               // ignored
    },
    fieldEvery: {rested: 'week'},
    done: {[`${id}-hobby`]: {field: 'fun', value: 1, skip: 0}},
    simulate: def => ({outcomes: [{id: 'h', label: 'Hobby hours in a year', value: Math.round(part(def, id).minutes * 52 / 60), unit: 'hours'}], flags: part(def, id).minutes > 90 ? [{level: 'warn', path: `areas.${id}.minutes`, text: 'A long block for one day.'}] : []}),
    review: () => [],
    plays: [
      {
        id: `${id}-block`, t: 'An hour of the hobby a week', size: 2,
        cost: {minutes: 60, money: 0, effort: 1},
        benefit: 'Rest that restores is planned, not left over.',
        first: 7, lasts: 'holds', evidence: 'l',
        start: def => (part(def, id).minutes === 60 ? [] : [{path: `areas.${id}.minutes`, to: 60}]),
        on: def => part(def, id).on === true && part(def, id).minutes === 60,
        accrues: def => ({unit: 'minutes', per: 'week', amount: part(def, id).minutes || 30}),
      },
      {
        id: `${id}-tick`, t: 'Say what restored you', size: 1, field: 'fun',
        cost: {minutes: 5, money: 0, effort: 1},
        benefit: 'A line a day shows what actually rests you.',
        first: 1, lasts: 'fades', evidence: 'l',
        start: () => [],
      },
      {id: `${id}-broken`, t: 'No facts'},                                       // not well formed: never ranked
      {id: `${id}-myth`, t: 'Does not hold up', cost: {minutes: 0, money: 0, effort: 1}, benefit: 'x', first: 1, lasts: 'holds', evidence: 's', start: () => []},
    ],
    limits: 'None. This area is for the tests.',
  }
}

/** Register the made-up area under `id`; returns the registry entry. */
export function registerFake(id = 'leisure') { return registerArea(fakeArea(id)) }

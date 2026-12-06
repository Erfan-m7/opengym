import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setL, setToast, getRev, L, nums, nice } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { getAI } from '../lib/ai.js'
import { getDictation } from '../lib/dictation.js'
import {
  NUMW, toN, hhmm, EXALL, slotOf, exFromWord, CRISIS, localParse, llmPrompt, cleanParsed, applyParsed, PILL, pills, missing, MISS_LABEL,
  logCardModel, sleepFormModel, weightFormModel, liftQuickModel, canSameasy, dayStripModel, RELIABLE, sayDay, initVoice, initLlm,
  actDay, actDraft, actSay, actMic, actPedit2, actPclose, actCi, actStep, actAsplan, actAsplan2, actSameasy, actLog, actLiftq, actWaist
} from './log.js'

vi.mock('../lib/ai.js', () => ({ getAI: vi.fn() }))
vi.mock('../lib/dictation.js', () => ({ getDictation: vi.fn() }))

const K = '2026-11-30', SUN = '2026-11-29', FRI = '2026-11-27'
const ALL = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks']
const parse = t => localParse(t, nums(), {})

// a stand-in for the dictation object: h.partial / h.final / h.state are what initVoice() registered
function fakeDict() {
  const h = {}
  return {
    h,
    onPartial: fn => { h.partial = fn },
    onFinal: fn => { h.final = fn },
    onState: fn => { h.state = fn },
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined)
  }
}

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  Object.assign(ui, { day: K, draft: '', base: '', parsing: false, sayMsg: '', llm: false, mic: false, listening: false, dict: null, pf: null, asplan: null, liftFix: false, waist: false })
  getAI.mockReset()
  getAI.mockResolvedValue(null)
  getDictation.mockReset()
  getDictation.mockResolvedValue(null)
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('word and time helpers', () => {
  it('toN reads digits and number words', () => {
    expect(NUMW.couple).toBe(2)
    expect([toN('few'), toN('7'), toN('A'), toN('12')]).toEqual([3, 7, 1, 12])
    expect(toN('lots')).toBeNaN()
    expect(toN(null)).toBeNaN()
  })

  it('hhmm guesses am or pm from what the time is for', () => {
    expect(hhmm(11, 30, null, 'bed')).toBe('23:30')
    expect(hhmm(12, 0, null, 'bed')).toBe('00:00')
    expect(hhmm(5, 0, null, 'bed')).toBe('05:00')
    expect(hhmm(3, 0, null, 'caf')).toBe('15:00')
    expect(hhmm(8, 0, null, 'caf')).toBe('08:00')
    expect(hhmm(12, 5, 'am')).toBe('00:05')
    expect(hhmm(7, 30, 'PM')).toBe('19:30')
    expect(hhmm(12, 0, 'pm')).toBe('12:00')
    expect(hhmm(7)).toBe('07:00')
    expect(hhmm(24, 0)).toBeNull()
    expect(hhmm(10, 75)).toBeNull()
  })

  it('knows every exercise and its slot', () => {
    expect(EXALL).toEqual([
      'Back squat', 'Leg press', 'Goblet squat', 'Romanian deadlift', 'Deadlift', 'Hip thrust', 'Bench press', 'Dumbbell press', 'Push-up',
      'Barbell row', 'Pull-up', 'Lat pulldown', 'Overhead press', 'Dumbbell shoulder press'
    ])
    expect(slotOf('Pull-up')).toBe('pull')
    expect(slotOf('Deadlift')).toBe('hinge')
    expect(slotOf('Curl')).toBeNull()
    expect(exFromWord('Barbell Rows')).toBe('Barbell row')
    expect(exFromWord('chin ups')).toBe('Pull-up')
    expect(exFromWord('yoga')).toBeNull()
  })
})

describe('localParse', () => {
  it('reads sleep, a lift and drinks from a short note', () => {
    expect(parse('bed 11:30, up 7, bench 60x8, two beers')).toEqual({
      bed: '23:30', wake: '07:00', train: 'lift', drinks: 2, lifts: [{ exercise: 'Bench press', kg: 60, reps: 8 }]
    })
  })

  it('reads a full day', () => {
    expect(parse('Went to bed at 12 and woke up at 6:45. Felt pretty good. Took my creatine, hit my protein. 9k steps. Gym: squat 80x6x3, rdl @ 60 for 8, pull ups 3x10.')).toEqual({
      bed: '00:00', wake: '06:45', mood: 4, train: 'lift', steps: 3, protein: 2, crea: 1,
      lifts: [
        { exercise: 'Back squat', kg: 80, reps: 6, sets: 3 },
        { exercise: 'Romanian deadlift', kg: 60, reps: 8 },
        { exercise: 'Pull-up', kg: 0, reps: 10, sets: 3 }
      ]
    })
  })

  it('reads a time range, body weight and scores out of five', () => {
    expect(parse('slept 11pm to 7am, weighed in at 71.4kg, energy 4/5, mood 2/5')).toEqual({ bed: '23:00', wake: '07:00', weight_kg: 71.4, energy: 4, mood: 2 })
  })

  it('takes a duration alone as no sleep times, and reads a rough day', () => {
    expect(parse('Slept 5 hours. Exhausted and not great. Coffee at 4pm. Stayed inside all day, nobody around. Scrolling in bed till late.')).toEqual({
      mood: 2, energy: 1, caf: 2, out: 0, social: 0, phone: 0
    })
    expect(parse('bed at 11 hours... slept 7 hours, energy was ok, mood ok. cardio. 4000 steps')).toEqual({ mood: 3, energy: 3, train: 'cardio', steps: 1 })
  })

  it('counts standard drinks and takes a stated total over the sum', () => {
    expect(parse('Rest day. Had a few drinks with mates, 2 pints and a schooner (like 6). No vape. Saw my brother for lunch.')).toEqual({
      train: 'rest', drinks: 6, social: 2, vice: { nicotine: false }
    })
    expect(parse('3 beers and 2 wines')).toEqual({ drinks: 6 })
    expect(parse("no coffee after lunch. didn't feel down. didn't train. didn't drink much, a couple of wines")).toEqual({ mood: 3, train: 'rest', caf: 1, drinks: 3 })
  })

  it('reads cardio, water, veg, caffeine, focus and phone', () => {
    expect(parse('Ran 5k, 2 litres of water, 4 serves of veg, no coffee today, 2 focus blocks, phone down by 10.')).toEqual({
      train: 'cardio', veg: 2, caf: 0, water: 8, phone: 1, blocks: 2
    })
    expect(parse('afternoon coffee, protein was low, no veg, forgot creatine, 12,000 steps, moisturised, wore spf')).toEqual({
      steps: 4, protein: 0, veg: 0, crea: 0, caf: 2, sun: 1, skin: 1
    })
  })

  it('does not add "3 more" to what is already logged; that is left to Claude', () => {
    expect(localParse('played footy with the boys then 3 more beers, bit stressed, forgot my sunscreen', nums(), { drinks: 2 })).toEqual({
      train: 'sport', stress: 3, sun: 2
    })
  })

  it('does not take watching sport or a gym on tv as training', () => {
    expect(parse('a bottle of water and six glasses of water. watched the gym on tv. no drinks. calm.')).toEqual({ water: 2, drinks: 0, stress: 1 })
  })

  it('reads vices, late nights and a good day', () => {
    expect(parse('crashed at 1.30 and got up around 9. rough day. no energy. vaped, had a punt, edibles')).toEqual({
      bed: '01:30', wake: '09:00', mood: 2, energy: 1, vice: { nicotine: true, cannabis: true, betting: true }
    })
    expect(parse('up at 6, lights out 10:45pm. great day, feeling amazing, heaps of energy, walked on the beach for an hour, called mum')).toEqual({
      bed: '22:45', wake: '06:00', mood: 5, energy: 5, out: 2, social: 1
    })
  })

  it('reads lifts written several ways', () => {
    expect(parse('3x8 at 70 bench, ohp 40 x 6, row: 50kg x 10 x 3, deadlift at 100 for 5')).toEqual({
      train: 'lift',
      lifts: [
        { exercise: 'Overhead press', kg: 40, reps: 6 },
        { exercise: 'Barbell row', kg: 50, reps: 10, sets: 3 },
        { exercise: 'Deadlift', kg: 100, reps: 5 }
      ]
    })
    expect(parse('push ups 20, pull-ups 8 x 3, goblet squat 20kg x 12, hip thrust @ 80 for 10, lat pulldown 3 x 10 @ 45')).toEqual({
      train: 'lift',
      lifts: [
        { exercise: 'Lat pulldown', kg: 45, reps: 10, sets: 3 },
        { exercise: 'Pull-up', kg: 0, reps: 3, sets: 8 },
        { exercise: 'Goblet squat', kg: 20, reps: 12 },
        { exercise: 'Hip thrust', kg: 80, reps: 10 }
      ]
    })
  })

  it('finds nothing in nothing', () => {
    expect(parse('')).toEqual({})
    expect(parse('woke at 7')).toEqual({ wake: '07:00' })
  })

  it('flags a crisis phrase and nothing else', () => {
    expect(parse('I want to die. no point anymore')).toEqual({ risk: true })
    expect(parse("honestly don't want to be here")).toEqual({ risk: true })
    expect(['kill myself', 'no point in living', "don't want to wake up", 'self harm', 'cutting myself'].every(t => CRISIS.test(t))).toBe(true)
    expect(['killed it at the gym', 'what is the point of this', 'dead tired'].some(t => CRISIS.test(t))).toBe(false)
  })
})

describe('cleanParsed', () => {
  it('keeps what is in range and drops the rest', () => {
    expect(cleanParsed({
      bed: '7pm', wake: '07:00', weight_kg: '71.26', mood: 6, energy: '3', train: 'yoga', steps: 0, drinks: 2.4, water: '5',
      vice: { nicotine: true, betting: 'x', cannabis: false }, risk: 'true',
      lifts: [{ exercise: 'Bench press', kg: 600, reps: 8, sets: 3 }, { exercise: 'Curl', kg: 10, reps: 8 }, { exercise: 'Pull-up', reps: 0 }]
    })).toEqual({
      wake: '07:00', weight_kg: 71.3, energy: 3, drinks: 2, water: 5, vice: { 1: true, 4: false },
      lifts: [{ ex: 'Bench press', kg: 500, reps: 8, sets: 3 }]
    })
  })

  it('returns nothing for a reply that is not an object', () => {
    expect(cleanParsed(null)).toEqual({})
    expect(cleanParsed('x')).toEqual({})
    expect(cleanParsed({ weight_kg: 300, vice: {}, lifts: 'no', risk: true })).toEqual({ risk: true })
  })

  it('renames the parser’s lift fields', () => {
    expect(cleanParsed(parse('bed 11:30, up 7, bench 60x8, two beers'))).toEqual({
      bed: '23:30', wake: '07:00', train: 'lift', drinks: 2, lifts: [{ ex: 'Bench press', kg: 60, reps: 8 }]
    })
    expect(cleanParsed(parse('No vape. had a punt.')).vice).toEqual({ 1: false, 2: true })
  })
})

describe('applyParsed', () => {
  it('writes sleep, weight, the check-in fields and lifts, and says what changed', () => {
    expect(applyParsed(K, cleanParsed(localParse('bed 11:30, up 7, bench 60x8, two beers, vaped, weighed in at 72', nums(), L(K)))))
      .toEqual(['sleep', 'weight', 'train', 'drinks', 'vice', 'lifts'])
    expect(L(K)).toEqual({ train: 'lift', drinks: 2, vice: 1 })
    expect(state.sleep[K]).toEqual({ b: '23:30', w: '07:00' })
    expect(state.w[K]).toBe(72)
    expect(state.lifts[K]).toEqual({ push: { ex: 'Bench press', kg: 60, reps: 8, sets: 3 } })
    expect(state.ex).toEqual({ push: 'Bench press' })

    // a second note the same day: lifts merge, vice bits flip one by one, the crisis flag is kept
    expect(applyParsed(K, cleanParsed(localParse('squat 80x6x3 and 3 more beers, no vape, had a punt. want to die', nums(), L(K)))))
      .toEqual(['train', 'vice', 'lifts'])
    expect(L(K)).toEqual({ train: 'lift', drinks: 2, vice: 2, risk: 1 })
    expect(state.lifts[K]).toEqual({
      push: { ex: 'Bench press', kg: 60, reps: 8, sets: 3 },
      squat: { ex: 'Back squat', kg: 80, reps: 6, sets: 3 }
    })

    expect(applyParsed(K, { wake: '06:10', vice: { 4: true, 2: false } })).toEqual(['sleep', 'vice'])
    expect(state.sleep[K]).toEqual({ b: '23:30', w: '06:10' })
    expect(L(K).vice).toBe(4)
    expect(pills(K, nums())).toEqual([
      ['Slept 6 h 40', 'lo', 'sleep'], ['72 kg', '', 'weight'], ['Lifted', 'hi', 'train'], ['2 drinks', '', 'drinks'], ['Cannabis', 'lo', 'vice'],
      ['Back squat 80 kg × 6', '', 'lift:squat'], ['Bench 60 kg × 8', '', 'lift:push']
    ])
    expect(missing(K)).toEqual(['mood', 'energy', 'water'])
  })

  it('marks the day as lifting unless another kind of training is already logged', () => {
    setL(K, 'train', 'sport')
    applyParsed(K, { lifts: [{ ex: 'Pull-up', kg: 0, reps: 8 }] })
    expect(L(K).train).toBe('sport')
    expect(state.lifts[K].pull).toEqual({ ex: 'Pull-up', kg: 0, reps: 8, sets: 3 })
    setL(SUN, 'train', 'rest')
    applyParsed(SUN, { lifts: [{ ex: 'Pull-up', kg: 0, reps: 8 }] })
    expect(L(SUN).train).toBe('lift')
  })

  it('changes nothing for an empty reading', () => {
    expect(applyParsed(K, {})).toEqual([])
    expect(state.log[K]).toBeUndefined()
  })
})

describe('pills and missing', () => {
  it('PILL words every check-in answer with a tone', () => {
    expect([1, 3, 5].map(v => PILL.mood(v))).toEqual([['Mood low', 'lo'], ['Mood ok', ''], ['Mood great', 'hi']])
    expect(PILL.energy(5)).toEqual(['Energy sharp', 'hi'])
    expect(['rest', 'lift', 'cardio', 'sport'].map(v => PILL.train(v))).toEqual([['Rest day', ''], ['Lifted', 'hi'], ['Cardio', 'hi'], ['Sport', 'hi']])
    expect([1, 2, 4].map(v => PILL.steps(v))).toEqual([['Under 5k steps', 'lo'], ['5–7k steps', ''], ['10k+ steps', 'hi']])
    expect([0, 1, 2].map(v => PILL.caf(v))).toEqual([['No caffeine', ''], ['Caffeine early', ''], ['Caffeine late', 'lo']])
    expect([0, 1, 5].map(v => PILL.drinks(v))).toEqual([['No drinks', 'hi'], ['1 drink', ''], ['5 drinks', 'lo']])
    expect([0, 3, 5].map(v => PILL.vice(v))).toEqual([['No vices', 'hi'], ['Nicotine, Betting', 'lo'], ['Nicotine, Cannabis', 'lo']])
    expect([0, 1, 4, 8].map(v => PILL.water(v))).toEqual([
      ['0 glasses of water', 'lo'], ['1 glass of water', 'lo'], ['4 glasses of water', ''], ['8 glasses of water', 'hi']
    ])
    expect(PILL.stress(3)).toEqual(['Stress high', 'lo'])
    expect(PILL.sun(2)).toEqual(['SPF skipped', 'lo'])
    expect(PILL.blocks(2)).toEqual(['2+ focus blocks', 'hi'])
  })

  it('pills lists a logged day', () => {
    expect(pills(FRI, nums())).toEqual([
      ['Slept 7 h 50', 'hi', 'sleep'], ['70.8 kg', '', 'weight'], ['Mood ok', '', 'mood'], ['Energy good', 'hi', 'energy'], ['Lifted', 'hi', 'train'],
      ['7–10k steps', 'hi', 'steps'], ['Protein hit', 'hi', 'protein'], ['Veg 2–3', '', 'veg'], ['No creatine', '', 'crea'],
      ['Caffeine early', '', 'caf'], ['6 drinks', 'lo', 'drinks'], ['Phone in bed', 'lo', 'phone'],
      ['Back squat 65 kg × 8', '', 'lift:squat'], ['Bench 45 kg × 8', '', 'lift:push'], ['Pull-up 8 reps', '', 'lift:pull']
    ])
    expect(pills(K, nums())).toEqual([])
  })

  it('missing names up to three things still unanswered, sleep first', () => {
    expect(missing(K)).toEqual(['sleep', 'mood', 'energy'])
    expect(missing(FRI)).toEqual(['water'])
    expect(MISS_LABEL.sleep).toBe('Sleep times')
  })
})

describe('llmPrompt', () => {
  it('gives Claude his numbers and the text', () => {
    const p = llmPrompt('two beers and a pint', nums(), K).split('\n')
    expect(p[1]).toBe('Date: 2026-11-30. Usual bedtime 11:00 pm, wake 7:00 am. Caffeine cut-off 2:00 pm. Phone-down time 10:30 pm. Protein target about 113 g.')
    expect(p[2]).toBe('Include a field ONLY when the text clearly supports it. Never guess. Omit anything not mentioned.')
    expect(p[p.length - 1]).toBe('"""two beers and a pint"""')
    expect(p.join('\n')).toContain('"Back squat","Leg press"')
  })

  it('adds the earlier note and what is logged, without the crisis flag, on a second note', () => {
    state.notes = { [K]: 'had two beers' }
    setL(K, 'drinks', 2)
    setL(K, 'risk', 1)
    const p = llmPrompt('3 more beers', nums(), K).split('\n')
    expect(p.slice(2, 5)).toEqual([
      'Earlier today they wrote: """had two beers"""',
      'Already logged for today: {"drinks":2}',
      'Return TOTALS for the whole day (for example "3 more beers" after 2 means drinks 5).'
    ])
  })
})

describe('the log card models', () => {
  it('logCardModel for a blank today', () => {
    expect(logCardModel(nums(), K, K)).toMatchObject({
      sel: K, draft: '', placeholder: 'How was your day? e.g. bed 11:30, up 7, bench 60x8, two beers',
      mic: false, listening: false, micLabel: 'Speak instead', busy: false, status: '', submitLabel: 'Log it',
      pills: [],
      missing: [{ f: 'sleep', label: 'Sleep times', open: false }, { f: 'mood', label: 'Mood', open: false }, { f: 'energy', label: 'Energy', open: false }],
      pf: null, pfKind: null, pfLift: null, note: ''
    })
  })

  it('logCardModel follows the ui flags', () => {
    Object.assign(ui, { pf: 'lift:push', draft: 'abc', llm: true, mic: true, listening: true })
    let m = logCardModel(nums(), FRI, K)
    expect(m).toMatchObject({
      draft: 'abc', placeholder: 'Describe that day', mic: true, listening: true, micLabel: 'Stop dictation',
      status: 'Claude turns this into your log', pf: 'lift:push', pfKind: 'lift', pfLift: 'push'
    })
    expect(m.pills).toHaveLength(15)
    expect(m.pills.filter(p => p.open)).toEqual([{ t: 'Bench 45 kg × 8', c: '', f: 'lift:push', open: true }])
    expect(m.missing).toEqual([{ f: 'water', label: 'Water', open: false }])

    Object.assign(ui, { pf: 'mood', parsing: true })
    m = logCardModel(nums(), FRI, K)
    expect(m).toMatchObject({ busy: true, status: 'Reading your day…', submitLabel: 'Logging', pfKind: 'field' })

    Object.assign(ui, { pf: 'sleep', parsing: false, sayMsg: 'Logged 2. Tap a chip to fix.' })
    m = logCardModel(nums(), FRI, K)
    expect(m).toMatchObject({ status: 'Logged 2. Tap a chip to fix.', pfKind: 'sleep' })
    ui.pf = 'weight'
    expect(logCardModel(nums(), FRI, K).pfKind).toBe('weight')
  })

  it('offers "Same as yesterday" only while yesterday has an answer today lacks', () => {
    expect(canSameasy(K)).toBe(true)
    expect(logCardModel(nums(), K, K).sameasy).toBe(true)
    actSameasy(K)
    expect(canSameasy(K)).toBe(false)
    expect(logCardModel(nums(), K, K).sameasy).toBe(false)
    // mood and energy are never copied, so they do not count
    state.log[K] = {}
    state.log[SUN] = { mood: 4, energy: 3 }
    expect(canSameasy(K)).toBe(false)
    // the first day has no yesterday
    expect(canSameasy('2026-11-09')).toBe(false)
  })

  it('dayStripModel lists the seven days up to today with what is logged', () => {
    const s = dayStripModel(nums(), FRI)
    expect(s.map(x => x.k)).toEqual(['2026-11-24', '2026-11-25', '2026-11-26', FRI, '2026-11-28', SUN, K])
    expect(s.map(x => x.wd)).toEqual(['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'])
    expect(s.filter(x => x.sel).map(x => x.k)).toEqual([FRI])
    expect(s.filter(x => x.today).map(x => x.k)).toEqual([K])
    expect(s[3]).toMatchObject({ d: 27, c: 15, pct: 100, aria: nice(FRI, { weekday: 'long', day: 'numeric', month: 'long' }) + ', 15 logged' })
    expect(s[6]).toMatchObject({ d: 30, c: 0, pct: 0, sel: false, today: true })
    expect(s[6].aria).toMatch(/^Monday.*30.*, 0 logged$/)
    setL(K, 'mood', 4)
    expect(dayStripModel(nums(), K)[6]).toMatchObject({ c: 1, pct: 12, sel: true })
  })

  it('the small forms start from what is saved', () => {
    expect(sleepFormModel(FRI, nums())).toEqual({ b: '23:15', k: '07:05', asPlanned: 'As planned: 11:00 pm to 7:00 am' })
    expect(sleepFormModel(K, nums())).toEqual({ b: '', k: '', asPlanned: 'As planned: 11:00 pm to 7:00 am' })
    expect(weightFormModel(FRI)).toEqual({ w: 70.8 })
    expect(weightFormModel(K)).toEqual({ w: '' })
    expect(liftQuickModel(FRI)).toEqual([
      { id: 'squat', name: 'Back squat', kg: 65, reps: 8 },
      { id: 'push', name: 'Bench press', kg: 45, reps: 8 },
      { id: 'pull', name: 'Pull-up', kg: '', reps: 8 }
    ])
    expect(liftQuickModel(FRI, 'pull')).toEqual([{ id: 'pull', name: 'Pull-up', kg: '', reps: 8 }])
    expect(liftQuickModel(K)).toEqual([])
  })
})

describe('sayDay', () => {
  it('logs what the rule-based reader is sure of when Claude is not available', async () => {
    const p = sayDay('bed 11:30, up 7, bench 60x8, two beers, vaped, weighed in at 72')
    expect(ui.parsing).toBe(true)
    expect(ui.sayMsg).toBe('')
    expect(await p).toEqual(['sleep', 'weight', 'train', 'drinks', 'vice', 'lifts'])
    expect(L(K)).toEqual({ train: 'lift', drinks: 2, vice: 1 })
    expect(state.sleep[K]).toEqual({ b: '23:30', w: '07:00' })
    expect(state.lifts[K]).toEqual({ push: { ex: 'Bench press', kg: 60, reps: 8, sets: 3 } })
    expect(state.notes[K]).toBe('bed 11:30, up 7, bench 60x8, two beers, vaped, weighed in at 72')
    expect(ui.parsing).toBe(false)
    expect(ui.draft).toBe('')
    expect(ui.sayMsg).toBe('Logged 6. Tap a chip to fix.')
    // mood was not said, so its chip opens next
    expect(ui.pf).toBe('mood')
  })

  it('leaves out what the reader often gets wrong', async () => {
    // veg is read locally but only trusted from Claude
    expect(await sayDay('Ran 5k, 2 litres of water, 4 serves of veg, no coffee today')).toEqual(['train', 'caf', 'water'])
    expect(L(K)).toEqual({ train: 'cardio', caf: 0, water: 8 })
    expect(RELIABLE).not.toContain('veg')
  })

  it('uses Claude’s reading when there is one', async () => {
    const json = vi.fn().mockResolvedValue({ mood: 4, veg: 2, drinks: 5, energy: 9, bogus: 1 })
    getAI.mockResolvedValue({ json })
    expect(await sayDay('good day, salad, five beers')).toEqual(['mood', 'veg', 'drinks'])
    expect(L(K)).toEqual({ mood: 4, veg: 2, drinks: 5 })
    expect(json).toHaveBeenCalledTimes(1)
    const [prompt, opts] = json.mock.calls[0]
    expect(prompt).toContain('"""good day, salad, five beers"""')
    expect(opts).toEqual({ modelTier: 'quick', cache: false })
    expect(ui.sayMsg).toBe('Logged 3. Tap a chip to fix.')
    expect(ui.pf).toBeNull()
  })

  it('falls back to the reader when Claude fails, and hides the hint when access was refused', async () => {
    getAI.mockResolvedValue({ json: vi.fn().mockRejectedValue(Object.assign(new Error('no'), { code: 'not_granted' })) })
    ui.llm = true
    expect(await sayDay('two beers')).toEqual(['drinks'])
    expect(ui.llm).toBe(false)

    getAI.mockResolvedValue({ json: vi.fn().mockRejectedValue(new Error('offline')) })
    expect(await sayDay('three beers')).toEqual(['drinks'])
    expect(ui.llm).toBe(true)

    getAI.mockRejectedValue(new Error('down'))
    expect(await sayDay('energy 4/5')).toEqual(['energy'])
  })

  it('sets the crisis flag from the text whatever Claude returned', async () => {
    getAI.mockResolvedValue({ json: vi.fn().mockResolvedValue({}) })
    expect(await sayDay('I want to die')).toEqual([])
    expect(L(K).risk).toBe(1)
    expect(ui.sayMsg).toBe('Nothing to log there. Try sleep, food, training or mood.')
  })

  it('says which half of the night it did not catch', async () => {
    await sayDay('bed 11:30')
    expect(state.sleep[K]).toEqual({ b: '23:30', w: '' })
    expect(ui.sayMsg).toBe('Logged 1. Not caught: wake time. Tap a chip to fix.')
    await sayDay('woke at 7')
    expect(ui.sayMsg).toBe('Logged 1. Tap a chip to fix.')
    ui.day = SUN
    delete state.sleep[SUN]
    await sayDay('woke at 7')
    expect(state.sleep[SUN]).toEqual({ b: '', w: '07:00' })
    expect(ui.sayMsg).toBe('Logged 1. Not caught: bedtime. Tap a chip to fix.')
  })

  it('keeps the day’s notes, newest last, within 3000 characters', async () => {
    await sayDay('two beers')
    await sayDay('mood 4/5')
    expect(state.notes[K]).toBe('two beers\nmood 4/5')
    await sayDay('x'.repeat(3100))
    expect(state.notes[K]).toHaveLength(3000)
    expect(state.notes[K].endsWith('xxx')).toBe(true)
  })

  it('logs to the day that is selected', async () => {
    ui.day = SUN
    await sayDay('six glasses of water')
    expect(L(SUN).water).toBe(6)
    expect(L(K).water).toBeUndefined()
  })
})

describe('actSay', () => {
  it('asks for something to read', () => {
    expect(actSay('  ')).toEqual({ error: 'Write or say a sentence about your day first.' })
    expect(ui.sayMsg).toBe('Write or say a sentence about your day first.')
    expect(actSay()).toEqual({ error: 'Write or say a sentence about your day first.' })
  })

  it('reads the given text, or the draft', async () => {
    const res = actSay(' two beers ')
    expect(res.ok).toBe(true)
    expect(await res.done).toEqual(['drinks'])
    ui.draft = 'six glasses of water'
    expect(await actSay().done).toEqual(['water'])
    expect(state.notes[K]).toBe('two beers\nsix glasses of water')
  })

  it('does not start a second reading while one runs', async () => {
    const first = actSay('two beers')
    expect(actSay('three beers')).toEqual({ ok: true, done: null })
    await first.done
    expect(L(K).drinks).toBe(2)
  })

  it('stops dictation first', async () => {
    const d = fakeDict()
    Object.assign(ui, { dict: d, listening: true })
    await actSay('two beers').done
    expect(d.stop).toHaveBeenCalledTimes(1)
  })
})

describe('dictation', () => {
  it('initVoice shows the microphone and writes what is heard into the draft', async () => {
    const d = fakeDict()
    getDictation.mockResolvedValue(d)
    await initVoice()
    expect(ui.dict).toBe(d)
    expect(ui.mic).toBe(true)

    ui.base = 'I '
    let rev = getRev()
    d.h.partial({ text: 'went' })
    expect(ui.draft).toBe('I went')
    expect(getRev()).toBeGreaterThan(rev)
    d.h.partial({ text: 'went to bed' })
    expect(ui.draft).toBe('I went to bed')
    d.h.final({ text: 'went to bed at 11' })
    expect(ui.base).toBe('I went to bed at 11 ')
    expect(ui.draft).toBe('I went to bed at 11 ')
    d.h.partial({ text: 'up at 7' })
    expect(ui.draft).toBe('I went to bed at 11 up at 7')

    rev = getRev()
    d.h.state({ state: 'starting' })
    expect(ui.listening).toBe(true)
    d.h.state({ state: 'listening' })
    expect(ui.listening).toBe(true)
    d.h.state({ state: 'idle' })
    expect(ui.listening).toBe(false)
    expect(ui.mic).toBe(true)
    expect(getRev()).toBeGreaterThan(rev)
    d.h.state({ state: 'idle', reason: 'not_granted' })
    expect(ui.mic).toBe(false)
  })

  it('initVoice leaves the microphone hidden without speech recognition', async () => {
    await initVoice()
    expect(ui.mic).toBe(false)
    expect(ui.dict).toBeNull()
    getDictation.mockRejectedValue(new Error('x'))
    await expect(initVoice()).resolves.toBeUndefined()
    expect(ui.mic).toBe(false)
  })

  it('actMic starts after what is already typed, and stops while listening', async () => {
    actMic()
    const d = fakeDict()
    Object.assign(ui, { dict: d, mic: true, draft: ' slept ok ' })
    actMic()
    expect(ui.base).toBe('slept ok ')
    expect(d.start).toHaveBeenCalledTimes(1)
    ui.listening = true
    actMic()
    expect(d.stop).toHaveBeenCalledTimes(1)
    expect(d.start).toHaveBeenCalledTimes(1)
    ui.listening = false
    ui.draft = ''
    actMic()
    expect(ui.base).toBe('')
  })

  it('actMic hides the microphone when permission is refused', async () => {
    const d = fakeDict()
    d.start.mockRejectedValue(Object.assign(new Error('dictation: not_granted'), { code: 'not_granted' }))
    Object.assign(ui, { dict: d, mic: true })
    actMic()
    await vi.waitFor(() => expect(ui.mic).toBe(false))

    const e = fakeDict()
    e.start.mockRejectedValue(new Error('busy'))
    Object.assign(ui, { dict: e, mic: true })
    actMic()
    await Promise.resolve()
    await Promise.resolve()
    expect(ui.mic).toBe(true)
  })

  it('initLlm shows the Claude hint only when AI can be used', async () => {
    getAI.mockResolvedValue({ json: vi.fn() })
    await initLlm()
    expect(ui.llm).toBe(true)
    getAI.mockResolvedValue(null)
    await initLlm()
    expect(ui.llm).toBe(false)
    ui.llm = true
    getAI.mockRejectedValue(new Error('x'))
    await initLlm()
    expect(ui.llm).toBe(true)
  })
})

describe('small ui actions', () => {
  it('actDay picks the day, actDraft keeps the text', () => {
    actDay(SUN)
    expect(ui.day).toBe(SUN)
    const rev = getRev()
    actDraft('typing')
    expect(ui.draft).toBe('typing')
    // typing does not re-render
    expect(getRev()).toBe(rev)
  })

  it('actPedit2 opens one chip editor and toggles it; actPclose closes', () => {
    actPedit2('mood')
    expect(ui.pf).toBe('mood')
    actPedit2('sleep')
    expect(ui.pf).toBe('sleep')
    actPedit2('sleep')
    expect(ui.pf).toBeNull()
    actPedit2('lift:pull')
    actPclose()
    expect(ui.pf).toBeNull()
  })
})

describe('check-in taps', () => {
  beforeEach(() => { state.areas = ALL.slice() })

  it('actCi sets an answer, clears it on a second tap, and toggles vice bits', () => {
    actCi(K, 'mood', '4')
    actCi(K, 'train', 'cardio')
    actCi(K, 'vice', '1')
    actCi(K, 'vice', '4')
    expect(L(K)).toEqual({ mood: 4, train: 'cardio', vice: 5 })
    actCi(K, 'vice', '1')
    actCi(K, 'mood', 4)
    expect(L(K)).toEqual({ train: 'cardio', vice: 4 })
    // "None" clears the others, and clears itself on a second tap
    actCi(K, 'vice', '0')
    expect(L(K)).toEqual({ train: 'cardio', vice: 0 })
    actCi(K, 'vice', '0')
    expect(L(K)).toEqual({ train: 'cardio' })
    actCi(K, 'vice', '2')
    actCi(K, 'vice', '2')
    expect(L(K)).toEqual({ train: 'cardio', vice: 0 })
  })

  it('actStep counts drinks and water up and down from zero', () => {
    actStep(K, 'drinks', '-1')
    expect(L(K)).toEqual({ drinks: 0 })
    actStep(K, 'drinks', '1')
    actStep(K, 'drinks', 1)
    actStep(K, 'water', '1')
    expect(L(K)).toEqual({ drinks: 2, water: 1 })
    actStep(SUN, 'drinks', '1')
    expect(L(SUN).drinks).toBe(1)
  })

  it('actAsplan logs the planned night; actAsplan2 a corrected one', () => {
    actAsplan(K)
    expect(state.sleep[K]).toEqual({ b: '23:00', w: '07:00', p: 1 })
    ui.asplan = K
    actAsplan2(K, { b: '22:00', k: '06:00' })
    expect(state.sleep[K]).toEqual({ b: '22:00', w: '06:00' })
    expect(ui.asplan).toBeNull()
    actAsplan2(K, { b: 'x', k: '06:30' })
    actAsplan2(K)
    expect(state.sleep[K]).toEqual({ b: '22:00', w: '06:00' })
  })

  it('actSameasy copies yesterday into the blanks, but not mood or energy', () => {
    actCi(K, 'train', 'cardio')
    actStep(K, 'drinks', '1')
    actSameasy(K)
    expect(L(K)).toEqual({ train: 'cardio', drinks: 1, phone: 1, caf: 1, steps: 2, protein: 1, veg: 1, crea: 1 })
    expect(toasts).toEqual(['Copied from yesterday. Change any that differ'])
  })
})

describe('actLog', () => {
  it('saves the night as typed, half-filled too, and removes it when neither time is valid', () => {
    expect(actLog(SUN, { b: '23:40', k: '06:50' })).toEqual({ ok: true })
    expect(state.sleep[SUN]).toEqual({ b: '23:40', w: '06:50' })
    actLog(SUN, { b: '', k: '06:50' })
    expect(state.sleep[SUN]).toEqual({ b: '', w: '06:50' })
    actLog(SUN, { b: 'x', k: '' })
    expect(state.sleep[SUN]).toBeUndefined()
  })

  it('rounds weight to 100 g, clears it when emptied and ignores a value out of range', () => {
    actLog(SUN, { w: '71.26', b: '23:00', k: '07:00' })
    expect(state.w[SUN]).toBe(71.3)
    expect(state.sleep[SUN]).toEqual({ b: '23:00', w: '07:00' })
    actLog(SUN, { w: '20', b: '23:00', k: '07:00' })
    expect(state.w[SUN]).toBe(71.3)
    actLog(SUN, { w: '', b: '23:00', k: '07:00' })
    expect(state.w[SUN]).toBeUndefined()
  })

  it('touches only the fields the form has', () => {
    actLog(FRI, { w: '72' })
    expect(state.w[FRI]).toBe(72)
    expect(state.sleep[FRI]).toEqual({ b: '23:15', w: '07:05' })
    actLog(FRI, { b: '23:30', k: '07:05' })
    expect(state.w[FRI]).toBe(72)
    expect(state.sleep[FRI]).toEqual({ b: '23:30', w: '07:05' })
  })
})

describe('actLiftq', () => {
  it('updates the rows that have reps and leaves the others', () => {
    Object.assign(ui, { liftFix: true, pf: 'lift:pull' })
    expect(actLiftq(FRI, { squat: { kg: '62.5', reps: '7' }, push: { kg: '', reps: '0' }, pull: { kg: '5', reps: '6' }, hinge: { kg: '80', reps: '5' } })).toEqual({ ok: true })
    expect(state.lifts[FRI]).toEqual({
      squat: { ex: 'Back squat', kg: 62.5, reps: 7, sets: 3 },
      push: { ex: 'Bench press', kg: 45, reps: 8, sets: 3 },
      pull: { ex: 'Pull-up', kg: 5, reps: 6, sets: 3 }
    })
    expect(ui.liftFix).toBe(false)
    expect(ui.pf).toBeNull()
    expect(toasts).toEqual(['Lifts updated'])
  })
})

describe('actWaist', () => {
  it('saves a plausible waist for today and ignores anything else', () => {
    ui.waist = true
    expect(actWaist('84.5')).toEqual({ ok: true })
    expect(actWaist('20')).toEqual({ ok: false })
    expect(state.waist).toEqual({ [K]: 84.5 })
    expect(ui.waist).toBe(false)
    expect(toasts).toEqual(['Waist saved'])
  })
})

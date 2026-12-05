import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setToast, L } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { getAI } from '../lib/ai.js'
import { twinInit, twinClean } from './twin.js'
import {
  PROLE, PWHERE, ppl, pplLast, pplSince, pplInit, nextTrain, pplNeeds, pplHow, pplRecs, pplPick, pplStep, pplMark, pplCtx, pplPlan, pplAdd,
  pplMapModel, pplCardModel, pplSectionModel, pplAISectionModel,
  actPplMet, actPplMsg, actPplSnooze, actPplRm, actPplNew, actPplStop, actPplCopy
} from './people.js'

vi.mock('../lib/ai.js', () => ({ getAI: vi.fn() }))

const K = '2026-11-30'

// three weeks of days plus a small circle: a training partner never logged, a close friend
// last seen 10 days ago, family 3 days ago, and a week spent mostly alone
function circle() {
  const s = threeWeeks()
  s.areas = ['sleep', 'train', 'people']
  s.people = [
    { id: 'p1', n: 'Sam', r: 'train', d: 0 },
    { id: 'p2', n: 'Alex Kim', r: 'close', d: 1, last: '2026-11-20' },
    { id: 'p3', n: 'Mum', r: 'family', d: 0, last: '2026-11-27' }
  ]
  const social = [0, 0, 1, 0, 0, 2, 0]
  for (let i = 0; i < 7; i++) s.log['2026-11-' + (23 + i)].social = social[i]
  return s
}

// the stub of the prototype's ppltest.js: one pick is not in his circle
const REPLY = {
  summary: 'Lock training in with Sam and see Alex in person.',
  picks: [
    { who: 'Sam', why: 'Missed sessions', plan: 'Train together', day: 'Fri', opener: 'Gym Fri 5:30?' },
    { who: 'Mallory', why: 'not in circle', plan: 'x', day: '', opener: '' }
  ],
  add: [{ type: 'Run club', why: 'new faces', where: 'Saturday parkrun' }, { type: '', why: 'dropped' }]
}

let toasts, calls
async function claude(reply) {
  calls = []
  getAI.mockResolvedValue({
    json: async (p, o) => {
      calls.push({ p, o })
      return typeof reply === 'function' ? reply(p, o) : reply
    },
    limits: async () => ({ tools: { maxCount: 8 } })
  })
  await twinInit()
}
async function noClaude() {
  getAI.mockResolvedValue(null)
  await twinInit()
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  for (const k of Object.keys(ui)) if (/^ppl/.test(k)) delete ui[k]
  toasts = []
  setToast(m => toasts.push(m))
  await noClaude()
  seed(circle())
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('the circle', () => {
  it('ignores entries that are not people', () => {
    state.people = [{ id: 'a', n: 'Sam', r: 'train' }, null, { id: 'b', n: 'Bo', r: 'boss' }, { id: 'c', r: 'close' }]
    expect(ppl().map(p => p.id)).toEqual(['a'])
    state.people = 'broken'
    expect(ppl()).toEqual([])
  })

  it('knows roles, initials and the next training day', () => {
    expect(Object.keys(PROLE)).toEqual(['partner', 'close', 'family', 'train', 'friend', 'ahead', 'fresh'])
    expect(Object.keys(PWHERE).sort()).toEqual(Object.keys(PROLE).sort())
    expect(['Alex Kim', ' sam ', 'Mary Jane Watson'].map(pplInit)).toEqual(['AK', 'S', 'MJ'])
    // he trains Monday, Wednesday and Friday
    expect(['2026-11-30', '2026-11-29', '2026-11-28', '2026-11-26'].map(nextTrain)).toEqual(['today', 'tomorrow', 'Mon', 'tomorrow'])
    state.char.trainDays = []
    expect(nextTrain(K)).toBe('')
  })

  it('counts days since the last contact, including ticked Today steps', () => {
    const [sam, alex] = ppl()
    expect(pplSince(sam, K)).toBe(null)
    expect(pplSince(alex, K)).toBe(10)
    state.done = { '2026-11-25': { who: 'p2' }, '2026-11-18': { who: 'p2' }, '2026-11-26': { who: 'p1' } }
    expect(pplLast(alex)).toBe('2026-11-25')
    expect(pplSince(alex, K)).toBe(5)
    expect(pplSince(sam, K)).toBe(4)
  })
})

describe('pplNeeds', () => {
  it('reads the kinds of people his data calls for', () => {
    expect(pplNeeds(K)).toEqual([
      { r: 'friend', w: .9, why: 'Alone on 4 days of the last 6. One plan this week breaks the run.' },
      { r: 'ahead', w: .6, why: 'Someone who has done “Bench 60 kg for 8 by March” saves you months.' },
      { r: 'train', w: .55, why: 'Someone expecting you on Mon/Wed/Fri is hard to skip.' },
      { r: 'fresh', w: .45, why: 'A weekly group adds repeat contact without planning.' },
      { r: 'close', w: .4, why: 'A standing plan keeps friendships alive.' },
      { r: 'family', w: .3, why: 'A short weekly call keeps family close.' }
    ])
  })

  it('works with an empty circle and no social answers', () => {
    seed(threeWeeks())
    expect(pplNeeds(K).map(x => [x.r, x.w])).toEqual([['fresh', .7], ['ahead', .6], ['train', .55], ['close', .4], ['family', .3]])
  })

  it('reacts to low mood, missed sessions and a missing goal', () => {
    for (const d of ['2026-11-24', '2026-11-26', '2026-11-27']) state.log[d].mood = 2
    // today's session is still open, so the window is the five training days before it
    for (const d of ['2026-11-23', '2026-11-25', '2026-11-27']) state.log[d].train = 'rest'
    state.goal = ''
    const N = Object.fromEntries(pplNeeds(K).map(x => [x.r, x]))
    expect(N.close).toEqual({ r: 'close', w: 1.2, why: 'Mood was low on 4 days this week. Time in person helps more than messages.' })
    expect(N.train).toEqual({ r: 'train', w: 1, why: 'You missed 3 of your last 5 sessions. A set time with someone makes skipping harder.' })
    expect(N.ahead).toBeUndefined()
  })
})

describe('pplRecs', () => {
  it('ranks who to reach out to, with how and why', () => {
    const recs = pplRecs(K)
    expect(recs.map(r => [r.p.n, r.s, r.why, r.how])).toEqual([
      ['Alex Kim', 10, '10 days since you last talked; you aim for every 7.', 'In person: food, a walk or a game.'],
      ['Sam', null, 'Not logged yet.', 'Ask them to train with you today at 5:30 pm.'],
      ['Mum', 3, '3 days since you last talked; you aim for every 7.', 'A 10-minute call.']
    ])
    expect(recs[0].due).toBeCloseTo(10 / 7, 9)
    expect(recs.map(r => +r.score.toFixed(4))).toEqual([2.0286, 1.925, 0.8786])
    expect(pplPick(K).id).toBe('p2')
    expect(pplStep(K)).toEqual({ label: 'Reach out to Alex Kim', do: 'In person: food, a walk or a game.' })
  })

  it('skips people seen today or snoozed', () => {
    state.people[1].last = K
    state.people[0].snooze = '2026-12-07'
    expect(pplRecs(K).map(r => r.p.id)).toEqual(['p3'])
    // Mum is not due yet, so nobody is picked
    expect(pplPick(K)).toBe(null)
    expect(pplStep(K)).toEqual({ label: 'Reach out to one person', do: 'Message, call or see a friend.' })
    expect(pplRecs('2026-12-07').map(r => r.p.id)).toContain('p1')
  })

  it('names the kind of person to add when the circle is empty', () => {
    seed(threeWeeks())
    expect(pplStep(K)).toEqual({
      label: 'Reach out to one person',
      do: 'Message, call or see a friend. Add your people on the People page; you need a new connection most.'
    })
  })

  it('adapts how to the role, the goal and drinking plans', () => {
    const [sam, alex] = ppl()
    // a Friday, with 5+ drinks on a recent night: move plans that involve drinks earlier
    expect(pplHow(alex, '2026-11-27', null)).toBe('In person: food, a walk or a game. Make it something before 9 pm.')
    expect(pplHow(alex, K, { w: .9 })).toBe('In person this week: a walk or food.')
    expect(pplHow({ n: 'Jo', r: 'ahead' }, K)).toBe('Ask one question about “Bench 60 kg for 8 by March”.')
    state.goal = ''
    expect(pplHow({ n: 'Jo', r: 'ahead' }, K)).toBe('Ask one specific question.')
    state.char.trainDays = []
    expect(pplHow(sam, K)).toBe('Pick a weekly session together.')
  })
})

describe('people actions', () => {
  it('logs seeing or messaging someone', () => {
    actPplMsg('p2')
    expect(state.people[1].last).toBe(K)
    expect(L(K).social).toBe(1)
    actPplMet('p3')
    expect(L(K).social).toBe(2)
    // a message never lowers "saw someone"
    state.people[0].snooze = '2026-12-07'
    pplMark('p1', 'msg')
    expect(L(K).social).toBe(2)
    expect(state.people[0].snooze).toBeUndefined()
    expect(toasts).toEqual(['Logged: messaged Alex Kim', 'Logged: saw Mum today', 'Logged: messaged Sam'])
    expect(pplRecs(K)).toEqual([])
    pplMark('nobody', 'met')
    expect(toasts).toHaveLength(3)
  })

  it('snoozes for a week and removes', () => {
    actPplSnooze('p2')
    expect(state.people[1].snooze).toBe('2026-12-07')
    actPplRm('p1')
    expect(state.people.map(p => p.id)).toEqual(['p2', 'p3'])
    expect(toasts).toEqual(['Alex Kim: asking again next week', 'Removed Sam'])
  })

  it('adds a person from the form', () => {
    expect(pplAdd({ n: '   ', r: 'close', d: false })).toEqual({ error: 'Add a first name' })
    const res = pplAdd({ n: '  Priya  ', r: 'partner', d: true })
    expect(res).toEqual({ ok: true, id: 'p' + new Date(2026, 10, 30, 12).getTime().toString(36) })
    expect(state.people[3]).toEqual({ id: res.id, n: 'Priya', r: 'partner', d: 1 })
    expect([ui.pplOpen, ui.pplRole]).toEqual([true, 'partner'])
    pplAdd({ n: 'N'.repeat(60), r: 'boss' })
    expect(state.people[4]).toMatchObject({ n: 'N'.repeat(40), r: 'friend', d: 0 })
    expect(toasts).toEqual(['Added Priya', 'Added ' + 'N'.repeat(40)])
    for (let i = 0; i < 40; i++) pplAdd({ n: 'P' + i, r: 'friend' })
    expect(state.people).toHaveLength(30)
  })

  it('opens the form on a role', () => {
    actPplNew('ahead')
    expect(pplSectionModel().edit).toMatchObject({ open: true, role: 'ahead' })
  })
})

describe('pplPlan', () => {
  it('sends goals, check-ins and first names, and keeps only picks from his circle', async () => {
    state.twin = { built: K, sources: { posts: 1, files: 0, images: 0 }, stats: null, profile: twinClean({ summary: 'Runs late.', social: { pattern: 'Mostly online', confidence: 'medium' } }) }
    await claude(REPLY)
    await pplPlan()
    const { p, o } = calls[0]
    expect(o).toMatchObject({ modelTier: 'complex', cache: false })
    expect(o.tools).toBeUndefined()
    expect(p.startsWith('You help one young man decide where to spend his social time this week, inside his personal performance app.')).toBe(true)
    const ctx = JSON.parse(p.slice(p.indexOf('<data>') + 6, p.indexOf('</data>')))
    expect(ctx).toEqual(JSON.parse(JSON.stringify(pplCtx(K))))
    expect(ctx).toMatchObject({
      goal: 'Bench 60 kg for 8 by March', season: '', identity: '', areas: ['sleep', 'train', 'people'],
      training: { days: ['Mon', 'Wed', 'Fri'], at: '17:30' },
      last14: { days_with_people: 2, days_in_person: 1, logged: 7, mood_avg: 3.2, mood_with_vs_without_people: null, weekend_drinks_max: 6 },
      weekday: 'Mon',
      twin: { summary: 'Runs late.', social: { pattern: 'Mostly online', evidence: '', confidence: 'medium' }, motivators: [], goals: [], stressors: [] },
      circle: [
        { name: 'Sam', type: 'Training partner', aim_every_days: 7, days_since: null, plans_involve_drinks: false },
        { name: 'Alex', type: 'Close friend', aim_every_days: 7, days_since: 10, plans_involve_drinks: true },
        { name: 'Mum', type: 'Family', aim_every_days: 7, days_since: 3, plans_involve_drinks: false }
      ]
    })
    expect(ctx.gaps_from_rules.map(g => g.type)).toEqual(['Friend', 'A step ahead', 'Training partner', 'New connection'])
    // surnames never leave the device
    expect(p).not.toContain('Kim')

    expect(state.pplAI).toEqual({
      at: K,
      summary: 'Lock training in with Sam and see Alex in person.',
      picks: [{ who: 'Sam', why: 'Missed sessions', plan: 'Train together', day: 'Fri', opener: 'Gym Fri 5:30?' }],
      add: [{ type: 'Run club', why: 'new faces', where: 'Saturday parkrun' }]
    })
    expect([ui.pplBusy, ui.pplErr]).toEqual([false, ''])

    const a = pplAISectionModel(K)
    expect(a).toMatchObject({ busy: false, err: '', canPlan: true, planLabel: 'Plan again' })
    expect(a.plan.picks).toEqual([{ i: 0, init: 'S', id: 'p1', who: 'Sam', why: 'Missed sessions', plan: 'Train together', day: 'Fri', opener: 'Gym Fri 5:30?' }])
    expect(actPplCopy(0)).toBe('Gym Fri 5:30?')
    expect(actPplCopy(3)).toBe(null)
  })

  it('survives a useless answer, a failure and a stop', async () => {
    await claude('nonsense')
    await pplPlan()
    expect(state.pplAI).toEqual({ at: K, summary: '', picks: [], add: [] })
    await claude(() => { throw { code: 'rate_limited' } })
    await pplPlan()
    expect(ui.pplErr).toBe('Claude is busy for you right now. Try again in a minute.')
    await claude(() => { throw new Error('boom') })
    await pplPlan()
    expect(ui.pplErr).toBe("Claude couldn't plan this time. Try again.")

    await claude((p, o) => new Promise((_, reject) => o.signal.addEventListener('abort', () => reject(Object.assign(new Error('Stopped'), { name: 'AbortError', code: 'cancelled' })))))
    const run = pplPlan()
    expect(pplAISectionModel(K)).toMatchObject({ busy: true, plan: null })
    actPplStop()
    await run
    expect([ui.pplBusy, ui.pplErr]).toEqual([false, ''])
  })

  it('needs Claude', async () => {
    await pplPlan()
    expect(toasts).toEqual(['Needs Claude: sign in on a server with a Claude key.'])
    expect(pplAISectionModel(K)).toBe(null)
    expect(pplSectionModel().ai).toBe(null)
  })
})

describe('people models', () => {
  it('places the circle and the gaps on the map', () => {
    const m = pplMapModel(K, pplRecs(K), pplNeeds(K))
    expect(m).toMatchObject({ n: 3, label: 'Your circle: 3 people', rings: [14, 24, 34, 44], showKey: true })
    expect(m.dots.map(d => [d.kind, d.kind === 'gap' ? d.role : d.id, d.left, d.top])).toEqual([
      ['person', 'p2', 65.5, 31.6], ['person', 'p3', 34.5, 68.4], ['person', 'p1', 83.5, 44.2],
      ['gap', 'friend', 16.5, 55.8], ['gap', 'ahead', 88, 72.2], ['gap', 'fresh', 12, 27.8]
    ])
    expect(m.dots[0]).toMatchObject({ init: 'AK', first: 'Alex', s: 10, cls: 'due', status: 'Due', isTop: true, title: 'Alex Kim · 10 days ago' })
    expect(m.dots[1]).toMatchObject({ cls: 'ok', status: 'On track', isTop: false, title: 'Mum · 3 days ago' })
    expect(m.key).toEqual([{ cls: 'ok', t: 'On track' }, { cls: 'due', t: 'Due' }, { cls: 'over', t: 'Overdue' }, { cls: 'gap', t: 'Missing' }])
    expect(m.dots[2]).toMatchObject({ cls: 'due', isTop: true, title: 'Sam · not logged' })
    expect(m.dots[3]).toMatchObject({ t: 'Friend', label: 'Add a friend', act: { act: 'pplnew', role: 'friend' } })
  })

  it('builds the section: cards, gaps and the edit list', () => {
    const m = pplSectionModel()
    expect(m.sub).toBe('3 people in your circle')
    expect(m.cards).toEqual([
      {
        id: 'p2', n: 'Alex Kim', init: 'AK', role: 'Close friend', cls: 'due', dueCls: 'due', bar: 'l', title: '10 days since, aim every 7', fill: 71, dueTxt: '10d / 7d',
        how: 'In person: food, a walk or a game.', why: '10 days since you last talked; you aim for every 7.', laterLabel: 'Ask about Alex Kim next week'
      },
      {
        id: 'p1', n: 'Sam', init: 'S', role: 'Training partner', cls: 'due', dueCls: 'due', bar: 'l', title: 'Not logged yet', fill: 100, dueTxt: 'new',
        how: 'Ask them to train with you today at 5:30 pm.', why: 'Not logged yet.', laterLabel: 'Ask about Sam next week'
      }
    ])
    expect(m.allOnTrack).toBe(false)
    expect(m.gapsTitle).toBe('Missing from your circle')
    expect(m.gaps.map(g => [g.r, g.t, g.where])).toEqual([
      ['friend', 'Friend', "Someone you've lost touch with. One message with a specific plan."],
      ['ahead', 'A step ahead', 'Someone 2 to 5 years further on: a senior at work or uni, a coach, an alum. One specific question gets answers.'],
      ['fresh', 'New connection', 'A weekly club, team or class: the same faces every week, no planning needed.']
    ])
    expect(m.edit).toMatchObject({ open: false, summary: 'Edit your circle', role: 'close' })
    expect(m.edit.roles).toHaveLength(7)
    expect(m.edit.list.map(p => p.txt)).toEqual([
      'Training partner · every 7 days · not logged', 'Close friend · every 7 days · 10 days ago · drinks', 'Family · every 7 days · 3 days ago'
    ])
  })

  it('says so when everyone is on track or nobody is there yet', () => {
    for (const p of state.people) p.last = K
    expect(pplSectionModel()).toMatchObject({ cards: [], allOnTrack: true })
    expect(pplCardModel({ p: state.people[2], s: 12, due: 12 / 7, how: 'h', why: 'w' })).toMatchObject({ cls: 'over', dueCls: 'over', bar: 'a', fill: 86, dueTxt: '12d / 7d' })
    expect(pplCardModel({ p: state.people[2], s: 2, due: 2 / 7, how: 'h', why: 'w' })).toMatchObject({ cls: 'ok', dueCls: '', bar: 'w' })
    seed(threeWeeks())
    const m = pplSectionModel()
    expect(m).toMatchObject({ sub: 'From your goals and check-ins', cards: [], allOnTrack: false, gapsTitle: 'Who your goals call for' })
    expect(m.edit.summary).toBe('Add your people')
    expect(m.map).toMatchObject({ n: 0, showKey: false })
    expect(m.map.dots.map(d => d.role)).toEqual(['train', 'fresh', 'ahead'])
  })
})

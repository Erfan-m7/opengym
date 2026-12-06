/* The program generator: the plan's training choices → a gym program (docs/MENTOR_PLAN.md, 11.4).

     buildProgram(train)  train = plan.train: {days, split, goal, equip, level, minutes, avoid, cardio}
       → {v: 1, split, name, sessions: [{id, t, sub, min, main: [lift], acc: [acc]}], order}
     (the shapes are documented at the top of peak/gym.js; actProgram() there puts one in force)

   How it decides. Nothing here reads the state, so the same input gives the same program.

   Split        SPLITS below: which sessions, and which movements each one asks for.
                `train.split`, else the one that fits the number of training days (splitFor).
   Exercises    from the curated tables in peak/gymrec.js, for the equipment chosen: GROUPS for the
                five movements, ISOLATION for the smaller work, GROUPS.core / cond / hips / upper for
                the rest. Order within a list: a beginner gets the easier options first, the strength
                goal the ones that can be loaded heavy first; otherwise the table's own order.
                Moves flagged small in the tables (leg curl, lateral raise) are never a movement's lift.
   Roles        The first lift of a movement in a session is logged under that movement's slot
                (squat, hinge, push, pull, press), so the lift log, the charts and the insights follow
                it. A second lift of the same movement ("+pull") has no slot and keeps its history in
                the workouts. An exercise never has both roles in one program.
   Sets, reps   rxFor() by goal and level. Second lifts and accessories use the row for moves that
                cannot be loaded heavy, so under the strength goal only the first lifts go low-rep.
   Load         LOAD below: the kg step and the first-session estimate as a fraction of body weight.
   Time         A session has to fit `train.minutes` in the workout's own time model (rawMinutes in
                peak/workout.js: 8 min warm-up, 2 min per exercise, 45 s per set plus its rest; the
                rest is the prescription's own: 90 s, or 2 to 3 minutes on the strength goal). When
                it does not, it is cut in this order: accessories down to 2 sets, accessories dropped
                from the last, second lifts down to 2 sets and then dropped, first lifts down to 2
                sets (a set at a time, evenly), and last the first lifts themselves while more than
                two are left.
   Avoid        A slot id removes every lift of that movement and puts one isolation exercise for
                its main muscle in its place; an exercise id is skipped for the next one in its list;
                an ISOLATION key (or 'core') removes that accessory.
   Goal extras  lean / fitness with no separate cardio in the plan: a short conditioning finisher.
                mobility: a stretch or two at the end.

   No exercise dataset here (ids only), so this is safe in the first chunk; program.test.js checks
   every id against the library. */
import { GROUPS, ISOLATION, GOALS, EQUIPS, LEVELS, rxFor, plainName } from '../gymrec.js'
import { normProgram } from '../gym.js'
import { rawMinutes } from '../workout.js'

/* ---------- the splits ---------- */

/* A session asks for movements, in order.
     main  'squat'    the 1st lift in the list for that movement: logged under its slot
           'squat:2'  the 2nd lift in the list (a B day's variation): logged under its slot too
           '+pull'    one more lift of that movement, one that is nobody's first lift: no slot
     acc   an ISOLATION key or 'core'; ':2' takes the second in the list (a B day's variation). */
const S = (id, t, main, acc) => ({id, t, main, acc})
const UPPER_A = S('upperA', 'Upper A', ['push', 'pull', 'press', '+pull'], ['biceps', 'triceps'])
const LOWER_A = S('lowerA', 'Lower A', ['squat', 'hinge'], ['quads', 'hams', 'calves', 'core'])
const UPPER_B = S('upperB', 'Upper B', ['press:2', 'pull:2', 'push:2', '+push'], ['triceps:2', 'biceps:2'])
const LOWER_B = S('lowerB', 'Lower B', ['hinge:2', 'squat:2'], ['hams:2', 'quads', 'calves', 'core:2'])

export const SPLITS = {
  // the default A/B, with exercises, sets and reps chosen for the person
  full2: {
    t: 'Full body, 2 days', days: 2,
    sessions: [
      S('A', 'Session A', ['squat', 'push', 'pull'], ['side', 'core']),
      S('B', 'Session B', ['hinge', 'press', 'pull:2'], ['quads', 'biceps', 'triceps']),
    ],
  },
  full3: {
    t: 'Full body, 3 days', days: 3,
    sessions: [
      S('A', 'Session A', ['squat', 'push', 'pull'], ['hams', 'side', 'core']),
      S('B', 'Session B', ['hinge', 'press', 'pull:2'], ['quads', 'biceps', 'triceps']),
      S('C', 'Session C', ['squat:2', 'push:2', 'pull:3'], ['hams', 'rear', 'calves']),
    ],
  },
  // each muscle twice a week: push, pull and press on upper days; squat, hinge and more leg work on lower days
  ul4: {t: 'Upper / lower, 4 days', days: 4, sessions: [UPPER_A, LOWER_A, UPPER_B, LOWER_B]},
  // the four upper / lower sessions, then a lighter full-body day on the first lifts
  ulf5: {
    t: 'Upper / lower plus a fifth day', days: 5,
    sessions: [UPPER_A, LOWER_A, UPPER_B, LOWER_B, S('full', 'Full body', ['squat', 'push', 'pull'], ['hams', 'side', 'core'])],
  },
  ppl6: {
    t: 'Push / pull / legs, 6 days', days: 6,
    sessions: [
      S('pushA', 'Push A', ['push', 'press', '+push'], ['side', 'triceps']),
      S('pullA', 'Pull A', ['pull', '+pull'], ['rear', 'biceps', 'core']),
      S('legsA', 'Legs A', ['squat', 'hinge'], ['quads', 'hams', 'calves']),
      S('pushB', 'Push B', ['press:2', 'push:2', '+push:2'], ['chest', 'side', 'triceps:2']),
      S('pullB', 'Pull B', ['pull:2', '+pull:2'], ['rear:2', 'biceps:2', 'core:2']),
      S('legsB', 'Legs B', ['hinge:2', 'squat:2'], ['hams:2', 'quads', 'calves']),
    ],
  },
}

/** The split for a number of training days a week: 2 (or fewer) → full2 … 6 (or more) → ppl6. */
export function splitFor(daysPerWeek) {
  const n = Math.round(+daysPerWeek) || 0
  return n <= 2 ? 'full2' : n === 3 ? 'full3' : n === 4 ? 'ul4' : n === 5 ? 'ulf5' : 'ppl6'
}

/* ---------- load ---------- */

/* [first-session estimate × body weight, kg step, lightest start in kg (left out: a 20 kg bar)].
   Barbell lifts follow the A/B program: 5 kg steps on the lower body, 2.5 kg on the upper, estimates
   of 0.25 to 0.5 × body weight. Dumbbells are per hand, at about half the barbell lift (the workout's
   own swap table: 0.2 for the dumbbell press, 0.125 for the shoulder press, 0.25 for the one dumbbell
   of a goblet squat), in 2.5 kg steps from 5 kg. Machines and cables start from the engine's own
   "lat pulldown at about 40% of body weight" and move by the same 2.5 / 5 kg. Pull-ups and dips start
   on body weight and take 2.5 kg once the reps are there. Anything not listed (push-ups, inverted
   rows, lunges, bridges, bands) is bodyweight with no load step: 0, 0. */
const LOAD = {
  // barbell
  '0043': [.5, 5], '0085': [.5, 5], '0032': [.5, 5], '1409': [.5, 5],
  '0025': [.4, 2.5], '0047': [.3, 2.5], '0027': [.35, 2.5], '0091': [.25, 2.5],
  // machines and cables
  '0739': [.75, 5, 20], '0743': [.4, 5, 20], '0577': [.3, 2.5, 5], '0603': [.2, 2.5, 5],
  '0150': [.4, 2.5, 5], '0861': [.4, 2.5, 5], '0585': [.3, 2.5, 5], '0586': [.25, 2.5, 5], '0599': [.25, 2.5, 5],
  // dumbbells, per hand
  '1760': [.25, 2.5, 5], '0410': [.1, 2.5, 5], '0336': [.1, 2.5, 5], '1459': [.2, 2.5, 5], '1757': [.1, 2.5, 5],
  '0289': [.2, 2.5, 5], '0314': [.15, 2.5, 5], '0292': [.2, 2.5, 5], '0293': [.15, 2.5, 5], '0327': [.15, 2.5, 5],
  '0405': [.125, 2.5, 5], '0426': [.125, 2.5, 5], '2137': [.1, 2.5, 5],
  // bodyweight that takes a belt or a dumbbell
  '0652': [0, 2.5], '0251': [0, 2.5],
}

function loadOf(id) {
  const [bw, inc, min] = LOAD[id] || [0, 0]
  return Object.assign({inc, bw}, min === undefined ? null : {min})
}

/* ---------- choosing ---------- */

const SLOT = ['squat', 'hinge', 'push', 'pull', 'press']
// the isolation that stands in for a movement the person asked to leave out
const INSTEAD = {squat: 'quads', hinge: 'hams', push: 'chest', pull: 'rear', press: 'side'}
// which stretch group ends which kind of session under the mobility goal
const STRETCH = {lower: ['hips'], legs: ['hips'], upper: ['upper'], push: ['upper'], pull: ['upper']}
const has = (list, v) => list.some(x => x[0] === v)
const SEC = {'60 s': 60, '90 s': 90, '2 min': 120, '2–3 min': 150}
const restOf = rx => SEC[rx.rest] || 90

/* A list in the order this person should meet it (stable): loadable first for strength, easier first
   for a beginner. For a lift (`main`) "easier" has to be something that can still be loaded, so a
   beginner with dumbbells starts on the dumbbell press, not on incline push-ups. */
function ordered(list, {level, goal, avoid}, main) {
  let l = list.filter(x => !avoid.includes(x.id))
  if (goal === 'strength') l = l.filter(x => !x.high).concat(l.filter(x => x.high))
  const easy = x => x.easy && !(main && x.high)
  if (level === 'new') l = l.filter(easy).concat(l.filter(x => !easy(x)))
  return l
}

const liftOf = (id, x, o, role) => {
  // second lifts keep moderate reps under the strength goal, as moves that cannot be loaded heavy do
  const rx = rxFor(role.slot ? x : {kind: 'lift', high: true}, o.goal, o.level)
  return Object.assign(
    {id}, role.slot ? {slot: role.slot} : null,
    {ex: plainName(x.id), exId: x.id, sets: rx.sets, lo: rx.lo, hi: rx.hi}, loadOf(x.id),
    {rest: restOf(rx), first: !!role.slot},
  )
}

function accOf(x, o) {
  const rx = rxFor(x.kind === 'lift' ? {kind: 'lift', high: true} : x, o.goal, o.level)
  const timed = rx.unit !== 'reps', k = rx.unit === 'min' ? 60 : 1
  return Object.assign(
    {name: plainName(x.id), exIds: [x.id], sets: rx.sets, lo: rx.lo * k, hi: rx.hi * k},
    timed ? {sec: 1} : null, rx.each ? {each: 'each side'} : null,
    {rest: SEC[rx.rest] || parseInt(rx.rest, 10) || 30},
  )
}

// the time model's view of a session: one pseudo-entry per exercise, with its own rest
const asEntries = s => [...s.main, ...s.acc].map(e => ({
  timed: !!e.sec, rest: e.rest,
  sets: Array.from({length: e.sets}, () => (e.sec ? {sec: e.lo} : {})),
}))
const minutesOf = s => rawMinutes(asEntries(s), 90)

// cut a session until it fits the minutes (the order is in the header)
function fit(s, minutes) {
  // two minutes of slack: the estimate is shown to the nearest five
  const over = () => minutesOf(s) > minutes + 2
  // one set at a time off whichever has the most (the later one on a tie), never below two
  const lessSets = list => {
    for (;;) {
      const max = Math.max(0, ...list.map(x => x.sets))
      if (!over() || max <= 2) return
      list[list.map(x => x.sets).lastIndexOf(max)].sets--
    }
  }
  const second = () => s.main.filter(m => !m.first)
  lessSets(s.acc.filter(a => !a.sec))
  while (over() && s.acc.length) s.acc.pop()
  lessSets(second())
  while (over() && second().length) s.main.splice(s.main.lastIndexOf(second().pop()), 1)
  lessSets(s.main)
  while (over() && s.main.length > 2) s.main.pop()
  return s
}

// "Bench press, barbell row, overhead press": the first three lifts, as the default program writes them
function subOf(s) {
  const names = [...s.main.map(m => m.ex), ...s.acc.map(a => a.name)].slice(0, 3)
  return names.map((n, i) => (i && !/^(Romanian|Arnold|Pallof|Y-)/.test(n) ? n[0].toLowerCase() + n.slice(1) : n)).join(', ')
}

/* ---------- the generator ---------- */

/**
 * The program for a plan's `train` object. Unknown or missing choices fall back to: the split for
 * the number of days (3 when there are none), build muscle, a full gym, new to lifting, 60 minutes.
 * → a program in the 11.4 format (it has been through normProgram), or null when every movement and
 * accessory was left out.
 */
export function buildProgram(train) {
  const t = train && typeof train === 'object' ? train : {}
  const days = Array.isArray(t.days) ? t.days.length : 0
  const split = Object.hasOwn(SPLITS, t.split) ? t.split : splitFor(days || 3)
  const o = {
    goal: has(GOALS, t.goal) ? t.goal : 'muscle',
    equip: has(EQUIPS, t.equip) ? t.equip : 'gym',
    level: has(LEVELS, t.level) ? t.level : 'new',
    avoid: (Array.isArray(t.avoid) ? t.avoid : []).filter(x => typeof x === 'string'),
  }
  const minutes = Math.min(180, Math.max(20, Math.round(+t.minutes) || 60))
  const T = SPLITS[split]
  const out = k => o.avoid.includes(k)

  // the lifts each movement can use, and which of them are somebody's first lift
  const lists = {}, firsts = {}
  for (const p of SLOT) {
    lists[p] = out(p) ? [] : ordered(GROUPS[p].ex[o.equip].filter(x => !x.small), o, true)
    firsts[p] = new Set()
  }
  const parse = w => {
    const m = /^(\+?)([a-z]+)(?::(\d))?$/.exec(w)
    return {more: m[1] === '+', p: m[2], n: +(m[3] || 1)}
  }
  for (const s of T.sessions) {
    for (const w of s.main) {
      const {more, p, n} = parse(w)
      if (!more && lists[p].length) firsts[p].add(lists[p][(n - 1) % lists[p].length].id)
    }
  }
  const mainIds = new Set(SLOT.flatMap(p => [...firsts[p]]))

  // the lifts first, for every session, so that the accessories know which exercises are lifts
  const sessions = T.sessions.map(tpl => {
    const used = new Set(), s = {id: tpl.id, t: tpl.t, main: [], acc: []}
    const want = tpl.acc.slice()
    for (const w of tpl.main) {
      const {more, p, n} = parse(w), list = lists[p]
      if (!list.length) {
        // the movement is left out: one isolation exercise for its muscle, ahead of the other accessories
        if (out(p) && !want.includes(INSTEAD[p])) want.unshift(INSTEAD[p])
        continue
      }
      if (!more) {
        const x = list[(n - 1) % list.length]
        if (used.has(x.id) || s.main.some(m => m.slot === p)) continue
        used.add(x.id)
        s.main.push(liftOf(p, x, o, {slot: p}))
      } else {
        const free = list.filter(x => !firsts[p].has(x.id) && !used.has(x.id))
        if (!free.length) continue
        const x = free[(n - 1) % free.length]
        used.add(x.id)
        mainIds.add(x.id)
        s.main.push(liftOf(p + '2', x, o, {}))
      }
    }
    const kind = tpl.id.replace(/[AB]$/, '')
    if (o.goal === 'mobility') want.push(...(STRETCH[kind] || ['hips', 'upper']))
    if ((o.goal === 'lean' || o.goal === 'fitness') && !t.cardio) want.push('cond')
    return {s, used, want}
  })
  for (const {s, used, want} of sessions) {
    for (const w of want) {
      const [k, nth] = w.split(':'), G = ISOLATION[k] || GROUPS[k]
      if (!G || out(k)) continue
      let list = ordered(G.ex[o.equip], o).filter(x => !used.has(x.id))
      // an exercise that is a main lift somewhere in the program stays one, where there is a choice
      if (list.some(x => !mainIds.has(x.id))) list = list.filter(x => !mainIds.has(x.id))
      // a finisher is intervals: a steady 20 minutes is a session of its own
      if (k === 'cond') list = list.filter(x => x.kind === 'interval')
      if (!list.length) continue
      const x = list[((+nth || 1) - 1) % list.length]
      used.add(x.id)
      s.acc.push(accOf(x, o))
    }
  }

  for (const {s} of sessions) {
    // a session needs one lift that progresses (and that moves the rotation on when it is logged):
    // with every movement of the day left out, its first weighted accessory becomes that lift
    if (!s.main.length) {
      const i = s.acc.findIndex(a => !a.sec)
      if (i >= 0) {
        const [a] = s.acc.splice(i, 1)
        s.main.push(Object.assign({id: 'lift1', ex: a.name, exId: a.exIds[0], sets: a.sets, lo: a.lo, hi: a.hi}, loadOf(a.exIds[0]), {rest: a.rest, first: true}))
      }
    }
    fit(s, minutes)
    s.sub = subOf(s)
    s.min = Math.max(10, Math.round(minutesOf(s) / 5) * 5)
  }
  const kept = sessions.map(x => x.s).filter(s => s.main.length || s.acc.length)
  return normProgram({v: 1, split, name: T.t, sessions: kept, order: kept.map(s => s.id)})
}

/* ---------- which day gets which session ---------- */

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * The plan's week for display: training days (0 = Sunday) in Monday-first order, each with the
 * session it gets when the rotation starts on the week's first training day.
 *   [{dow, day: 'Mon', session, title}]
 * The rotation itself moves with what is logged (sessionFor in peak/gym.js), so a missed day shifts
 * the rest; the Gym page shows that live view (programCardModel().week).
 */
export function sessionDays(program, days) {
  const p = normProgram(program)
  if (!p) return []
  const list = [...new Set((Array.isArray(days) ? days : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))]
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  return list.map((dow, i) => {
    const id = p.order[i % p.order.length], s = p.sessions.find(x => x.id === id)
    return {dow, day: DN[dow], session: id, title: s ? s.t : ''}
  })
}

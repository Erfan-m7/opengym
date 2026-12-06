/* run the day: Today tells you what to do now; ticking it is the log */
import {
  state, ui, save, touch, toast, L, setL,
  TIME, pad, key, addDays, fromKey, nice,
  clock, nums, weekNo, ciFields, safety, todayNotes, coach, reviewCardModel, engineLive, liveAreas,
} from './core.js'
import { dayPlan, held, cfill } from './char.js'
import { sessionOf, sessionFor, logPlanned, unlogPlanned } from './gym.js'
import { capacity, MODES } from './cap.js'
import { pplPick } from './people.js'
import { linkStats, linkTxt, LEVERS, OUTCOMES } from './links.js'
import { STEP_DONE } from './engine/areas/base.js'

// the day you are living: before 4 am it is still yesterday
export function runKey(now) {
  now = now || new Date()
  return now.getHours() < 4 ? key(addDays(now, -1)) : key(now)
}
export function nextK(k) { return key(addDays(fromKey(k), 1)) }
// now, rounded to 5 minutes, as HH:MM
export function nowHM() {
  const d = new Date(), m = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5 % 1440
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60)
}
export function tclock(m) { return clock(pad(Math.floor(m / 60)) + ':' + pad(m % 60), 0).txt }

export const MEALS = ['breakfast', 'lunch', 'dinner']
// every meal step a live definition can plan (food.meals of 2 to 5): the three above, a mid-morning and an afternoon one
export const MEAL_STEPS = ['breakfast', 'snack2', 'lunch', 'snack', 'dinner']
// step -> [log field, value when done, value when skipped]
export const DONEF = {
  out: ['out', l => Math.max(1, l.out || 0), () => 0],
  train: ['train', () => 'lift', () => 'rest'],
  focus: ['blocks', l => Math.min(2, (l.blocks || 0) + 1), l => l.blocks || 0],
  caf: ['caf', () => 1, () => 2],
  phone: ['phone', () => 1, () => 0],
  skin: ['skin', () => 1, () => 0],
  social: ['social', l => Math.max(1, l.social || 0), () => 0],
}

// A step of one of the newer areas: the field its area mapped it to (the area's `done` face,
// collected in STEP_DONE), unless it is one of the steps above. → {field, value, skip?} | null
// Only while that area is on: a step another area shares (the reading block) writes nothing for an area that is off.
function areaDone(id) {
  const g = !Object.hasOwn(DONEF, id) && Object.hasOwn(STEP_DONE, id) ? STEP_DONE[id] : null
  return g && liveAreas().some(a => a.id === g.area) ? g : null
}
// how a logged value reads for such a step: a number at or above the done value (or the same
// string) is done and the skip value is skipped. A lower number is skipped too when the area
// gave no skip value; when it did, an answer in between ("part of it") leaves the tick to decide.
function areaDoneState(g, v) {
  if (v === g.skip) return 's'
  if (typeof g.value === 'number') return typeof v !== 'number' ? '' : v >= g.value ? 'd' : g.skip === undefined ? 's' : ''
  return v === g.value ? 'd' : ''
}

// "d" done, "s" skipped, "" open. The log wins over the tick where a step has a log field.
export function stepState(k, id) {
  const l = L(k), f = DONEF[id], g = areaDone(id)
  if (g && l[g.field] !== undefined) {
    const st = areaDoneState(g, l[g.field])
    if (st) return st
  }
  if (id === 'wake') {
    const s = state.sleep[k]
    if (s && TIME.test(s.w || '')) return 'd'
  } else if (id === 'bed') {
    const s = state.sleep[nextK(k)]
    if (s && TIME.test(s.b || '')) return 'd'
  } else if (id === 'train' && state.lifts[k]) return 'd'
  else if (id === 'drinks' && l.drinks !== undefined) return l.drinks <= 4 ? 'd' : 's'
  else if (f && l[f[0]] !== undefined) {
    const v = l[f[0]]
    if (id === 'train') return v === 'rest' ? 's' : 'd'
    if (id === 'caf') return v === 2 ? 's' : 'd'
    return v >= 1 ? 'd' : 's'
  }
  return ((state.done || {})[k] || {})[id] || ''
}

function undoSnap(k, nk) {
  return JSON.stringify({l: state.log[k], s: state.sleep[k], s2: state.sleep[nk], d: (state.done || {})[k], li: state.lifts[k]})
}

/* Tick a step: how is "d" (done), "s" (skipped) or "" (clear). Writes the matching log fields,
   keeps a snapshot for Undo and shows the undo toast. */
export function doStep(k, id, how) {
  const nk = nextK(k), l = L(k), f = DONEF[id], g = areaDone(id), d0 = new Date()
  const plan = dayPlan(nums(), k).items, stp = plan.find(x => x.id === id)
  const gap = stp ? Math.abs(((d0.getHours() * 60 + d0.getMinutes() - stp.m + 2160) % 1440) - 720) : 999
  const live = k === runKey() && gap <= 90   // a late tick records the planned time
  ui.undo = {k, nk, id, snap: undoSnap(k, nk)}
  state.done = state.done || {}
  const D = state.done[k] = state.done[k] || {}
  if (id === 'wake') {
    const s = state.sleep[k] || {}
    if (how === 'd') state.sleep[k] = {b: s.b || '', w: live ? nowHM() : state.profile.wake}
    else if (s.w) {
      s.w = ''
      if (!s.b) delete state.sleep[k]
    }
  } else if (id === 'bed') {
    const s = state.sleep[nk] || {}
    if (how === 'd') state.sleep[nk] = {b: live ? nowHM() : state.profile.bed, w: s.w || ''}
    else if (s.b) {
      s.b = ''
      if (!s.w) delete state.sleep[nk]
    }
  } else if (f) {
    if (how === 'd') setL(k, f[0], f[1](l))
    else if (how === 's') {
      if (id === 'train') setL(k, f[0], f[2](l))
    } else setL(k, f[0], undefined)
  } else if (g) {
    // a step of one of the newer areas: Done writes its field, Skip writes the skip value when
    // the area gave one, and clearing the tick removes the answer the tick wrote
    if (how === 'd') setL(k, g.field, g.value)
    else if (how === 's') { if (g.skip !== undefined) setL(k, g.field, g.skip) }
    else if (l[g.field] !== undefined && areaDoneState(g, l[g.field])) setL(k, g.field, undefined)
  }
  if (id === 'train') {
    if (how === 'd' && !state.lifts[k]) {
      // "Done, as planned" logs today's targets as the session
      logPlanned(k)
      D.trainAuto = 1
    } else if (how !== 'd' && D.trainAuto) {
      unlogPlanned(k)
      delete D.trainAuto
    }
  }
  if (id === 'focus2') {
    // the second planned block: its own tick, and one more (or one fewer) focus block in the log
    const was = D.focus2 === 'd', b = l.blocks || 0
    if (how === 'd' && !was) setL(k, 'blocks', Math.min(2, b + 1))
    else if (how !== 'd' && was) setL(k, 'blocks', b > 1 ? b - 1 : undefined)
  }
  if (how) D[id] = how
  else delete D[id]
  if (id === 'social') {
    const p = how === 'd' ? pplPick(k) : null
    if (p) D.who = p.id
    else delete D.who
  }
  // protein from the meals ticked: all of them is a hit, all but one is close. The meals are the
  // fixed three, or with a live definition the ones it plans for the day (two at least).
  const meals = engineLive() ? plan.filter(x => MEAL_STEPS.includes(x.id)).map(x => x.id) : MEALS
  if (meals.includes(id) && meals.length >= 2) {
    const c = meals.filter(x => D[x] === 'd').length, p = c >= meals.length ? 2 : c === meals.length - 1 ? 1 : undefined
    if (p !== undefined && (l.protein === undefined || l.protein < p)) setL(k, 'protein', p)
    if (id === 'breakfast' && how === 'd' && ciFields().includes('crea')) setL(k, 'crea', 1)
  }
  save()
  const st = dayPlan(nums(), k).items.find(x => x.id === id)
  toastU(how === 'd' ? `${st ? st.label : 'Done'}: done` : how === 's' ? `${st ? st.label : 'Step'}: skipped` : 'Cleared')
}

export function undoStep() {
  const u = ui.undo
  if (!u) return
  const o = JSON.parse(u.snap)
  const put = (obj, k, v) => {
    if (v === undefined) delete obj[k]
    else obj[k] = v
  }
  put(state.log, u.k, o.l)
  put(state.sleep, u.k, o.s)
  put(state.sleep, u.nk, o.s2)
  state.done = state.done || {}
  put(state.done, u.k, o.d)
  put(state.lifts, u.k, o.li)
  if (u.mv && state.moved) delete state.moved[u.mv]
  ui.undo = null
  save()
  toast('Undone')
}

// a toast with an Undo button for the last step
export function toastU(msg) {
  toast(msg, {undo: undoStep})
}

/* Where the day stands right now. hero is the step to show opened up; mode says why:
   "now", "next", "late" (overdue, nothing ahead), "missed" (training slipped) or "" (day complete). */
export function dayRun(n, k) {
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), p = dayPlan(n, k), wm = p.wm
  const rel = m => (m - wm + 1440) % 1440
  let pos = rel(nm)
  if (k === key(now) && nm < wm && nm >= 240) pos = nm - wm   // early morning, before wake-up
  if (k < runKey()) pos = 1e9                                  // a past day: everything was due
  const from = k === state.started && state.startedAt != null && state.startedAt >= wm ? rel(state.startedAt) - 45 : -1e9
  const items = p.items.filter(x => rel(x.m) >= from).map(x => Object.assign({}, x, {r: rel(x.m), st: stepState(k, x.id)}))
  const due = items.filter(x => x.r <= pos), fut = items.filter(x => x.r > pos)
  const win = due[due.length - 1]
  let hero = null, mode = ''
  const floored = x => ui.floor && ui.floor.k === k && x.r < ui.floor.r
  const soon = fut.find(x => !x.st)
  // a step's "now" lapses after 90 min, or when the next is close
  const stale = win && (pos - win.r > 90 || (soon && soon.r - pos <= 20) || floored(win))
  const tr = items.find(x => x.id === 'train'), bedR = rel(p.bedM)
  if (tr && !tr.st && pos - tr.r > 60 && pos < bedR - 60 && k === runKey()) {
    return Object.assign({p, items, due, fut, hero: tr, mode: 'missed', pos}, tally(items, due, fut))
  }
  if (win && !win.st && !stale) {
    hero = win
    mode = 'now'
  } else if (fut.find(x => !x.st && !floored(x))) {
    hero = fut.find(x => !x.st && !floored(x))
    mode = 'next'
  } else if (due.some(x => !x.st)) {
    hero = due.filter(x => !x.st).pop()
    mode = 'late'
  }
  return Object.assign({p, items, due, fut, hero, mode, pos}, tally(items, due, fut))
}

export function tally(items, due, fut) {
  return {
    done: items.filter(x => x.st === 'd').length,
    dueN: due.length + fut.filter(x => x.st === 'd').length,
    doneDue: due.filter(x => x.st === 'd').length + fut.filter(x => x.st === 'd').length,
  }
}

export function dayScore(k, n) {
  const p = dayPlan(n, k)
  const c = p.items.filter(x => stepState(k, x.id) === 'd').length
  return {c, n: p.items.length}
}

// rule measure -> the step that keeps it
export const M2S = {wake: 'wake', bed: 'bed', sleep7: 'bed', phone: 'phone', caf: 'caf', drinks4: 'drinks', dry: 'drinks', crea: 'breakfast', protein: 'dinner', blocks: 'focus', out: 'out', social: 'social', skin: 'skin', train3: 'train'}

export function ruleFor(id, k) {
  for (const kind of ['wont', 'rules']) {
    for (const r of state.char[kind] || []) {
      if (M2S[r.m] === id) {
        const h = held(r.m, k)
        return {t: cfill(r.t, nums()).replace(/\.$/, ''), h, wont: kind === 'wont'}
      }
    }
  }
  return null
}

/* One timeline row. x is an item from dayRun().items. */
export function stepRowModel(x, k) {
  const st = x.st, rule = ruleFor(x.id, k)
  return {
    id: x.id, k, st,
    time: tclock(x.m),
    label: x.label,
    adj: !!x.adj,
    rule: rule ? rule.t : '',
    pressed: st === 'd',
    aria: `${x.label}: ${st === 'd' ? 'Done' : st === 's' ? 'Skipped' : 'Mark done'}`,
    tick: {act: 'tick', id: x.id, k},
    // a done training step offers "Edit what you lifted" (the liftQuick form once ui.liftFix is set)
    liftFix: x.id === 'train' && x.st === 'd' && !!state.lifts[k],
  }
}

const FEEL = [[1, 'Drained'], [2, 'Low'], [3, 'OK'], [4, 'Good'], [5, 'Sharp']]
const MOOD_TAPS = [[1, 'Low'], [2, 'Flat'], [3, 'OK'], [4, 'Good'], [5, 'Great']]

/* The current step, opened up inside the timeline. kind: "done" (nothing left), "missed" (training
   slipped past its time) or "step". */
export function curStepModel(R, k, n) {
  const x = R.hero, now = new Date(), nm = now.getHours() * 60 + now.getMinutes()
  if (!x) {
    return {
      kind: 'done',
      eyebrow: 'Day complete',
      title: `${R.done} of ${R.items.length} done`,
      do: `Close the day below, then in bed by ${tclock(R.p.bedM)}.`,
    }
  }
  if (R.mode === 'missed') {
    return {
      kind: 'missed', id: 'train', k,
      aria: 'Missed: training',
      eyebrow: `Missed · ${tclock(x.m)}`,
      title: 'Training',
      do: `Still time for a short one: the first two lifts of ${sessionOf(sessionFor(k)).t}, 2 sets each. Or move it to tomorrow.`,
      done: {label: 'Doing it now', act: {act: 'tick', id: 'train', k, how: 'd'}},
      move: {label: 'Move to tomorrow', act: {act: 'movetrain', k}},
      why: 'Three sessions a week is the target. A short session keeps the habit; moving it keeps the week.',
    }
  }
  const mins = R.mode === 'next' ? ((x.m - nm + 1440) % 1440) : 0
  const inTxt = mins < 60 ? `in ${mins} min` : `at ${tclock(x.m)}`
  const eb = R.mode === 'now' ? `Now · ${tclock(x.m)}` : R.mode === 'next' ? `Next · ${inTxt}` : `Still to do · ${tclock(x.m)}`
  const r = ruleFor(x.id, k)
  return {
    kind: 'step', mode: R.mode, id: x.id, k, area: x.show || x.area,
    aria: `${R.mode === 'now' ? 'Now' : 'Next'}: ${x.label}`,
    eyebrow: eb,
    title: x.label,
    do: x.do,
    adj: x.adj || '',
    drinkChain: x.id === 'drinks',
    rule: r ? {
      label: r.wont ? 'He won’t' : 'His rule',
      text: r.wont ? r.t.replace(/^No /, '').replace(/^./, c => c.toLowerCase()) : r.t,
      kept: r.h && r.h.n && !r.h.wk ? `kept ${r.h.c} of ${r.h.n} days` : '',
    } : null,
    targets: x.id === 'train',   // show tgtListModel(k, 1)
    feel: k === key(new Date()) && L(k).energy === undefined && R.pos < 300 ? FEEL : null,
    done: {label: x.id === 'train' ? 'Done, as planned' : 'Done', act: {act: 'tick', id: x.id, k, how: 'd'}},
    skip: {label: x.id === 'train' ? 'Rest today' : 'Skip', act: {act: 'tick', id: x.id, k, how: 's'}},
    why: x.why,
    trainadj: x.id === 'train' ? {label: 'Log different numbers', act: {act: 'trainadj', k}} : null,
  }
}

const KTIP = {water: 'Get your water in early; on your days it pays off.', sleep: "Protect tonight's bedtime above everything else.", bed: 'Be in bed on time tonight; it matters most for you.', dry: 'An alcohol-free night pays off tomorrow for you.', caf: 'Keep caffeine before the cut-off; your sleep depends on it.', phone: 'Phone down on time tonight; it moves your sleep.', train: 'Get the session in; your mood follows it.', out: 'Get daylight early; your energy follows it.', people: 'See or call someone today; your mood follows it.', calm: 'Wind down properly tonight; stress costs you sleep.', protein: 'Hit protein today; your energy follows it.'}

/* Everything the live Today page shows, in page order:
   head, modeWhy, alert, timeline (before / cur / next / later), water, close (when evening),
   session, adj, review, close (when not evening). */
export function vRunModel(n, today) {
  const k = runKey(), R = dayRun(n, k), wm = R.p.wm, rel = m => (m - wm + 1440) % 1440
  const evening = R.pos >= rel(R.p.bedM - 180) || !R.hero
  const c = capacity(k)
  const head = {
    title: nice(k, {weekday: 'long', day: 'numeric', month: 'long'}),
    weekNo: weekNo(),
    trainDay: R.p.trainDay,
    dayKind: R.p.trainDay ? 'Training day' : 'Rest day',
    mode: c.mode ? {mode: c.mode, t: MODES[c.mode].t, c: MODES[c.mode].c} : null,
    due: R.dueN - R.doneDue > 0 ? `${R.dueN - R.doneDue} still due` : R.dueN ? 'on track' : '',
    done: R.done,
    total: R.items.length,
    ring: {p: R.items.length ? R.done / R.items.length : 0, c: R.done ? 'p' : 's'},
    aria: `${R.done} of ${R.items.length} steps done`,
  }
  // the sentence behind the mode chip (shown while it is expanded)
  const modeWhy = c.mode
    ? `${MODES[c.mode].t}: ${c.why.length ? c.why.join(', ') : 'a normal night and normal energy'}. ${c.mode === 'recover' ? 'Training and focus are lighter, bed is earlier.' : c.mode === 'push' ? 'Training aims a rep higher and focus gets a second block.' : 'The plan runs as written.'}`
    : ''
  const alert = safety(today).find(x => x.tone === 'alert') || null

  // the timeline: earlier (folded), now (open), next three, later (folded). Rows never move while you tick.
  const cut = R.hero ? R.hero.r : R.pos
  const before = R.items.filter(x => x !== R.hero && x.r <= cut), after = R.items.filter(x => x !== R.hero && x.r > cut)
  const nextN = after.slice(0, 3), later = after.slice(3), bd = before.filter(x => x.st === 'd').length
  const row = x => stepRowModel(x, k)

  const trI = R.items.find(x => x.id === 'train')
  const session = trI && !trI.st && R.hero !== trI && trI.r > R.pos ? {title: `Today’s session · ${tclock(trI.m)}`, time: tclock(trI.m)} : null

  const rv = alert ? {show: false, focus: null} : reviewCardModel(n)

  const ins = todayNotes(today, n).concat(coach(state.areas, today, n, 1)).filter(x =>
    x.title !== rv.focus && (!alert || x.title !== alert.title) && x.tone !== 'start' && x.tone !== 'pattern' && x.tone !== 'win' &&
    !/sets in 7 days$|has stalled at/.test(x.title) &&
    !(R.p.adapt.items.breakfast && /^Protein hit/.test(x.title)) &&
    !(R.p.adapt.bed && /^Sleep is short/.test(x.title)))
  {
    const i = ins.findIndex(x => x.area && x.area !== 'train' && x.pri <= 3)
    if (i > 0) ins.unshift(ins.splice(i, 1)[0])
  }
  const KS = linkStats(k).keystone
  const AD1 = Object.assign({}, R.p.adapt, {props: []})
  const AD2 = KS
    ? Object.assign({}, AD1, {notes: [{
        area: LEVERS[KS.lv].area,
        t: `Your keystone: ${LEVERS[KS.lv].t.toLowerCase()}`,
        why: `${KTIP[KS.lv]} In your days it goes with better ${KS.links.map(x => OUTCOMES[x.oc].t).join(' and ')} (${KS.links.map(linkTxt).join('; ')}). See System for the full map.`,
      }].concat(R.p.adapt.notes)})
    : AD1

  return {
    k, n, today, R, evening, head, modeWhy, alert,
    timeline: {
      before: before.length ? {time: tclock(before[0].m), label: `Earlier · ${bd} of ${before.length} done`, done: bd, rows: before.map(row)} : null,
      cur: curStepModel(R, k, n),
      next: nextN.map(row),
      later: later.length ? {time: tclock(later[0].m), label: `Later · ${later.length} more`, rows: later.map(row)} : null,
    },
    water: !!today,   // show waterStripModel(k)
    close: {
      evening,
      title: evening ? 'Close the day' : 'Describe your day instead',
      moodTap: evening && L(k).mood === undefined ? MOOD_TAPS : null,
      tapFields: ciFields(),
    },
    session,
    adj: adjCardModel(AD2, k, n, ins.length ? ins[0] : null),
    review: rv.show,   // the "Review your week" link
  }
}

// what each area asks of you today, for tiles that have no read yet
export function areaToday(id, n) {
  const p = dayPlan(n, runKey())
  const at = sid => {
    const x = p.items.find(y => y.id === sid)
    return x ? tclock(x.m) : ''
  }
  const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  if (id === 'sleep') return `Tonight: in bed ${tclock(p.bedM)}`
  if (id === 'train') {
    if (p.trainDay) return `Train today, ${at('train')}`
    const d = new Date()
    for (let i = 1; i <= 7; i++) {
      const w = (d.getDay() + i) % 7
      if (state.char.trainDays.includes(w)) return `Rest day. Next: ${DN[w]}`
    }
    return 'Pick your training days'
  }
  if (id === 'fuel') return `${n.meal} g protein, ${n.meals || 4} meals`
  if (id === 'focus') return `Focus block ${at('focus')}`
  if (id === 'mood') return 'One word on how you feel, tonight'
  if (id === 'people') return 'Reach out to one person'
  if (id === 'limits') return '4 drinks max'
  if (id === 'looks') return 'SPF before you go out'
  return ''
}

/* "For today": the lead insight (a coach row or null), proposals to accept or decline, and the
   adjustments with their reasons (three shown, the rest folded). null when there is nothing. */
export function adjCardModel(AD, k, n, lead) {
  const rows = AD.notes.map(a => ({area: a.area, t: a.t, why: a.why}))
  if (!rows.length && !AD.props.length && !lead) return null
  return {
    lead: lead || null,
    props: AD.props.map(pp => ({
      id: pp.id, t: pp.t, why: pp.why,
      yes: {label: 'Move it', act: {act: 'prop', id: pp.id, from: pp.from, to: pp.to}},
      no: {label: 'Keep it', act: {act: 'propno', id: pp.id, k}},
    })),
    rows: rows.slice(0, 3),
    more: rows.slice(3),
  }
}

/* ---------- actions ---------- */

/* Tick a step. Without `how` it toggles done/open. `hero` is true when the tick came from the
   opened-up current step: that step then never returns as "now" or "next" (ui.floor). */
export function actTick(k, id, how, hero) {
  const cur = stepState(k, id)
  if (how === undefined || how === null) how = cur === 'd' ? '' : 'd'
  if (hero) {
    const p = dayPlan(nums(), k), it = p.items.find(x => x.id === id)
    if (it) ui.floor = {k, r: (it.m - p.wm + 1440) % 1440}
  }
  doStep(k, id, how)
}

export function actUndo() {
  undoStep()
}

// missed training: tomorrow becomes a training day, today a rest day (with Undo)
export function actMovetrain(k) {
  const nk = nextK(k)
  ui.undo = {k, nk, snap: undoSnap(k, nk), mv: nk}
  state.moved = state.moved || {}
  state.moved[nk] = 1
  setL(k, 'train', 'rest')
  save()
  toastU(`Training moved to ${nice(nk, {weekday: 'long'})}`)
}

// "Log different numbers": log the targets, then open them for editing
export function actTrainadj(k) {
  doStep(k, 'train', 'd')
  ui.day = k
  ui.liftFix = true
  touch()
}

export function actLiftfix() {
  ui.day = runKey()
  ui.liftFix = true
  touch()
}

// morning "How do you feel?": sets today's capacity mode
export function actEnergy(v) {
  const k = key(new Date())
  setL(k, 'energy', +v)
  save()
  const c = capacity(k)
  toast(c.mode ? MODES[c.mode].t : 'Saved')
}

// evening "How was today?"
export function actMoodtap(v) {
  const k = runKey()
  setL(k, 'mood', +v)
  save()
  toast('Saved. It feeds your patterns.')
}

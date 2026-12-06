/* character: the person you're becoming */
import {
  state, ui, save, touch, toast, L,
  TIME, key, fromKey, monday, pad, sum, toMin, dMin,
  clock, hm, days, slept, trainDays, fill, nums, ciFields, CMKEYS_, engineLive,
} from './core.js'
import { adapt } from './adapt.js'
import { dayRun, runKey } from './run.js'
import { pplStep } from './people.js'
import { scheduleOn } from './engine/schedule.js'
import { config as liveConfig, person as enginePerson, editAll, setPerson } from './engine/commands.js'
import { SPLIT_FOR } from './engine/plan.js'
import { STEP_ID, areasOnIn, stepArea } from './engine/areas/base.js'

// The state-shape half of the character (defaults, repair, measure keys) and the clock maths live
// below every module, in store.js and util.js; they are part of this module's surface too.
export { charDefaults, charRename, normChar, CMKEYS_, toMin, dMin } from './core.js'

export const CMKEYS = CMKEYS_()

export function f1(k, f, p) {
  const v = L(k)[f]
  return v === undefined ? null : p(v)
}

// measure -> [label, did day k keep it? (null = no answer), weekly counter]
export const CM = {
  none: ['Not tracked'],
  wake: ['Woke within 30 min of plan', k => {
    const s = state.sleep[k]
    return s && TIME.test(s.w || '') ? Math.abs(dMin(s.w, state.profile.wake)) <= 30 : null
  }],
  bed: ['In bed within 30 min of plan', k => {
    const s = state.sleep[k]
    return s && TIME.test(s.b || '') ? Math.abs(dMin(s.b, state.profile.bed)) <= 30 : null
  }],
  sleep7: ['Slept 7+ hours', k => slept(k) ? slept(k) >= 7 : null],
  phone: ['Phone down on time', k => f1(k, 'phone', v => v === 1)],
  caf: ['No caffeine after the cut-off', k => f1(k, 'caf', v => v !== 2)],
  drinks4: ['4 drinks or fewer', k => f1(k, 'drinks', v => v <= 4)],
  dry: ['Alcohol-free day', k => f1(k, 'drinks', v => v === 0)],
  vice: ['No nicotine or betting', k => f1(k, 'vice', v => v === 0)],
  protein: ['Protein hit', k => f1(k, 'protein', v => v === 2)],
  veg: ['4+ serves of veg and fruit', k => f1(k, 'veg', v => v >= 2)],
  crea: ['Creatine taken', k => f1(k, 'crea', v => v === 1)],
  blocks: ['Focus block done', k => f1(k, 'blocks', v => v >= 1)],
  out: ['Outside in daylight', k => f1(k, 'out', v => v >= 1)],
  social: ['Time with people', k => f1(k, 'social', v => v >= 1)],
  steps: ['7,000+ steps', k => f1(k, 'steps', v => v >= 3)],
  sun: ['Sunscreen on UV days', k => {
    const v = L(k).sun
    return v === undefined || v === 0 ? null : v === 1
  }],
  skin: ['Skincare done', k => f1(k, 'skin', v => v === 1)],
  train3: ['Sessions this week', null, e => ({c: Math.min(3, trainDays(e).c), n: 3, wk: 1})],
}

export function held(m, e) {
  const d = CM[m]
  if (!d || m === 'none') return null
  if (d[2]) return d[2](e)
  let c = 0, n = 0
  for (const k of days(e, 14)) {
    const r = d[1](k)
    if (r === null) continue
    n++
    if (r) c++
  }
  return {c, n}
}

export function heldTag(h) {
  if (!h) return ''
  if (h.wk) return `<span class="held ${h.c >= 3 ? 'w' : h.c >= 2 ? 'l' : 'a'}">${h.c} of 3 sessions this week</span>`
  if (h.n < 3) return `<span class="held s">Check in to track</span>`
  const r = h.c / h.n
  return `<span class="held ${r >= .85 ? 'w' : r >= .6 ? 'l' : 'a'}">Held ${h.c} of ${h.n} days</span>`
}

export function cfill(s, n) {
  return fill(s, n).replace(/\{train\}/g, clock(state.char.trainAt, 0).txt)
}

export function weakest(e, n, minN = 5) {
  const all = state.char.rules.map(r => [r, 'rule']).concat(state.char.wont.map(r => [r, 'wont']))
  let w = null
  for (const [r, kind] of all) {
    const h = held(r.m, e)
    if (!h || h.wk || h.n < minN) continue
    const p = h.c / h.n
    if (!w || p < w.p) w = {r, kind, h, p}
  }
  return w
}

/* his day, ordered from wake */
export function on0(id) { return state.areas.includes(id) }

// the extra meals a definition can plan beside breakfast, lunch and dinner
const MEAL_STEP = {
  snack: ['Afternoon meal', 'Something you can carry counts: yoghurt, eggs, a shake.'],
  snack2: ['Second breakfast', 'Mid-morning, before the gap to lunch gets long.'],
}
const MEAL_WHY = 'Hitting protein at each meal is how the daily target adds up.'

// an area's steps on the timeline: at most this many a day each, as plain text of bounded length
const AREA_STEPS_MAX = 6
const REAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const stepText = (x, max) => (typeof x === 'string' ? x.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const hhmmOf = m => pad(Math.floor((((m % 1440) + 1440) % 1440) / 60)) + ':' + pad((((m % 1440) + 1440) % 1440) % 60)

/* The day as steps. While the engine is in its default state the times are the fixed offsets
   below, exactly as they always were. With a live definition the day follows its schedule
   (engine/schedule.js) where the definition says something: the focus blocks at their planned
   times, the reading block, as many meals as food.meals, and a later bedtime while a sleep trade
   runs; and each area beyond the core eight that is on adds its own steps. An item is
   {m, id, label, area, do, why, note, adj?, show?}: `show` is the area it is presented under when
   that is not the one it belongs to (live only). Everything else is unchanged. */
export function dayPlan(n, k) {
  const AD = adapt(k, n)
  const W = clock(state.profile.wake, -AD.wake).hhmm
  const wm = toMin(W)
  const dow = fromKey(k).getDay()
  const trainDay = on0('train') && (state.char.trainDays.includes(dow) || !!(state.moved || {})[k])
  const tm = toMin(state.char.trainAt)
  const on = id => state.areas.includes(id)
  const morningTrain = trainDay && ((tm - wm + 1440) % 1440) < 180
  const it = []
  const at = (m, id, label, area, d, why) =>
    it.push({m: ((m % 1440) + 1440) % 1440, id, label, area, do: d, why, note: d + ' ' + why})
  // the live definition's blocks for this date; null while the engine is in its default state
  const cfg = engineLive() ? liveConfig() : null
  const sched = cfg ? scheduleOn(cfg, enginePerson(), k) : null
  const blocks = kind => (sched ? sched.filter(b => b.kind === kind && b.at) : [])
  const night = blocks('sleep')[0]
  const bedM = (toMin(night ? night.at : n.bed) + AD.bed + 1440) % 1440
  const win = ((bedM - wm + 1440) % 1440) && (((wm - bedM) + 1440) % 1440) / 60
  const crea = ciFields().includes('crea')
  const weekPri = ((state.week || {})[key(monday(fromKey(k)))] || {}).pri

  at(wm, 'wake', 'Wake up', 'sleep', `Up at ${clock(W, 0).txt}, then a glass of water. Same time on weekends.`, 'A fixed wake time anchors your body clock. Grogginess fades within about 30 minutes.')
  at(wm + 10, 'out', 'Get outside', 'focus', '10 minutes of daylight before screens.', 'Morning light shifts a late body clock earlier. In one trial it moved night owls about 2 hours.')
  if (on('looks')) at(wm + 20, 'skin', 'Cleanse, moisturise, SPF', 'looks', 'SPF 30 or higher if the UV index is 3 or more.', 'Daily sunscreen is the best-evidenced habit for skin ageing and skin cancer.')
  const fed = on('fuel') || on('train')
  // the planned time of a meal (shifted with a late wake-up), or its usual offset
  const meal = sched && Object.fromEntries(blocks('meal').map(b => [b.id, toMin(b.at) + AD.wake]))
  const has = id => !meal || meal[id] !== undefined
  if (fed && has('breakfast')) at(meal ? meal.breakfast : morningTrain ? tm + 75 : wm + 30, 'breakfast', 'Breakfast with protein', 'fuel', `About ${n.meal} g of protein${crea ? ', plus 3 to 5 g creatine' : ''}.`, 'Spreading protein over 3 to 4 meals supports muscle growth better than one big serve.')
  if (trainDay) at(tm, 'train', 'Train', 'train', 'Your session is below. Stop 1 to 2 reps short of failure.', 'Progressive overload: add a rep or a little weight each session, about 10 hard sets per muscle a week.')
  if (sched) {
    for (const b of blocks('focus')) at(toMin(b.at), b.id, b.id === 'focus' ? 'Focus block' : 'Second focus block', 'focus', `${b.minutes} minutes on one task. Notifications off.`, 'Fewer interruptions means more deep work. Keep breaks under 10 minutes.')
    // the reading block itself; anything else an area lays out as reading time (Learning's weekly review) is that area's own step
    for (const b of blocks('read').filter(x => x.id === 'read').slice(0, 1)) at(toMin(b.at), 'read', 'Read', b.area, `${b.minutes} minutes of reading.`, (cfg.why && cfg.why['day.read']) || 'A little every day adds up to a book or two a month.')
    if (fed) for (const id of Object.keys(MEAL_STEP)) if (meal[id] !== undefined) at(meal[id], id, MEAL_STEP[id][0], 'fuel', `About ${n.meal} g of protein. ${MEAL_STEP[id][1]}`, MEAL_WHY)
  } else if (on('focus') || weekPri) at(morningTrain ? tm + 120 : wm + 120, 'focus', 'Focus block', 'focus', '90 minutes on one task. Notifications off.', 'Fewer interruptions means more deep work. Keep breaks under 10 minutes.')
  at(meal && meal.lunch !== undefined ? meal.lunch : wm + 330, 'lunch', fed ? 'Lunch, then a walk' : 'Walk after lunch', 'fuel', fed ? `About ${n.meal} g of protein, then walk 10 minutes.` : '10 minutes outside after you eat.', 'A walk after eating lowers the blood-sugar rise.')
  at(AD.cafNoon ? wm + 300 : n.coffee.min, 'caf', 'Last caffeine', 'focus', 'Last coffee or energy drink of the day.', 'Caffeine lingers for hours. Stopping 9 hours before bed protects your sleep.')
  at(wm + 480, 'dip', 'Afternoon dip', 'focus', trainDay ? 'A short walk outside, not more coffee.' : 'A 10-minute nap or a walk. Aim for 7,000 steps.', 'Energy dips after lunch for most people. Light and movement help more than caffeine this late.')
  if (on('people')) {
    const ps = pplStep(k)
    at(wm + 600, 'social', ps.label, 'people', ps.do, 'Regular contact with people is one of the strongest predictors of mood.')
  }
  if (on('limits')) at(wm + 660, 'drinks', 'Set your drink limit', 'limits', dow === 5 || dow === 6 ? '4 drinks at most tonight, water between each.' : 'If you drink tonight: 4 at most, water between each.', 'Choosing the number before you start works better than deciding after the third drink.')
  // the areas beyond the core eight that the live definition works on (their steps are added below).
  // Money owns the weekly check once it is one of them, so the older Sunday step steps aside.
  const more = cfg ? areasOnIn(cfg) : []
  if (dow === 0 && state.money && !more.some(a => a.id === 'money')) at(wm + 630, 'money', 'Money check', 'week', '10 minutes: what came in, what went out, one thing to change.', 'Added, not from your guide: a short weekly look stops small leaks becoming big ones.')
  if (fed && has('dinner')) at(meal ? meal.dinner : wm + 690, 'dinner', 'Dinner', 'fuel', `About ${n.meal} g of protein, half the plate vegetables.`, MEAL_WHY)
  at(bedM - 60, 'wind', 'Wind down', 'sleep', 'Lights low, room cool and dark.', 'Dim light in the last hour lets melatonin rise on time.')
  at(bedM - 30, 'phone', 'Phone down', 'sleep', 'On the charger outside the bedroom.', 'A phone in bed is the most common reason bedtime slips.')
  at(bedM, 'bed', 'In bed', 'sleep', `${hm(win)} before your ${clock(W, 0).txt} wake-up.`, '7 to 9 hours at regular times is the base for training, mood and focus.')

  // What each of those areas asks for today (its `steps` face, engine/areas/base.js). A step needs
  // an id nothing else on the day has, a label and a real time; one without a time sits two hours
  // before bed. A faulty area adds nothing rather than breaking the day.
  if (cfg) {
    const person = enginePerson(), ctx = {person, dow, wake: W, bed: hhmmOf(bedM)}
    for (const a of more) {
      let list = []
      try { list = a.steps(cfg, k, ctx) } catch { /* nothing from this area today */ }
      for (const x of (Array.isArray(list) ? list : []).slice(0, AREA_STEPS_MAX)) {
        if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !STEP_ID.test(x.id) || it.some(y => y.id === x.id)) continue
        const label = stepText(x.label, 40)
        if (!label) continue
        at(typeof x.at === 'string' && REAL_TIME.test(x.at) ? toMin(x.at) : bedM - 120, x.id, label, a.id, stepText(x.do, 200), stepText(x.why, 240))
      }
    }
    // shown under another area than the one that stores it (the phone rule, under Limits)
    for (const x of it) if (stepArea(x.id, x.area) !== x.area) x.show = stepArea(x.id, x.area)
  }

  for (const a of AD.add) {
    const i = it.findIndex(x => x.id === a.id)
    if (i >= 0) it.splice(i, 1)
    at(wm + a.off, a.id, a.label, a.area, a.do, a.why)
    it[it.length - 1].adj = a.adj
  }
  if (weekPri) {
    const f = it.find(x => x.id === 'focus')
    if (f) f.do = `${sched ? (blocks('focus')[0] || {minutes: 90}).minutes : 90} minutes on this week’s priority: ${weekPri}.`
  }
  for (const x of it) {
    const o = AD.items[x.id]
    if (o) {
      if (o.do) x.do = o.do
      if (o.adj) x.adj = o.adj
      x.note = x.do + ' ' + x.why
    }
  }
  return {
    items: it.sort((a, b) => ((a.m - wm + 1440) % 1440) - ((b.m - wm + 1440) % 1440)),
    win, trainDay, wm, bedM, adapt: AD,
  }
}

export function nextItem(n) {
  const now = new Date()
  const nm = now.getHours() * 60 + now.getMinutes()
  const p = dayPlan(n, key(now))
  const wm = toMin(state.profile.wake)
  const rel = m => (m - wm + 1440) % 1440
  return p.items.find(x => rel(x.m) >= rel(nm)) || null
}

// which area a measure belongs to: a default line is hidden while its area is off
const M2A = {train3: 'train', steps: 'train', protein: 'fuel', crea: 'fuel', veg: 'fuel', sun: 'looks', skin: 'looks', drinks4: 'limits', dry: 'limits', vice: 'limits', social: 'people', blocks: 'focus'}

/* The "His rules" / "What he won't do" list. `lines` keep their index in state.char[kind], which
   is what readList(), actCdel() and actClist() expect back. */
export function listViewModel(kind, n, e) {
  const edit = ui.cedit === kind
  const src = state.char[kind]
  const L2 = src.filter(r => r.own || edit || !M2A[r.m] || state.areas.includes(M2A[r.m]))
  const line = r => ({i: src.indexOf(r), t: r.t, text: cfill(r.t, n), m: r.m, own: r.own ? 1 : 0, held: held(r.m, e)})
  const hasData = r => {
    const h = held(r.m, e)
    return h && (h.wk || h.n > 0)
  }
  const tr0 = L2.filter(r => r.own || (r.m !== 'none' && hasData(r)))
  const tr = tr0.length >= 3 ? tr0 : tr0.concat(L2.filter(r => !tr0.includes(r)).slice(0, 3 - tr0.length))
  const un = L2.filter(r => !tr.includes(r))
  return {
    kind,
    title: kind === 'rules' ? 'His rules' : 'What he won’t do',
    no: kind === 'wont',
    edit,
    empty: !L2.length,
    lines: L2.map(line),
    shown: tr.map(line),
    more: un.map(line),
    options: CMKEYS.map(m => ({m, label: CM[m][0]})),
  }
}

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WHO = {sleep: 'Sleeps on schedule.', train: 'Trains three times a week.', fuel: 'Eats to grow.', people: 'Shows up for his people.', limits: 'Drinks on his terms.', focus: 'Does deep work daily.', mood: 'Handles pressure well.', looks: 'Looks after his skin.'}

/* Everything the Character page shows. */
export function vCharModel() {
  const n = nums(), e = key(new Date()), C = state.char, p = dayPlan(n, e)
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes()
  const wm = toMin(state.profile.wake), rel = m => (m - wm + 1440) % 1440
  const R0 = dayRun(n, runKey())
  const nx = R0.hero && p.items.find(x => x.id === R0.hero.id)
  const tracked = C.rules.concat(C.wont).map(r => held(r.m, e)).filter(h => h && !h.wk && h.n >= 1)
  const keptC = sum(tracked.map(h => h.c)), keptN = sum(tracked.map(h => h.n))
  const w = weakest(e, n, 1)
  const who = C.who || state.areas.map(a => WHO[a]).filter(Boolean).slice(0, 3).join(' ') || 'Sleeps on schedule. Shows up.'
  const pr = keptN ? keptC / keptN : 0, pc = pr >= .85 ? 'w' : pr >= .6 ? 'l' : 'a'
  const win = ((toMin(state.profile.wake) - toMin(n.bed) + 1440) % 1440) / 60
  const TD = d => state.areas.includes('train') && C.trainDays.includes(d)
  return {
    n, e,
    who,
    whoEdit: ui.cedit === 'who',
    kept: {
      c: keptC, n: keptN, p: pr,
      cls: keptN ? pc : 's',
      label: keptN ? Math.round(pr * 100) + '%' : '–',
      weakest: w && w.p < 1 && pr < .85 ? {text: cfill(w.r.t, n).replace(/\.$/, ''), c: w.h.c, n: w.h.n, kind: w.kind} : null,
      note: w && w.p < 1 && pr < .85 ? '' : keptN && keptC === keptN ? 'All holding. Add a harder one.' : 'Tick Today to fill these.',
      allHolding: !!keptN && keptC === keptN,
    },
    day: p.items.map(x => ({
      id: x.id, m: x.m, area: x.area, label: x.label, do: x.do,
      time: clock(pad(Math.floor(x.m / 60)) + ':' + pad(x.m % 60), 0).txt,
      next: x === nx,
      past: rel(x.m) < rel(nm) && x !== nx,
    })),
    times: {wake: state.profile.wake, bed: n.bed, train: C.trainAt},
    trainDays: [1, 2, 3, 4, 5, 6, 0].map(d => ({d, label: DN[d], on: C.trainDays.includes(d)})),
    windowWarn: win < 7 ? `Only ${hm(win)} between bed and wake. He needs 7 to 9.` : win > 9.5 ? 'Over 9 hours between bed and wake.' : '',
    week: [1, 2, 3, 4, 5, 6, 0].map(d => ({
      d, label: DN[d], train: TD(d), review: !TD(d) && d === 0,
      text: TD(d) ? 'Train' : d === 0 ? 'Review' : '',
    })),
    rules: listViewModel('rules', n, e),
    wont: listViewModel('wont', n, e),
  }
}

/* Reads the edited list back into state. `rows[i]` is `{t, m}` for line i of state.char[kind],
   or null when that line had no input. Unchanged text keeps its stored template ({coffee} etc.). */
export function readList(kind, rows) {
  const out = [], n = nums()
  state.char[kind].forEach((r, i) => {
    const row = rows && rows[i]
    if (!row) return
    const v = String(row.t == null ? '' : row.t).trim()
    if (!v) return
    const same = v === cfill(r.t, n)
    out.push({
      t: same ? r.t : v.slice(0, 120),
      m: CMKEYS.includes(row.m) ? row.m : 'none',
      own: !same || r.own ? 1 : 0,
    })
  })
  state.char[kind] = out
}

/* ---------- actions ---------- */

// A list as it was when its editor opened. Remove / Add change state.char in memory before Save,
// so leaving the editor without saving has to put the stored list back.
let listBack = null

// "who" | "rules" | "wont" opens that editor; the same value again closes it
export function actCedit(v) {
  if (listBack && listBack.of === state.char && ui.cedit === listBack.kind) state.char[listBack.kind] = listBack.list
  listBack = null
  ui.cedit = ui.cedit === v ? null : v
  if (ui.cedit === 'rules' || ui.cedit === 'wont') {
    listBack = {kind: ui.cedit, of: state.char, list: state.char[ui.cedit].map(r => ({...r}))}
  }
  touch()
}

// With a live definition, a field it owns is changed through the engine: checked, recorded as a
// change by you, and written back by the projection. A refusal comes back as {error} and a toast.
function viaEngine(ops, opts) {
  const r = editAll(ops, opts)
  if (r.error) toast(r.error)
  return r
}

export function actWho(text) {
  const who = String(text || '').trim().slice(0, 160)
  if (engineLive()) {
    const r = viaEngine([{path: 'identity.who', to: who}])
    if (r.error) return {error: r.error}
    ui.cedit = null
    touch()
    toast('Saved')
    return {ok: true}
  }
  state.char.who = who
  ui.cedit = null
  save()
  toast('Saved')
  return {ok: true}
}

// Remove / Add a line keep the half-edited list in memory; it is saved by actClist()
export function actCdel(kind, i, rows) {
  readList(kind, rows)
  state.char[kind].splice(+i, 1)
  touch()
}

export function actCadd(kind, rows) {
  readList(kind, rows)
  state.char[kind].push({t: kind === 'wont' ? 'No ' : '', m: 'none'})
  touch()
}

export function actClist(kind, rows) {
  readList(kind, rows)
  if (engineLive()) {
    // the edited list stays in memory (and the editor open) when the engine refuses it
    const r = viaEngine([{path: 'identity.' + kind, to: state.char[kind].map(x => ({t: x.t, m: x.m, own: x.own ? 1 : 0}))}])
    if (r.error) return {error: r.error}
    listBack = null
    ui.cedit = null
    touch()
    toast('Saved')
    return {ok: true}
  }
  listBack = null
  ui.cedit = null
  save()
  toast('Saved')
  return {ok: true}
}

export function actTday(d) {
  const t = state.char.trainDays, i = t.indexOf(+d)
  if (engineLive()) {
    // one day more or fewer, with the split that fits that many days
    const next = (i < 0 ? t.concat(+d) : t.filter(x => x !== +d)).sort((a, b) => a - b)
    const split = SPLIT_FOR[next.length], ops = [{path: 'train.days', to: next}]
    if (split) ops.push({path: 'train.split', to: split})
    const r = viaEngine(ops)
    return r.error ? {error: r.error} : {ok: true}
  }
  if (i < 0) t.push(+d)
  else t.splice(i, 1)
  save()
}

// "Change times and training days": each value is applied only when it is a valid HH:MM
export function actCday({wake, bed, train} = {}) {
  if (engineLive()) {
    const ops = []
    if (TIME.test(wake || '') && wake !== state.profile.wake) ops.push({path: 'sleep.wake', to: wake})
    if (TIME.test(bed || '') && bed !== state.profile.bed) ops.push({path: 'sleep.bed', to: bed})
    if (TIME.test(train || '') && train !== state.char.trainAt) ops.push({path: 'train.at', to: train})
    if (!ops.length) return {ok: true}
    const r = viaEngine(ops)
    return r.error ? {error: r.error} : {ok: true}
  }
  if (TIME.test(wake || '')) state.profile.wake = wake
  if (TIME.test(bed || '')) state.profile.bed = bed
  if (TIME.test(train || '')) state.char.trainAt = train
  save()
  return {ok: true}
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// accept a proposal from adapt(): move a training day
export function actProp(from, to) {
  const f = +from, t = +to
  const next = state.char.trainDays.filter(x => x !== f).concat(t).sort()
  if (engineLive()) {
    if (viaEngine([{path: 'train.days', to: next}], {why: 'Moved to the day you actually train.'}).error) return
  } else {
    state.char.trainDays = next
    save()
  }
  toast(`Training moved from ${DAY_NAMES[f]} to ${DAY_NAMES[t]}. Change it any time on Character.`)
}

// decline it: adapt() stays quiet about this id for 14 days from day k
export function actPropno(id, k) {
  state.dismiss = state.dismiss || {}
  state.dismiss[id] = k
  save()
  toast('Kept as it is. Asking again in 2 weeks.')
}

export const SETUP_MAX_MSG = 'Three at most to start. Add more once these hold.'

/* Setup form. `picks` are area ids; kg / cm / bed / wake are applied only when valid. */
export function actSetup({picks, kg, cm, bed, wake} = {}) {
  picks = Array.isArray(picks) ? picks : []
  if (!picks.length) return {error: 'Pick at least one area to start.'}
  const d0 = new Date()
  state.startedAt = d0.getHours() * 60 + d0.getMinutes()
  kg = +kg
  cm = +cm
  if (kg >= 40 && kg <= 200) state.profile.kg = kg
  if (cm >= 140 && cm <= 220) state.profile.cm = cm
  if (TIME.test(bed || '')) state.profile.bed = bed
  if (TIME.test(wake || '')) state.profile.wake = wake
  state.areas = picks
  state.setup = true
  state.started = key(new Date())
  save()
  return {ok: true}
}

/* "Your details" form and the Settings profile rows: saves on every change, each field only when
   valid. With a live definition the weight and height are answers about the person (setPerson)
   and the times are engine edits; a refused time comes back as {error}. */
export function actProfile({kg, cm, bed, wake} = {}) {
  kg = +kg
  cm = +cm
  if (engineLive()) {
    const body = {}
    if (kg >= 40 && kg <= 200 && kg !== state.profile.kg) body.kg = kg
    if (cm >= 140 && cm <= 220 && cm !== state.profile.cm) body.cm = cm
    if (Object.keys(body).length) {
      const r = setPerson({body})
      if (r.error) {
        toast(r.error)
        return {error: r.error}
      }
    }
    const ops = []
    if (TIME.test(bed || '') && bed !== state.profile.bed) ops.push({path: 'sleep.bed', to: bed})
    if (TIME.test(wake || '') && wake !== state.profile.wake) ops.push({path: 'sleep.wake', to: wake})
    if (ops.length) {
      const r = viaEngine(ops)
      if (r.error) return {error: r.error}
    }
    return {ok: true}
  }
  if (kg >= 40 && kg <= 200) state.profile.kg = kg
  if (cm >= 140 && cm <= 220) state.profile.cm = cm
  if (TIME.test(bed || '')) state.profile.bed = bed
  if (TIME.test(wake || '')) state.profile.wake = wake
  save()
  return {ok: true}
}

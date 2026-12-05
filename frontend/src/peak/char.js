/* character: the person you're becoming */
import {
  state, ui, save, touch, toast, L,
  TIME, key, fromKey, monday, pad, sum,
  clock, hm, days, slept, trainDays, fill, nums, ciFields,
} from './core.js'
import { adapt } from './adapt.js'
import { dayRun, runKey } from './run.js'
import { pplStep } from './people.js'

// Function declarations on purpose: the store builds its first state from charDefaults() and
// normChar() while this module may still be waiting to evaluate (circular import).
export function charDefaults() {
  return {
    who: '', trainAt: '17:30', trainDays: [1, 3, 5],
    rules: [
      {t: 'Same wake time every day.', m: 'wake'},
      {t: 'Train three times a week.', m: 'train3'},
      {t: 'Protein target most days.', m: 'protein'},
      {t: 'Daylight every day.', m: 'out'},
      {t: 'Plans with people every week.', m: 'social'},
      {t: 'Judge the weekly average.', m: 'none'},
      {t: 'Low for two weeks: see a GP.', m: 'none'},
      {t: 'Evidence before supplements.', m: 'none'},
    ],
    wont: [
      {t: 'No phone in bed.', m: 'phone'},
      {t: 'No caffeine after {coffee}.', m: 'caf'},
      {t: 'No more than 4 drinks.', m: 'drinks4'},
      {t: 'No vaping or betting.', m: 'vice'},
      {t: 'No skipping sunscreen.', m: 'sun'},
      {t: 'No driving tired or drunk.', m: 'none'},
      {t: 'No training through injury.', m: 'none'},
      {t: 'No crash diets.', m: 'none'},
    ],
  }
}

export function charRename() {
  return {
    'Same wake time every day, weekends too.': 'Same wake time every day.',
    'Train three times a week, whatever the week looks like.': 'Train three times a week.',
    'Protein target most days.': 'Protein target most days.',
    'Outside in daylight every day.': 'Daylight every day.',
    'Make plans with people every week.': 'Plans with people every week.',
    'Judge the weekly average, not one weigh-in.': 'Judge the weekly average.',
    'Two weeks of low mood means a GP visit, not pushing through.': 'Low for two weeks: see a GP.',
    'Check the evidence before buying any supplement.': 'Evidence before supplements.',
    'No more than 4 drinks in a night.': 'No more than 4 drinks.',
    'No vaping, no betting apps.': 'No vaping or betting.',
    'No skipping sunscreen when UV is 3 or above.': 'No skipping sunscreen.',
    'No driving tired or after drinking.': 'No driving tired or drunk.',
    'No training through injury or illness to hit a number.': 'No training through injury.',
    'No fasting or crash diets while building muscle.': 'No crash diets.',
  }
}

export function normChar(c) {
  const d = charDefaults()
  if (!c || typeof c !== 'object') return d
  const list = x => Array.isArray(x)
    ? x.filter(r => r && typeof r.t === 'string').map(r => ({
        t: (charRename()[r.t] || r.t).slice(0, 120),
        m: CMKEYS_().includes(r.m) ? r.m : 'none',
        own: r.own ? 1 : 0,
      }))
    : null
  return {
    who: typeof c.who === 'string' ? c.who.slice(0, 160) : '',
    trainAt: TIME.test(c.trainAt || '') ? c.trainAt : d.trainAt,
    trainDays: Array.isArray(c.trainDays) ? c.trainDays.filter(n => n >= 0 && n <= 6) : d.trainDays,
    rules: list(c.rules) || d.rules,
    wont: list(c.wont) || d.wont,
  }
}

export function CMKEYS_() {
  return ['none', 'wake', 'bed', 'sleep7', 'phone', 'caf', 'drinks4', 'dry', 'vice', 'protein', 'veg', 'crea', 'out', 'social', 'steps', 'blocks', 'sun', 'skin', 'train3']
}
export const CMKEYS = CMKEYS_()

export function toMin(t) { return +t.slice(0, 2) * 60 + +t.slice(3) }
// signed minutes from b to a, wrapped to -720..719
export function dMin(a, b) { return ((toMin(a) - toMin(b) + 720 + 1440) % 1440) - 720 }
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
  const bedM = (toMin(n.bed) + AD.bed + 1440) % 1440
  const win = ((bedM - wm + 1440) % 1440) && (((wm - bedM) + 1440) % 1440) / 60
  const crea = ciFields().includes('crea')
  const weekPri = ((state.week || {})[key(monday(fromKey(k)))] || {}).pri

  at(wm, 'wake', 'Wake up', 'sleep', `Up at ${clock(W, 0).txt}, then a glass of water. Same time on weekends.`, 'A fixed wake time anchors your body clock. Grogginess fades within about 30 minutes.')
  at(wm + 10, 'out', 'Get outside', 'focus', '10 minutes of daylight before screens.', 'Morning light shifts a late body clock earlier. In one trial it moved night owls about 2 hours.')
  if (on('looks')) at(wm + 20, 'skin', 'Cleanse, moisturise, SPF', 'looks', 'SPF 30 or higher if the UV index is 3 or more.', 'Daily sunscreen is the best-evidenced habit for skin ageing and skin cancer.')
  if (on('fuel') || on('train')) at(morningTrain ? tm + 75 : wm + 30, 'breakfast', 'Breakfast with protein', 'fuel', `About ${n.meal} g of protein${crea ? ', plus 3 to 5 g creatine' : ''}.`, 'Spreading protein over 3 to 4 meals supports muscle growth better than one big serve.')
  if (trainDay) at(tm, 'train', 'Train', 'train', 'Your session is below. Stop 1 to 2 reps short of failure.', 'Progressive overload: add a rep or a little weight each session, about 10 hard sets per muscle a week.')
  if (on('focus') || weekPri) at(morningTrain ? tm + 120 : wm + 120, 'focus', 'Focus block', 'focus', '90 minutes on one task. Notifications off.', 'Fewer interruptions means more deep work. Keep breaks under 10 minutes.')
  at(wm + 330, 'lunch', on('fuel') || on('train') ? 'Lunch, then a walk' : 'Walk after lunch', 'fuel', on('fuel') || on('train') ? `About ${n.meal} g of protein, then walk 10 minutes.` : '10 minutes outside after you eat.', 'A walk after eating lowers the blood-sugar rise.')
  at(AD.cafNoon ? wm + 300 : n.coffee.min, 'caf', 'Last caffeine', 'focus', 'Last coffee or energy drink of the day.', 'Caffeine lingers for hours. Stopping 9 hours before bed protects your sleep.')
  at(wm + 480, 'dip', 'Afternoon dip', 'focus', trainDay ? 'A short walk outside, not more coffee.' : 'A 10-minute nap or a walk. Aim for 7,000 steps.', 'Energy dips after lunch for most people. Light and movement help more than caffeine this late.')
  if (on('people')) {
    const ps = pplStep(k)
    at(wm + 600, 'social', ps.label, 'people', ps.do, 'Regular contact with people is one of the strongest predictors of mood.')
  }
  if (on('limits')) at(wm + 660, 'drinks', 'Set your drink limit', 'limits', dow === 5 || dow === 6 ? '4 drinks at most tonight, water between each.' : 'If you drink tonight: 4 at most, water between each.', 'Choosing the number before you start works better than deciding after the third drink.')
  if (dow === 0 && state.money) at(wm + 630, 'money', 'Money check', 'week', '10 minutes: what came in, what went out, one thing to change.', 'Added, not from your guide: a short weekly look stops small leaks becoming big ones.')
  if (on('fuel') || on('train')) at(wm + 690, 'dinner', 'Dinner', 'fuel', `About ${n.meal} g of protein, half the plate vegetables.`, 'Hitting protein at each meal is how the daily target adds up.')
  at(bedM - 60, 'wind', 'Wind down', 'sleep', 'Lights low, room cool and dark.', 'Dim light in the last hour lets melatonin rise on time.')
  at(bedM - 30, 'phone', 'Phone down', 'sleep', 'On the charger outside the bedroom.', 'A phone in bed is the most common reason bedtime slips.')
  at(bedM, 'bed', 'In bed', 'sleep', `${hm(win)} before your ${clock(W, 0).txt} wake-up.`, '7 to 9 hours at regular times is the base for training, mood and focus.')

  for (const a of AD.add) {
    const i = it.findIndex(x => x.id === a.id)
    if (i >= 0) it.splice(i, 1)
    at(wm + a.off, a.id, a.label, a.area, a.do, a.why)
    it[it.length - 1].adj = a.adj
  }
  if (weekPri) {
    const f = it.find(x => x.id === 'focus')
    if (f) f.do = `90 minutes on this week’s priority: ${weekPri}.`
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

// "who" | "rules" | "wont" opens that editor; the same value again closes it
export function actCedit(v) {
  ui.cedit = ui.cedit === v ? null : v
  touch()
}

export function actWho(text) {
  state.char.who = String(text || '').trim().slice(0, 160)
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
  ui.cedit = null
  save()
  toast('Saved')
  return {ok: true}
}

export function actTday(d) {
  const t = state.char.trainDays, i = t.indexOf(+d)
  if (i < 0) t.push(+d)
  else t.splice(i, 1)
  save()
}

// "Change times and training days": each value is applied only when it is a valid HH:MM
export function actCday({wake, bed, train} = {}) {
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
  state.char.trainDays = state.char.trainDays.filter(x => x !== f).concat(t).sort()
  save()
  toast(`Training moved from ${DAY_NAMES[f]} to ${DAY_NAMES[t]}. Change it any time on Character.`)
}

// decline it: adapt() stays quiet about this id for 14 days from day k
export function actPropno(id, k) {
  state.dismiss = state.dismiss || {}
  state.dismiss[id] = k
  save()
  toast('Kept as it is. Asking again in 2 weeks.')
}

export function actSeason({name, p0, p1, p2} = {}) {
  state.season = Object.assign(state.season || {}, {
    name: String(name || '').trim().slice(0, 40) || 'Build momentum',
    start: (state.season && state.season.start) || key(monday(new Date())),
    prio: [p0, p1, p2].map(v => String(v || '').trim().slice(0, 60)),
  })
  ui.seasonEdit = false
  save()
  toast('Season saved')
  return {ok: true}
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

/* "Your details" form: saves on every change, each field only when valid. */
export function actProfile({kg, cm, bed} = {}) {
  kg = +kg
  cm = +cm
  if (kg >= 40 && kg <= 200) state.profile.kg = kg
  if (cm >= 140 && cm <= 220) state.profile.cm = cm
  if (TIME.test(bed || '')) state.profile.bed = bed
  save()
  return {ok: true}
}

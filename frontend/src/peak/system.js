/* System overview: the whole picture from his own last 7 days.
   Scores are simple, stated rules (shown under "How scores work"), never wearable estimates. */
import {
  state, ui, save, touch, toast, L, TIME, SLOTS, FIELDS, AREA, key, addDays, fromKey, monday, nice, sum, avg, plural, esc,
  days, slept, hm, nums, fill, fmtTime, liftHist, score, engineLive
} from './core.js'
import { dMin, toMin } from './char.js'
import { runKey } from './run.js'
import { edit } from './engine/commands.js'
import { EXP, EXP_STATUS, expActive, expEnd, expResult, expDiffTxt } from './exp.js'
import { LEVERS, OUTCOMES, linkStats, linkMapModel, linkRowsModel } from './links.js'

export const DOMAINS = [
  {
    id: 'sleep', t: 'Sleep', area: 'sleep',
    f: ds => {
      const h = ds.map(d => slept(d)).filter(Boolean)
      const b = ds.map(d => state.sleep[d]).filter(s => s && TIME.test(s.b || '')).map(s => Math.abs(dMin(s.b, state.profile.bed)) <= 30)
      if (h.length < 3) return null
      return {
        s: Math.round(Math.min(1, avg(h) / 8) * 60 + (b.length ? b.filter(Boolean).length / b.length : 0) * 40),
        m: [hm(avg(h)) + ' average', `${b.filter(Boolean).length} of ${b.length} nights on time`]
      }
    }
  },
  {
    id: 'energy', t: 'Energy', area: 'focus',
    f: ds => {
      const a = ds.map(d => L(d).energy).filter(v => v !== undefined)
      if (a.length < 3) return null
      return {
        s: Math.round(a.reduce((s, v) => s + (v - 1) / 4, 0) / a.length * 100),
        m: [`${avg(a).toFixed(1)} of 5 average`, `${a.filter(v => v >= 4).length} good days`]
      }
    }
  },
  {
    id: 'mind', t: 'Mind', area: 'mood',
    f: ds => {
      const a = ds.map(d => L(d).mood).filter(v => v !== undefined)
      const st = ds.map(d => L(d).stress).filter(v => v !== undefined)
      if (a.length < 3) return null
      const ms = a.reduce((s, v) => s + (v - 1) / 4, 0) / a.length
      const ss = st.length ? 1 - st.filter(v => v === 3).length / st.length : 1
      return {
        s: Math.round((ms * .75 + ss * .25) * 100),
        m: [`Mood ${avg(a).toFixed(1)} of 5`, st.length ? `${st.filter(v => v === 3).length} high-stress days` : 'Stress not logged']
      }
    }
  },
  {
    id: 'move', t: 'Movement', area: 'train',
    f: ds => {
      const t = ds.filter(d => state.lifts[d] || (L(d).train && L(d).train !== 'rest')).length
      const logged = ds.filter(d => state.lifts[d] || L(d).train !== undefined).length
      if (logged < 3) return null
      const miss = t >= 2 ? SLOTS.filter(([id]) => !ds.some(d => state.lifts[d] && state.lifts[d][id])).length : 0
      return {
        s: Math.max(0, Math.round(Math.min(1, t / 3) * 100) - miss * 10),
        m: [`${plural(t, 'session')} this week`, miss ? `${plural(miss, 'lift pattern')} missing` : 'Target 3']
      }
    }
  },
  {
    id: 'food', t: 'Nutrition', area: 'fuel',
    f: ds => {
      const a = ds.map(d => L(d).protein).filter(v => v !== undefined)
      if (a.length < 3) return null
      return {
        s: Math.round(a.reduce((s, v) => s + v / 2, 0) / a.length * 100),
        m: [`Protein hit ${a.filter(v => v === 2).length} of ${a.length} days`, `${nums().protein} g a day target`]
      }
    }
  },
  {
    id: 'focus', t: 'Focus', area: 'focus',
    f: ds => {
      const b = ds.map(d => L(d).blocks).filter(v => v !== undefined)
      const c = ds.map(d => L(d).caf).filter(v => v !== undefined)
      if (b.length < 3) return null
      const bs = b.length ? b.filter(v => v >= 1).length / b.length : null
      const cs = c.length ? c.filter(v => v !== 2).length / c.length : null
      const parts = [bs, cs].filter(v => v !== null)
      return {
        s: Math.round(avg(parts) * 100),
        m: [
          b.length ? `Focus blocks ${b.filter(v => v >= 1).length} of ${b.length} days` : 'Focus blocks not logged',
          c.length ? `Caffeine on time ${c.filter(v => v !== 2).length} of ${c.length}` : ''
        ].filter(Boolean)
      }
    }
  },
  {
    id: 'people', t: 'Connection', area: 'people',
    f: ds => {
      const a = ds.map(d => L(d).social).filter(v => v !== undefined)
      if (a.length < 3) return null
      return {
        s: Math.round(Math.min(1, a.filter(v => v >= 1).length / 4) * 100),
        m: [`${plural(a.filter(v => v >= 1).length, 'day')} with people`, `${a.filter(v => v >= 2).length} in person`]
      }
    }
  },
  {
    id: 'limits', t: 'Limits', area: 'limits',
    f: ds => {
      const a = ds.map(d => L(d).drinks).filter(v => v !== undefined)
      if (a.length < 3) return null
      const s = sum(a), mx = Math.max(...a)
      return {
        s: Math.round(Math.min(mx <= 4 ? 1 : .6, s <= 10 ? 1 : 10 / s) * 100),
        m: [`${plural(s, 'drink')} this week`, `${mx} most in a day`]
      }
    }
  }
]

export const SCORE_WORD = s => s >= 80 ? 'Strong' : s >= 65 ? 'Good' : s >= 50 ? 'Fair' : 'Low'

// keyed by end day + state.updated, so every save() invalidates it
export const SYS_CACHE = {}

export function sysScores(e) {
  const ck = e + '|' + state.updated
  if (SYS_CACHE[ck]) return SYS_CACHE[ck]
  const ds = days(e, 7).filter(d => d >= state.started && d <= runKey()), r = {}
  for (const D of DOMAINS) r[D.id] = ds.length ? D.f(ds) : null
  const vals = Object.values(r).filter(Boolean).map(x => x.s)
  return (SYS_CACHE[ck] = { d: r, total: vals.length >= 2 ? Math.round(avg(vals)) : null, n: vals.length })
}

export const weekAgo = (e, w) => key(addDays(fromKey(e), -7 * w))
export const SCORE_CLS = s => s >= 65 ? 'sg' : s >= 50 ? 'sf' : 'sl'

// the System section switcher as data: [{v: view id for go(), t: label, on: is the current one}]
export function sysNav(cur) {
  return [['system', 'Overview'], ['simulate', 'Simulate'], ['character', 'Him'], ['areas', 'Areas']].map(([v, t]) => ({ v, t, on: cur === v }))
}

const dd = k => nice(k, { weekday: 'short' }).slice(0, 2)
const dm = k => nice(k, { day: 'numeric', month: 'short' })

/* A 0-100 sparkline over vals (null = gap). → null when fewer than 2 points, else
   {w, h, pts: [[x, y]], points: 'x,y x,y …'} */
export function sparkLineModel(vals, w = 120, h = 28) {
  const v = vals.map((x, i) => [i, x]).filter(p => p[1] !== null)
  if (v.length < 2) return null
  const mx = 100, mn = 0, sx = w / (vals.length - 1)
  const pts = v.map(([i, x]) => [(i * sx).toFixed(1), (h - 2 - (x - mn) / (mx - mn) * (h - 4)).toFixed(1)])
  return { w, h, pts: pts.map(p => p.map(Number)), points: pts.map(p => p.join(',')).join(' ') }
}

/* Balance radar over the domains that have a score. → null when fewer than three, else
   {viewBox, label, axes: [{id, t, s, x, y}], rings: [points × 4], shape: points, labels: [{t, x, y}]} */
export function radarModel(sc) {
  const ax = DOMAINS.filter(D => sc.d[D.id]), N = ax.length
  if (N < 3) return null
  const cx = 110, cy = 105, R = 78
  const pt = (i, f) => [cx + R * f * Math.sin(2 * Math.PI * i / N), cy - R * f * Math.cos(2 * Math.PI * i / N)]
  const str = p => p.map(v => v.toFixed(1)).join(',')
  return {
    viewBox: '-24 -6 268 226',
    label: `Balance: ${ax.map(D => D.t + ' ' + sc.d[D.id].s).join(', ')}`,
    axes: ax.map((D, i) => {
      const [x, y] = pt(i, sc.d[D.id].s / 100)
      return { id: D.id, t: D.t, s: sc.d[D.id].s, x: +x.toFixed(1), y: +y.toFixed(1) }
    }),
    rings: [.25, .5, .75, 1].map(f => ax.map((_, i) => str(pt(i, f))).join(' ')),
    shape: ax.map((D, i) => str(pt(i, sc.d[D.id].s / 100))).join(' '),
    labels: ax.map((D, i) => {
      const [x, y] = pt(i, 1.22)
      return { t: D.t, x: +x.toFixed(1), y: +(y + 4).toFixed(1) }
    })
  }
}

/* Energy, mood and sleep for the last 7 days, oldest first.
   → [{d, day, energy, mood, sleep, e, m, s}]  (e/m/s = bar heights in percent, 0 when not logged) */
export function rhythmModel(e) {
  const b = (v, mx) => v == null ? 0 : Math.round(Math.min(1, v / mx) * 100)
  return days(e, 7).reverse().map(d => {
    const en = L(d).energy, mo = L(d).mood, sl = slept(d)
    return { d, day: dd(d), energy: en, mood: mo, sleep: sl || null, e: b(en, 5), m: b(mo, 5), s: b(sl || null, 9) }
  })
}

/* The week of sleep. → null with fewer than 2 nights, else
   {avg, bedtime, spread, sd, bars: [{d, day, h, pct, lo}]} */
export function sleepPanelModel(e) {
  const ds = days(e, 7).reverse(), h = ds.map(d => slept(d)), got = h.filter(Boolean)
  const bt = ds.map(d => state.sleep[d]).filter(s => s && TIME.test(s.b || '')).map(s => dMin(s.b, state.profile.bed))
  if (got.length < 2) return null
  const sd = bt.length > 1 ? Math.sqrt(bt.reduce((s, v) => s + (v - avg(bt)) ** 2, 0) / (bt.length - 1)) : 0
  return {
    avg: hm(avg(got)),
    bedtime: fmtTime(((toMin(state.profile.bed) + Math.round(avg(bt))) % 1440 + 1440) % 1440),
    spread: `±${Math.round(sd)} min`,
    sd,
    bars: ds.map((d, i) => ({
      d, day: dd(d), h: h[i],
      pct: h[i] ? Math.round(Math.max(.06, Math.min(1, (h[i] - 4) / 6)) * 100) : 0,
      lo: !!(h[i] && h[i] < 7)
    }))
  }
}

/* The look back: first two weeks against the last two, plus lift progress.
   → null before day 21 or with nothing to compare, else
   {rows: [{t, a, b, d, up, down}], lifts: [{t, a, b, d, up, down}], kept: [experiment titles]} */
export function sinceCardModel(e) {
  const span = Math.round((fromKey(e) - fromKey(state.started)) / 864e5)
  if (span < 21) return null
  const first = Array.from({ length: 14 }, (_, i) => key(addDays(fromKey(state.started), i))), last = days(e, 14)
  const m = (ds, f) => {
    const a = ds.map(f).filter(v => v !== null && v !== undefined)
    return a.length >= 4 ? avg(a) : null
  }
  const sign = v => v >= 0 ? '+' : '−'
  const rows = [
    ['Sleep', d => slept(d) || null, hm, v => sign(v) + Math.round(Math.abs(v) * 60) + ' min', 1],
    ['Energy', d => L(d).energy, v => v.toFixed(1), v => sign(v) + Math.abs(v).toFixed(1), 1],
    ['Mood', d => L(d).mood, v => v.toFixed(1), v => sign(v) + Math.abs(v).toFixed(1), 1],
    ['Drinks a week', d => L(d).drinks, v => (v * 7).toFixed(0), v => sign(v) + Math.abs(v * 7).toFixed(0), -1]
  ].map(([t, f, fmt, dfmt, good]) => {
    const a = m(first, f), b = m(last, f)
    return a === null || b === null
      ? null
      : { t, a: fmt(a), b: fmt(b), d: dfmt(b - a), up: (b - a) * good > 0.0001, down: (b - a) * good < -0.0001 }
  }).filter(Boolean)
  const lifts = SLOTS.map(([id]) => {
    const h = liftHist(id).filter(r => r.kg)
    if (h.length < 2) return null
    const by = {}
    for (const r of h) (by[r.ex] = by[r.ex] || []).push(r)
    const best = Object.values(by).sort((p, q) => q.length - p.length)[0]
    if (best.length < 2) return null
    const a = score(best[0]), b = score(best[best.length - 1])
    return {
      t: best[0].ex, a: Math.round(a) + ' kg', b: Math.round(b) + ' kg',
      d: (b >= a ? '+' : '−') + Math.abs(Math.round((b / a - 1) * 100)) + '%',
      up: b > a, down: b < a
    }
  }).filter(Boolean)
  const kept = (state.exps || []).filter(x => x.kept).map(x => EXP[x.id].t)
  if (!rows.length && !lifts.length) return null
  return { rows, lifts, kept }
}

/* Everything the System overview shows. → null before setup (the view shows Setup), else
   {e, sc, prev, L0, daily, mom, delta,
    score: {total, txt, spark, deltaTxt, series: [{k, v}]},      series = the 14 daily totals that exist, oldest first
    season: {editing, name, start, week, span, prio, editLabel, form: {name, prio: [p0, p1, p2]}},
    balance: [{id, t, s}],                 s = null when the domain has no score
    exps: {summary, running, rows: [{id, t, hyp, metric, result, status, statusTxt}]},
    domains: [{id, t, area, s, word, cls, m, m2}],
    map: {model, cap, capKind: 'keystone'|'early'|'none'},   model = null when no link shows; cap is inline markup
    rhythm, sleep, since, momentum: {weeks, label, spark, series: [{k, v}]}, radar, links: [linkRowsModel rows]}
   series rows carry the day (k) each total ends on, for charts that plot against time */
export function vSystemModel() {
  if (!state.setup) return null
  const e = runKey(), sc = sysScores(e), prev = sysScores(weekAgo(e, 1)), L0 = linkStats(e)
  const season = state.season || {}
  const sStart = season.start || key(monday(fromKey(state.started)))
  const wk = Math.min(12, Math.floor((fromKey(e) - fromKey(sStart)) / 6048e5) + 1)
  const daily = Array.from({ length: 14 }, (_, i) => sysScores(key(addDays(fromKey(e), i - 13))).total)
  const mom0 = Array.from({ length: 12 }, (_, i) => sysScores(weekAgo(e, 11 - i)).total)
  const first = mom0.findIndex(v => v !== null), mom = first < 0 ? [] : mom0.slice(first)
  const series = (vals, dayOf) => vals.map((v, i) => ({ k: dayOf(i), v })).filter(p => p.v !== null)
  const delta = sc.total !== null && prev.total !== null ? sc.total - prev.total : null
  const prio = (season.prio || []).filter(Boolean)
  const exps = state.exps || []

  const capKind = L0.keystone ? 'keystone' : L0.shown.length ? 'early' : 'none'
  const cap = L0.keystone
    ? `Keystone: <b>${esc(LEVERS[L0.keystone.lv].t)}</b>. It goes with better ${L0.keystone.links.map(x => OUTCOMES[x.oc].t).join(' and ')} in your days.`
    : L0.shown.length
      ? 'Early signs only. Lines firm up as you run more days.'
      : `No links yet · ${L0.daysIn} days logged. Morning check-ins draw the map.`

  return {
    e, sc, prev, L0, daily, mom, delta,
    score: {
      total: sc.total,
      txt: sc.total ?? '–',
      spark: sparkLineModel(daily, 220, 28),
      series: series(daily, i => key(addDays(fromKey(e), i - 13))),
      deltaTxt: delta === null
        ? (sc.total === null ? 'Builds after a week of days' : 'First week')
        : `${delta >= 0 ? '▲ +' : '▼ −'}${Math.abs(delta)} vs last 7 days`
    },
    season: {
      editing: !!ui.seasonEdit,
      name: season.name || 'Build momentum',
      start: sStart,
      week: wk,
      span: `Week ${wk} of 12 · ${dm(sStart)} to ${dm(key(addDays(fromKey(sStart), 83)))}`,
      prio,
      editLabel: prio.length ? 'Edit season' : 'Set 3 priorities',
      form: { name: season.name || 'Build momentum', prio: [0, 1, 2].map(i => (season.prio || [])[i] || '') }
    },
    balance: DOMAINS.map(D => ({ id: D.id, t: D.t, s: sc.d[D.id] ? sc.d[D.id].s : null })),
    exps: {
      summary: exps.length
        ? `${expActive() ? '1 running' : 'None running'} · ${exps.filter(x => x.closed || runKey() >= expEnd(x)).length} finished`
        : 'None yet. Start one on Week.',
      running: !!expActive(),
      rows: exps.slice(-5).reverse().map(x => {
        const ex = EXP[x.id], r = expResult(x)
        return {
          id: x.id, t: ex.t, hyp: ex.hyp,
          metric: ex.metric === 'sleepH' ? 'Sleep' : ex.metric === 'energy' ? 'Energy' : 'Mood',
          result: expDiffTxt(ex, r.diff),
          status: r.status, statusTxt: EXP_STATUS[r.status]
        }
      })
    },
    domains: DOMAINS.map(D => {
      const x = sc.d[D.id]
      return x
        ? { id: D.id, t: D.t, area: D.area, s: x.s, word: SCORE_WORD(x.s), cls: SCORE_CLS(x.s), m: x.m[0], m2: x.m[1] }
        : { id: D.id, t: D.t, area: D.area, s: null, word: '', cls: '', m: 'No data this week', m2: '' }
    }),
    map: { model: L0.shown.length ? linkMapModel(L0) : null, cap, capKind },
    rhythm: rhythmModel(e),
    sleep: sleepPanelModel(e),
    since: sinceCardModel(e),
    momentum: {
      weeks: mom.length || 1,
      label: `${mom.length || 1} ${mom.length === 1 ? 'week' : 'weeks'}`,
      spark: mom.length >= 2 ? sparkLineModel(mom, 200, 56) : null,
      series: series(mom, i => weekAgo(e, mom.length - 1 - i))
    },
    radar: radarModel(sc),
    links: L0.shown.length ? linkRowsModel(L0.shown, 5) : []
  }
}

/* ---------- actions ---------- */

// "Edit season" / "Set 3 priorities": opens the season form (the engine reads ui.seasonEdit in vSystemModel)
export function actSeasonEdit() {
  ui.seasonEdit = true
  touch()
}

// "Cancel" on the season form: closes it and keeps the stored season
export function actSeasonCancel() {
  ui.seasonEdit = false
  touch()
}

// season form: {name, p0, p1, p2}
export function actSeason(v) {
  const txt = x => String(x || '').trim()
  const name = txt(v.name).slice(0, 40) || 'Build momentum', prio = [v.p0, v.p1, v.p2].map(x => txt(x).slice(0, 60))
  if (engineLive()) {
    // the season belongs to the live definition: an engine edit, written back by the projection
    const r = edit('identity.season', {name, prio})
    if (r.error) {
      toast(r.error)
      return { error: r.error }
    }
    ui.seasonEdit = false
    touch()
    toast('Season saved')
    return { ok: true }
  }
  state.season = Object.assign(state.season || {}, {
    name,
    start: (state.season && state.season.start) || key(monday(new Date())),
    prio
  })
  ui.seasonEdit = false
  save()
  toast('Season saved')
  return { ok: true }
}

/* ---------- area page (the vArea controls) ---------- */

// "Change" beside the goal: opens that area's goal choices, or closes them when they are open
export function actGedit(id) {
  ui.gedit = ui.gedit === id ? null : id
  touch()
}

// one of the goal choices: v is the goal id (a.goals[i][0])
export function actSetGoal(id, v) {
  state.goals[id] = v
  ui.gedit = null
  save()
  toast('Goal changed')
}

// "Edit" / "Cancel" on the if-then plan: opens that area's plan editor, or closes it
export function actPedit(id) {
  ui.pedit = ui.pedit === id ? null : id
  touch()
}

/* The plan form. Empty text removes the plan (the area's default wording shows again). A plan for an
   area he is not working on adds that area's questions to the check-in. → {ok, msg} */
export function actPlan(id, text) {
  const v = String(text || '').trim()
  if (v) state.plans[id] = v
  else delete state.plans[id]
  ui.pedit = null
  let msg = 'Plan saved'
  if (v && !state.areas.includes(id)) {
    const add = AREA[id].fields.filter(x => !(state.xf || []).includes(x))
    if (add.length) {
      state.xf = (state.xf || []).concat(add)
      msg = `Plan saved. Added ${add.map(x => fill(FIELDS[x].t, nums()).toLowerCase()).join(' and ')} to your check-in`
    }
  }
  save()
  toast(msg)
  return { ok: true, msg }
}

// "Log waist" on the Food page opens the waist form; false closes it without saving
// (actWaist in log.js closes it after a save)
export function actWaistOpen(open = true) {
  ui.waist = !!open
  touch()
}

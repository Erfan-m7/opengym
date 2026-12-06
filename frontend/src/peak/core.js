// Life areas, goals and the coach. Also the one import point for the rest of the engine: everything
// in util.js, store.js and data.js is re-exported here.
//
// This module and the part modules it imports (char, run, people, water) import each other. That is
// safe because nothing below calls into them while the module is being evaluated, only later, when a
// view asks for something. Keep it so: no top-level code here may call a function from those modules.
export * from './util.js'
export * from './data.js'
export * from './store.js'

import { TIME, key, addDays, fromKey, monday, nice, sum, avg, sg, plural, days, clock, hm, toMin, dMin, score, liftTxt, liftStalled, esc } from './util.js'
import { HABITS, AREAS, NUTRIENTS } from './data.js'
import {
  state, ui, FIELDS, SLOTS, L, setL, prevL, series, cnt, wStats, slept, sleepStats, trainDays, liftHist,
  nums, fill, weightTrend, weekNo, creaRecent, compare, extraFields
} from './store.js'
import { STATS, liftGoal, bedChartModel } from './vis.js'
import { dayPlan, weakest, cfill, CM } from './char.js'
import { runKey, tclock, areaToday } from './run.js'
import { pplPick } from './people.js'
import { waterRule } from './water.js'

// habits by id, ranked in protocol order
export const H = Object.fromEntries(HABITS.map((h, i) => [h.id, Object.assign(h, {rank: i + 1})]))
export const VLABEL = {w: 'Holds up', l: 'Partly', s: 'Doesn’t hold up', a: 'Harmful'}

/* ---------- life areas: goal presets, coaching rules, evidence ---------- */
// One coach insight. act is [button label, action object] or null; views run the object through runAct().
export function I(pri, tone, title, body, act) { return {pri, tone, title, body, act} }
export function planAct(a) { return [state.plans[a] ? 'Planned ✓ · Edit' : 'Make a plan', {act: 'plan', id: a}] }

// the lift log lives on the Gym view
const logSession = () => ['Log a session', {act: 'go', v: 'gym', to: 'k-squat'}]
const FROM_CHECKINS = c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`

// Each area: goals are [id, label, measure(e) -> {p, now, ring?} | null]; rules(e, n) returns insights.
// chartModel(e, n) and extraModel(e, n) return plain data for the area page (null = nothing to draw);
// the `kind` field says which component renders it.
export const LIFE = [
  {
    id: 'sleep', t: 'Sleep', sub: '7 to 9 hours, same times every day', fields: ['phone', 'caf'], lib: {c: 1},
    plan: 'If it is {phone}, then my phone goes on the charger outside the bedroom',
    start: 'Tick Wake up and In bed on Today. Three nights gives a first read.',
    learn: () => H.sleep.pts.concat(H.phone.pts.slice(0, 2)),
    goals: [
      ['regular', 'In bed on time, 6 nights a week', e => {
        const b = days(e, 7).map(k => state.sleep[k]).filter(s => s && TIME.test(s.b || ''))
        if (b.length < 3) return null
        const c = b.filter(s => Math.abs(dMin(s.b, state.profile.bed)) <= 30).length, pl = b.filter(s => s.p).length
        return {p: Math.min(1, c / 6), now: c + ' of ' + b.length + ' nights on time' + (pl ? ` (${pl} as planned)` : ''), ring: c + '/' + b.length}
      }],
      ['avg', 'Average 7.5 hours a night', e => {
        const s = sleepStats(e)
        return s.n < 3 ? null : {p: Math.min(1, s.avg / 7.5), now: hm(s.avg) + ' average'}
      }],
      ['phone', 'Phone down on time 6 nights a week', e => cnt(e, 'phone', v => v === 1, 6, (c, n) => c + ' of ' + n + ' nights')]],
    rules: (e, n) => {
      const s = sleepStats(e), r = []
      if (s.n >= 3 && s.avg < 7) {
        const t = clock(n.bed, 20)
        r.push(I(1, 'fix', `Sleep is short: ${hm(s.avg)} a night`, 'Two weeks at 6 hours impaired thinking as much as two nights without sleep, and people barely felt it. Move lights-out 20 minutes earlier this week.', [`Set bedtime to ${t.txt}`, {act: 'bed', v: t.hhmm}]))
      }
      if (s.nb >= 4 && s.spread > 60) {
        const late = days(e, 14).filter(k => { const b = state.sleep[k]; return b && TIME.test(b.b || '') && dMin(b.b, n.bed) > 60 })
        const wk = late.filter(k => [0, 6].includes(fromKey(k).getDay())), drunk = late.filter(k => (prevL(k).drinks || 0) >= 3)
        if (late.length >= 2 && wk.length >= late.length * .6 && drunk.length >= 2) r.push(I(1, 'fix', 'Weekend drinks push bedtime late', `${drunk.length} of ${late.length} late nights followed 3+ drinks. Set a drink limit before Friday; past it, switch to water.`, [state.plans.limits ? 'Planned ✓ · Edit' : 'Plan Friday', {act: 'plan', id: 'limits'}]))
        else if (late.length >= 2 && wk.length >= late.length * .6) r.push(I(1, 'fix', 'Weekend nights push bedtime late', `${late.length} of your late nights in two weeks were Friday or Saturday. Keep Saturday and Sunday wake-up within an hour of ${clock(state.profile.wake, 0).txt}.`, planAct('sleep')))
        else r.push(I(2, 'fix', `Bedtime swings by ${s.spread} minutes`, 'Regular timing predicted health better than duration did. Pick one wake time and keep it on weekends too.', planAct('sleep')))
      }
      const late = series(e, 7, 'phone').filter(v => v === 0).length
      if (late >= 3) r.push(I(3, 'fix', `Phone up past ${n.phone.txt} on ${late} nights`, 'Cutting constant phone access improved attention and wellbeing in a trial of 467 adults. Charge it outside the bedroom.', planAct('sleep')))
      if (s.n >= 4 && s.avg >= 7 && (s.spread === null || s.spread <= 60)) r.push(I(8, 'win', `Sleep on track: ${hm(s.avg)}`, 'Keep the wake time fixed. Most of what else you are working on depends on this.', null))
      return r
    },
    chartModel: (e, n) => goalOf(AREA.sleep)[0] === 'regular'
      ? {kind: 'bed', ...bedChartModel(e, n)}
      : {
        kind: 'bars', vals: days(e, 14).reverse().map(k => slept(k) || null),
        o: {t: 'Hours slept, last 14 nights', max: 10, line: 7, lineLab: '7 h', warn: v => v < 7, now: (s => s.n ? hm(s.avg) + ' over 14 nights' : '')(sleepStats(e, 14)), empty: 'nights'}
      },
    // "Tonight": the three evening times from today's plan
    extraModel: (e, n) => {
      const p = dayPlan(n, runKey())
      const at = id => { const x = p.items.find(y => y.id === id); return x ? tclock(x.m) : '–' }
      return {
        kind: 'tonight',
        facts: [[at('caf'), '', 'last caffeine'], [at('phone'), '', 'phone down'], [tclock(p.bedM), '', 'in bed']],
        note: p.bedM !== toMin(n.bed) ? `Goal ${n.bedTxt}; adjusted tonight (why on Today).` : ''
      }
    }
  },

  {
    id: 'train', t: 'Training', sub: 'Lifting, cardio, sport and steps', fields: ['train', 'steps'], lib: {c: 2},
    plan: 'If it is {train} on a training day, then I go straight to the gym',
    start: 'Tick Train on Today, or Rest on days off.',
    learn: () => H.lift.pts.concat(H.move.pts.slice(0, 2)),
    goals: [
      ['sessions', 'Train 3 or more times a week', e => {
        const t = trainDays(e), t2 = trainDays(e, 0, 14)
        return !t2.n ? null : {p: Math.min(1, t.c / 3), now: plural(t.c, 'session') + ' in 7 days'}
      }],
      ['lift3', 'Lift 3 times a week', e => {
        const t = trainDays(e, 'lift'), t2 = trainDays(e, 0, 14)
        return !t2.n ? null : {p: Math.min(1, t.c / 3), now: plural(t.c, 'lifting session') + ' in 7 days'}
      }],
      ['steps', '7,000+ steps on 5 days a week', e => cnt(e, 'steps', v => v >= 3, 5, c => plural(c, 'day') + ' at 7,000+')],
      ['cardio', 'Cardio or sport once a week', e => {
        const t2 = trainDays(e, 0, 14)
        if (!t2.n) return null
        const c = days(e, 7).filter(k => ['cardio', 'sport'].includes(L(k).train)).length
        return {p: Math.min(1, c), now: plural(c, 'cardio or sport day')}
      }]],
    rules: (e, n) => {
      const r = [], td = trainDays(e)
      const lifted = days(e, 7).filter(k => state.lifts[k])
      if (lifted.length >= 2) {
        const miss = SLOTS.filter(([id]) => !lifted.some(k => state.lifts[k][id]))
        if (miss.length) r.push(I(3, 'fix', `No ${miss.map(s => s[1].toLowerCase()).join(' or ')} sets in 7 days`, `Each muscle needs about 10 hard sets a week. Add 3 sets of ${miss[0][2][0]} next session.`, null))
      }
      if (td.n >= 4 && td.c < 2) r.push(I(2, 'fix', `${plural(td.c, 'session')} in the last 7 days`, 'About 10 hard sets per muscle a week needs three sessions. Put them in your calendar like appointments.', planAct('train')))
      for (const [id, label] of SLOTS) {
        const h = liftHist(id)
        if (liftStalled(h)) {
          const b = h[h.length - 1], wt = weightTrend(e)
          r.push(I(3, 'fix', `${b.ex || label} has stalled at ${liftTxt(b, 1)}`,
            wt === 'flat' ? 'Three sessions without progress, and your weight is flat: under-eating is the likeliest cause. Add calorie-dense foods this week, then add one rep.'
              : wt === 'ok' ? 'Three sessions without progress, but your weight is rising on target, so food is not the problem. Your program takes 10% off for one cycle, then builds back past it. Protect sleep: a night without sleep cut muscle building by 18% in a small trial.'
                : 'Three sessions without progress, and under-eating is the usual cause. Weigh in 4 mornings this week to check, and add one rep next session.',
            logSession()))
          break
        }
      }
      const ups = SLOTS.map(([id, label]) => {
        const h = liftHist(id)
        return h.length >= 2 && score(h[h.length - 1]) > score(h[0]) ? `${h[0].ex || label}: ${liftTxt(h[0], 1)} to ${liftTxt(h[h.length - 1], 1)}` : null
      }).filter(Boolean)
      if (ups.length) r.push(I(8, 'win', 'Your lifts are going up', ups.slice(0, 2).join('. ') + '.', null))
      const low = series(e, 7, 'steps').filter(v => v === 1).length
      if (low >= 3) r.push(I(4, 'fix', `Under 5,000 steps on ${low} days`, 'Most of the benefit from steps comes by about 7,000 a day. A 10-minute walk after meals also lowers the blood-sugar rise.', null))
      if (trainDays(e, 'lift').c && !Object.keys(state.lifts).length) r.push(I(5, 'start', 'Add weights to get targets', 'Enter weight and reps once. Next session, Today shows exactly what to beat.', logSession()))
      return r
    },
    // the last 14 days, oldest first: 'lift' | 'cardio' | 'rest' | null per day
    chartModel: e => {
      const v = days(e, 14).reverse().map(k => {
        const t = L(k).train
        return state.lifts[k] || t === 'lift' ? 'lift' : t === 'cardio' || t === 'sport' ? 'cardio' : t === 'rest' ? 'rest' : null
      })
      return v.filter(Boolean).length < 3 ? null : {kind: 'days14', cells: v, now: plural(trainDays(e, 0, 14).c, 'session')}
    },
    // the strength chart (strengthChartModel) and the lift log (liftLogModel)
    extraModel: () => ({kind: 'train'})
  },

  {
    id: 'fuel', t: 'Food', sub: 'Enough protein and real food to grow', fields: ['protein', 'veg', 'crea'], lib: {c: 3}, weight: 1,
    plan: 'If I sit down to a meal, then it has a palm-sized protein food on the plate',
    start: 'Weigh in each morning and tick your meals on Today.',
    learn: () => H.eat.pts.concat(H.food.pts.slice(0, 2), H.creatine.pts.slice(0, 1)),
    goals: [
      ['gain', 'Gain 0.25 to 0.5% of weight a week', e => {
        const a = wStats(e), b = wStats(key(addDays(fromKey(e), -7)))
        if (a.n < 4 || b.n < 4) return null
        const d = a.avg - b.avg, lo = a.avg * .0025, hi = a.avg * .005
        return {p: d <= 0 ? 0 : d > hi * 1.6 ? .6 : Math.min(1, d / lo), now: sg(d) + ' kg on last week'}
      }],
      ['protein', 'Hit protein 6 days a week', e => cnt(e, 'protein', v => v === 2, 6, (c, n) => c + ' of ' + n + ' days')],
      ['veg', '4+ serves of veg and fruit every day', e => cnt(e, 'veg', v => v >= 2, 0, (c, n) => c + ' of ' + n + ' days')]],
    rules: (e, n) => {
      const r = [], pp = series(e, 7, 'protein'), lowP = pp.length >= 3 && pp.filter(v => v === 2).length < Math.ceil(pp.length * .6)
      const p = pp
      if (p.length >= 3) {
        const c = p.filter(v => v === 2).length
        if (lowP) r.push(I(3, 'fix', `Protein hit on ${c} of ${p.length} days`, `${n.protein} g a day is about ${n.meal} g at each of four meals. Easy adds: eggs, milk, Greek yoghurt, tuna, chicken.`, null))
      }
      const w0 = wStats(e), w1 = wStats(key(addDays(fromKey(e), -7))), w2 = wStats(key(addDays(fromKey(e), -14)))
      if (w0.n >= 4 && w1.n >= 4) {
        const d1 = w0.avg - w1.avg, d0 = w2.n >= 4 ? w1.avg - w2.avg : null, lo = w0.avg * .0025, hi = w0.avg * .005
        if (d1 < lo * .5 && d0 !== null && d0 < lo * .5) r.push(I(2, 'fix', 'Weight flat two weeks running', 'For a lean lifter, under-eating is the likeliest reason for slow progress. Add full-cream milk, nuts, cheese, olive oil or a smoothie to meals you already eat.', null))
        else if (d1 > hi * 1.6 && d0 !== null && d0 > hi * 1.6 && weekNo() >= 3 && !creaRecent()) r.push(I(3, 'fix', 'Gaining fast two weeks running', 'A bigger surplus mostly added fat in a small trial. Ease off one extra and check again next week.', null))
        else if (d1 >= lo * .5 && d1 <= hi * 1.6 && !lowP) r.push(I(8, 'win', `Weight on target: ${sg(d1)} kg this week`, `The aim is +${lo.toFixed(2)} to +${hi.toFixed(2)} kg a week. Keep eating the way you are.`, null))
      } else r.push(I(5, 'start', 'Weigh in 4 mornings a week', 'Same scale, after the toilet, before food. The coach compares weekly averages, never single days.', ['Add today’s weight', {act: 'go', v: 'today', to: 'l-w'}]))
      const v = series(e, 7, 'veg').filter(x => x <= 1).length
      if (v >= 3) r.push(I(4, 'fix', `Veg and fruit low on ${v} days`, 'Most men your age miss magnesium and fibre, and about 3 extra serves a day gave visibly healthier skin colour within 6 weeks. Add one serve to your next meal.', null))
      return r
    },
    chartModel: e => ({kind: 'spark', ...sparkModel(e)}),
    // targets, the weekly waist measure and the nutrient gaps
    extraModel: (e, n) => {
      const wk = Object.keys(state.waist || {}).sort(), wl = wk.length ? state.waist[wk[wk.length - 1]] : null, wf = wk.length > 1 ? state.waist[wk[0]] : null
      return {
        kind: 'fuel',
        facts: [['{p}', 'g', 'protein a day'], [String(n.meal), 'g', `at each of ${n.meals || 4} meals`], [n.gainLo + '–' + n.gainHi, 'g', 'gained a week']],
        waist: {
          last: wl, first: wf,
          // shown beside the "Log waist" button, and under the form once it is open (ui.waist)
          closed: wl ? `Last ${wl} cm` : 'No waist logged yet',
          open: wl ? `Last ${wl} cm${wf != null ? ` · ${sg(wl - wf).replace('.00', '')} cm since ${nice(wk[0], {day: 'numeric', month: 'short'})}` : ''}` : ''
        },
        nutrients: NUTRIENTS.map(r => ({
          name: r[0], amount: r[2],
          txt: (r[1] === 'Most' ? 'Most fall short' : r[1].includes('over') ? r[1].replace(' over', '') + ' eat too much' : r[1] + ' fall short') + '. ' + r[3] + '.'
        }))
      }
    }
  },

  {
    id: 'focus', t: 'Focus and energy', sub: 'Caffeine timing, daylight and attention', fields: ['caf', 'out', 'blocks'], lib: {c: 4},
    plan: 'If it is after {coffee}, then I order decaf or water',
    start: 'Tick Get outside and Last caffeine on Today.',
    learn: () => H.caffeine.pts.slice(0, 2).concat(AREAS[2].pts.slice(0, 2), AREAS[1].pts.slice(0, 2)),
    goals: [
      ['caf', 'No caffeine after {coffee}', e => cnt(e, 'caf', v => v !== 2, 0, (c, n) => plural(n - c, 'late day') + ' of ' + n)],
      ['out', 'Daylight outdoors every day', e => cnt(e, 'out', v => v >= 1, 0, (c, n) => c + ' of ' + n + ' days outside')],
      ['energy', 'Energy Good or better 5 days a week', e => cnt(e, 'energy', v => v >= 4, 5, c => plural(c, 'day') + ' Good or better')],
      ['blocks', 'A focus block on 5 days a week', e => cnt(e, 'blocks', v => v >= 1, 5, c => plural(c, 'day') + ' with a focus block')]],
    rules: (e, n) => {
      const r = [], late = series(e, 7, 'caf').filter(v => v === 2).length
      if (late >= 2) r.push(I(2, 'fix', `Caffeine after ${n.coffee.txt} on ${late} days`, 'Caffeine costs about 45 minutes of sleep on average, more than people notice. Make the afternoon one decaf.', planAct('focus')))
      const none = series(e, 7, 'out').filter(v => v === 0).length
      if (none >= 3) r.push(I(3, 'fix', `${none} days without daylight outdoors`, 'Each extra hour outdoors went with less tiredness and easier waking. Take a 10-minute walk outside after lunch.', null))
      const en = series(e, 7, 'energy'), s = sleepStats(e)
      if (en.length >= 4 && avg(en) < 3 && s.n >= 3 && s.avg >= 7) r.push(I(3, 'fix', 'Energy low despite enough sleep', 'Check caffeine timing and daylight first. If tiredness lasts more than two weeks, see a GP.', null))
      if (en.length >= 4 && avg(en) >= 4) r.push(I(8, 'win', `Energy is high: ${avg(en).toFixed(1)} of 5`, 'Whatever you are doing with sleep, caffeine and daylight is working. Keep it.', null))
      return r
    },
    chartModel: e => ({
      kind: 'bars', vals: days(e, 14).reverse().map(k => L(k).energy ?? null),
      o: {t: 'Energy, last 14 days', max: 5, line: 4, lineLab: 'Good', empty: 'check-ins', warn: v => v <= 2, now: (a => a.length ? avg(a).toFixed(1) + ' of 5' : '')(series(e, 14, 'energy'))}
    })
  },

  {
    id: 'mood', t: 'Mood and stress', sub: 'How you feel, and what to do when it dips', fields: ['stress'], lib: {c: 4},
    plan: 'If stress is high, then I do 5 minutes of slow breathing before bed',
    start: 'Close each day with a line on how it went.',
    learn: () => ['<b>People with stronger social relationships</b> had 50% higher odds of survival across 148 studies.',
      'Exercise treats depression about as well as therapy in pooled trials (low to moderate certainty). Use it alongside a GP, not instead.',
      '<b>For stress</b>, exercise had the largest effect of the methods compared, then mindfulness and slow breathing at a small-to-moderate size.',
      'People spending 120 minutes or more a week in nature were more likely to report good health (19,806 people).',
      'Self-reliance was the masculine norm most strongly tied to depressive symptoms in 14,516 Australian males.',
      'Low mood, anxiety or loss of interest for two weeks or more is a reason to see a GP.'],
    goals: [
      ['mood', 'Mood good or better 4 days a week', e => cnt(e, 'mood', v => v >= 4, 4, c => plural(c, 'good day'))],
      ['stress', 'High stress 1 day a week or fewer', e => {
        const a = series(e, 7, 'stress')
        if (a.length < 3) return null
        const c = a.filter(v => v === 3).length
        return {p: c <= 1 ? 1 : Math.max(0, 1 - (c - 1) / 3), now: plural(c, 'high-stress day')}
      }]],
    rules: e => {
      const r = []
      const hi = series(e, 7, 'stress').filter(v => v === 3).length
      if (hi >= 3) r.push(I(3, 'fix', `High stress on ${hi} days`, 'Exercise had the largest stress-reduction effect of the methods compared, then mindfulness and slow breathing. Try 5 minutes of slow breathing tonight.', null))
      const m = series(e, 7, 'mood')
      if (m.length >= 4 && avg(m) >= 4) r.push(I(8, 'win', `Mood is good: ${avg(m).toFixed(1)} of 5`, 'Keep what is in your week now: training, people and daylight.', null))
      return r
    },
    chartModel: e => ({
      kind: 'bars', vals: days(e, 14).reverse().map(k => L(k).mood ?? null),
      o: {t: 'Mood, last 14 days', max: 5, line: 4, lineLab: 'Good', empty: 'check-ins', warn: v => v <= 2, now: (a => a.length ? avg(a).toFixed(1) + ' of 5' : '')(series(e, 14, 'mood'))}
    })
  },

  {
    id: 'people', t: 'People', sub: 'Friends, family and a partner', fields: ['social'], lib: {q: 'friend'},
    plan: 'If it is Sunday evening, then I message two people to plan something this week',
    start: 'Tick Reach out to one person on Today.',
    learn: () => ['<b>People with stronger social relationships</b> had 50% higher odds of survival across 148 studies.',
      'Self-reliance was the masculine norm most strongly tied to depressive symptoms in 14,516 Australian males.',
      'Plans beat intentions: name the day, the place and the person.'],
    goals: [
      ['people', 'Time with people 4 days a week', e => cnt(e, 'social', v => v >= 1, 4, c => plural(c, 'day') + ' with people')],
      ['inperson', 'See someone in person twice a week', e => cnt(e, 'social', v => v >= 2, 2, c => plural(c, 'day') + ' in person')]],
    rules: e => {
      const r = [], so = series(e, 7, 'social'), alone = so.filter(v => v === 0).length, met = so.filter(v => v >= 2).length
      if (so.length >= 3 && alone >= Math.max(3, so.length - 2)) r.push(I(2, 'fix', 'Little time with people this week', `Stronger relationships went with better long-term health across 148 studies. ${(p => p ? `Message ${p.n}` : 'Message someone')(pplPick(e))} today and plan something specific: a session, a meal, a game.`, planAct('people')))
      else if (so.length >= 4 && !met) r.push(I(3, 'fix', 'No time in person this week', `Messages count, but time together counts more. ${(p => p ? `Ask ${p.n} for a day before Friday.` : 'Pick one person and a day before Friday.')(pplPick(e))}`, planAct('people')))
      else if (so.length >= 4 && met >= 2) r.push(I(8, 'win', `In person on ${plural(met, 'day')}`, 'Keep the standing plans that made it happen.', null))
      return r
    },
    chartModel: e => ({
      kind: 'bars', vals: days(e, 14).reverse().map(k => L(k).social ?? null),
      o: {t: 'Time with people, last 14 days', max: 2, line: 1, lineLab: 'Some', empty: 'days', warn: v => v === 0, now: plural(series(e, 7, 'social').filter(v => v >= 1).length, 'day') + ' in 7'}
    })
  },

  {
    id: 'limits', t: 'Alcohol and vices', sub: 'Drinks, nicotine, cannabis and betting', fields: ['drinks', 'vice'], lib: {q: 'drink'},
    plan: 'If I am offered a fifth drink, then I switch to water',
    start: 'Close each day with your drinks, zero included.',
    learn: () => H.limit.pts,
    goals: [
      ['ten', 'Under 10 drinks a week, 4 a day at most', e => {
        const a = series(e, 7, 'drinks')
        if (a.length < 3) return null
        const s = sum(a), m = Math.max(...a)
        return {p: s <= 10 && m <= 4 ? 1 : Math.min(s ? 10 / s : 1, m ? 4 / m : 1), now: plural(s, 'drink') + ', ' + m + ' most in a day'}
      }],
      ['free', '4 alcohol-free days a week', e => cnt(e, 'drinks', v => v === 0, 4, c => plural(c, 'alcohol-free day'))],
      ['clean', 'No nicotine, cannabis or betting', e => {
        const a = series(e, 7, 'vice')
        if (a.length < 3) return null
        const c = a.filter(v => v > 0).length
        return {p: c ? Math.max(0, 1 - c / 3) : 1, now: c ? plural(c, 'day') + ' with one of them' : 'None this week'}
      }]],
    rules: e => {
      const r = [], d = series(e, 7, 'drinks')
      if (d.length >= 3) {
        const s = sum(d), mx = Math.max(...d)
        const big = days(e, 21).filter(k => (L(k).drinks || 0) > 4), byDay = {}
        big.forEach(k => { const dow = fromKey(k).getDay(); byDay[dow] = (byDay[dow] || 0) + 1 })
        const rep = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0], DNL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
        if (rep && rep[1] >= 2) r.push(I(1, 'fix', `Over 4 drinks most ${DNL[rep[0]]}s`, `${rep[1]} of the last 3 ${DNL[rep[0]]}s went past the 4-a-day line. Decide your number before you go out, and alternate with water.`, planAct('limits')))
        else if (s > 10 || mx > 4) r.push(I(2, 'fix', `${plural(s, 'drink')} in 7 days, ${mx} on your biggest day`, 'The guideline is at most 10 a week and 4 on any day. About 12 drinks after training cut muscle protein synthesis by 24 to 37%. Decide your alcohol-free days first.', planAct('limits')))
        else r.push(I(8, 'win', `${plural(s, 'drink')} this week, within the guideline`, 'At most 10 a week and 4 in a day. For under-40s the lowest-risk amount is close to zero.', null))
      }
      // vice is a bit set: 1 nicotine, 2 betting, 4 cannabis
      const vi = series(e, 7, 'vice'), nic = vi.filter(v => v & 1).length, bet = vi.filter(v => v & 2).length, can = vi.filter(v => v & 4).length
      if (can >= 4) r.push(I(2, 'fix', `Cannabis on ${can} of 7 days`, 'Daily and high-potency use carry most of the risk, and regular use brings a small thinking deficit that fades after 72 hours off. Pick the days you will not use.', planAct('limits')))
      if (nic) r.push(I(2, 'fix', `Nicotine on ${plural(nic, 'day')}`, 'Much of the calm nicotine gives is relief from its own withdrawal. Quitline is free on 13 7848.', ['Copy Quitline number', {act: 'copy', v: '13 7848'}]))
      if (bet) r.push(I(2, 'fix', `Betting on ${plural(bet, 'day')}`, 'Over 70% of regular online bettors reported harm. BetStop blocks every licensed provider at once.', null))
      return r
    },
    chartModel: e => {
      const v = days(e, 14).reverse().map(k => L(k).drinks ?? null)
      return {
        kind: 'bars', vals: v,
        o: {t: 'Standard drinks, last 14 days', max: Math.max(6, ...v.filter(x => x != null)), line: 4, lineLab: '4', empty: 'days', warn: x => x > 4, now: plural(sum(series(e, 7, 'drinks')), 'drink') + ' in 7 days'}
      }
    }
  },

  {
    id: 'looks', t: 'Skin and looks', sub: 'Sunscreen, skin, sleep and build', fields: ['sun', 'skin'], lib: {c: 5},
    plan: 'If the UV index is 3 or above, then sunscreen goes on before I leave',
    start: 'Tick your skin step on Today.',
    learn: () => AREAS[3].pts,
    goals: [
      ['sun', 'Sunscreen on every UV 3+ day', e => {
        const a = series(e, 7, 'sun').filter(v => v >= 1)
        if (a.length < 2) return null
        const c = a.filter(v => v === 1).length
        return {p: c / a.length, now: c + ' of ' + a.length + ' UV days'}
      }],
      ['skin', 'Cleanse and moisturise daily', e => cnt(e, 'skin', v => v === 1, 0, (c, n) => c + ' of ' + n + ' days')],
      ['sleep7', '7+ hours of sleep a night', e => {
        const s = sleepStats(e)
        return s.n < 3 ? null : {p: Math.min(1, s.avg / 7), now: hm(s.avg) + ' average'}
      }]],
    rules: e => {
      const r = [], sk = series(e, 7, 'sun').filter(v => v === 2).length
      if (sk >= 2) r.push(I(2, 'fix', `Sunscreen skipped on ${sk} UV days`, 'Daily sunscreen gave 24% less skin ageing over 4.5 years in an Australian trial. Keep SPF 50 by the door.', planAct('looks')))
      const s = sleepStats(e)
      if (s.n >= 3 && s.avg < 7) r.push(I(4, 'fix', 'Short sleep shows on your face', 'After a night without sleep, faces were rated less healthy and more tired. Ordinary short sleep has a smaller effect, but it is the cheapest fix here.', ['Open Sleep', {act: 'go', v: 'sleep'}]))
      return r
    },
    // "The routine": the skin section goes above it on the area page
    extraModel: (e, n) => {
      const b = n.kg / ((n.cm / 100) ** 2)
      return {kind: 'looks', facts: [['AM', '', 'cleanse, moisturise, SPF 50'], ['PM', '', 'cleanse, moisturise'], [b.toFixed(1), 'BMI', 'waist under 94 cm']]}
    }
  }
]
export const AREA = Object.fromEntries(LIFE.map(a => [a.id, a]))
export const GROUPS = [['Body', ['sleep', 'train', 'fuel', 'looks']], ['Mind', ['focus', 'mood', 'limits']], ['Life', ['people']]]

// Section switchers as data: [{v: view id for go(), t: label, on: is the current one}]
export function youNav(cur) {
  return [['system', 'Overview'], ['simulate', 'Simulate'], ['character', 'Him'], ['areas', 'Areas']].map(([v, t]) => ({v, t, on: cur === v}))
}
export function knowNav(cur) {
  return [['protocol', 'Protocol'], ['verdicts', 'Claims']].map(([v, t]) => ({v, t, on: cur === v}))
}

/* ---------- goals and status ---------- */
export function goalOf(a) { return a.goals.find(g => g[0] === state.goals[a.id]) || a.goals[0] }
export function areaStatus(a, e, n) {
  const g = goalOf(a), lg = logged(a, e), m = lg < 3 ? null : g[2](e)
  let st = status(m, lg)
  const fixes = coach([a.id], e, n).filter(x => x.area === a.id && (x.tone === 'fix' || x.tone === 'alert')).length
  if (m && fixes && st.c === 'w') st = {c: 'w', t: 'Goal met'}
  return {g, lg, m, st, fixes}
}
export function status(m, lg) {
  if (lg !== undefined && lg < 3) return {c: 's', t: `First read in ${3 - lg} ${3 - lg === 1 ? 'day' : 'days'}`}
  if (!m && lg >= 3) return {c: 's', t: 'Not enough data for this goal'}
  if (!m) return {c: 's', t: 'Not enough data'}
  return m.p >= .85 ? {c: 'w', t: 'On track'} : m.p >= .5 ? {c: 'l', t: 'Getting there'} : {c: 'a', t: 'Off track'}
}
// days in the last 7 with anything logged for the area
export function logged(a, e) {
  let c = 0
  for (const k of days(e, 7)) {
    const l = L(k)
    if ((a.id === 'sleep' && slept(k)) || (a.id === 'fuel' && state.w[k]) || (a.id === 'train' && state.lifts[k])
      || a.fields.some(f => l[f] !== undefined) || (a.id === 'mood' && l.mood !== undefined) || (a.id === 'focus' && l.energy !== undefined)) c++
  }
  return c
}

/* ---------- the coach ---------- */
// the person's own correlations over 28 days; shown only when the gap is at least half a point
export function patterns(e) {
  const r = [], s5 = x => x.toFixed(1)
  const add = (area, c, gap, title, body) => {
    if (c && c.a - c.b >= Math.max(gap, .5)) r.push(Object.assign(I(4, 'pattern', title(c), body(c), null), {area}))
  }
  add('sleep', compare(e, k => slept(k) ? slept(k) >= 7 : null, k => L(k).energy), .4, c => `So far: energy ${s5(c.a)} of 5 after 7+ hours of sleep, ${s5(c.b)} after less`, FROM_CHECKINS)
  add('limits', compare(e, k => { const d = prevL(k).drinks; return d === undefined ? null : d === 0 ? true : d >= 3 ? false : null }, k => L(k).energy, 3), .4, c => `So far: energy ${s5(c.a)} of 5 after a night without drinks, ${s5(c.b)} after 3 or more`, FROM_CHECKINS)
  add('train', compare(e, k => { const t = L(k).train; return t === undefined ? (state.lifts[k] ? true : null) : t !== 'rest' }, k => L(k).mood), .4, c => `So far: mood ${s5(c.a)} of 5 on training days, ${s5(c.b)} on rest days`, FROM_CHECKINS)
  add('focus', compare(e, k => L(k).out === undefined ? null : L(k).out >= 1, k => L(k).energy), .4, c => `So far: energy ${s5(c.a)} of 5 on days outside, ${s5(c.b)} indoors`, FROM_CHECKINS)
  add('people', compare(e, k => L(k).social === undefined ? null : L(k).social >= 1, k => L(k).mood), .4, c => `So far: mood ${s5(c.a)} of 5 on days with people, ${s5(c.b)} without`, FROM_CHECKINS)
  add('focus', compare(e, k => { const c = prevL(k).caf; return c === undefined ? null : c !== 2 }, k => slept(k) || null, 2), .3, c => `So far: ${hm(c.a)} of sleep after early caffeine, ${hm(c.b)} after late`, FROM_CHECKINS)
  return r
}
export function safety(e) {
  const rk = days(e, 3).find(k => L(k).risk)
  if (rk) {
    return [Object.assign(
      I(0, 'alert', 'You mentioned not wanting to be here', 'Please talk to someone now. Lifeline is 24 hours on 13 11 14, or call 000 if you are in danger. You can also see a GP.', ['Call Lifeline', {act: 'tel', v: '131114'}]),
      {area: 'mood', acts: [['Call Lifeline 13 11 14', {act: 'tel', v: '131114'}]]})]
  }
  // after "I've talked to someone" the mood alerts stay quiet for a week, unless mood hits the floor three times
  if (state.ack && (fromKey(e) - fromKey(state.ack)) / 864e5 < 7 && days(e, 7).filter(k => k > state.ack && L(k).mood === 1).length < 3) return []
  const ks = days(e, 60).filter(k => L(k).mood !== undefined), last = ks.slice(0, 10), m = last.map(k => L(k).mood)
  const low = m.filter(v => v <= 2).length, vlow = m.filter(v => v === 1).length
  const span = last.length ? Math.round((fromKey(last[0]) - fromKey(last[last.length - 1])) / 864e5) + 1 : 0
  const gap = ks.length ? Math.round((fromKey(e) - fromKey(ks[0])) / 864e5) : 0
  const acts = [['I’ve talked to someone', {act: 'ack'}]]
  if ((low >= 5 && span >= 10) || vlow >= 3) return [Object.assign(I(0, 'alert', `Mood was low on ${low} of your last ${m.length} check-ins`, 'Low mood that lasts two weeks is a reason to see a GP, not to push through. A mental health treatment plan gives Medicare rebates for up to 10 sessions a year.', acts[0]), {area: 'mood', acts})]
  if (gap >= 3 && m[0] <= 2) return [Object.assign(I(0, 'alert', 'Welcome back. Last time, your mood was low', 'Pick up where you are. If low mood has lasted two weeks, see a GP.', acts[0]), {area: 'mood', acts, wb: 1})]
  if (low >= 4 && m.length >= 4) return [Object.assign(I(1, 'fix', `Mood flat or low on ${low} of ${m.length} days`, 'Talking to someone early helps. If it lasts two weeks, see a GP.', acts[0]), {area: 'mood'})]
  return []
}
export function todayNotes(k, n) {
  const l = L(k), r = [], h = slept(k)
  if (l.caf === 2) r.push(Object.assign(I(1, 'fix', `Caffeine after ${n.coffee.txt} today`, `It costs about 45 minutes of sleep on average. Give tonight a longer wind-down, and make tomorrow's last cup by ${n.coffee.txt}.`, null), {area: 'focus'}))
  if (h && h < 7 && (l.energy || 9) <= 2) r.push(Object.assign(I(1, 'fix', `Low energy after ${hm(h)} of sleep`, `Short sleep is the likeliest cause. Tonight: in bed by ${n.bedTxt}, phone down at ${n.phone.txt}.`, null), {area: 'sleep'}))
  if ((l.drinks || 0) > 4) r.push(Object.assign(I(1, 'fix', `${l.drinks} drinks today`, "That is past the 4-a-day line. Water between drinks from here, and keep tomorrow's training light.", null), {area: 'limits'}))
  if (l.protein === 0) r.push(Object.assign(I(2, 'fix', 'Protein missed so far today', `Dinner is the chance: about ${n.meal * 2} g, from meat, fish, eggs, dairy or tofu.`, null), {area: 'fuel'}))
  return r
}
export const TONE_ORDER = {alert: 0, fix: 1, pattern: 2, start: 3, win: 4}
// Every insight for the given areas on day e, most urgent first. home adds the cross-area ones.
export function coach(ids, e, n, home) {
  let out = home || ids.includes('mood') ? safety(e) : []
  if (home || ids.includes('fuel')) {
    const w = waterRule(e)
    if (w) out.push(Object.assign(w, {area: 'fuel'}))
  }
  for (const id of ids) {
    const a = AREA[id]
    let r = a.rules(e, n).map(x => Object.assign(x, {area: id}))
    if (logged(a, e) < 3 && !r.some(x => x.tone === 'start')) r.push(Object.assign(I(6, 'start', `${a.t}: three days to your first read`, a.start, null), {area: id}))
    out = out.concat(r)
  }
  out = out.concat(patterns(e).filter(p => ids.includes(p.area)))
  if (home) {
    // the character line he keeps least, unless one of his areas already covers it
    const w = weakest(e, n), cov = {wake: 'sleep', bed: 'sleep', sleep7: 'sleep', phone: 'sleep', caf: 'focus', out: 'focus', protein: 'fuel', veg: 'fuel', steps: 'train', social: 'people', drinks4: 'limits', dry: 'limits', vice: 'limits', sun: 'looks', skin: 'looks'}
    if (w && w.p < .6 && !ids.includes(cov[w.r.m])) out.push(I(3, 'fix', `“${cfill(w.r.t, n).replace(/\.$/, '')}” held ${w.h.c} of ${w.h.n} days`, 'That is the line he keeps least. Make it smaller for now, or tie it to a cue you meet every day.', ['Open Character', {act: 'go', v: 'character', to: 'c-' + w.kind}]))
  }
  return out.sort((x, y) => x.pri - y.pri || TONE_ORDER[x.tone] - TONE_ORDER[y.tone])
}
// tone -> [status class, label]
export const TONE = {alert: ['a', 'Act now'], fix: ['l', 'Change this'], pattern: ['p', 'Your data'], win: ['w', 'Going well'], start: ['s', 'Start here']}

/* ---------- shared pieces: chart numbers ---------- */
// 14-day bar chart. {need, empty} until three values exist; h is each bar's height in percent.
export function barsModel(vals, o) {
  const k0 = days(key(new Date()), vals.length).pop(), got = vals.filter(v => v != null).length
  if (got < 3) return {need: 3 - got, empty: o.empty || 'days'}
  return {
    k0, got, from: nice(k0, {day: 'numeric', month: 'short'}),
    line: o.line != null ? +(o.line / o.max * 100).toFixed(1) : null,
    bars: vals.map(v => ({
      cls: v == null ? 'none' : o.warn && o.warn(v) ? 'warn' : '',
      h: v == null ? 3 : +Math.max(4, Math.min(100, v / o.max * 100)).toFixed(1)
    }))
  }
}
// Weigh-ins over the 84 days to e, oldest first, and the 7-day average shown above the line.
export function sparkModel(e) {
  const ws = []
  for (let i = 83; i >= 0; i--) {
    const k = key(addDays(fromKey(e), -i)), v = +state.w[k]
    if (v) ws.push({k, v})
  }
  const a = wStats(e)
  return {
    ws, big: a.n ? a.avg.toFixed(1) + ' kg' : '—',
    label: ws.length > 1 ? `Weight over ${ws.length} weigh-ins, ${ws[0].v} to ${ws[ws.length - 1].v} kg` : ''
  }
}
// what a goal ring says in its centre
export function ringTxt(m) { return m ? (m.ring || (m.p >= 1 ? 'Met' : Math.round(m.p * 100) + '%')) : '–' }

/* ---------- weekly review ---------- */
export function reviewDue() {
  const now = new Date(), sun = now.getDay() === 0
  const due = sun ? key(addDays(monday(now), 7)) : key(monday(now)), end = sun ? key(now) : key(addDays(monday(now), -1))
  return {due, end, start: key(addDays(fromKey(end), -6)), sun}
}
// {show: false} when no review is due. Otherwise one ring per area for the reviewed week, the top
// change (if any) and what the buttons do: planId = the plan to rewrite, next = an area to add.
// Every review button also marks the week reviewed (state.reviewed = reviewDue().due).
export function reviewCardModel(n) {
  const R = reviewDue()
  if (state.reviewed >= R.due || state.started > R.start || !state.areas.length) return {show: false, focus: null}
  const rows = state.areas.map(id => {
    const a = AREA[id], x = areaStatus(a, R.end, n)
    return {a, m: x.m, st: x.st, p: x.m ? x.m.p : 0, c: x.m ? x.st.c : 's', txt: ringTxt(x.m)}
  })
  const top = coach(state.areas, R.end, n).find(x => x.tone === 'fix'), next = LIFE.find(a => !state.areas.includes(a.id))
  const planId = top && top.act && top.act[1].act === 'plan' ? top.act[1].id : null
  return {
    show: true, open: !!ui.rvOpen, R, rows, top,
    title: R.sun ? 'Your week' : 'Last week',
    summary: top ? '1 change suggested' : 'All held',
    icon: top ? planId || top.area || 'people' : null,
    planId: top && top.area ? planId || top.area : null,
    planLabel: top && top.area ? ((planId || top.area) === top.area ? 'Rewrite that plan' : 'Plan ' + AREA[planId].t.toLowerCase()) : '',
    next: !top && next ? next : null,
    focus: top ? top.title : null
  }
}

/* ---------- check-in ---------- */
// the areas beyond the core eight add theirs while they are on, and a play started from the
// playbook adds the field that tracks it (extraFields in store.js)
export function ciFields() {
  const f = ['mood', 'energy', 'water'], extra = extraFields()
  for (const id of state.areas) for (const x of AREA[id].fields) if (!f.includes(x)) f.push(x)
  for (const x of state.xf || []) if (FIELDS[x] && !f.includes(x)) f.push(x)
  for (const x of extra) if (!f.includes(x)) f.push(x)
  return ui.allf ? Object.keys(FIELDS).concat(extra.filter(x => !Object.hasOwn(FIELDS, x))) : f
}
export function ciCount(k) {
  const f = ['mood', 'energy'].concat(...state.areas.map(id => AREA[id].fields), state.xf || [], extraFields().filter(x => x !== 'water')).filter((x, i, a) => a.indexOf(x) === i)
  return {c: f.filter(x => L(k)[x] !== undefined).length + (slept(k) ? 1 : 0), n: f.length + 1}
}
// is option `val` of check-in field f selected on day k (vice is a bit set, 0 = none)
export function ciOn(f, k, val) {
  const F = FIELDS[f], v = L(k)[f]
  return F.multi ? (val === 0 ? v === 0 : v !== undefined && (v & val) > 0) : v === val
}
// tap an option: a second tap clears it; multi fields toggle one bit
export function ciSet(f, k, v) {
  const F = FIELDS[f], cur = L(k)[f]
  setL(k, f, F.multi ? (v === 0 ? (cur === 0 ? undefined : 0) : ((cur || 0) ^ v) || 0) : cur === v ? undefined : v)
}
// stepper fields (drinks, water): first tap gives 1 or 0, then 0..30. A field an area declares may
// count in a larger step and to a higher top (FieldDef in engine/areas/base.js: step, max).
export function ciStep(f, k, d) {
  const cur = L(k)[f], F = FIELDS[f] || {}, by = F.step > 1 ? F.step : 1, top = F.max > 0 ? F.max : 30
  setL(k, f, cur === undefined ? (d > 0 ? by : 0) : Math.max(0, Math.min(top, cur + d * by)))
}

/* ---------- view models ---------- */
// The classic Today page (a past day picked in the week strip): what to show above and in the coach list.
export function vTodayModel(n) {
  const today = key(new Date()), sel = ui.day
  const lastK = Object.keys(state.log).filter(k => k < today).sort().pop(), gap = lastK ? Math.round((fromKey(today) - fromKey(lastK)) / 864e5) : 0
  const welcome = gap >= 3 && !L(today).mood && sel === today && !safety(today).some(x => x.tone === 'alert')
  const alert = (sel === today ? safety(today).find(x => x.tone === 'alert') : null) || null
  const rv = alert ? {show: false, focus: null} : reviewCardModel(n)
  const ins = (sel === today ? todayNotes(today, n) : []).concat(coach(state.areas, today, n, 1))
    .filter(x => x.title !== rv.focus && (!alert || x.title !== alert.title))
  // one insight per area unless urgent, then the first win
  const seen = new Set(), top = []
  for (const x of ins) {
    if (x.tone !== 'win' && (x.pri <= 2 || !seen.has(x.area || x.title))) {
      top.push(x)
      seen.add(x.area || x.title)
    }
  }
  const win = ins.find(x => x.tone === 'win')
  if (win) top.push(win)
  return {today, sel, cc: ciCount(sel), gap, welcome, alert, rv, top}
}

// Ring, status line and class for an area tile or row.
export function tileModel(a, e, n) {
  n = n || nums()
  const {lg, m, st, fixes: fx} = areaStatus(a, e, n)
  const line = !m ? (lg >= 3 ? 'No data for this goal yet' : areaToday(a.id, n))
    : m.p >= .85 && fx ? `On track · ${plural(fx, 'tip')}` : fx ? `${plural(fx, 'change')} to make` : st.t
  const cls = !m ? 's' : m.p >= .85 ? st.c : fx ? 'l' : st.c
  return {line, cls, p: m ? m.p : lg >= 3 ? 0 : lg / 3, c: m ? st.c : 's'}
}

export function vAreasModel() {
  const n = nums(), e = key(new Date())
  const on = LIFE.filter(a => state.areas.includes(a.id)), off = LIFE.filter(a => !state.areas.includes(a.id))
  const grp = GROUPS.map(([g, ids]) => [g, off.filter(a => ids.includes(a.id))]).filter(([, l]) => l.length)
  return {n, e, on, grp, note: (wStats(e).n ? `Targets use your 7-day average, ${n.kg.toFixed(1)} kg. ` : '') + 'General information, not medical advice.'}
}

export function vAreaModel(a) {
  const n = nums(), e = key(new Date()), {g, lg, m, st, fixes} = areaStatus(a, e, n)
  return {
    n, e, g, lg, m, st, fixes,
    on: state.areas.includes(a.id),
    ins: coach([a.id], e, n),
    plan: state.plans[a.id] || fill(a.plan, n),
    facts: STATS[a.id] || [],
    ring: {p: m ? m.p : lg >= 3 ? 0 : lg / 3, c: m ? st.c : 's', txt: m ? ringTxt(m) : lg >= 3 ? '–' : lg + '/3'},
    goalTxt: fill(g[1], n),
    now: m ? m.now : lg >= 3 ? 'No data for this goal yet' : `First read in ${3 - lg} ${3 - lg === 1 ? 'day' : 'days'}`,
    // the small status word after `now`, only while the goal is not fully met
    tag: m && m.p < 1 ? st : null
  }
}

// The lift log for ui.day: the saved-session summary, one form row per slot, weekly sets and history.
// hint is engine-authored inline markup (render with <Rich>).
export function liftLogModel() {
  const sel = ui.day, today = key(new Date()), cur = state.lifts[sel] || {}
  const rows = SLOTS.filter(([id]) => cur[id]).map(([id, label]) => {
    const r = cur[id]
    const next = r.reps >= 12 ? `${r.kg ? (r.kg + 2.5) + ' kg × 6–8' : 'add weight'}` : `${r.kg ? r.kg + ' kg × ' : ''}${+r.reps + 1}${r.kg ? '' : ' reps'}`
    return {id, name: r.ex || label, txt: liftTxt(r), next}
  })
  // slots shown up front: logged today, done last session, or missed all week
  const lastK = Object.keys(state.lifts).filter(k => k < sel).sort().pop(), wkLifted = days(key(new Date()), 7).filter(k => state.lifts[k])
  const shown = SLOTS.filter(([id]) => cur[id] || (lastK ? state.lifts[lastK][id] : true) || (wkLifted.length && !wkLifted.some(k => state.lifts[k][id]))).map(s => s[0])
  const slots = SLOTS.map(([id, label, opts]) => {
    const c = cur[id] || {}, hist = liftHist(id).filter(r => r.k < sel), prev = hist[hist.length - 1]
    const last = cur[id] ? Object.assign({k: sel}, cur[id]) : prev, ex = c.ex || state.ex[id] || (last && last.ex) || opts[0]
    const bw = /Pull-up|Push-up/.test(ex)
    const hint = bw && !last ? 'Bodyweight: leave added kg empty and log reps. Add weight once you reach 12.'
      : last ? (cur[id]
        ? `Saved. <b>Next session: ${last.reps >= 12 ? 'add 2.5 kg and drop back to 6 to 8 reps' : `${last.kg ? esc(last.kg) + ' kg for ' : ''}${+last.reps + 1} reps`}.</b>`
        : `Last: ${esc(last.ex || label)} ${esc(liftTxt(last))}, ${nice(last.k, {day: 'numeric', month: 'short'})}. ` + (last.reps >= 12 ? '<b>You hit 12. Add 2.5 kg and drop back to 6 to 8.</b>' : `<b>Beat it: ${+last.reps + 1} reps.</b>`))
        : 'First time: pick a weight you could lift for 8 to 10 clean reps.'
    return {
      id, label, opts, ex, hint, shown: shown.includes(id),
      kgLabel: bw ? 'Added kg' : 'kg',
      kg: c.kg ?? '', kgHint: prev && prev.kg ? (prev.reps >= 12 ? prev.kg + 2.5 : prev.kg) : '',
      reps: c.reps ?? '', repsHint: prev ? prev.reps : '6–12',
      sets: c.sets ?? (last ? last.sets : 3)
    }
  })
  const sets = SLOTS.map(([id, label]) => {
    let c = 0
    for (const k of days(sel, 7)) {
      const r = (state.lifts[k] || {})[id]
      if (r) c += +r.sets || 0
    }
    return {id, label, c, cls: c >= 8 ? 'ok' : c ? '' : 'zero', h: Math.min(100, c / 12 * 100)}
  })
  const hist = Object.keys(state.lifts).sort().reverse().slice(0, 4).map(k => ({
    k, title: nice(k, {weekday: 'long', day: 'numeric', month: 'short'}),
    txt: SLOTS.filter(s => state.lifts[k][s[0]]).map(s => (state.lifts[k][s[0]].ex || s[1]) + ' ' + liftTxt(state.lifts[k][s[0]])).join(' · ')
  }))
  return {
    sel, today, isToday: sel === today,
    title: sel === today ? 'Today’s lifts' : 'Lifts on ' + nice(sel),
    goal: liftGoal(), goalTxt: state.goal, goalEdit: !!(ui.goalEdit || !state.goal),
    editing: !!ui.liftEdit, saved: !!state.lifts[sel],
    rows, slots, sets, hist
  }
}

// 14 days of one character measure. null when the line is not tracked.
// kind 'week': c of 3 sessions; 'days': cells true/false/null (null = no answer); 'empty': nothing logged yet.
export function dots14Model(m, e) {
  const d = CM[m]
  if (!d || m === 'none') return null
  if (d[2]) {
    const h = d[2](e)
    return {kind: 'week', c: h.c, cells: [0, 1, 2].map(i => i < h.c), title: `${h.c} of 3 sessions this week`}
  }
  let c = 0, nn = 0
  const cells = days(e, 14).reverse().map(k => {
    const r = d[1](k)
    if (r === null) return null
    nn++
    if (r) c++
    return !!r
  })
  if (!nn) {
    const fm = {phone: 'phone', caf: 'caf', drinks4: 'drinks', dry: 'drinks', vice: 'vice', protein: 'protein', veg: 'veg', crea: 'crea', out: 'out', social: 'social', steps: 'steps', blocks: 'blocks', sun: 'sun', skin: 'skin'}[m]
    return {kind: 'empty', text: !fm || ciFields().includes(fm) ? 'Not answered yet' : 'Not in your check-in yet'}
  }
  return {kind: 'days', c, n: nn, cells, title: `Held ${c} of ${nn} logged days`}
}

"use strict";
const LS = "peak-system-v1";
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2, "0");
const key = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());   // local date, never UTC
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fromKey = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const monday = d => addDays(d, -((d.getDay() + 6) % 7));
const nice = (k, o) => fromKey(k).toLocaleDateString(undefined, o || {weekday: "short", day: "numeric", month: "short"});
const H = Object.fromEntries(HABITS.map((h, i) => [h.id, Object.assign(h, {rank: i + 1})]));
const VLABEL = {w: "Holds up", l: "Partly", s: "Doesn\u2019t hold up", a: "Harmful"};
const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg>';
const CHEV = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7.5l5 5 5-5"/></svg>';
const TIME = /^\d\d:\d\d$/;
const sum = a => a.reduce((x, y) => x + y, 0);
const avg = a => a.length ? sum(a) / a.length : 0;
const sg = d => (d >= 0 ? "+" : "\u2212") + Math.abs(d).toFixed(2);
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

/* ---------- check-in fields ---------- */
const FIELDS = {
  mood:    {t: "Mood", o: [[1, "Low"], [2, "Flat"], [3, "OK"], [4, "Good"], [5, "Great"]]},
  energy:  {t: "Energy", o: [[1, "Drained"], [2, "Low"], [3, "OK"], [4, "Good"], [5, "Sharp"]]},
  phone:   {t: "Phone down by {phone}", o: [[1, "Yes"], [0, "No"]]},
  train:   {t: "Training", o: [["rest", "Rest"], ["lift", "Lifted"], ["cardio", "Cardio"], ["sport", "Sport"]]},
  steps:   {t: "Steps", o: [[1, "Under 5k"], [2, "5\u20137k"], [3, "7\u201310k"], [4, "10k+"]]},
  protein: {t: "Protein, about {p} g", o: [[0, "Missed"], [1, "Close"], [2, "Hit"]]},
  veg:     {t: "Veg and fruit serves", o: [[0, "0\u20131"], [1, "2\u20133"], [2, "4\u20135"], [3, "6+"]]},
  crea:    {t: "Creatine", o: [[1, "Taken"], [0, "Not today"]]},
  caf:     {t: "Last caffeine", o: [[0, "None"], [1, "By {coffee}"], [2, "After {coffee}"]]},
  out:     {t: "Daylight outdoors", o: [[0, "None"], [1, "Under 30 min"], [2, "30 min+"]]},
  social:  {t: "Time with people", o: [[0, "None"], [1, "Message or call"], [2, "In person"]]},
  stress:  {t: "Stress", o: [[1, "Low"], [2, "Some"], [3, "High"]]},
  drinks:  {t: "Standard drinks", step: 1},
  vice:    {t: "Nicotine, cannabis or betting", multi: 1, o: [[0, "None"], [1, "Nicotine"], [4, "Cannabis"], [2, "Betting"]]},
  blocks:  {t: "Focus blocks", o: [[0, "None"], [1, "One"], [2, "Two+"]]},
  sun:     {t: "Sunscreen", o: [[0, "UV under 3"], [1, "SPF on"], [2, "Skipped"]]},
  skin:    {t: "Cleanse and moisturise", o: [[1, "Done"], [0, "Skipped"]]}
};

/* ---------- life areas: goal presets, coaching rules, evidence ---------- */
const I = (pri, tone, title, body, act) => ({pri, tone, title, body, act});
const planAct = a => [state.plans[a] ? "Planned \u2713 \u00b7 Edit" : "Make a plan", `data-act="plan" data-id="${a}"`];
const LIFE = [
 {id: "sleep", t: "Sleep", sub: "7 to 9 hours, same times every day", fields: ["phone", "caf"], lib: {c: 1},
  plan: "If it is {phone}, then my phone goes on the charger outside the bedroom",
  start: "Tick Wake up and In bed on Today. Three nights gives a first read.",
  learn: () => H.sleep.pts.concat(H.phone.pts.slice(0, 2)),
  goals: [
   ["regular", "In bed on time, 6 nights a week", e => { const b = days(e, 7).map(k => state.sleep[k]).filter(s => s && TIME.test(s.b || "")); if (b.length < 3) return null; const c = b.filter(s => Math.abs(dMin(s.b, state.profile.bed)) <= 30).length, pl = b.filter(s => s.p).length; return {p: Math.min(1, c / 6), now: c + " of " + b.length + " nights on time" + (pl ? ` (${pl} as planned)` : ""), ring: c + "/" + b.length}; }],
   ["avg", "Average 7.5 hours a night", e => { const s = sleepStats(e); return s.n < 3 ? null : {p: Math.min(1, s.avg / 7.5), now: hm(s.avg) + " average"}; }],
   ["phone", "Phone down on time 6 nights a week", e => cnt(e, "phone", v => v === 1, 6, (c, n) => c + " of " + n + " nights")]],
  rules: (e, n) => { const s = sleepStats(e), r = [];
    if (s.n >= 3 && s.avg < 7) { const t = clock(n.bed, 20); r.push(I(1, "fix", `Sleep is short: ${hm(s.avg)} a night`, "Two weeks at 6 hours impaired thinking as much as two nights without sleep, and people barely felt it. Move lights-out 20 minutes earlier this week.", [`Set bedtime to ${t.txt}`, `data-act="bed" data-v="${t.hhmm}"`])); }
    if (s.nb >= 4 && s.spread > 60) { const late = days(e, 14).filter(k => { const b = state.sleep[k]; return b && TIME.test(b.b || "") && dMin(b.b, n.bed) > 60; }), wk = late.filter(k => [0, 6].includes(fromKey(k).getDay())), drunk = late.filter(k => (prevL(k).drinks || 0) >= 3);
      if (late.length >= 2 && wk.length >= late.length * .6 && drunk.length >= 2) r.push(I(1, "fix", `Weekend drinking is pushing bedtime late`, `${drunk.length} of your ${late.length} late nights in two weeks came after 3 or more drinks. Pick your number before Friday: if offered a fifth drink, switch to water.`, [state.plans.limits ? "Planned \u2713 \u00b7 Edit" : "Plan Friday", 'data-act="plan" data-id="limits"']));
      else if (late.length >= 2 && wk.length >= late.length * .6) r.push(I(1, "fix", `Weekend nights push bedtime late`, `${late.length} of your late nights in two weeks were Friday or Saturday. Keep Saturday and Sunday wake-up within an hour of ${clock(state.profile.wake, 0).txt}.`, planAct("sleep")));
      else r.push(I(2, "fix", `Bedtime swings by ${s.spread} minutes`, "Regular timing predicted health better than duration did. Pick one wake time and keep it on weekends too.", planAct("sleep"))); }
    const late = series(e, 7, "phone").filter(v => v === 0).length;
    if (late >= 3) r.push(I(3, "fix", `Phone up past ${n.phone.txt} on ${late} nights`, "Cutting constant phone access improved attention and wellbeing in a trial of 467 adults. Charge it outside the bedroom.", planAct("sleep")));
    if (s.n >= 4 && s.avg >= 7 && (s.spread === null || s.spread <= 60)) r.push(I(8, "win", `Sleep on track: ${hm(s.avg)}`, "Keep the wake time fixed. Most of what else you are working on depends on this.", null));
    return r; },
  chart: (e, n) => goalOf(AREA.sleep)[0] === "regular" ? bedChart(e, n) : bars(days(e, 14).reverse().map(k => slept(k) || null), {t: "Hours slept, last 14 nights", max: 10, line: 7, lineLab: "7 h", warn: v => v < 7, now: (s => s.n ? hm(s.avg) + " over 14 nights" : "")(sleepStats(e, 14)), empty: "nights"}),
  extra: (e, n) => `${(p => { const at = id => { const x = p.items.find(y => y.id === id); return x ? tclock(x.m) : "\u2013"; }; return `<section class="sec"><header><h2>Tonight</h2><a class="link" href="#character" style="min-height:0">Change times</a></header><div class="facts trio">${fact([at("caf"), "", "last caffeine"], n)}${fact([at("phone"), "", "phone down"], n)}${fact([tclock(p.bedM), "", "in bed"], n)}</div>${p.bedM !== toMin(n.bed) ? `<p class="tiny">Your goal is ${esc(n.bedTxt)}. Tonight is adjusted; see Today for why.</p>` : ""}</section>`; })(dayPlan(n, runKey()))}`},

 {id: "train", t: "Training", sub: "Lifting, cardio, sport and steps", fields: ["train", "steps"], lib: {c: 2},
  plan: "If it is {train} on a training day, then I go straight to the gym",
  start: "Tick Train on Today, or Rest on days off.",
  learn: () => H.lift.pts.concat(H.move.pts.slice(0, 2)),
  goals: [
   ["sessions", "Train 3 or more times a week", e => { const t = trainDays(e), t2 = trainDays(e, 0, 14); return !t2.n ? null : {p: Math.min(1, t.c / 3), now: plural(t.c, "session") + " in 7 days"}; }],
   ["lift3", "Lift 3 times a week", e => { const t = trainDays(e, "lift"), t2 = trainDays(e, 0, 14); return !t2.n ? null : {p: Math.min(1, t.c / 3), now: plural(t.c, "lifting session") + " in 7 days"}; }],
   ["steps", "7,000+ steps on 5 days a week", e => cnt(e, "steps", v => v >= 3, 5, c => plural(c, "day") + " at 7,000+")],
   ["cardio", "Cardio or sport once a week", e => { const t2 = trainDays(e, 0, 14); if (!t2.n) return null; const c = days(e, 7).filter(k => ["cardio", "sport"].includes(L(k).train)).length; return {p: Math.min(1, c), now: plural(c, "cardio or sport day")}; }]],
  rules: (e, n) => { const r = [], td = trainDays(e);
    const lifted = days(e, 7).filter(k => state.lifts[k]); if (lifted.length >= 2) { const miss = SLOTS.filter(([id]) => !lifted.some(k => state.lifts[k][id])); if (miss.length) r.push(I(3, "fix", `No ${miss.map(s => s[1].toLowerCase()).join(" or ")} sets in 7 days`, `Each muscle needs about 10 hard sets a week. Add 3 sets of ${miss[0][2][0]} next session.`, null)); }
    if (td.n >= 4 && td.c < 2) r.push(I(2, "fix", `${plural(td.c, "session")} in the last 7 days`, "About 10 hard sets per muscle a week needs three sessions. Put them in your calendar like appointments.", planAct("train")));
    for (const [id, label] of SLOTS) { const h = liftHist(id); if (liftStalled(h)) { const b = h[h.length - 1]; r.push(I(3, "fix", `${b.ex || label} has stalled at ${liftTxt(b, 1)}`, (wt => wt === "flat" ? "Three sessions without progress, and your weight is flat: under-eating is the likeliest cause. Add calorie-dense foods this week, then add one rep." : wt === "ok" ? "Three sessions without progress, but your weight is rising on target, so food is not the problem. Your program takes 10% off for one cycle, then builds back past it. Protect sleep: a night without sleep cut muscle building by 18% in a small trial." : "Three sessions without progress, and under-eating is the usual cause. Weigh in 4 mornings this week to check, and add one rep next session.")(weightTrend(e)), ["Log a session", 'data-act="go" data-v="train" data-to="k-squat"'])); break; } }
    const ups = SLOTS.map(([id, label]) => { const h = liftHist(id); return h.length >= 2 && score(h[h.length - 1]) > score(h[0]) ? `${h[0].ex || label}: ${liftTxt(h[0], 1)} to ${liftTxt(h[h.length - 1], 1)}` : null; }).filter(Boolean);
    if (ups.length) r.push(I(8, "win", "Your lifts are going up", ups.slice(0, 2).join(". ") + ".", null));
    const low = series(e, 7, "steps").filter(v => v === 1).length;
    if (low >= 3) r.push(I(4, "fix", `Under 5,000 steps on ${low} days`, "Most of the benefit from steps comes by about 7,000 a day. A 10-minute walk after meals also lowers the blood-sugar rise.", null));
    if (trainDays(e, "lift").c && !Object.keys(state.lifts).length) r.push(I(5, "start", "Add weights to get targets", "Enter weight and reps once. Next session, Today shows exactly what to beat.", ["Log a session", 'data-act="go" data-v="train" data-to="k-squat"']));
    return r; },
  chart: e => { const v = days(e, 14).reverse().map(k => { const t = L(k).train; return state.lifts[k] || t === "lift" ? "k-lift" : t === "cardio" || t === "sport" ? "k-cardio" : t === "rest" ? "k-rest" : null; });
    return v.filter(Boolean).length < 3 ? "" : `<section class="sec"><div class="card pad"><div class="ch-h"><span class="tiny">Last 14 days</span><span class="small"><b>${plural(trainDays(e, 0, 14).c, "session")}</b></span></div><div class="days14">${v.map(x => `<i class="${x || "none"}"></i>`).join("")}</div><div class="ch-x tiny"><span class="lg"><i class="k-lift"></i>Lifted <i class="k-cardio"></i>Cardio or sport <i class="k-rest"></i>Rest</span><span>Today</span></div></div></section>`; },
  extra: e => strengthChart(e) + liftLog()},

 {id: "fuel", t: "Food", sub: "Enough protein and real food to grow", fields: ["protein", "veg", "crea"], lib: {c: 3}, weight: 1,
  plan: "If I sit down to a meal, then it has a palm-sized protein food on the plate",
  start: "Weigh in each morning and tick your meals on Today.",
  learn: () => H.eat.pts.concat(H.food.pts.slice(0, 2), H.creatine.pts.slice(0, 1)),
  goals: [
   ["gain", "Gain 0.25 to 0.5% of weight a week", e => { const a = wStats(e), b = wStats(key(addDays(fromKey(e), -7))); if (a.n < 4 || b.n < 4) return null; const d = a.avg - b.avg, lo = a.avg * .0025, hi = a.avg * .005; return {p: d <= 0 ? 0 : d > hi * 1.6 ? .6 : Math.min(1, d / lo), now: sg(d) + " kg on last week"}; }],
   ["protein", "Hit protein 6 days a week", e => cnt(e, "protein", v => v === 2, 6, (c, n) => c + " of " + n + " days")],
   ["veg", "4+ serves of veg and fruit every day", e => cnt(e, "veg", v => v >= 2, 0, (c, n) => c + " of " + n + " days")]],
  rules: (e, n) => { const r = [], pp = series(e, 7, "protein"), lowP = pp.length >= 3 && pp.filter(v => v === 2).length < Math.ceil(pp.length * .6);
    const p = pp; if (p.length >= 3) { const c = p.filter(v => v === 2).length; if (lowP) r.push(I(3, "fix", `Protein hit on ${c} of ${p.length} days`, `${n.protein} g a day is about ${n.meal} g at each of four meals. Easy adds: eggs, milk, Greek yoghurt, tuna, chicken.`, null)); }
    const w0 = wStats(e), w1 = wStats(key(addDays(fromKey(e), -7))), w2 = wStats(key(addDays(fromKey(e), -14)));
    if (w0.n >= 4 && w1.n >= 4) { const d1 = w0.avg - w1.avg, d0 = w2.n >= 4 ? w1.avg - w2.avg : null, lo = w0.avg * .0025, hi = w0.avg * .005;
      if (d1 < lo * .5 && d0 !== null && d0 < lo * .5) r.push(I(2, "fix", "Weight flat two weeks running", "For a lean lifter, under-eating is the likeliest reason for slow progress. Add full-cream milk, nuts, cheese, olive oil or a smoothie to meals you already eat.", null));
      else if (d1 > hi * 1.6 && d0 !== null && d0 > hi * 1.6 && weekNo() >= 3 && !creaRecent()) r.push(I(3, "fix", "Gaining fast two weeks running", "A bigger surplus mostly added fat in a small trial. Ease off one extra and check again next week.", null));
      else if (d1 >= lo * .5 && d1 <= hi * 1.6 && !lowP) r.push(I(8, "win", `Weight on target: ${sg(d1)} kg this week`, `The aim is +${lo.toFixed(2)} to +${hi.toFixed(2)} kg a week. Keep eating the way you are.`, null)); }
    else r.push(I(5, "start", "Weigh in 4 mornings a week", "Same scale, after the toilet, before food. The coach compares weekly averages, never single days.", ["Add today\u2019s weight", 'data-act="go" data-v="today" data-to="l-w"']));
    const v = series(e, 7, "veg").filter(x => x <= 1).length; if (v >= 3) r.push(I(4, "fix", `Veg and fruit low on ${v} days`, "Most men your age miss magnesium and fibre, and about 3 extra serves a day gave visibly healthier skin colour within 6 weeks. Add one serve to your next meal.", null));
    return r; },
  chart: e => spark(e),
  extra: (e, n) => { const wk = Object.keys(state.waist || {}).sort(), wl = wk.length ? state.waist[wk[wk.length - 1]] : null, wf = wk.length > 1 ? state.waist[wk[0]] : null;
    return `<section class="sec"><h2>Your targets</h2><div class="facts trio">${fact(["{p}", "g", "protein a day"], n)}${fact([String(n.meal), "g", "at each of 4 meals"], n)}${fact([n.gainLo + "\u2013" + n.gainHi, "g", "gained a week"], n)}</div></section>
    <section class="sec"><header><h2>Waist</h2><span class="tiny">Once a week, under 94 cm</span></header>${ui.waist ? `<form class="card pad wform" data-form="waist"><div class="row"><label class="skip" for="waist">Waist, cm</label><input class="inp num" id="waist" name="waist" type="number" inputmode="decimal" min="50" max="160" step="0.5" placeholder="${wl || "cm"}" style="max-width:120px"><button class="btn ghost sm" type="submit">Save waist</button></div><span class="small muted">${wl ? `Last ${wl} cm${wf != null ? ` \u00b7 ${sg(wl - wf).replace(".00", "")} cm since ${nice(wk[0], {day: "numeric", month: "short"})}` : ""}` : ""}</span></form>` : `<div class="card pad"><span class="small">${wl ? `Last ${wl} cm` : "No waist logged yet"}</span> <button class="link gch" data-act="waist" aria-expanded="false">Log waist</button></div>`}</section>
    <details class="card more"><summary>What men your age miss</summary><div class="list">${NUTRIENTS.map(r => `<div class="nut"><b>${r[0]}</b><span class="num small">${r[2]}</span><span class="small muted">${r[1] === "Most" ? "Most fall short" : r[1].includes("over") ? r[1].replace(" over", "") + " eat too much" : r[1] + " fall short"}. ${r[3]}.</span></div>`).join("")}</div></details>
    <p class="tiny">Food or body checks feeling compulsive? Butterfly <a href="tel:1800334673">1800 33 4673</a></p>`; }},

 {id: "focus", t: "Focus and energy", sub: "Caffeine timing, daylight and attention", fields: ["caf", "out", "blocks"], lib: {c: 4},
  plan: "If it is after {coffee}, then I order decaf or water",
  start: "Tick Get outside and Last caffeine on Today.",
  learn: () => H.caffeine.pts.slice(0, 2).concat(AREAS[2].pts.slice(0, 2), AREAS[1].pts.slice(0, 2)),
  goals: [
   ["caf", "No caffeine after {coffee}", e => cnt(e, "caf", v => v !== 2, 0, (c, n) => plural(n - c, "late day") + " of " + n)],
   ["out", "Daylight outdoors every day", e => cnt(e, "out", v => v >= 1, 0, (c, n) => c + " of " + n + " days outside")],
   ["energy", "Energy Good or better 5 days a week", e => cnt(e, "energy", v => v >= 4, 5, c => plural(c, "day") + " Good or better")],
   ["blocks", "A focus block on 5 days a week", e => cnt(e, "blocks", v => v >= 1, 5, c => plural(c, "day") + " with a focus block")]],
  rules: (e, n) => { const r = [], late = series(e, 7, "caf").filter(v => v === 2).length;
    if (late >= 2) r.push(I(2, "fix", `Caffeine after ${n.coffee.txt} on ${late} days`, "Caffeine costs about 45 minutes of sleep on average, more than people notice. Make the afternoon one decaf.", planAct("focus")));
    const none = series(e, 7, "out").filter(v => v === 0).length;
    if (none >= 3) r.push(I(3, "fix", `${none} days without daylight outdoors`, "Each extra hour outdoors went with less tiredness and easier waking. Take a 10-minute walk outside after lunch.", null));
    const en = series(e, 7, "energy"), s = sleepStats(e);
    if (en.length >= 4 && avg(en) < 3 && s.n >= 3 && s.avg >= 7) r.push(I(3, "fix", "Energy low despite enough sleep", "Check caffeine timing and daylight first. If tiredness lasts more than two weeks, see a GP.", ["When to see a GP", 'data-act="go" data-v="care"']));
    if (en.length >= 4 && avg(en) >= 4) r.push(I(8, "win", `Energy is high: ${avg(en).toFixed(1)} of 5`, "Whatever you are doing with sleep, caffeine and daylight is working. Keep it.", null));
    return r; },
  chart: e => bars(days(e, 14).reverse().map(k => L(k).energy ?? null), {t: "Energy, last 14 days", max: 5, line: 4, lineLab: "Good", empty: "check-ins", warn: v => v <= 2, now: (a => a.length ? avg(a).toFixed(1) + " of 5" : "")(series(e, 14, "energy"))})},

 {id: "mood", t: "Mood and stress", sub: "How you feel, and what to do when it dips", fields: ["stress"], lib: {c: 4},
  plan: "If stress is high, then I do 5 minutes of slow breathing before bed",
  start: "Close each day with a line on how it went.",
  learn: () => ["<b>People with stronger social relationships</b> had 50% higher odds of survival across 148 studies.",
    "Exercise treats depression about as well as therapy in pooled trials (low to moderate certainty). Use it alongside a GP, not instead.",
    "<b>For stress</b>, exercise had the largest effect of the methods compared, then mindfulness and slow breathing at a small-to-moderate size.",
    "People spending 120 minutes or more a week in nature were more likely to report good health (19,806 people).",
    "Self-reliance was the masculine norm most strongly tied to depressive symptoms in 14,516 Australian males.",
    "Low mood, anxiety or loss of interest for two weeks or more is a reason to see a GP."],
  goals: [
   ["mood", "Mood good or better 4 days a week", e => cnt(e, "mood", v => v >= 4, 4, c => plural(c, "good day"))],
   ["stress", "High stress 1 day a week or fewer", e => { const a = series(e, 7, "stress"); if (a.length < 3) return null; const c = a.filter(v => v === 3).length; return {p: c <= 1 ? 1 : Math.max(0, 1 - (c - 1) / 3), now: plural(c, "high-stress day")}; }]],
  rules: e => { const r = [];
    const hi = series(e, 7, "stress").filter(v => v === 3).length;
    if (hi >= 3) r.push(I(3, "fix", `High stress on ${hi} days`, "Exercise had the largest stress-reduction effect of the methods compared, then mindfulness and slow breathing. Try 5 minutes of slow breathing tonight.", null));
    const m = series(e, 7, "mood"); if (m.length >= 4 && avg(m) >= 4) r.push(I(8, "win", `Mood is good: ${avg(m).toFixed(1)} of 5`, "Keep what is in your week now: training, people and daylight.", null));
    return r; },
  chart: e => bars(days(e, 14).reverse().map(k => L(k).mood ?? null), {t: "Mood, last 14 days", max: 5, line: 4, lineLab: "Good", empty: "check-ins", warn: v => v <= 2, now: (a => a.length ? avg(a).toFixed(1) + " of 5" : "")(series(e, 14, "mood"))}),
  extra: e => (series(e, 7, "mood").filter(v => v <= 2).length >= 2 ? `<section class="sec"><header><h2>Talk to someone</h2><a class="link" href="#care" style="min-height:0">All support</a></header><div class="card list">${HELPLINES.filter(r => /Lifeline|MensLine|headspace/.test(r[0])).map(helpRow).join("")}</div></section>` : `<a class="card prow" href="#care">${icon("mood", "ic sm")}<span><b>Talk to someone</b><span class="small muted">Free, 24 hours: Lifeline 13 11 14</span></span>${icon("arrow", "ic xs")}</a>`)},

 {id: "people", t: "People", sub: "Friends, family and a partner", fields: ["social"], lib: {q: "friend"},
  plan: "If it is Sunday evening, then I message two people to plan something this week",
  start: "Tick Reach out to one person on Today.",
  learn: () => ["<b>People with stronger social relationships</b> had 50% higher odds of survival across 148 studies.",
    "Self-reliance was the masculine norm most strongly tied to depressive symptoms in 14,516 Australian males.",
    "Plans beat intentions: name the day, the place and the person."],
  goals: [
   ["people", "Time with people 4 days a week", e => cnt(e, "social", v => v >= 1, 4, c => plural(c, "day") + " with people")],
   ["inperson", "See someone in person twice a week", e => cnt(e, "social", v => v >= 2, 2, c => plural(c, "day") + " in person")]],
  rules: e => { const r = [], so = series(e, 7, "social"), alone = so.filter(v => v === 0).length, met = so.filter(v => v >= 2).length;
    if (so.length >= 3 && alone >= Math.max(3, so.length - 2)) r.push(I(2, "fix", "Little time with people this week", "Stronger relationships went with better long-term health across 148 studies. Message someone today and plan something specific: a session, a meal, a game.", planAct("people")));
    else if (so.length >= 4 && !met) r.push(I(3, "fix", "No time in person this week", "Messages count, but time together counts more. Pick one person and a day before Friday.", planAct("people")));
    else if (so.length >= 4 && met >= 2) r.push(I(8, "win", `In person on ${plural(met, "day")}`, "Keep the standing plans that made it happen.", null));
    return r; },
  chart: e => bars(days(e, 14).reverse().map(k => L(k).social ?? null), {t: "Time with people, last 14 days", max: 2, line: 1, lineLab: "Some", empty: "days", warn: v => v === 0, now: plural(series(e, 7, "social").filter(v => v >= 1).length, "day") + " in 7"}),
  extra: () => ""},

 {id: "limits", t: "Alcohol and vices", sub: "Drinks, nicotine, cannabis and betting", fields: ["drinks", "vice"], lib: {q: "drink"},
  plan: "If I am offered a fifth drink, then I switch to water",
  start: "Close each day with your drinks, zero included.",
  learn: () => H.limit.pts,
  goals: [
   ["ten", "Under 10 drinks a week, 4 a day at most", e => { const a = series(e, 7, "drinks"); if (a.length < 3) return null; const s = sum(a), m = Math.max(...a); return {p: s <= 10 && m <= 4 ? 1 : Math.min(s ? 10 / s : 1, m ? 4 / m : 1), now: plural(s, "drink") + ", " + m + " most in a day"}; }],
   ["free", "4 alcohol-free days a week", e => cnt(e, "drinks", v => v === 0, 4, c => plural(c, "alcohol-free day"))],
   ["clean", "No nicotine, cannabis or betting", e => { const a = series(e, 7, "vice"); if (a.length < 3) return null; const c = a.filter(v => v > 0).length; return {p: c ? Math.max(0, 1 - c / 3) : 1, now: c ? plural(c, "day") + " with one of them" : "None this week"}; }]],
  rules: e => { const r = [], d = series(e, 7, "drinks");
    if (d.length >= 3) { const s = sum(d), mx = Math.max(...d);
      const big = days(e, 21).filter(k => (L(k).drinks || 0) > 4), byDay = {}; big.forEach(k => { const d = fromKey(k).getDay(); byDay[d] = (byDay[d] || 0) + 1; });
      const rep = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0], DNL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      if (rep && rep[1] >= 2) r.push(I(1, "fix", `Over 4 drinks most ${DNL[rep[0]]}s`, `${rep[1]} of the last 3 ${DNL[rep[0]]}s went past the 4-a-day line. Decide your number before you go out, and alternate with water.`, planAct("limits")));
      else if (s > 10 || mx > 4) r.push(I(2, "fix", `${plural(s, "drink")} in 7 days, ${mx} on your biggest day`, "The guideline is at most 10 a week and 4 on any day. About 12 drinks after training cut muscle protein synthesis by 24 to 37%. Decide your alcohol-free days first.", planAct("limits")));
      else r.push(I(8, "win", `${plural(s, "drink")} this week, within the guideline`, "At most 10 a week and 4 in a day. For under-40s the lowest-risk amount is close to zero.", null)); }
    const vi = series(e, 7, "vice"), nic = vi.filter(v => v & 1).length, bet = vi.filter(v => v & 2).length, can = vi.filter(v => v & 4).length;
    if (can >= 4) r.push(I(2, "fix", `Cannabis on ${can} of 7 days`, "Daily and high-potency use carry most of the risk, and regular use brings a small thinking deficit that fades after 72 hours off. Pick the days you will not use.", planAct("limits")));
    if (nic) r.push(I(2, "fix", `Nicotine on ${plural(nic, "day")}`, "Much of the calm nicotine gives is relief from its own withdrawal. Quitline is free on 13 7848.", ["Copy Quitline number", 'data-act="copy" data-v="13 7848"']));
    if (bet) r.push(I(2, "fix", `Betting on ${plural(bet, "day")}`, "Over 70% of regular online bettors reported harm. BetStop blocks every licensed provider at once. Gambling Help is on 1800 858 858.", ["Copy Gambling Help number", 'data-act="copy" data-v="1800 858 858"']));
    return r; },
  chart: e => { const v = days(e, 14).reverse().map(k => L(k).drinks ?? null); return bars(v, {t: "Standard drinks, last 14 days", max: Math.max(6, ...v.filter(x => x != null)), line: 4, lineLab: "4", empty: "days", warn: x => x > 4, now: plural(sum(series(e, 7, "drinks")), "drink") + " in 7 days"}); },
  extra: () => `<section class="sec"><h2>Free help</h2><div class="card list">${HELPLINES.filter(r => /Quitline|Gambling|Alcohol/.test(r[0])).map(helpRow).join("")}</div></section>`},

 {id: "looks", t: "Skin and looks", sub: "Sunscreen, skin, sleep and build", fields: ["sun", "skin"], lib: {c: 5},
  plan: "If the UV index is 3 or above, then sunscreen goes on before I leave",
  start: "Tick your skin step on Today.",
  learn: () => AREAS[3].pts,
  goals: [
   ["sun", "Sunscreen on every UV 3+ day", e => { const a = series(e, 7, "sun").filter(v => v >= 1); if (a.length < 2) return null; const c = a.filter(v => v === 1).length; return {p: c / a.length, now: c + " of " + a.length + " UV days"}; }],
   ["skin", "Cleanse and moisturise daily", e => cnt(e, "skin", v => v === 1, 0, (c, n) => c + " of " + n + " days")],
   ["sleep7", "7+ hours of sleep a night", e => { const s = sleepStats(e); return s.n < 3 ? null : {p: Math.min(1, s.avg / 7), now: hm(s.avg) + " average"}; }]],
  rules: e => { const r = [], sk = series(e, 7, "sun").filter(v => v === 2).length;
    if (sk >= 2) r.push(I(2, "fix", `Sunscreen skipped on ${sk} UV days`, "Daily sunscreen gave 24% less skin ageing over 4.5 years in an Australian trial. Keep SPF 50 by the door.", planAct("looks")));
    const s = sleepStats(e); if (s.n >= 3 && s.avg < 7) r.push(I(4, "fix", "Short sleep shows on your face", "After a night without sleep, faces were rated less healthy and more tired. Ordinary short sleep has a smaller effect, but it is the cheapest fix here.", ["Open Sleep", 'data-act="go" data-v="sleep"']));
    return r; },
  extra: (e, n) => { const b = n.kg / ((n.cm / 100) ** 2);
    return `<section class="sec"><h2>The routine</h2><div class="facts trio">${fact(["AM", "", "cleanse, moisturise, SPF 50"], n)}${fact(["PM", "", "cleanse, moisturise"], n)}${fact([b.toFixed(1), "BMI", "waist under 94 cm"], n)}</div><details class="card more"><summary>Acne</summary><p class="small muted pad">Benzoyl peroxide with a topical retinoid, given 2 to 3 months. See a GP if it scars or affects your mood.</p></details></section><p class="tiny">Body checks feeling compulsive? Butterfly <a href="tel:1800334673">1800 33 4673</a></p>`; }}
];
const AREA = Object.fromEntries(LIFE.map(a => [a.id, a]));
const GROUPS = [["Body", ["sleep", "train", "fuel", "looks"]], ["Mind", ["focus", "mood", "limits"]], ["Life", ["people"]]];
const youNav = cur => sysNav(cur);
const knowNav = cur => `<div class="knav"><nav class="seg" aria-label="Know">${[["protocol", "Protocol"], ["verdicts", "Claims"], ["care", "Care"]].map(([h, t]) => `<a href="#${h}"${cur === h ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>${cur === "care" ? "" : `<a class="sosmini" href="tel:131114" aria-label="Call Lifeline, 13 11 14">Lifeline 13 11 14</a>`}</div>`;
const HAB_AREA = {sleep: "sleep", phone: "sleep", lift: "train", move: "train", eat: "fuel", food: "fuel", creatine: "fuel", caffeine: "focus", limit: "limits", protect: "looks"};
const SLOTS = [["squat", "Squat", ["Back squat", "Leg press", "Goblet squat"]], ["hinge", "Hinge", ["Romanian deadlift", "Deadlift", "Hip thrust"]],
  ["push", "Push", ["Bench press", "Dumbbell press", "Push-up"]], ["pull", "Pull", ["Barbell row", "Pull-up", "Lat pulldown"]], ["press", "Press", ["Overhead press", "Dumbbell shoulder press"]]];

/* ---------- state ---------- */
const fresh = () => ({v: 3, updated: 0, setup: false, started: key(new Date()), profile: {kg: 70, cm: 180, bed: "23:00", wake: "07:00"}, char: charDefaults(),
  areas: ["sleep"], goals: {}, plans: {}, log: {}, once: [], w: {}, waist: {}, sleep: {}, lifts: {}, ex: {}, done: {}, moved: {}, dismiss: {}, week: {}, goal: "", reviewed: ""});
function normalize(s) {
  const b = fresh(); if (!s || typeof s !== "object") return b;
  const o = Object.assign(b, s), obj = x => x && typeof x === "object" && !Array.isArray(x) ? x : {};
  o.profile = Object.assign(fresh().profile, obj(s.profile));
  for (const k of ["goals", "plans", "log", "w", "waist", "sleep", "lifts", "ex", "done", "moved", "dismiss", "week"]) o[k] = obj(s[k]);
  o.xf = Array.isArray(s.xf) ? s.xf.filter(x => FIELDS[x]) : [];
  o.once = Array.isArray(s.once) ? s.once : [];
  o.exps = Array.isArray(s.exps) ? s.exps.filter(x => x && ["cafnoon", "phoneout", "earlybed", "morninglight", "weekdaydry", "inperson"].includes(x.id) && typeof x.start === "string") : [];
  o.char = normChar(s.char);
  if (o.goals.mood === "people") { o.goals.people = o.goals.people || "people"; delete o.goals.mood; if (o.areas && o.areas.includes("mood") && !o.areas.includes("people") && o.areas.length < 3) o.areas = o.areas.concat("people"); }
  if (!TIME.test(o.profile.wake || "")) o.profile.wake = "07:00";
  if (!Array.isArray(s.areas)) {          // from the habit-list version
    o.areas = [...new Set((Array.isArray(s.focus) ? s.focus : []).map(h => HAB_AREA[h]).filter(Boolean))];
    if (!o.areas.length) o.areas = ["sleep"];
    const old = obj(s.plans); o.plans = {}; for (const [h, a] of Object.entries(HAB_AREA)) if (old[h] && !o.plans[a]) o.plans[a] = old[h];
    for (const [k, ids] of Object.entries(obj(s.days))) if (Array.isArray(ids) && ids.includes("lift")) (o.log[k] = o.log[k] || {}).train = "lift";
  }
  o.areas = o.areas.filter(a => AREA[a]);
  delete o.focus; delete o.days;
  if (s.updated && s.setup === undefined) o.setup = true;
  return o;
}
let state = fresh();
try { const raw = localStorage.getItem(LS); if (raw) state = normalize(JSON.parse(raw)); } catch (e) {}
let ui = {day: key(new Date()), q: "", fv: "", fc: -1, acc: null, all: false, allf: false, to: null};
let remote = null, pushTimer = 0;

function save() {
  state.updated = Date.now();
  const cut = key(addDays(new Date(), -400));
  for (const m of ["log", "w", "sleep", "lifts"]) for (const k of Object.keys(state[m])) if (k < cut) delete state[m][k];
  for (const k of Object.keys(state.log)) if (!Object.keys(state.log[k]).length) delete state.log[k];
  try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) {}
  if (remote) { clearTimeout(pushTimer); pushTimer = setTimeout(push, 700); }
}
async function push() { try { await remote.set(JSON.parse(JSON.stringify(state))); setSync(1); } catch (e) { setSync(0); } }
function setSync(acct) { const el = $("#sync"); if (el) el.textContent = acct ? "Saved to your account" : "Saved on this device"; }
async function connect() {
  try {
    if (!window.claude || !window.claude.use) return;
    const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
    if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    remote = db.collection("data/users/" + id).doc("state");
    const snap = await remote.get(), r = snap.exists ? snap.data() : null;
    if (r && (r.updated || 0) > (state.updated || 0)) { state = normalize(r); try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) {} render(); setSync(1); }
    else if (state.updated) push(); else setSync(1);
  } catch (e) { remote = null; }
}

/* ---------- data helpers ---------- */
const L = k => state.log[k] || {};
function setL(k, f, v) { const o = state.log[k] || (state.log[k] = {}); if (v === undefined) delete o[f]; else o[f] = v; }
function days(e, n) { const a = []; for (let i = 0; i < n; i++) a.push(key(addDays(fromKey(e), -i))); return a; }
function series(e, n, f) { return days(e, n).map(k => L(k)[f]).filter(v => v !== undefined); }
function cnt(e, f, pred, target, fmt) { const a = series(e, 7, f); if (a.length < 3) return null; const c = a.filter(pred).length; return {p: Math.min(1, c / (target || a.length)), now: fmt(c, a.length)}; }
function clock(hhmm, minus) { const [h, m] = hhmm.split(":").map(Number); const t = ((h * 60 + m - minus) % 1440 + 1440) % 1440; return {min: t, txt: fmtTime(t), hhmm: pad(Math.floor(t / 60)) + ":" + pad(t % 60)}; }
function fmtTime(t) { const h = Math.floor(t / 60), m = t % 60; return ((h + 11) % 12 + 1) + ":" + pad(m) + (h < 12 ? " am" : " pm"); }
function wStats(e, span = 7) { const a = days(e, span).map(k => +state.w[k]).filter(Boolean); return {avg: avg(a), n: a.length}; }
function slept(k) { const s = state.sleep[k]; if (!s || !TIME.test(s.b || "") || !TIME.test(s.w || "")) return 0; const m = t => +t.slice(0, 2) * 60 + +t.slice(3); return ((m(s.w) - m(s.b) + 1440) % 1440) / 60; }
const hm = h => Math.floor(h) + " h " + pad(Math.round((h % 1) * 60));
function sleepStats(e, n = 7) { const hs = [], beds = []; for (const k of days(e, n)) { const h = slept(k); if (h) hs.push(h); const s = state.sleep[k]; if (s && TIME.test(s.b || "")) beds.push((+s.b.slice(0, 2) * 60 + +s.b.slice(3) + 720) % 1440); } return {n: hs.length, avg: avg(hs), nb: beds.length, spread: beds.length > 1 ? Math.max(...beds) - Math.min(...beds) : null}; }
function trainDays(e, kind, n = 7) { let c = 0, m = 0; for (const k of days(e, n)) { const t = L(k).train, lifted = !!state.lifts[k]; if (t !== undefined || lifted) m++; if (kind === "lift" ? t === "lift" || lifted : lifted || (t && t !== "rest")) c++; } return {c, n: m}; }
function liftStalled(h) { const ex = h.length && h[h.length - 1].ex, s = h.filter(x => x.ex === ex), l = s.slice(-3); return l.length === 3 && !l.some(x => x.dl) && l.every(x => +x.kg === +l[0].kg) && +l[2].reps <= +l[0].reps; }
function liftHist(id) { return Object.keys(state.lifts).sort().filter(k => state.lifts[k][id] && !state.lifts[k][id].nokg).map(k => Object.assign({k}, state.lifts[k][id])); }
const score = r => r.kg ? r.kg * (1 + r.reps / 30) : r.reps;
const liftTxt = (r, short) => r.nokg ? `${r.sets || 3} \u00d7 ${r.reps}, no weight` : (r.kg ? r.kg + " kg \u00d7 " : "") + r.reps + (r.kg ? "" : " reps") + (!short && r.sets ? " \u00d7 " + r.sets + " sets" : "");
function nums() {
  const p = state.profile, kg = wStats(key(new Date())).avg || +p.kg || 70, cm = +p.cm || 180, bed = TIME.test(p.bed) ? p.bed : "23:00";
  return {kg, cm, bed, bedTxt: clock(bed, 0).txt, protein: Math.round(kg * 1.6), proteinMax: Math.round(kg * 2.2), meal: Math.round(kg * 1.6 / 4),
    gainLo: Math.round(kg * 2.5), gainHi: Math.round(kg * 5), coffee: clock(bed, 540), pre: clock(bed, 780), phone: clock(bed, 30), train: clock(bed, 60)};
}
const fill = (s, n) => s.replace(/\{train\}/g, state.char ? clock(state.char.trainAt, 0).txt : "").replace("{p}", n.protein).replace(/\{coffee\}/g, n.coffee.txt).replace(/\{phone\}/g, n.phone.txt);
function weightTrend(e) { const a = wStats(e), b = wStats(key(addDays(fromKey(e), -7))); if (a.n < 4 || b.n < 4) return null; const d = a.avg - b.avg; return d < a.avg * .00125 ? "flat" : "ok"; }
function weekNo() { return Math.max(1, Math.floor((fromKey(key(new Date())) - fromKey(state.started)) / 6048e5) + 1); }
function creaRecent() { const k = Object.keys(state.log).filter(x => state.log[x].crea === 1).sort()[0]; return !!k && (fromKey(key(new Date())) - fromKey(k)) / 864e5 < 28; }
const goalOf = a => a.goals.find(g => g[0] === state.goals[a.id]) || a.goals[0];
function areaStatus(a, e, n) { const g = goalOf(a), lg = logged(a, e), m = lg < 3 ? null : g[2](e); let st = status(m, lg);
  const fixes = coach([a.id], e, n).filter(x => x.area === a.id && (x.tone === "fix" || x.tone === "alert")).length;

  if (m && fixes && st.c === "w") st = {c: "w", t: "Goal met"}; return {g, lg, m, st, fixes}; }
function status(m, lg) { if (lg !== undefined && lg < 3) return {c: "s", t: `First read in ${3 - lg} ${3 - lg === 1 ? "day" : "days"}`}; if (!m && lg >= 3) return {c: "s", t: "Not enough data for this goal"}; if (!m) return {c: "s", t: "Not enough data"}; return m.p >= .85 ? {c: "w", t: "On track"} : m.p >= .5 ? {c: "l", t: "Getting there"} : {c: "a", t: "Off track"}; }
function logged(a, e) { let c = 0; for (const k of days(e, 7)) { const l = L(k); if ((a.id === "sleep" && slept(k)) || (a.id === "fuel" && state.w[k]) || (a.id === "train" && state.lifts[k]) || a.fields.some(f => l[f] !== undefined) || (a.id === "mood" && l.mood !== undefined) || (a.id === "focus" && l.energy !== undefined)) c++; } return c; }

/* ---------- the coach ---------- */
function compare(e, split, val, min = 6) { const A = [], B = []; for (const k of days(e, 28)) { const s = split(k), v = val(k); if (s == null || v == null) continue; (s ? A : B).push(v); } return A.length >= min && B.length >= min ? {a: avg(A), b: avg(B), n: A.length + B.length} : null; }
const prevL = k => L(key(addDays(fromKey(k), -1)));
function patterns(e) {
  const r = [], s5 = x => x.toFixed(1), add = (area, c, gap, title, body) => { if (c && c.a - c.b >= Math.max(gap, .5)) r.push(Object.assign(I(4, "pattern", title(c), body(c), null), {area})); };
  add("sleep", compare(e, k => slept(k) ? slept(k) >= 7 : null, k => L(k).energy), .4, c => `So far: energy ${s5(c.a)} of 5 after 7+ hours of sleep, ${s5(c.b)} after less`, c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`);
  add("limits", compare(e, k => { const d = prevL(k).drinks; return d === undefined ? null : d === 0 ? true : d >= 3 ? false : null; }, k => L(k).energy, 3), .4, c => `So far: energy ${s5(c.a)} of 5 after a night without drinks, ${s5(c.b)} after 3 or more`, c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`);
  add("train", compare(e, k => { const t = L(k).train; return t === undefined ? (state.lifts[k] ? true : null) : t !== "rest"; }, k => L(k).mood), .4, c => `So far: mood ${s5(c.a)} of 5 on training days, ${s5(c.b)} on rest days`, c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`);
  add("focus", compare(e, k => L(k).out === undefined ? null : L(k).out >= 1, k => L(k).energy), .4, c => `So far: energy ${s5(c.a)} of 5 on days outside, ${s5(c.b)} indoors`, c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`);
  add("people", compare(e, k => L(k).social === undefined ? null : L(k).social >= 1, k => L(k).mood), .4, c => `So far: mood ${s5(c.a)} of 5 on days with people, ${s5(c.b)} without`, c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`);
  add("focus", compare(e, k => { const c = prevL(k).caf; return c === undefined ? null : c !== 2; }, k => slept(k) || null, 2), .3, c => `So far: ${hm(c.a)} of sleep after early caffeine, ${hm(c.b)} after late`, c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`);
  return r;
}
function safety(e) {
  const rk = days(e, 3).find(k => L(k).risk);
  if (rk) return [Object.assign(I(0, "alert", "You mentioned not wanting to be here", "Please talk to someone now. Lifeline is 24 hours on 13 11 14, or call 000 if you are in danger. You can also see a GP.", ["Call Lifeline", 'data-act="go" data-v="care"']), {area: "mood", acts: [["Call Lifeline 13 11 14", 'data-act="tel" data-v="131114"'], ["See all support", 'data-act="go" data-v="care"']]})];
  if (state.ack && (fromKey(e) - fromKey(state.ack)) / 864e5 < 7 && days(e, 7).filter(k => k > state.ack && L(k).mood === 1).length < 3) return [];
  const ks = days(e, 60).filter(k => L(k).mood !== undefined), last = ks.slice(0, 10), m = last.map(k => L(k).mood), low = m.filter(v => v <= 2).length, vlow = m.filter(v => v === 1).length;
  const span = last.length ? Math.round((fromKey(last[0]) - fromKey(last[last.length - 1])) / 864e5) + 1 : 0, gap = ks.length ? Math.round((fromKey(e) - fromKey(ks[0])) / 864e5) : 0;
  const acts = [["See support", 'data-act="go" data-v="care"'], ["I’ve talked to someone", 'data-act="ack"']];
  if ((low >= 5 && span >= 10) || vlow >= 3) return [Object.assign(I(0, "alert", `Mood was low on ${low} of your last ${m.length} check-ins`, "Low mood that lasts two weeks is a reason to see a GP, not to push through. A mental health treatment plan gives Medicare rebates for up to 10 sessions a year. If you have thoughts of suicide, call Lifeline on 13 11 14 or 000 now.", acts[0]), {area: "mood", acts})];
  if (gap >= 3 && m[0] <= 2) return [Object.assign(I(0, "alert", "Welcome back. Last time, your mood was low", "Pick up where you are. If low mood has lasted two weeks, see a GP. If you have thoughts of suicide, call Lifeline on 13 11 14 or 000 now.", acts[0]), {area: "mood", acts, wb: 1})];
  if (low >= 4 && m.length >= 4) return [Object.assign(I(1, "fix", `Mood flat or low on ${low} of ${m.length} days`, "Talking to someone early helps. If it lasts two weeks, see a GP.", acts[0]), {area: "mood"})];
  return [];
}
function todayNotes(k, n) { const l = L(k), r = [], h = slept(k);
  if (l.caf === 2) r.push(Object.assign(I(1, "fix", `Caffeine after ${n.coffee.txt} today`, `It costs about 45 minutes of sleep on average. Give tonight a longer wind-down, and make tomorrow's last cup by ${n.coffee.txt}.`, null), {area: "focus"}));
  if (h && h < 7 && (l.energy || 9) <= 2) r.push(Object.assign(I(1, "fix", `Low energy after ${hm(h)} of sleep`, `Short sleep is the likeliest cause. Tonight: in bed by ${n.bedTxt}, phone down at ${n.phone.txt}.`, null), {area: "sleep"}));
  if ((l.drinks || 0) > 4) r.push(Object.assign(I(1, "fix", `${l.drinks} drinks today`, "That is past the 4-a-day line. Water between drinks from here, and keep tomorrow's training light.", null), {area: "limits"}));
  if (l.protein === 0) r.push(Object.assign(I(2, "fix", "Protein missed so far today", `Dinner is the chance: about ${n.meal * 2} g, from meat, fish, eggs, dairy or tofu.`, null), {area: "fuel"}));
  return r; }
const TONE_ORDER = {alert: 0, fix: 1, pattern: 2, start: 3, win: 4};
function coach(ids, e, n, home) {
  let out = home || ids.includes("mood") ? safety(e) : [];
  for (const id of ids) { const a = AREA[id]; let r = a.rules(e, n).map(x => Object.assign(x, {area: id}));
    if (logged(a, e) < 3 && !r.some(x => x.tone === "start")) r.push(Object.assign(I(6, "start", `${a.t}: three days to your first read`, a.start, null), {area: id}));
    out = out.concat(r); }
  out = out.concat(patterns(e).filter(p => ids.includes(p.area)));
  if (home) { const w = weakest(e, n), cov = {wake: "sleep", bed: "sleep", sleep7: "sleep", phone: "sleep", caf: "focus", out: "focus", protein: "fuel", veg: "fuel", steps: "train", social: "people", drinks4: "limits", dry: "limits", vice: "limits", sun: "looks", skin: "looks"};
    if (w && w.p < .6 && !ids.includes(cov[w.r.m])) out.push(I(3, "fix", `\u201c${cfill(w.r.t, n).replace(/\.$/, "")}\u201d held ${w.h.c} of ${w.h.n} days`, "That is the line he keeps least. Make it smaller for now, or tie it to a cue you meet every day.", ["Open Character", 'data-act="go" data-v="character" data-to="c-' + w.kind + '"'])); }
  return out.sort((x, y) => x.pri - y.pri || TONE_ORDER[x.tone] - TONE_ORDER[y.tone]);
}
const TONE = {alert: ["a", "Act now"], fix: ["l", "Change this"], pattern: ["p", "Your data"], win: ["w", "Going well"], start: ["s", "Start here"]};
function insRow(x, showArea, noPlan) { if (noPlan && x.act && x.act[1].includes('data-act="plan"')) x = Object.assign({}, x, {act: null}); const [c, lab] = TONE[x.tone], [why, todo] = x.tone === "alert" ? ["", x.body] : splitBody(x.body), ar = x.area && AREA[x.area];
  return `<div class="ins ${x.tone}">${ar ? `<span class="ibadge">${icon(x.area)}</span>` : `<span class="ibadge">${icon("people")}</span>`}<div class="ib"><div class="it">${x.tone === "alert" || x.tone === "pattern" ? `<span class="pill ${c}">${lab}</span>` : ""}${showArea && ar ? `<a class="tiny" href="#${x.area}">${esc(ar.t)}</a>` : ""}</div><b>${esc(x.title)}</b><p class="do">${esc(todo)}</p>${why ? `<details class="why"><summary>Why</summary><p class="small muted">${esc(why)}</p></details>` : ""}${x.acts ? `<div class="row">${x.acts.map(a => a[1].includes("data-act=\"tel\"") || (a[1].includes("data-act=\"go\"") && !x.acts.some(b => b[1].includes("data-act=\"tel\""))) ? `<button class="btn sm" ${a[1]}>${esc(a[0])}</button>` : `<button class="btn ghost sm" ${a[1]}>${esc(a[0])}</button>`).join("")}</div>` : x.act ? `<div><button class="btn ghost sm" ${x.act[1]}>${esc(x.act[0])}</button></div>` : ""}</div></div>`; }
/* ---------- shared pieces ---------- */
function bars(vals, o) { const k0 = days(key(new Date()), vals.length).pop(), got = vals.filter(v => v != null).length;
  if (got < 3) return `<p class="note">${3 - got} more ${o.empty || "days"} to draw this chart.</p>`;
  return `<section class="sec"><div class="card pad"><div class="ch-h"><span class="tiny">${esc(o.t)}</span><span class="small"><b>${esc(o.now || "")}</b></span></div>
  <div class="bars" role="img" aria-label="${esc(o.t)}: ${got} entries">${o.line != null ? `<span class="ln" style="bottom:${(o.line / o.max * 100).toFixed(1)}%"><em>${esc(o.lineLab || "")}</em></span>` : ""}${vals.map(v => `<i class="${v == null ? "none" : o.warn && o.warn(v) ? "warn" : ""}" style="height:${v == null ? 3 : Math.max(4, Math.min(100, v / o.max * 100)).toFixed(1)}%"></i>`).join("")}</div>
  <div class="ch-x tiny"><span>${esc(nice(k0, {day: "numeric", month: "short"}))}</span><span>Today</span></div></div></section>`; }
function spark(e) { const ws = []; for (let i = 83; i >= 0; i--) { const v = +state.w[key(addDays(fromKey(e), -i))]; if (v) ws.push([83 - i, v]); }
  const a = wStats(e), b = wStats(key(addDays(fromKey(e), -7)));
  let h = `<section class="sec"><div class="card pad"><div class="ch-h"><span class="tiny">Weight, 7-day average</span></div><p class="big">${a.n ? a.avg.toFixed(1) + " kg" : "\u2014"}</p>`;
  if (ws.length > 1) { const lo = Math.min(...ws.map(x => x[1])) - .3, hi = Math.max(...ws.map(x => x[1])) + .3, x0 = ws[0][0], xs = Math.max(1, 83 - x0), pt = ([x, v]) => [((x - x0) / xs * 296 + 2).toFixed(1), (66 - (v - lo) / (hi - lo) * 60).toFixed(1)];
    h += `<svg class="spark" viewBox="0 0 300 72" preserveAspectRatio="none" role="img" aria-label="Weight over ${ws.length} weigh-ins, ${ws[0][1]} to ${ws[ws.length - 1][1]} kg"><polyline points="${ws.map(w => pt(w).join(",")).join(" ")}"/></svg>`; }
  else h += `<p class="note">Weigh in from the check-in on Today. After two weeks this shows your weekly gain against the target.</p>`;
  return h + `</div></section>`; }
const helpRow = r => `<div class="help"><div><span class="nm">${esc(r[0])}</span><a class="ph" href="tel:${r[1].replace(/\s/g, "")}">${r[1]}</a></div><div class="small muted">${esc(r[2])}</div><div class="hb2"><a class="btn ghost sm" href="tel:${r[1].replace(/\s/g, "")}" aria-label="Call ${esc(r[0])}">Call</a><button class="icb" data-act="copy" data-v="${r[1]}" aria-label="Copy ${esc(r[0])} number" title="Copy number"><svg class="ic sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button></div></div>`;
function goalBar(m, st) { return `<span class="bar ${st.c}"><i style="width:${m ? Math.round(m.p * 100) : 0}%"></i></span>`; }

/* ---------- today ---------- */
function vSetup() {
  const p = state.profile;
  return `<div class="head"><h1>Set up Peak System</h1><p class="muted" style="max-width:56ch">Pick the parts of your life to work on first. Each one gets a goal, a daily check-in and a coach that reads it.</p></div>
  <form class="card pad" data-form="setup">
    <fieldset style="border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:10px"><legend class="field" style="padding:0"><label>Pick two or three areas</label></legend>
      <div class="pick">${LIFE.map(a => `<label><input type="checkbox" name="h" value="${a.id}"${state.areas.includes(a.id) ? " checked" : ""}><span class="ibadge">${icon(a.id)}</span><span><b style="font-weight:600">${esc(a.t)}</b><br><span class="small muted">${esc(a.sub)}</span></span></label>`).join("")}</div>
      <p class="tiny">A few at once works better than everything. Add more later.</p></fieldset>
    <div class="split"><div class="field"><label for="s-kg">Weight, kg</label><input class="inp num" id="s-kg" name="kg" type="number" inputmode="decimal" min="40" max="200" step="0.1" placeholder="optional"></div>
    <div class="field"><label for="s-cm">Height, cm</label><input class="inp num" id="s-cm" name="cm" type="number" inputmode="numeric" min="140" max="220" placeholder="optional"></div>
    <div class="field"><label for="s-bed">Usual bedtime</label><input class="inp num" id="s-bed" name="bed" type="time" value="${esc(p.bed)}" required></div>
    <div class="field"><label for="s-wake">Usual wake time</label><input class="inp num" id="s-wake" name="wake" type="time" value="${esc(p.wake)}" required></div></div>

    <p class="small" id="s-err" role="alert" style="color:var(--bad)" hidden>Pick at least one area to start.</p>
    <div class="row"><button class="btn" type="submit">Start</button><span class="tiny">General information, not medical advice.</span></div></form>`;
}
function reviewDue() { const now = new Date(), sun = now.getDay() === 0;
  const due = sun ? key(addDays(monday(now), 7)) : key(monday(now)), end = sun ? key(now) : key(addDays(monday(now), -1));
  return {due, end, start: key(addDays(fromKey(end), -6)), sun}; }
function reviewCard(n) {
  const R = reviewDue(); if (state.reviewed >= R.due || state.started > R.start || !state.areas.length) return {html: "", focus: null};
  const rows = state.areas.map(id => { const a = AREA[id], x = areaStatus(a, R.end, n); return [a, x.m, x.st]; });
  const top = coach(state.areas, R.end, n).find(x => x.tone === "fix"), next = LIFE.find(a => !state.areas.includes(a.id));
  if (!ui.rvOpen) return {html: `<button class="card rvrow" data-act="rvopen" aria-expanded="false"><span class="rvr">${rows.map(([a, m, st]) => ring(m ? m.p : 0, m ? st.c : "s", icon(a.id, "ic xs"), 32)).join("")}</span><span><b>Review your week</b><span class="tiny">${top ? "1 change suggested" : "All held"}</span></span>${icon("arrow", "ic sm")}</button>`, focus: top ? top.title : null};
  let h = `<section class="card review" aria-label="Weekly review"><header class="ch-h"><h2>${R.sun ? "Your week" : "Last week"}</h2></header>`;
  h += `<div class="rv">${rows.map(([a, m, st]) => `<div class="rvi">${ring(m ? m.p : 0, m ? st.c : "s", `<b class="num rsm">${m ? (m.ring || (m.p >= 1 ? "Met" : Math.round(m.p * 100) + "%")) : "\u2013"}</b>`, 48)}<span class="tn">${esc(a.t)}</span></div>`).join("")}</div>`;
  if (top) h += `<div class="ins fix" style="padding:0"><span class="ibadge">${icon((((top.act || [])[1] || "").match(/data-id="(\w+)"/) || [])[1] || top.area || "people")}</span><div class="ib"><span class="tiny">Next week</span><b>${esc(top.title)}</b></div></div>`;
  h += `<div class="row">${top && top.area ? (pid => `<button class="btn ghost sm" data-act="plan" data-id="${pid}" data-review="1">${pid === top.area ? "Rewrite that plan" : "Plan " + esc(AREA[pid].t.toLowerCase())}</button>`)(((top.act || [])[1] || "").match(/data-act="plan" data-id="(\w+)"/)?.[1] || top.area) : ""}${!top && next ? `<button class="btn sm" data-act="area-on" data-id="${next.id}" data-review="1">Add ${esc(next.t)}</button>` : ""}<button class="btn ghost sm" data-act="reviewed">Keep my plans</button></div></section>`;
  return {html: h, focus: top ? top.title : null};
}
function ciFields() { const f = ["mood", "energy"]; for (const id of state.areas) for (const x of AREA[id].fields) if (!f.includes(x)) f.push(x); for (const x of state.xf || []) if (FIELDS[x] && !f.includes(x)) f.push(x); return ui.allf ? Object.keys(FIELDS) : f; }
function ciRow(f, k, n) { const F = FIELDS[f], v = L(k)[f];
  if (F.step) return `<div class="ci"><span class="cl" id="cl-${f}">${esc(F.t)}</span><div class="stepper" role="group" aria-labelledby="cl-${f}"><button class="sb" data-act="step" data-f="${f}" data-d="-1" aria-label="One fewer drink">\u2212</button><output class="num" aria-live="polite">${v ?? "\u2013"}</output><button class="sb" data-act="step" data-f="${f}" data-d="1" aria-label="One more drink">+</button></div></div>`;
  const on = val => F.multi ? (val === 0 ? v === 0 : v !== undefined && (v & val) > 0) : v === val;
  return `<div class="ci"><span class="cl" id="cl-${f}">${esc(fill(F.t, n))}</span><div class="cs" role="group" aria-labelledby="cl-${f}">${F.o.map(([val, lab]) => `<button class="c" data-act="ci" data-f="${f}" data-v="${val}" aria-pressed="${on(val)}">${esc(fill(lab, n))}</button>`).join("")}</div></div>`; }
function ciCount(k) { const f = ["mood", "energy"].concat(...state.areas.map(id => AREA[id].fields), state.xf || []).filter((x, i, a) => a.indexOf(x) === i); return {c: f.filter(x => L(k)[x] !== undefined).length + (slept(k) ? 1 : 0), n: f.length + 1}; }
function vToday() {
  if (!state.setup) return vSetup();
  if (ui.day === key(new Date()) || ui.day === runKey()) return vRun(nums(), key(new Date()));
  const n = nums(), today = key(new Date()), sel = ui.day, cc = ciCount(sel), nx = sel === today ? nextItem(n) : null;
  const lastK = Object.keys(state.log).filter(k => k < today).sort().pop(), gap = lastK ? Math.round((fromKey(today) - fromKey(lastK)) / 864e5) : 0;
  let h = `<div class="head"><div class="hrow"><h1>${esc(nice(sel, {weekday: "long", day: "numeric", month: "long"}))}</h1><span class="wkchip" title="Habits take about two to five months; ten weeks is a fair first milestone">Week ${weekNo()}<span class="wd10" aria-hidden="true">${Array.from({length: 10}, (_, i) => `<i class="${i < weekNo() ? "on" : ""}"></i>`).join("")}</span></span>${(g => g && !g.miss ? `<a class="wkchip" href="#train">${esc(g.ex)} goal ${Math.round(g.p * 100)}%</a>` : "")(liftGoal())}</div>
    ${sel !== today ? `<p class="muted">Editing a past day · <button class="link" data-act="day" data-k="${today}" style="min-height:0">Back to today</button></p>` : nx ? `<a class="nextl" href="#character">${icon(nx.area, "ic sm")}<span>Next <b>${clock(pad(Math.floor(nx.m / 60)) + ":" + pad(nx.m % 60), 0).txt}</b> \u00b7 ${esc(nx.label)}</span></a>` : ""}</div>`;
  if (gap >= 3 && !L(today).mood && sel === today && !safety(today).some(x => x.tone === "alert")) h += `<p class="note">Welcome back. Pick up where you are: a missed day does not slow a habit down.</p>`;
  const alert = sel === today ? safety(today).find(x => x.tone === "alert") : null;
  if (alert) h += `<section class="card alertc" role="alert">${insRow(alert, 0)}</section>`;
  const rv = alert ? {html: "", focus: null} : reviewCard(n);
  h += `<div class="week" role="group" aria-label="Pick a day">`;
  for (let i = 6; i >= 0; i--) { const d = addDays(new Date(), -i), k = key(d), c = pills(k, n).length;
    h += `<button class="day${k === today ? " today" : ""}" data-act="day" data-k="${k}" aria-pressed="${k === sel}" tabindex="${k === sel ? 0 : -1}" aria-label="${nice(k, {weekday: "long", day: "numeric", month: "long"})}, ${c} logged"><span class="w">${nice(k, {weekday: "short"}).slice(0, 3)}</span><span class="d">${d.getDate()}</span><span class="bar"><i style="width:${Math.min(100, c * 12)}%"></i></span></button>`; }
  h += `</div>` + logCard(n, sel, today) + rv.html;
  if (ui.taps) h += `<section class="sec"><div class="card"><div class="cis">${ciFields().map(f => ciRow(f, sel, n)).join("")}</div></div></section>`;
  h += `<div class="tapsw"><button class="link" data-act="taps" aria-expanded="${!!ui.taps}" style="min-height:0">${ui.taps ? "Hide the tap list" : "Prefer tapping? Show every question"}</button></div>`;
  const ins = (sel === today ? todayNotes(today, n) : []).concat(coach(state.areas, today, n, 1)).filter(x => x.title !== rv.focus && (!alert || x.title !== alert.title)), seen = new Set(), top = [];
  for (const x of ins) if (x.tone !== "win" && (x.pri <= 2 || !seen.has(x.area || x.title))) { top.push(x); seen.add(x.area || x.title); }
  const win = ins.find(x => x.tone === "win"); if (win) top.push(win);
  h += `<section class="sec"><header><h2>Coach</h2></header>${top.length ? `<div class="card list">${insRow(top[0], 0)}${top.length > 1 ? `<details class="moreins"><summary>See ${top.length - 1} more</summary>${top.slice(1).map(x => insRow(x, 1)).join("")}</details>` : ""}</div>` : `<div class="card empty">Log a few days and the coach starts reading your patterns.</div>`}</section>`;
  h += `<section class="sec"><header><h2>Your areas</h2><a class="link" href="#areas" style="min-height:0">All areas</a></header><div class="tiles">${state.areas.map(id => tile(AREA[id], today, n)).join("")}${state.areas.length < 3 ? `<a class="tile add" href="#areas">${ring(0, "s", icon("plus"))}<span class="tn">Add an area</span><span class="tv">Two or three at a time</span></a>` : ""}</div></section>`;
  return h;
}
function areaRow(a, e, n) { return tile(a, e, n); }
/* ---------- areas ---------- */
function vAreas() {
  const n = nums(), e = key(new Date()), p = state.profile, on = LIFE.filter(a => state.areas.includes(a.id)), off = LIFE.filter(a => !state.areas.includes(a.id));
  const grp = GROUPS.map(([g, ids]) => [g, off.filter(a => ids.includes(a.id))]).filter(([, l]) => l.length);
  return youNav("areas") + `<div class="head"><h1>Areas</h1><p class="sub">Work on two or three at a time.</p></div>
  <section class="sec"><header><h2>Working on</h2></header>${on.length ? `<div class="card list">${on.map(a => arow(a, e, n)).join("")}</div>` : `<div class="card empty">Open an area below and choose Work on this.</div>`}</section>
  ${grp.map(([g, l]) => `<section class="sec"><header><h2>${g}</h2></header><div class="card list">${l.map(a => arow(a, e, n)).join("")}</div></section>`).join("")}
  <details class="card more"><summary>Your details</summary><form class="form" data-form="profile">
    <div class="field"><label for="kg">Weight, kg</label><input class="inp num" id="kg" name="kg" type="number" inputmode="decimal" min="40" max="200" step="0.1" value="${esc(p.kg)}"></div>
    <div class="field"><label for="cm">Height, cm</label><input class="inp num" id="cm" name="cm" type="number" inputmode="numeric" min="140" max="220" value="${esc(p.cm)}"></div>
    <div class="field"><label for="bed">Bedtime</label><input class="inp num" id="bed" name="bed" type="time" value="${esc(n.bed)}"></div></form>
    <p class="tiny" style="padding:0 16px 14px">${wStats(e).n ? `Targets use your 7-day average, ${n.kg.toFixed(1)} kg. ` : ""}General information, not medical advice.</p></details>`;
}
function vArea(a) {
  const n = nums(), e = key(new Date()), {g, lg, m, st, fixes} = areaStatus(a, e, n), on = state.areas.includes(a.id), ins = coach([a.id], e, n);
  const plan = state.plans[a.id] || fill(a.plan, n), lib = a.lib.c != null ? `data-c="${a.lib.c}"` : `data-q="${a.lib.q}"`, facts = STATS[a.id] || [];
  let h = `<a class="link back" href="#areas">← All areas</a><div class="ahead"><span class="ibadge lg">${icon(a.id)}</span><h1>${esc(a.t)}</h1></div>`;
  h += `<section class="card pad"><div class="gc">${ring(m ? m.p : lg >= 3 ? 0 : lg / 3, m ? st.c : "s", `<b class="num">${m ? (m.ring || (m.p >= 1 ? "Met" : Math.round(m.p * 100) + "%")) : lg >= 3 ? "\u2013" : lg + "/3"}</b>`, 84)}<div class="gt"><span class="gname">${esc(fill(g[1], n))} <button class="link gch" data-act="gedit" data-id="${a.id}" aria-expanded="${ui.gedit === a.id}">Change</button></span>
    <span class="small"><b>${m ? esc(m.now) : lg >= 3 ? "No data for this goal yet" : `First read in ${3 - lg} ${3 - lg === 1 ? "day" : "days"}`}</b>${m && m.p < 1 ? ` <span class="ts ${st.c}">${st.t}</span>` : ""}</span></div></div>
    ${ui.gedit === a.id ? `<div class="gopts" role="group" aria-label="Choose a goal">${a.goals.map(x => `<button class="c" data-act="setgoal" data-id="${a.id}" data-v="${x[0]}" aria-pressed="${x[0] === g[0]}">${esc(fill(x[1], n))}</button>`).join("")}</div>` : ""}${on ? "" : `<div class="row"><button class="btn sm" data-act="area-on" data-id="${a.id}">Work on this</button></div>`}</section>`;
  if (on) h += `<section class="sec"><header><h2>Coach</h2>${fixes ? `<span class="fx">${fixes} to fix</span>` : ""}</header><div class="card list">${ins.length ? insRow(ins[0], ins[0].area !== a.id, 1) + (ins.length > 1 ? `<details class="moreins"><summary>See ${ins.length - 1} more</summary>${ins.slice(1).map(x => insRow(x, x.area !== a.id, 1)).join("")}</details>` : "") : `<div class="empty">Nothing to change right now.</div>`}</div></section>`;
  if (on) h += ui.pedit === a.id ? `<section class="sec"><h2>Your plan</h2><form class="card pad" data-form="plan" data-id="${a.id}"><label class="tiny" for="plan-${a.id}">If [time or cue], then [action]</label><textarea class="inp ta" id="plan-${a.id}" name="plan" maxlength="160" rows="2">${esc(plan)}</textarea><div class="row"><button class="btn sm" type="submit">Save plan</button><button class="btn ghost sm" type="button" data-act="pedit" data-id="${a.id}">Cancel</button></div></form></section>`
    : `<section class="sec"><header><h2>Your plan</h2><button class="link" data-act="pedit" data-id="${a.id}" style="min-height:0">Edit</button></header><div class="card planc"><span class="ibadge">${icon("arrow")}</span><p>${esc(plan)}</p></div></section>`;
  if (a.chart) h += a.chart(e, n);
  if (a.extra) h += a.extra(e, n);
  h += `<section class="sec"><details class="card more"><summary>The evidence</summary><div class="facts" style="padding:0 16px">${facts.map(s => fact(s, n)).join("")}</div><div class="pad">${pts(a.learn())}<div><button class="link" data-act="lib" ${lib}>Related claims in the Library</button></div></div></details>
    ${on ? `<div><button class="link" data-act="area-off" data-id="${a.id}">Stop working on ${esc(a.t.toLowerCase())}</button></div>` : ""}</section>`;
  return h;
}
function liftLog() {
  const sel = ui.day, today = key(new Date()), cur = state.lifts[sel] || {}, wk = trainDays(sel, "lift").c, mon = monday(fromKey(sel));
  let h = programCard() + `<section class="sec" id="lifts"><header><h2>${sel === today ? "Today\u2019s lifts" : "Lifts on " + esc(nice(sel))}</h2>${sel !== today ? `<button class="link" data-act="day" data-k="${today}" style="min-height:0">Back to today</button>` : ""}</header>
    ${(g => !g ? "" : g.miss ? `<p class="tiny">${esc(g.miss)}</p>` : `<div class="gp"><span class="bar ${g.p >= 1 ? "w" : "l"}"><i style="width:${Math.round(g.p * 100)}%"></i></span><span class="small">${g.p >= 1 ? `${esc(g.ex)} goal reached. Set the next one.` : `${esc(g.ex)}: ${Math.round(g.p * 100)}% of your goal by estimated strength. Latest ${esc(liftTxt(g.best, 1))}`}</span></div>`)(liftGoal())}${ui.goalEdit || !state.goal ? `<form class="row" data-form="goal"><label class="skip" for="goal">Your lifting goal</label><input class="inp" id="goal" name="goal" maxlength="80" placeholder="Lifting goal, e.g. bench 60 kg for 8" value="${esc(state.goal)}" style="flex:1;min-width:200px"><button class="btn ghost sm" type="submit">Save goal</button></form>` : `<p class="small muted">Goal: ${esc(state.goal)} <button class="link gch" data-act="goaledit" aria-expanded="false">Edit</button></p>`}
    ${(() => { const cur = state.lifts[sel] || {}, rows = SLOTS.filter(([id]) => cur[id]); if (ui.liftEdit) return "";
      return `<div class="card list liftsum">${rows.length ? rows.map(([id, label]) => { const r = cur[id], nx = r.reps >= 12 ? `${r.kg ? (r.kg + 2.5) + " kg \u00d7 6\u20138" : "add weight"}` : `${r.kg ? r.kg + " kg \u00d7 " : ""}${+r.reps + 1}${r.kg ? "" : " reps"}`; return `<div class="lsr"><span class="ln2">${esc(r.ex || label)}</span><span class="num">${esc(liftTxt(r))}</span><span class="nx">Next ${esc(nx)}</span></div>`; }).join("") : `<div class="empty small">No lifts logged today. Your session is in Your program above.</div>`}<div class="row" style="padding:10px 16px"><button class="btn ghost sm" data-act="liftedit" aria-expanded="false">${rows.length ? "Edit lifts" : "Add lifts here"}</button></div></div>`; })()}
    <form class="card list" data-form="lift">`;
  const fStart = h.lastIndexOf('<form class="card list" data-form="lift">');
  const lastK = Object.keys(state.lifts).filter(k => k < sel).sort().pop(), wkLifted = days(key(new Date()), 7).filter(k => state.lifts[k]), shown = SLOTS.filter(([id]) => cur[id] || (lastK ? state.lifts[lastK][id] : true) || (wkLifted.length && !wkLifted.some(k => state.lifts[k][id]))).map(s => s[0]);
  let more = "";
  for (const [id, label, opts] of SLOTS) {
    const c = cur[id] || {}, hist = liftHist(id).filter(r => r.k < sel), prev = hist[hist.length - 1], last = cur[id] ? Object.assign({k: sel}, cur[id]) : prev, ex = c.ex || state.ex[id] || (last && last.ex) || opts[0];
    const hint = /Pull-up|Push-up/.test(ex) && !last ? "Bodyweight: leave added kg empty and log reps. Add weight once you reach 12." : last ? (cur[id] ? `Saved. <b>Next session: ${last.reps >= 12 ? `add 2.5 kg and drop back to 6 to 8 reps` : `${last.kg ? last.kg + " kg for " : ""}${+last.reps + 1} reps`}.</b>` : `Last: ${esc(last.ex || label)} ${liftTxt(last)}, ${nice(last.k, {day: "numeric", month: "short"})}. ` + (last.reps >= 12 ? `<b>You hit 12. Add 2.5 kg and drop back to 6 to 8.</b>` : `<b>Beat it: ${+last.reps + 1} reps.</b>`)) : "First time: pick a weight you could lift for 8 to 10 clean reps.";
    const rowH = `<div class="lift"><div class="field"><label for="x-${id}">${label}</label><select class="inp" id="x-${id}" name="ex-${id}">${opts.map(o => `<option${o === ex ? " selected" : ""}>${o}</option>`).join("")}</select></div>
      <div class="field"><label for="k-${id}">${/Pull-up|Push-up/.test(ex) ? "Added kg" : "kg"}</label><input class="inp num" id="k-${id}" name="kg-${id}" type="number" inputmode="decimal" min="0" max="500" step="0.5" value="${esc(c.kg ?? "")}" placeholder="${prev && prev.kg ? (prev.reps >= 12 ? prev.kg + 2.5 : prev.kg) : ""}"></div>
      <div class="field"><label for="r-${id}">Reps</label><input class="inp num" id="r-${id}" name="reps-${id}" type="number" inputmode="numeric" min="1" max="50" value="${esc(c.reps ?? "")}" placeholder="${prev ? prev.reps : "6\u201312"}"></div>
      <div class="field"><label for="s-${id}">Sets</label><input class="inp num" id="s-${id}" name="sets-${id}" type="number" inputmode="numeric" min="1" max="10" value="${esc(c.sets ?? (last ? last.sets : 3))}"></div>
      <p class="hint">${hint}</p></div>`;
    if (shown.includes(id)) h += rowH; else more += rowH;
  }
  if (more) h += `<details class="moreins lifts-more"><summary>Add another lift</summary>${more}</details>`;
  h += `<div class="row" style="padding:12px 16px"><button class="btn" type="submit">${state.lifts[sel] ? "Update session" : "Save session"}</button>${state.lifts[sel] ? `<button class="btn ghost" type="button" data-act="dellift">Delete session</button>` : ""}<p class="small" id="lift-err" role="alert" style="color:var(--bad)" hidden>Enter reps for at least one lift.</p></div></form>
    <details class="why"><summary>How to log</summary><p class="small muted">Reps from your best set. Stop 1 to 2 reps short of failure. Full body: all five each session. Upper and lower over four days: push, pull and press on upper days; squat, hinge and one more leg exercise on lower days.</p></details></section>`;
  if (!ui.liftEdit) h = h.slice(0, fStart) + "</section>";
  const sets = SLOTS.map(([id]) => { let c = 0; for (const k of days(sel, 7)) { const r = (state.lifts[k] || {})[id]; if (r) c += +r.sets || 0; } return c; });
  h += `<div class="setsl"><span class="tiny">Sets per muscle, last 7 days (aim for about 10)</span><div class="sbars">${SLOTS.map(([id, label], i) => `<div class="sb1 ${sets[i] >= 8 ? "ok" : sets[i] ? "" : "zero"}"><span class="sbt"><i style="height:${Math.min(100, sets[i] / 12 * 100)}%"></i><em></em></span><span class="tiny">${label}</span><b class="num">${sets[i]}</b></div>`).join("")}</div></div>`;
  const hist = Object.keys(state.lifts).sort().reverse().slice(0, 4);
  if (hist.length) h += `<details class="card more"><summary>Recent sessions</summary><div class="list">${hist.map(k => `<button class="hist" data-act="day" data-k="${k}" style="width:100%"><b style="font-weight:600">${esc(nice(k, {weekday: "long", day: "numeric", month: "short"}))}</b><span class="small muted">${SLOTS.filter(s => state.lifts[k][s[0]]).map(s => esc((state.lifts[k][s[0]].ex || s[1]) + " " + liftTxt(state.lifts[k][s[0]]))).join(" \u00b7 ")}</span></button>`).join("")}</div></details>`;
  return h;
}

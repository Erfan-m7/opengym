/* ---------- simulator: "what if" for his digital twin ----------
   Each scenario moves metrics along a saturating curve, f(t) = 1 - e^(-t/tau), with a low and high
   estimate from the guide and research ranges. Baselines come from his last 14 days. Assumes ~80% follow-through. */
const SIMS = [
  {id: "train3", t: "Train 3× a week", g: "Strong evidence"},
  {id: "train30", t: "Train every day, 30 days", g: "See note"},
  {id: "creatine", t: "Creatine 3–5 g a day", g: "Holds up"},
  {id: "sleep8", t: "Sleep 8 hours", g: "Strong evidence", exp: "earlybed"},
  {id: "protein", t: "Hit protein daily", g: "Holds up"},
  {id: "nodrink", t: "No alcohol", g: "Strong evidence", exp: "weekdaydry"},
  {id: "cafnoon", t: "Caffeine by noon", g: "Holds up", exp: "cafnoon"},
  {id: "light", t: "Morning daylight", g: "Moderate evidence", exp: "morninglight"},
  {id: "steps", t: "8,000 steps a day", g: "Moderate evidence"}
];
const SIM = Object.fromEntries(SIMS.map(s => [s.id, s]));
const sat = (t, tau) => 1 - Math.exp(-t / tau);
function simBase() {
  const e = runKey(), sl = sleepStats(e, 14), en = series(e, 14, "energy"), mo = series(e, 14, "mood"), dr = series(e, 14, "drinks"), cf = series(e, 14, "caf");
  const kg = wStats(e).avg || +state.profile.kg || 70, span = Math.max(7, Math.min(28, Math.round((fromKey(e) - fromKey(state.started)) / 864e5))), sessions = Object.keys(state.lifts).filter(d => d > key(addDays(fromKey(e), -span))).length / (span / 7);
  const e1 = (id, ex, f) => { const h = liftHist(id).filter(r => !ex || r.ex === ex), r = h[h.length - 1]; return r && r.kg ? {v: r.kg * (1 + r.reps / 30), est: 0} : {v: kg * f * 1.25, est: 1}; };
  const lifts = {squat: e1("squat", "Back squat", .5), bench: e1("push", "Bench press", .4), dead: e1("hinge", "Romanian deadlift", .5), ohp: e1("press", "Overhead press", .25)};
  const novice = Object.keys(state.lifts).length < 24;
  return {sleep: sl.n ? sl.avg : 7, sleepN: sl.n, energy: en.length ? avg(en) : 3, enN: en.length, mood: mo.length ? avg(mo) : 3.3, moN: mo.length, drinksWk: dr.length ? sum(dr) / dr.length * 7 : 0, lateCaf: cf.length ? cf.filter(v => v === 2).length / cf.length : .2, kg, sessions, lifts, novice, sys: sysScores(e).total};
}
// projected change at day t: {metric: [lo, hi]} plus the plain-language lines
function simRun(sel, T) {
  const B = simBase(), d = {strength: [0, 0], kg: [0, 0], sleep: [0, 0], energy: [0, 0], mood: [0, 0]}, lines = [], add = (m, lo, hi) => { d[m][0] += lo; d[m][1] += hi; };
  const L0 = linkStats(runKey()), personal = (lv, oc) => L0.shown.find(x => x.lv === lv && x.oc === oc);
  const at = t => { const r = {strength: [0, 0], kg: [0, 0], sleep: [0, 0], energy: [0, 0], mood: [0, 0]}, a = (m, lo, hi) => { r[m][0] += lo; r[m][1] += hi; };
    const training = sel.has("train3") || sel.has("train30"), already = B.sessions >= 2.5;
    if (training) { const G = B.novice ? (already ? [.25, .45] : [.35, .6]) : already ? [.03, .08] : [.2, .4]; a("strength", G[0] * sat(t, 120), G[1] * sat(t, 120)); a("kg", (B.novice ? .2 : .05) * t / 30, (B.novice ? .6 : .3) * t / 30); a("mood", .15 * sat(t, 21), .5 * sat(t, 21)); a("energy", .1 * sat(t, 21), .4 * sat(t, 21)); }
    if (sel.has("train30")) { a("mood", .05 * sat(t, 14), .2 * sat(t, 14)); }
    if (sel.has("creatine")) { a("kg", 1 * sat(t, 10), 2 * sat(t, 10)); if (training) a("strength", .04 * sat(t, 60), .1 * sat(t, 60)); else a("strength", 0, .02 * sat(t, 60)); }
    if (sel.has("protein") && training) { a("strength", .01 * sat(t, 90), .03 * sat(t, 90)); a("kg", .1 * t / 90, .4 * t / 90); }
    if (sel.has("sleep8")) { const gap = Math.max(0, 8 - B.sleep) * .8; a("sleep", gap * .5 * sat(t, 10), gap * sat(t, 10)); const p = personal("sleep", "energy"); if (p) a("energy", p.diff * .5 * sat(t, 10), p.diff * .9 * sat(t, 10)); else if (B.sleep < 7.2) { a("energy", .2 * sat(t, 10), .7 * sat(t, 10)); } a("mood", .1 * sat(t, 14), .4 * sat(t, 14)); if (training) a("strength", 0, .03 * sat(t, 60)); }
    if (sel.has("nodrink") && B.drinksWk > 0) { const f = Math.min(1, B.drinksWk / 10); a("sleep", .05 * f * sat(t, 7), .3 * f * sat(t, 7)); const p = personal("dry", "energy"); a("energy", (p ? p.diff * .3 : .1) * f * sat(t, 7), (p ? p.diff * .7 : .5) * f * sat(t, 7)); a("kg", -B.drinksWk * 100 * t / 7 / 7700 * .9, -B.drinksWk * 100 * t / 7 / 7700 * .4); }
    if (sel.has("cafnoon") && B.lateCaf > 0) { a("sleep", .1 * B.lateCaf * 4 * sat(t, 7) / 4, .75 * B.lateCaf * sat(t, 7)); }
    if (sel.has("light")) { a("energy", 0, .3 * sat(t, 14)); a("sleep", 0, .25 * sat(t, 21)); }
    if (sel.has("steps")) { a("mood", .05 * sat(t, 21), .3 * sat(t, 21)); a("energy", .05 * sat(t, 21), .3 * sat(t, 21)); a("kg", -.4 * t / 30, 0); }
    return r; };
  const end = at(T);
  for (const m of Object.keys(end)) d[m] = end[m];
  // what each choice does, in words
  const tr = sel.has("train3") || sel.has("train30");
  if (sel.has("train3")) lines.push(["train3", B.sessions >= 2.5 ? (B.novice ? "You already train about 3 times a week. This is what keeping it up looks like: early-stage gains stay fast for the first few months, then slow." : "You already train about 3 times a week, so the gain is steady progress on the same plan: a few percent a month.") : `Strength on the main lifts typically rises fastest in the first 3 months, about ${B.novice ? "8 to 13%" : "5 to 10%"} in the first month. Mood and energy lift within 2 to 3 weeks.`]);
  if (sel.has("train30")) lines.push(["train30", (T > 30 ? `After the first 30 days the model assumes 4 lifting days a week. ` : "") + "Lifting hard every day does not build strength faster than 3 to 4 days a week, and raises injury and burnout risk. The model counts 4 lifting days plus walking or easy cardio on the rest: you get the mood boost of daily movement without the cost."]);
  if (sel.has("creatine")) lines.push(["creatine", `${VERDICTS.find(v => v[0] === "Creatine monohydrate")[3]} Expect 1 to 2 kg on the scale in 2 to 4 weeks: water in muscle, not fat.${tr ? "" : " Without training it does very little."}`]);
  if (sel.has("sleep8")) { const p = personal("sleep", "energy"); lines.push(["sleep8", B.sleep >= 7.5 ? `You already average ${hm(B.sleep)}, so more sleep changes little. Keep the times regular.` : p ? `In your own days, 7+ hours goes with ${linkTxt(p)}. The projection uses that.` : "Going from under 7 to about 8 hours usually lifts energy, mood and training recovery within 2 weeks. Even one short night cut muscle building by 18% in a study."]); }
  if (sel.has("protein")) lines.push(["protein", tr ? `About ${nums().protein} g a day adds a little more muscle and strength on top of training. On its own it changes little.` : "Without training, extra protein changes little. Pair it with Train 3× a week."]);
  if (sel.has("nodrink")) lines.push(["nodrink", B.drinksWk ? `You average about ${Math.round(B.drinksWk)} drinks a week. Dropping them saves about ${Math.round(B.drinksWk * 100)} kcal a week and improves sleep quality, especially after heavier nights.` : "You log almost no drinks, so the model shows little change."]);
  if (sel.has("cafnoon")) lines.push(["cafnoon", B.lateCaf ? `Late caffeine on ${Math.round(B.lateCaf * 100)}% of your logged days. Caffeine costs about 45 minutes of sleep on average.` : "You rarely have late caffeine, so little changes."]);
  if (sel.has("light")) lines.push(["light", "Morning light shifts a late body clock earlier; in one trial night owls moved about 2 hours. Effects on energy are smaller and less certain."]);
  if (sel.has("steps")) lines.push(["steps", "About 7,000 to 8,000 steps a day gets most of the health benefit. Weight change is small unless food stays the same."]);
  return {B, d, at, lines};
}
function simChart(R, metric, T) {
  const W = 320, H = 150, P = 28, n = 24, B = R.B, base = {strength: 100, kg: B.kg, sleep: B.sleep, energy: B.energy, mood: B.mood}[metric];
  const val = (t, i) => { const x = R.at(t)[metric][i]; return metric === "strength" ? base * (1 + x) : base + x; };
  const pts = Array.from({length: n + 1}, (_, i) => i * T / n), lo = pts.map(t => val(t, 0)), hi = pts.map(t => val(t, 1)), mid = pts.map((_, i) => (lo[i] + hi[i]) / 2);
  const all = lo.concat(hi, [base]), mn = Math.min(...all), mx = Math.max(...all), pad = (mx - mn) * .15 || (metric === "kg" ? 1 : .5), y0 = mn - pad, y1 = mx + pad;
  const X = i => P + i * (W - P - 8) / n, Y = v => H - 22 - (v - y0) / (y1 - y0) * (H - 34);
  const band = `<polygon class="sb" points="${hi.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).concat(lo.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).reverse()).join(" ")}"/>`;
  const line = `<polyline class="sm" points="${mid.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}"/>`, bl = `<line class="sbl" x1="${P}" x2="${W - 8}" y1="${Y(base).toFixed(1)}" y2="${Y(base).toFixed(1)}"/>`;
  const fmt = v => metric === "strength" ? Math.round(v - 100) + "%" : metric === "kg" ? v.toFixed(1) : metric === "sleep" ? hm(v) : v.toFixed(1);
  return `<svg class="simc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected ${metric} over ${T} days">${bl}${band}${line}<text x="${P}" y="${H - 4}">Now</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">Day ${T}</text><text x="${W - 8}" y="${(Y(mid[n]) - 8).toFixed(1)}" text-anchor="end" class="sv">${({strength: "Strength ", kg: "", sleep: "Sleep ", energy: "Energy ", mood: "Mood "})[metric]}${metric === "strength" ? "+" : ""}${fmt(mid[n])}${metric === "kg" ? " kg" : ""}</text></svg>`;
}
function vSim() {
  if (!state.setup) return vSetup();
  const sel = new Set(ui.sim || ["train3", "creatine"]), T = ui.simT || 90, metric = ui.simM || "strength", R = simRun(sel, T), B = R.B, d = R.d;
  const mid = a => (a[0] + a[1]) / 2, rng = (a, f) => `${f(a[0])} to ${f(a[1])}`;
  const pct = v => (v >= 0 ? "+" : "−") + Math.abs(Math.round(v * 100)) + "%", kgf = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + " kg", hmf = v => (v >= 0 ? "+" : "−") + Math.abs(Math.round(v * 60)) + " min", sc = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1);
  const sq = B.lifts.squat, bn = B.lifts.bench;
  const tiles = [
    ["strength", "Strength", `${pct(d.strength[0])} to ${pct(d.strength[1])}`, `${B.sessions >= 2.5 && (sel.has("train3") || sel.has("train30")) ? "If you keep training: " : ""}Squat ${Math.round(sq.v)} → ${Math.round(sq.v * (1 + mid(d.strength)))} kg, bench ${Math.round(bn.v)} → ${Math.round(bn.v * (1 + mid(d.strength)))} kg (estimated max)${sq.est ? ", from body weight" : ""}`],
    ["kg", "Body weight", rng(d.kg, kgf), `${B.kg.toFixed(1)} kg now`],
    ["sleep", "Sleep", rng(d.sleep, hmf), `${hm(B.sleep)} now${B.sleepN ? "" : " (assumed)"}`],
    ["energy", "Energy", rng(d.energy, sc), `${B.energy.toFixed(1)} of 5 now${B.enN ? "" : " (assumed)"}`],
    ["mood", "Mood", rng(d.mood, sc), `${B.mood.toFixed(1)} of 5 now${B.moN ? "" : " (assumed)"}`]];
  let h = sysNav("simulate") + `<div class="head"><h1>Simulate</h1><p class="sub">Pick changes and see where they could take you. Ranges from research, starting from your numbers.</p></div>`;
  h += twinSection();
  h += `<section class="sec" data-key="pick"><header><h2>Quick model</h2><span class="tiny">${sel.size} chosen</span></header><div class="simchips" role="group" aria-label="Changes to simulate">${SIMS.map(s => `<button class="c" data-act="simtog" data-s="${s.id}" aria-pressed="${sel.has(s.id)}">${esc(s.t)}</button>`).join("")}</div>
    <div class="simrow"><div class="seg2" role="group" aria-label="How long">${[30, 90, 180].map(v => `<button data-act="simh" data-v="${v}" aria-pressed="${T === v}">${v} days</button>`).join("")}</div>
    <label class="skip" for="simsup">A supplement</label><select class="inp" id="simsup" data-simsup><option value="">Check a supplement…</option>${VERDICTS.filter(v => v[2] === 0).map((v, i) => `<option value="${esc(v[0])}"${ui.simSup === v[0] ? " selected" : ""}>${esc(v[0])}</option>`).join("")}</select></div>
    ${ui.simSup ? (v => v ? `<div class="card pad supc v-${v[1]}"><b>${esc(v[0])}</b> <span class="pill ${v[1]}">${VLABEL[v[1]]}</span><p class="small">${esc(v[3])}</p><p class="tiny">${v[1] === "w" ? (v[0] === "Creatine monohydrate" ? "Add it to the simulation above to see the effect." : "A real but modest effect. Not modelled in the chart.") : v[1] === "l" ? "Maybe a small effect for some people. Not modelled." : v[1] === "s" ? "No effect expected. Save the money." : "Not recommended: the risk outweighs any benefit."}</p></div>` : "")(VERDICTS.find(x => x[0] === ui.simSup)) : ""}</section>`;
  if (!sel.size) return h + `<p class="small muted">Choose at least one change.</p>`;
  h += `<section class="sec" data-key="res"><header><h2>By day ${T}</h2><span class="tiny">Likely range</span></header><div class="simtiles">${tiles.map(([m, t, v, s]) => `<button class="simt${metric === m ? " on" : ""}" data-act="simm" data-v="${m}" aria-pressed="${metric === m}"><span class="dl">${t}</span><b class="num">${esc(v)}</b><span class="tiny">${esc(s)}</span></button>`).join("")}</div>
    <div class="card pad simcw">${simChart(R, metric, T)}<p class="tiny">Dashed: where you are now. Green: the likely path, with its range.</p></div></section>`;
  h += `<section class="sec" data-key="why"><header><h2>What changes</h2></header><div class="card list">${R.lines.map(([id, txt]) => `<div class="simw"><b>${esc(SIM[id].t)} <span class="pill w">${esc(SIM[id].g)}</span></b><p class="small">${esc(txt)}</p>${SIM[id].exp && !expActive() ? `<button class="btn ghost sm" data-act="expstart" data-id="${SIM[id].exp}">Try it for 7 days</button>` : ""}</div>`).join("")}</div>
    <p class="tiny">A projection from average research results applied to your numbers, assuming you follow it about 80% of the time. People vary a lot; your own experiments are the real test. Not medical advice.</p></section>`;
  return h;
}

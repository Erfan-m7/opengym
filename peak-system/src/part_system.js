/* ---------- System overview: the whole picture from his own last 7 days ----------
   Scores are simple, stated rules (shown under "How scores work"), never wearable estimates. */
const DOMAINS = [
  {id: "sleep", t: "Sleep", area: "sleep", f: ds => { const h = ds.map(d => slept(d)).filter(Boolean), b = ds.map(d => state.sleep[d]).filter(s => s && TIME.test(s.b || "")).map(s => Math.abs(dMin(s.b, state.profile.bed)) <= 30); if (h.length < 3) return null; return {s: Math.round(Math.min(1, avg(h) / 8) * 60 + (b.length ? b.filter(Boolean).length / b.length : 0) * 40), m: [hm(avg(h)) + " average", `${b.filter(Boolean).length} of ${b.length} nights on time`]}; }},
  {id: "energy", t: "Energy", area: "focus", f: ds => { const a = ds.map(d => L(d).energy).filter(v => v !== undefined); if (a.length < 3) return null; return {s: Math.round(a.reduce((s, v) => s + (v - 1) / 4, 0) / a.length * 100), m: [`${avg(a).toFixed(1)} of 5 average`, `${a.filter(v => v >= 4).length} good days`]}; }},
  {id: "mind", t: "Mind", area: "mood", f: ds => { const a = ds.map(d => L(d).mood).filter(v => v !== undefined), st = ds.map(d => L(d).stress).filter(v => v !== undefined); if (a.length < 3) return null; const ms = a.reduce((s, v) => s + (v - 1) / 4, 0) / a.length, ss = st.length ? 1 - st.filter(v => v === 3).length / st.length : 1; return {s: Math.round((ms * .75 + ss * .25) * 100), m: [`Mood ${avg(a).toFixed(1)} of 5`, st.length ? `${st.filter(v => v === 3).length} high-stress days` : "Stress not logged"]}; }},
  {id: "move", t: "Movement", area: "train", f: ds => { const t = ds.filter(d => state.lifts[d] || (L(d).train && L(d).train !== "rest")).length, logged = ds.filter(d => state.lifts[d] || L(d).train !== undefined).length; if (logged < 3) return null; const miss = t >= 2 ? SLOTS.filter(([id]) => !ds.some(d => state.lifts[d] && state.lifts[d][id])).length : 0; return {s: Math.max(0, Math.round(Math.min(1, t / 3) * 100) - miss * 10), m: [`${plural(t, "session")} this week`, miss ? `${plural(miss, "lift pattern")} missing` : "Target 3"]}; }},
  {id: "food", t: "Nutrition", area: "fuel", f: ds => { const a = ds.map(d => L(d).protein).filter(v => v !== undefined); if (a.length < 3) return null; return {s: Math.round(a.reduce((s, v) => s + v / 2, 0) / a.length * 100), m: [`Protein hit ${a.filter(v => v === 2).length} of ${a.length} days`, `${nums().protein} g a day target`]}; }},
  {id: "focus", t: "Focus", area: "focus", f: ds => { const b = ds.map(d => L(d).blocks).filter(v => v !== undefined), c = ds.map(d => L(d).caf).filter(v => v !== undefined); if (b.length < 3) return null; const bs = b.length ? b.filter(v => v >= 1).length / b.length : null, cs = c.length ? c.filter(v => v !== 2).length / c.length : null, parts = [bs, cs].filter(v => v !== null); return {s: Math.round(avg(parts) * 100), m: [b.length ? `Focus blocks ${b.filter(v => v >= 1).length} of ${b.length} days` : "Focus blocks not logged", c.length ? `Caffeine on time ${c.filter(v => v !== 2).length} of ${c.length}` : ""].filter(Boolean)}; }},
  {id: "people", t: "Connection", area: "people", f: ds => { const a = ds.map(d => L(d).social).filter(v => v !== undefined); if (a.length < 3) return null; return {s: Math.round(Math.min(1, a.filter(v => v >= 1).length / 4) * 100), m: [`${plural(a.filter(v => v >= 1).length, "day")} with people`, `${a.filter(v => v >= 2).length} in person`]}; }},
  {id: "limits", t: "Limits", area: "limits", f: ds => { const a = ds.map(d => L(d).drinks).filter(v => v !== undefined); if (a.length < 3) return null; const s = sum(a), mx = Math.max(...a); return {s: Math.round(Math.min(mx <= 4 ? 1 : .6, s <= 10 ? 1 : 10 / s) * 100), m: [`${plural(s, "drink")} this week`, `${mx} most in a day`]}; }}
];
const SCORE_WORD = s => s >= 80 ? "Strong" : s >= 65 ? "Good" : s >= 50 ? "Fair" : "Low";
const SYS_CACHE = {};
function sysScores(e) {
  const ck = e + "|" + state.updated; if (SYS_CACHE[ck]) return SYS_CACHE[ck];
  const ds = days(e, 7).filter(d => d >= state.started && d <= runKey()), r = {};
  for (const D of DOMAINS) r[D.id] = ds.length ? D.f(ds) : null;
  const vals = Object.values(r).filter(Boolean).map(x => x.s);
  return (SYS_CACHE[ck] = {d: r, total: vals.length >= 2 ? Math.round(avg(vals)) : null, n: vals.length});
}
const weekAgo = (e, w) => key(addDays(fromKey(e), -7 * w));
const SCORE_CLS = s => s >= 65 ? "sg" : s >= 50 ? "sf" : "sl";
function sparkLine(vals, w = 120, h = 28) { const v = vals.map((x, i) => [i, x]).filter(p => p[1] !== null); if (v.length < 2) return ""; const mx = 100, mn = 0, sx = w / (vals.length - 1);
  return `<svg class="spk" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${v.map(([i, x]) => `${(i * sx).toFixed(1)},${(h - 2 - (x - mn) / (mx - mn) * (h - 4)).toFixed(1)}`).join(" ")}"/></svg>`; }
function radar(sc) { const ax = DOMAINS.filter(D => sc.d[D.id]), N = ax.length; if (N < 3) return `<p class="small muted">Needs three areas with a week of data.</p>`;
  const cx = 110, cy = 105, R = 78, pt = (i, f) => [cx + R * f * Math.sin(2 * Math.PI * i / N), cy - R * f * Math.cos(2 * Math.PI * i / N)];
  const rings = [.25, .5, .75, 1].map(f => `<polygon class="rg0" points="${ax.map((_, i) => pt(i, f).map(v => v.toFixed(1)).join(",")).join(" ")}"/>`).join("");
  const shape = `<polygon class="rg1" points="${ax.map((D, i) => pt(i, sc.d[D.id].s / 100).map(v => v.toFixed(1)).join(",")).join(" ")}"/>`;
  const lab = ax.map((D, i) => { const [x, y] = pt(i, 1.22); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${D.t}</text>`; }).join("");
  return `<svg class="radar" viewBox="-24 -6 268 226" role="img" aria-label="Balance: ${ax.map(D => D.t + " " + sc.d[D.id].s).join(", ")}">${rings}${shape}${lab}</svg>`; }
function rhythm(e) { const ds = days(e, 7).reverse(), bars = ds.map(d => { const en = L(d).energy, mo = L(d).mood, sl = slept(d); const b = (v, mx, c) => `<i class="${c}" style="height:${v == null ? 0 : Math.round(Math.min(1, v / mx) * 100)}%"></i>`;
    return `<div class="rcol"><div class="rbars">${b(en, 5, "e")}${b(mo, 5, "m")}${b(sl || null, 9, "s")}</div><span>${nice(d, {weekday: "short"}).slice(0, 2)}</span></div>`; }).join("");
  return `<div class="rhythm" role="img" aria-label="Energy, mood and sleep for the last 7 days">${bars}</div><p class="tiny rleg"><i class="e"></i>Energy <i class="m"></i>Mood <i class="s"></i>Sleep</p>`; }
function sleepPanel(e) { const ds = days(e, 7).reverse(), h = ds.map(d => slept(d)), got = h.filter(Boolean), bt = ds.map(d => state.sleep[d]).filter(s => s && TIME.test(s.b || "")).map(s => dMin(s.b, state.profile.bed));
  if (got.length < 2) return `<p class="small muted">Tick Wake up and In bed on Today to see your week of sleep.</p>`;
  const sd = bt.length > 1 ? Math.sqrt(bt.reduce((s, v) => s + (v - avg(bt)) ** 2, 0) / (bt.length - 1)) : 0;
  return `<div class="kv3"><div><b class="num">${hm(avg(got))}</b><span class="tiny">Average</span></div><div><b class="num">${fmtTime(((toMin(state.profile.bed) + Math.round(avg(bt))) % 1440 + 1440) % 1440)}</b><span class="tiny">Typical bedtime</span></div><div><b class="num">±${Math.round(sd)} min</b><span class="tiny">Bedtime spread</span></div></div>
    <div class="sbars2">${ds.map((d, i) => `<div><i style="height:${h[i] ? Math.round(Math.max(.06, Math.min(1, (h[i] - 4) / 6)) * 100) : 0}%" class="${h[i] && h[i] < 7 ? "lo" : ""}"></i><span>${nice(d, {weekday: "short"}).slice(0, 2)}</span></div>`).join("")}</div>`; }
function vSystem() {
  if (!state.setup) return vSetup();
  const e = runKey(), sc = sysScores(e), prev = sysScores(weekAgo(e, 1)), L0 = linkStats(e), season = state.season || {}, sStart = season.start || key(monday(fromKey(state.started))), wk = Math.min(12, Math.floor((fromKey(e) - fromKey(sStart)) / 6048e5) + 1);
  const daily = Array.from({length: 14}, (_, i) => sysScores(key(addDays(fromKey(e), i - 13))).total), mom0 = Array.from({length: 12}, (_, i) => sysScores(weekAgo(e, 11 - i)).total), first = mom0.findIndex(v => v !== null), mom = first < 0 ? [] : mom0.slice(first), delta = sc.total !== null && prev.total !== null ? sc.total - prev.total : null;
  const prio = (season.prio || []).filter(Boolean), active = (state.exps || []).filter(x => !x.closed).slice(-3).reverse(), past = (state.exps || []).filter(x => x.closed).slice(-3).reverse();
  let h = sysNav("system") + `<div class="sysgrid">`;
  // left: the black panel
  h += `<aside class="syspanel" aria-label="System summary">
    <div class="sp-sec"><span class="sp-l">System score</span><div class="sp-score"><b class="num">${sc.total ?? "–"}</b><small>/100</small></div>${sparkLine(daily, 220, 28)}<span class="sp-d">${delta === null ? (sc.total === null ? "Builds after a week of days" : "First week") : `${delta >= 0 ? "▲ +" : "▼ −"}${Math.abs(delta)} vs last 7 days`}</span></div>
    <div class="sp-sec"><span class="sp-l">Current season</span>${ui.seasonEdit ? `<form class="sp-form" data-form="season"><label class="skip" for="sn">Season name</label><input class="inp" id="sn" name="name" maxlength="40" value="${esc(season.name || "Build momentum")}">${[0, 1, 2].map(i => `<label class="skip" for="sp${i}">Priority ${i + 1}</label><input class="inp" id="sp${i}" name="p${i}" maxlength="60" placeholder="Priority ${i + 1}" value="${esc((season.prio || [])[i] || "")}">`).join("")}<button class="btn sm sp-btn" type="submit">Save</button></form>`
      : `<b class="sp-t">${esc(season.name || "Build momentum")}</b><span class="sp-s">Week ${wk} of 12 · ${esc(nice(sStart, {day: "numeric", month: "short"}))} to ${esc(nice(key(addDays(fromKey(sStart), 83)), {day: "numeric", month: "short"}))}</span>${prio.length ? `<ol class="sp-p">${prio.map(p => `<li>${esc(p)}</li>`).join("")}</ol>` : ""}<button class="sp-link" data-act="seasonedit">${prio.length ? "Edit season" : "Set 3 priorities"}</button>`}</div>
    <div class="sp-sec"><span class="sp-l">Life balance</span>${DOMAINS.map(D => { const x = sc.d[D.id]; return `<div class="sp-bar"><span>${D.t}</span><i><b style="width:${x ? x.s : 0}%"></b></i><em class="num">${x ? x.s : "–"}</em></div>`; }).join("")}</div>
    <div class="sp-sec"><span class="sp-l">Experiments</span><span class="sp-s">${(state.exps || []).length ? `${expActive() ? "1 running" : "None running"} · ${(state.exps || []).filter(x => x.closed || runKey() >= expEnd(x)).length} finished` : "None yet. Start one on Week."}</span></div>
  </aside>`;
  // middle: the human system
  const card = D => { const x = sc.d[D.id]; return `<a class="dom${x ? "" : " na"}" href="#${D.area}"><span class="dl">${D.t}</span>${x ? `<span class="dv"><b class="num">${x.s}</b><small>/100</small></span><span class="dw ${SCORE_CLS(x.s)}">${SCORE_WORD(x.s)}</span>${x.m.map(m => `<span class="dm">${esc(m)}</span>`).join("")}` : `<span class="dm">No data this week</span>`}</a>`; };
  h += `<section class="sysmid card" aria-label="Human system"><header class="sx-h"><h2>Human system</h2><span class="tiny">Last 7 days</span></header>
    <div class="hs">${DOMAINS.slice(0, 4).map(card).join("")}<div class="hs-map${L0.shown.length ? "" : " empty"}">${L0.shown.length ? linkMap(L0) : ""}<p class="tiny hs-cap">${L0.keystone ? `Keystone: <b>${esc(LEVERS[L0.keystone.lv].t)}</b>. It goes with better ${L0.keystone.links.map(x => OUTCOMES[x.oc].t).join(" and ")} in your days.` : L0.shown.length ? "Early signs only. Lines firm up as you run more days." : `No clear links yet (${L0.daysIn} days with energy or mood). Run your days and answer “How do you feel?” and the map draws itself.`}</p></div>${DOMAINS.slice(4).map(card).join("")}</div><div class="hs-exp"><section class="sx"><header class="sx-h"><h2>Experiments</h2>${expActive() ? `<span class="tiny">1 running</span>` : `<a class="more2" href="#week">Start one${icon("arrow", "ic xs")}</a>`}</header>${(state.exps || []).length ? `<table class="xt"><thead><tr><th>Experiment</th><th>Metric</th><th>Result</th><th>Status</th></tr></thead><tbody>${(state.exps || []).slice(-5).reverse().map(x => { const ex = EXP[x.id], r = expResult(x); return `<tr><td>${esc(ex.t)}<span class="tiny">${esc(ex.hyp)}</span></td><td>${ex.metric === "sleepH" ? "Sleep" : ex.metric === "energy" ? "Energy" : "Mood"}</td><td class="num">${esc(expDiffTxt(ex, r.diff))}</td><td><i class="st ${r.status}"></i>${esc(EXP_STATUS[r.status])}</td></tr>`; }).join("")}</tbody></table>` : `<p class="small muted">One change for 7 days, measured against your previous two weeks.</p>`}</section></div></section>`;
  // right: rhythm, sleep, momentum + balance, experiments
  h += `<div class="sysright">
    <section class="card sx"><header class="sx-h"><h2>Energy rhythm</h2><span class="tiny">7 days</span></header>${rhythm(e)}</section>
    <section class="card sx"><header class="sx-h"><h2>Sleep</h2><span class="tiny">7 days</span></header>${sleepPanel(e)}</section>
    ${sinceCard(e)}
    <div class="sx2"><section class="card sx"><header class="sx-h"><h2>Momentum</h2><span class="tiny">${mom.length || 1} ${mom.length === 1 ? "week" : "weeks"}</span></header>${mom.length >= 2 ? sparkLine(mom, 200, 56) : `<p class="small muted">The line starts after your second week.</p>`}</section>
      <section class="card sx"><header class="sx-h"><h2>Balance</h2></header>${radar(sc)}</section></div>
    ${L0.shown.length ? `<section class="card sx"><header class="sx-h"><h2>Links in your data</h2><span class="tiny">Goes with, not causes</span></header>${L0.shown.length ? `<div class="lklist">${linkRows(L0.shown).slice(0, 5).map(x => `<div class="lkr"><span><b>${esc(x.lbl || LEVERS[x.lv].t)}</b> → ${esc(OUTCOMES[x.oc].t)}</span><span class="small muted">${esc(linkTxt(x))} · ${x.nA}+${x.nB} days · ${linkStrength(x)}</span></div>`).join("")}</div>` : `<p class="small muted">Nothing clear yet. Most people see first links after two to three weeks of mornings.</p>`}</section>` : ""}

    <details class="card more"><summary>How scores work</summary><p class="small muted pad">Each score uses only what you logged in the last 7 days. Sleep: hours toward 8 and nights in bed on time. Energy and Mind: your 1 to 5 answers. Movement: sessions toward 3. Nutrition: protein days. Focus: focus blocks and caffeine timing. Connection: days with people toward 4. Limits: the 10-a-week, 4-a-day guideline. A score needs 3 days of data. The system score is their average. Links compare your days with and without a habit, within weekdays and within weekends; they show what goes together, not what causes what.</p></details>
  </div></div>`;
  return h;
}
const sysNav = cur => `<nav class="seg" aria-label="System">${[["system", "Overview"], ["simulate", "Simulate"], ["character", "Him"], ["areas", "Areas"]].map(([hh, t]) => `<a href="#${hh}"${cur === hh ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;
// the look back: first two weeks against the last two, plus lift progress
function sinceCard(e) {
  const span = Math.round((fromKey(e) - fromKey(state.started)) / 864e5); if (span < 21) return "";
  const first = Array.from({length: 14}, (_, i) => key(addDays(fromKey(state.started), i))), last = days(e, 14);
  const m = (ds, f) => { const a = ds.map(f).filter(v => v !== null && v !== undefined); return a.length >= 4 ? avg(a) : null; };
  const rows = [["Sleep", d => slept(d) || null, hm, v => (v >= 0 ? "+" : "−") + Math.round(Math.abs(v) * 60) + " min", 1],
    ["Energy", d => L(d).energy, v => v.toFixed(1), v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1), 1],
    ["Mood", d => L(d).mood, v => v.toFixed(1), v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1), 1],
    ["Drinks a week", d => L(d).drinks, v => (v * 7).toFixed(0), v => (v >= 0 ? "+" : "−") + Math.abs(v * 7).toFixed(0), -1]]
    .map(([t, f, fmt, dfmt, good]) => { const a = m(first, f), b = m(last, f); return a === null || b === null ? null : {t, a: fmt(a), b: fmt(b), d: dfmt(b - a), up: (b - a) * good > 0.0001, down: (b - a) * good < -0.0001}; }).filter(Boolean);
  const lifts = SLOTS.map(([id]) => { const h = liftHist(id).filter(r => r.kg); if (h.length < 2) return null; const by = {}; for (const r of h) (by[r.ex] = by[r.ex] || []).push(r); const best = Object.values(by).sort((p, q) => q.length - p.length)[0]; if (best.length < 2) return null; const a = score(best[0]), b = score(best[best.length - 1]); return {t: best[0].ex, a: Math.round(a) + " kg", b: Math.round(b) + " kg", d: (b >= a ? "+" : "−") + Math.abs(Math.round((b / a - 1) * 100)) + "%", up: b > a, down: b < a}; }).filter(Boolean);
  const kept = (state.exps || []).filter(x => x.kept).map(x => EXP[x.id].t);
  if (!rows.length && !lifts.length) return "";
  const row = r => `<div class="snr"><span>${esc(r.t)}</span><span class="num muted">${esc(r.a)}</span><span class="num">${esc(r.b)}</span><b class="num ${r.up ? "up" : r.down ? "dn" : ""}">${esc(r.d)}</b></div>`;
  return `<section class="card sx" data-key="since"><header class="sx-h"><h2>Since you started</h2><span class="tiny">First 2 weeks vs last 2</span></header>
    <div class="snr snh"><span></span><span class="tiny">Then</span><span class="tiny">Now</span><span class="tiny">Change</span></div>${rows.map(row).join("")}${lifts.length ? `<div class="snr snh"><span class="tiny">Estimated max</span></div>${lifts.map(row).join("")}` : ""}
    ${kept.length ? `<p class="tiny">Kept from experiments: ${kept.map(esc).join(", ")}.</p>` : ""}</section>`;
}

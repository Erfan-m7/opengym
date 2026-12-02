/* ---------- Week: the scorecard, next week's plan (prefilled), the review ---------- */
const AREA_STEPS = {sleep: ["wake", "phone", "bed"], train: ["train"], fuel: ["breakfast", "lunch", "dinner"], focus: ["focus", "out", "caf"], mood: ["out"], people: ["social"], limits: ["drinks"], looks: ["skin"]};
// how an area went on one day: null (nothing asked or in the future), else 0..1
function areaDay(id, dk, n) {
  if (dk > runKey() || dk < state.started) return null;
  const l = L(dk);
  if (id === "mood") return l.mood === undefined ? null : l.mood >= 4 ? 1 : l.mood === 3 ? .5 : 0;
  if (id === "limits") return l.drinks === undefined ? null : l.drinks <= 4 && !(l.vice > 0) ? 1 : 0;
  if (id === "fuel" && l.protein !== undefined) return l.protein === 2 ? 1 : l.protein === 1 ? .5 : 0;
  if (id === "people" && l.social !== undefined) return l.social >= 2 ? 1 : l.social === 1 ? .5 : 0;
  const ids = (AREA_STEPS[id] || []).filter(s => dayPlan(n, dk).items.some(x => x.id === s));
  if (!ids.length) return null;
  const st = ids.map(s => stepState(dk, s)), d = st.filter(x => x === "d").length, any = st.some(x => x);
  return !any && dk < runKey() ? 0 : !any ? null : d / ids.length;
}
function vWeek() {
  if (!state.setup) return vSetup();
  const n = nums(), k = runKey(), mon = monday(fromKey(k)), mk = key(mon), ks = Array.from({length: 7}, (_, i) => key(addDays(fromKey(k), i - 6))), W = (state.week = state.week || {})[mk] || {};
  let c = 0, t = 0; for (const dk of ks) { if (dk > k || dk < state.started) continue; const s = dayScore(dk, n); c += s.c; t += s.n; }
  const DN = ks.map(dk => nice(dk, {weekday: "short"}).slice(0, 2)), pr = t ? c / t : 0, SHORT = {sleep: "Sleep", train: "Training", fuel: "Food", looks: "Skin", focus: "Focus", mood: "Mood", limits: "Drinks", people: "People"};
  let h = `<div class="head dayhead"><div><h1>This week</h1><p class="sub">Week ${weekNo()} · last 7 days</p></div>
    <div class="score" role="img" aria-label="${c} of ${t} steps done in the last 7 days">${ring(pr, c ? "p" : "s", `<b class="num">${c}<small>/${t}</small></b>`, 56)}</div></div>`;
  // scorecard: one row per area, one column per day
  const rows = state.areas.map(id => AREA[id]).filter(Boolean);
  h += `<section class="sec" data-key="grid"><header><h2>Scorecard</h2></header><div class="card pad wgrid" role="table" aria-label="Each area, day by day">
    <div class="wg-r wg-h" role="row"><span role="columnheader"></span>${ks.map((dk, i) => `<span role="columnheader" class="${dk === k ? "today" : ""}">${DN[i]}</span>`).join("")}</div>
    ${rows.map(a => `<div class="wg-r" role="row"><span role="rowheader" class="wg-a">${icon(a.id, "ic xs")}${esc(SHORT[a.id] || a.t)}</span>${ks.map(dk => { const v = areaDay(a.id, dk, n); const cls = v === null ? "na" : v >= 1 ? "full" : v > 0 ? "half" : "none"; return `<span role="cell" class="wg-c ${cls}" aria-label="${esc(nice(dk, {weekday: "long"}))}: ${v === null ? "nothing yet" : v >= 1 ? "done" : v > 0 ? "partly" : "missed"}"></span>`; }).join("")}</div>`).join("")}
    <div class="wg-r wg-day" role="row"><span role="rowheader" class="wg-a">Plan</span>${ks.map(dk => { const s = dk > k || dk < state.started ? null : dayScore(dk, n); return `<button role="cell" class="wg-b" title="Open this day" data-act="day" data-k="${dk}" ${s ? "" : "disabled"} aria-label="${esc(nice(dk, {weekday: "long"}))}${s ? `: ${s.c} of ${s.n} steps. Open this day` : ""}"><i style="height:${s && s.n ? Math.round(s.c / s.n * 100) : 0}%"></i></button>`; }).join("")}</div>
    <p class="tiny wg-k"><span class="wg-c full"></span>Done <span class="wg-c half"></span>Partly <span class="wg-c none"></span>Missed <span class="wg-c na"></span>Nothing asked</p></div></section>`;
  // the plan for the coming days, prefilled from the template and your patterns
  const fri = key(addDays(mon, 4)), pf = dayPlan(n, fri), pw = dayPlan(n, mk), td = state.char.trainDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), DNL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const drink = pf.items.find(x => x.id === "drinks");
  const planRows = [
    ["train", "Training", `${td.map(d => DNL[d]).join(", ")} at ${clock(state.char.trainAt, 0).txt}`, "#character"],
    ["sleep", "In bed", (tb => tb !== toMin(n.bed) ? `${tclock(tb)} tonight, stepping toward ${n.bedTxt}` : `${n.bedTxt} every night`)(dayPlan(n, k).bedM), "#character"],
    ["limits", "Drinks", drink && drink.adj ? drink.do.replace(" tonight", " on Friday").replace(/, water between each\./, "") : "Under 10 a week, 4 a day at most", "#limits"]];
  h += `<section class="sec" data-key="plan"><header><h2>Your plan</h2>${W.ok ? `<span class="pill ok">Set</span>` : ""}</header><div class="card list">
    ${planRows.map(([ic, t, v, href]) => href === "money" ? `<div class="prow">${icon(ic, "ic sm")}<span><b>${esc(t)}</b><span class="small muted">${esc(v)}</span></span><button class="btn ghost sm" data-act="money" aria-pressed="${!!state.money}">${state.money ? "Turn off" : "Add"}</button></div>` : `<a href="${href}" class="prow">${icon(ic, "ic sm")}<span><b>${esc(t)}</b><span class="small muted">${esc(v)}</span></span>${icon("arrow", "ic xs")}</a>`).join("")}
    ${!ui.priEdit ? `<button class="prow pbtn" data-act="priedit">${icon("focus", "ic sm")}<span><b>One priority</b><span class="small muted">${W.pri ? esc(W.pri) : "Not set"}</span></span>${icon("arrow", "ic xs")}</button>` : `<form class="prow pri" data-form="pri"><span class="pi">${icon("focus", "ic sm")}</span><label for="pri"><b>One priority</b><span class="small muted">Your focus blocks go to it</span></label><input class="inp" id="pri" name="pri" maxlength="60" placeholder="e.g. finish the assignment" value="${esc(W.pri || "")}"><button class="btn ghost sm" type="submit">Save</button></form>`}
    ${W.ok ? "" : `<div class="row pad"><button class="btn sm" data-act="weekok" data-k="${mk}">Looks right</button></div>`}</div></section>`;
  const PR = dayPlan(n, k).adapt.props;
  if (PR.length) h += `<div class="card list adjc" data-key="props">${PR.map(pp => `<div class="prop"><b>${esc(pp.t)}</b><span class="small muted">${esc(pp.why)}</span><div class="row"><button class="btn sm" data-act="prop" data-id="${pp.id}" data-from="${pp.from}" data-to="${pp.to}">Move it</button><button class="btn ghost sm" data-act="propno" data-id="${pp.id}" data-k="${k}">Keep it</button></div></div>`).join("")}</div>`;
  h += expCard(k);
  const rv = reviewCard(n);
  h += rv.html ? `<div data-key="review">${rv.html}</div>` : `<p class="tiny" data-key="rvnext">Your next review opens on Sunday.</p>`;
  const done = (state.once || []).length;
  h += `<details class="card more" data-key="more"><summary>More for your week</summary><div class="card list">${calRow()}<div class="prow">${icon("week", "ic sm")}<span><b>Money check</b><span class="small muted">${state.money ? "Sunday evening, 10 minutes" : "Off. 10 minutes on Sunday: what came in, what went out"}</span></span><button class="btn ghost sm" data-act="money" aria-pressed="${!!state.money}">${state.money ? "Turn off" : "Add"}</button></div><a class="prow" href="#care">${icon("plus", "ic sm")}<span><b>One-off checks</b><span class="small muted">${(state.once || []).length} of ${ONCE.length} done</span></span>${icon("arrow", "ic xs")}</a></div></details>`;
  return h;
}

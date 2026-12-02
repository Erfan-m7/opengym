/* ---------- run the day: Today tells you what to do now; ticking it is the log ---------- */
function runKey(now) { now = now || new Date(); return now.getHours() < 4 ? key(addDays(now, -1)) : key(now); }
const nextK = k => key(addDays(fromKey(k), 1));
function nowHM() { const d = new Date(), m = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5 % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
const tclock = m => clock(pad(Math.floor(m / 60)) + ":" + pad(m % 60), 0).txt;
const MEALS = ["breakfast", "lunch", "dinner"];
// step -> [log field, value when done, value when skipped]
const DONEF = {out: ["out", l => Math.max(1, l.out || 0), () => 0], train: ["train", () => "lift", () => "rest"], focus: ["blocks", l => Math.min(2, (l.blocks || 0) + 1), l => l.blocks || 0],
  caf: ["caf", () => 1, () => 2], phone: ["phone", () => 1, () => 0], skin: ["skin", () => 1, () => 0], social: ["social", l => Math.max(1, l.social || 0), () => 0]};

function stepState(k, id) {
  const l = L(k), f = DONEF[id];
  if (id === "wake") { const s = state.sleep[k]; if (s && TIME.test(s.w || "")) return "d"; }
  else if (id === "bed") { const s = state.sleep[nextK(k)]; if (s && TIME.test(s.b || "")) return "d"; }
  else if (id === "train" && state.lifts[k]) return "d";
  else if (id === "drinks" && l.drinks !== undefined) return l.drinks <= 4 ? "d" : "s";
  else if (f && l[f[0]] !== undefined) { const v = l[f[0]]; if (id === "train") return v === "rest" ? "s" : "d"; if (id === "caf") return v === 2 ? "s" : "d"; return v >= 1 ? "d" : "s"; }
  return ((state.done || {})[k] || {})[id] || "";
}

// next session: last logged set plus one rep, or more weight once you reach 12
function sessionTargets(k) {
  return SLOTS.map(([id, label, opts]) => { const h = liftHist(id).filter(r => r.k < k), r = h[h.length - 1];
    if (!r) return {id, ex: opts[0], start: 1};
    if (!r.kg) return {id, ex: r.ex || opts[0], kg: 0, reps: +r.reps + 1};
    if (h.length >= 3 && !h.slice(-3).some(x => x.dl) && score(r) <= score(h[h.length - 3])) return {id, ex: r.ex || opts[0], kg: Math.max(2.5, Math.round(r.kg * .9 / 2.5) * 2.5), reps: 8, adj: `Stalled 3 sessions at ${liftTxt(r, 1)}, so 10% lighter.`};
    return +r.reps >= 12 ? {id, ex: r.ex || opts[0], kg: +r.kg + 2.5, reps: 6} : {id, ex: r.ex || opts[0], kg: +r.kg, reps: +r.reps + 1}; });
}
const tgtTxt = t => t.start ? (t.id === "pull" ? "5 reps, new" : "20 kg × 8, new") : t.kg ? `${t.kg} kg × ${t.reps}` : `${t.reps} reps`;

function doStep(k, id, how) {
  const nk = nextK(k), l = L(k), f = DONEF[id], d0 = new Date(), stp = dayPlan(nums(), k).items.find(x => x.id === id), gap = stp ? Math.abs(((d0.getHours() * 60 + d0.getMinutes() - stp.m + 2160) % 1440) - 720) : 999, live = k === runKey() && gap <= 90;   // a late tick records the planned time
  ui.undo = {k, nk, id, snap: JSON.stringify({l: state.log[k], s: state.sleep[k], s2: state.sleep[nk], d: (state.done || {})[k], li: state.lifts[k]})};
  state.done = state.done || {}; const D = state.done[k] = state.done[k] || {};
  if (id === "wake") { const s = state.sleep[k] || {}; if (how === "d") state.sleep[k] = {b: s.b || "", w: live ? nowHM() : state.profile.wake}; else if (s.w) { s.w = ""; if (!s.b) delete state.sleep[k]; } }
  else if (id === "bed") { const s = state.sleep[nk] || {}; if (how === "d") state.sleep[nk] = {b: live ? nowHM() : state.profile.bed, w: s.w || ""}; else if (s.b) { s.b = ""; if (!s.w) delete state.sleep[nk]; } }
  else if (f) { if (how === "d") setL(k, f[0], f[1](l)); else if (how === "s") { if (id === "train") setL(k, f[0], f[2](l)); } else setL(k, f[0], undefined); }
  if (id === "train") { if (how === "d" && !state.lifts[k]) { const t = sessionTargets(k), kgIn = id => { const i = document.querySelector(`.now input[name="kg-${id}"]`); return i ? +i.value || 0 : 0; };
      state.lifts[k] = {}; for (const x of t) { if (!x.start) state.lifts[k][x.id] = Object.assign({ex: x.ex, kg: x.kg, reps: x.reps, sets: 3}, x.adj ? {dl: 1} : {}); else state.lifts[k][x.id] = x.id === "pull" ? {ex: x.ex, kg: 0, reps: 5, sets: 3} : {ex: x.ex, kg: 20, reps: 8, sets: 3}; } D.trainAuto = 1; } else if (how !== "d" && D.trainAuto) { delete state.lifts[k]; delete D.trainAuto; } }
  if (how) D[id] = how; else delete D[id];
  if (MEALS.includes(id)) { const c = MEALS.filter(x => D[x] === "d").length, p = c >= 3 ? 2 : c === 2 ? 1 : undefined; if (p !== undefined && (l.protein === undefined || l.protein < p)) setL(k, "protein", p);
    if (id === "breakfast" && how === "d" && ciFields().includes("crea")) setL(k, "crea", 1); }
  save(); flash();
  const st = dayPlan(nums(), k).items.find(x => x.id === id);
  toastU(how === "d" ? `${st ? st.label : "Done"}: done` : how === "s" ? `${st ? st.label : "Step"}: skipped` : "Cleared");
  render(1);
}
function undoStep() { const u = ui.undo; if (!u) return; const o = JSON.parse(u.snap), put = (obj, k, v) => { if (v === undefined) delete obj[k]; else obj[k] = v; };
  put(state.log, u.k, o.l); put(state.sleep, u.k, o.s); put(state.sleep, u.nk, o.s2); state.done = state.done || {}; put(state.done, u.k, o.d); put(state.lifts, u.k, o.li);
  if (u.mv && state.moved) delete state.moved[u.mv]; ui.undo = null; save(); render(1); toast("Undone"); }
function toastU(msg) { const t = $("#toast"); t.classList.add("show", "u"); t.innerHTML = `<span>${esc(msg)}</span><button class="tbtn" data-act="undo">Undo</button>`; toastArm(8000); }

function dayRun(n, k) {
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), p = dayPlan(n, k), wm = p.wm, rel = m => (m - wm + 1440) % 1440;
  let pos = rel(nm); if (k === key(now) && nm < wm && nm >= 240) pos = nm - wm;   // early morning, before wake-up
  if (k < runKey()) pos = 1e9;                                                     // a past day: everything was due
  const from = k === state.started && state.startedAt != null ? rel(state.startedAt) - 45 : -1e9;
  const items = p.items.filter(x => rel(x.m) >= from).map(x => Object.assign({}, x, {r: rel(x.m), st: stepState(k, x.id)})), due = items.filter(x => x.r <= pos), fut = items.filter(x => x.r > pos);
  const win = due[due.length - 1];
  let hero = null, mode = "";
  const soon = fut.find(x => !x.st), stale = win && (pos - win.r > 90 || (soon && soon.r - pos <= 20) || (ui.floor && ui.floor.k === k && win.r < ui.floor.r));
  const tr = items.find(x => x.id === "train"), bedR = rel(p.bedM);
  if (tr && !tr.st && pos - tr.r > 60 && pos < bedR - 60 && k === runKey()) return Object.assign({p, items, due, fut, hero: tr, mode: "missed", pos}, tally(items, due, fut));   // a step's "now" lapses after 90 min, or when the next is close
  if (win && !win.st && !stale) { hero = win; mode = "now"; }
  else if (fut.find(x => !x.st && !(ui.floor && ui.floor.k === k && x.r < ui.floor.r))) { hero = fut.find(x => !x.st && !(ui.floor && ui.floor.k === k && x.r < ui.floor.r)); mode = "next"; }
  else if (due.some(x => !x.st)) { hero = due.filter(x => !x.st).pop(); mode = "late"; }
  return Object.assign({p, items, due, fut, hero, mode, pos}, tally(items, due, fut));
}
function tally(items, due, fut) { return {done: items.filter(x => x.st === "d").length, dueN: due.length + fut.filter(x => x.st === "d").length, doneDue: due.filter(x => x.st === "d").length + fut.filter(x => x.st === "d").length}; }
function dayScore(k, n) { const p = dayPlan(n, k); const c = p.items.filter(x => stepState(k, x.id) === "d").length; return {c, n: p.items.length}; }

const M2S = {wake: "wake", bed: "bed", sleep7: "bed", phone: "phone", caf: "caf", drinks4: "drinks", dry: "drinks", crea: "breakfast", protein: "dinner", blocks: "focus", out: "out", social: "social", skin: "skin", train3: "train"};
function ruleFor(id, k) { for (const kind of ["wont", "rules"]) for (const r of state.char[kind] || []) if (M2S[r.m] === id) { const h = held(r.m, k); return {t: cfill(r.t, nums()).replace(/\.$/, ""), h, wont: kind === "wont"}; } return null; }
function stepRow(x, k) { const st = x.st, lab = st === "d" ? "Done" : st === "s" ? "Skipped" : "Mark done";
  return `<div class="srow ${st}${x.adj ? " adj" : ""}" data-key="s-${x.id}"><span class="t num">${tclock(x.m)}</span><span class="dot" aria-hidden="true"></span><span class="slab">${esc(x.label)}${x.adj ? `<span class="skip"> (adjusted)</span>` : ""}${ruleFor(x.id, k) ? `<span class="rtag" title="${esc(ruleFor(x.id, k).t)}">rule</span>` : ""}</span><button class="chk" data-act="tick" data-id="${x.id}" data-k="${k}" aria-pressed="${st === "d"}" aria-label="${esc(x.label)}: ${lab}">${st === "s" ? icon("close", "ic xs") : icon("check", "ic xs")}</button></div>`; }

function tgtList(k, edit) { const t = sessionTargets(k);
  return `<ul class="tgts">${t.map(y => `<li${y.start ? ' class="new"' : ""}><span>${esc(y.ex)}${y.adj ? ` <span class="adjd" title="${esc(y.adj)}" aria-hidden="true"></span>` : ""}</span><b class="num">${esc(tgtTxt(y))}</b></li>`).join("")}</ul>${t.some(y => y.start) ? `<p class="tiny">New lifts start with the empty bar.</p>` : ""}${t.filter(y => y.adj).map(y => `<p class="adjl"><span class="adjd" aria-hidden="true"></span>${esc(y.ex)}: ${esc(y.adj)}</p>`).join("")}`; }

// the current step, opened up inside the timeline
function curStep(R, k, n) {
  const x = R.hero, now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
  if (!x) return `<div class="now cur done" data-key="hero"><span class="eyebrow">Day complete</span><h2>${R.done} of ${R.items.length} done</h2><p class="do">Close the day below, then in bed by ${esc(tclock(R.p.bedM))}.</p></div>`;
  if (R.mode === "missed") return `<div class="now cur miss" data-key="hero" role="group" aria-label="Missed: training"><span class="eyebrow">Missed · ${tclock(x.m)}</span><h2>Training</h2>
    <p class="do">Still time for a short one: squat, push and pull, 2 sets each. Or move it to tomorrow.</p>
    <div class="nowa2"><button class="btn wide" data-act="tick" data-id="train" data-k="${k}" data-how="d">Doing it now</button><button class="btn quiet" data-act="movetrain" data-k="${k}">Move to tomorrow</button></div>
    <details class="why"><summary>Why</summary><p class="small muted">Three sessions a week is the target. A short session keeps the habit; moving it keeps the week.</p></details></div>`;
  const mins = R.mode === "next" ? ((x.m - nm + 1440) % 1440) : 0, inTxt = mins < 60 ? `in ${mins} min` : `at ${tclock(x.m)}`;
  const eb = R.mode === "now" ? `Now · ${tclock(x.m)}` : R.mode === "next" ? `Next · ${inTxt}` : `Still to do · ${tclock(x.m)}`;
  return `<div class="now cur" data-key="hero" role="group" aria-label="${R.mode === "now" ? "Now" : "Next"}: ${esc(x.label)}"><span class="eyebrow">${icon(x.area, "ic xs")}${eb}</span><h2>${esc(x.label)}</h2><p class="do">${esc(x.do)}</p>
    ${x.adj ? `<p class="adjl"><span class="adjd" aria-hidden="true"></span>${esc(x.adj)}</p>` : ""}
    ${(r => r ? `<p class="rulel"><span class="rmk" aria-hidden="true"></span>${r.wont ? "He won\u2019t" : "His rule"}: ${esc(r.wont ? r.t.replace(/^No /, "").replace(/^./, c => c.toLowerCase()) : r.t)}${r.h && r.h.n && !r.h.wk ? ` <span class="rk">kept ${r.h.c} of ${r.h.n} days</span>` : ""}</p>` : "")(ruleFor(x.id, k))}
    ${x.id === "train" ? tgtList(k, 1) : ""}
    ${k === key(new Date()) && L(k).energy === undefined && R.pos < 300 ? `<div class="feel" role="group" aria-label="How do you feel this morning?"><span class="small">How do you feel?</span><div class="feelc">${[[1, "Drained"], [2, "Low"], [3, "OK"], [4, "Good"], [5, "Sharp"]].map(([v, t]) => `<button class="fc2" data-act="energy" data-v="${v}">${t}</button>`).join("")}</div></div>` : ""}
    <div class="nowa2"><button class="btn wide" data-act="tick" data-id="${x.id}" data-k="${k}" data-how="d">${x.id === "train" ? "Done, as planned" : "Done"}</button><button class="btn quiet" data-act="tick" data-id="${x.id}" data-k="${k}" data-how="s">${x.id === "train" ? "Rest today" : "Skip"}</button></div>
    <details class="why"><summary>Why</summary><p class="small muted">${esc(x.why)}</p></details></div>`;
}

function vRun(n, today) {
  const k = runKey(), R = dayRun(n, k), wm = R.p.wm, rel = m => (m - wm + 1440) % 1440;
  const evening = R.pos >= rel(R.p.bedM - 180) || !R.hero, pr = R.dueN ? R.doneDue / R.dueN : 0, first = R.items[0];
  let h = `<div class="head dayhead" data-key="head"><div><h1>${esc(nice(k, {weekday: "long", day: "numeric", month: "long"}))}</h1>
    <p class="sub">Week ${weekNo()} · ${R.p.trainDay ? "Training day" : "Rest day"}${(c => c.mode ? ` <button class="mode ${MODES[c.mode].c}" data-act="modewhy" aria-expanded="${!!ui.modeWhy}">${MODES[c.mode].t}</button>` : "")(capacity(k))}${R.dueN - R.doneDue > 0 ? ` · ${R.dueN - R.doneDue} still due` : R.dueN ? " · on track" : ""}</p></div>
    <div class="score" role="img" aria-label="${R.done} of ${R.items.length} steps done">${ring(R.items.length ? R.done / R.items.length : 0, R.done ? "p" : "s", `<b class="num">${R.done}<small>/${R.items.length}</small></b>`, 56)}</div></div>`;
  if (ui.modeWhy) { const c = capacity(k); if (c.mode) h += `<p class="modewhy" data-key="modewhy">${esc(MODES[c.mode].t)}: ${esc(c.why.length ? c.why.join(", ") : "a normal night and normal energy")}. ${c.mode === "recover" ? "Training and focus are lighter, bed is earlier." : c.mode === "push" ? "Training aims a rep higher and focus gets a second block." : "The plan runs as written."}</p>`; }
  const alert = safety(today).find(x => x.tone === "alert");
  if (alert) h += `<section class="card alertc" role="alert" data-key="alert">${insRow(alert, 0)}</section>`;
  // the timeline: earlier (folded), now (open), next three, later (folded). Rows never move while you tick.
  const before = R.items.filter(x => x !== R.hero && x.r <= (R.hero ? R.hero.r : R.pos)), after = R.items.filter(x => x !== R.hero && x.r > (R.hero ? R.hero.r : R.pos));
  const nextN = after.slice(0, 3), later = after.slice(3), bd = before.filter(x => x.st === "d").length;
  h += `<section class="sec" data-key="day"><h2 class="skip">Your day</h2><div class="card tl2 steps">`;
  if (before.length) h += `<details class="grp" data-dk="missed"${ui.so && ui.so.missed ? " open" : ""}><summary><span class="t num">${tclock(before[0].m)}</span><span class="dot" aria-hidden="true"></span><span>Earlier · ${bd} of ${before.length} done</span></summary>${before.map(x => stepRow(x, k)).join("")}</details>`;
  h += curStep(R, k, n) + nextN.map(x => stepRow(x, k)).join("");
  if (later.length) h += `<details class="grp" data-dk="later"${ui.so && ui.so.later ? " open" : ""}><summary><span class="t num">${tclock(later[0].m)}</span><span class="dot" aria-hidden="true"></span><span>Later · ${later.length} more</span></summary>${later.map(x => stepRow(x, k)).join("")}</details>`;
  h += `</div></section>`;
  const taps = `${ui.taps ? `<div class="card"><div class="cis">${ciFields().map(f => ciRow(f, k, n)).join("")}</div></div>` : ""}<div class="tapsw"><button class="link" data-act="taps" aria-expanded="${!!ui.taps}">${ui.taps ? "Hide the tap list" : "Prefer tapping? Show every question"}</button></div>`;
  const close = `<section class="sec" data-key="close">${evening ? `<header><h2>Close the day</h2></header>${logCard(n, k, today).replace('<section class="sec" id="checkin">', '<div id="checkin">').replace(/<\/section>\s*$/, "</div>")}`
    : `<details class="card more" data-dk="note"${ui.so && ui.so.note ? " open" : ""}><summary>Describe your day instead</summary><div class="pad0">${logCard(n, k, today).replace('<section class="sec" id="checkin">', '<div id="checkin">').replace(/<\/section>\s*$/, "</div>")}${taps}</div></details>`}
    </section>`;
  if (evening) h += close;
  const trI = R.items.find(x => x.id === "train");
  if (trI && !trI.st && R.hero !== trI && trI.r > R.pos) h += `<section class="sec" data-key="session"><header><h2>Today’s session · ${tclock(trI.m)}</h2></header><div class="card pad">${tgtList(k, 0)}</div></section>`;
  const rv = alert ? {html: "", focus: null} : reviewCard(n);
  const ins = todayNotes(today, n).concat(coach(state.areas, today, n, 1)).filter(x => x.title !== rv.focus && (!alert || x.title !== alert.title) && x.tone !== "start" && x.tone !== "pattern" && x.tone !== "win" && !/sets in 7 days$|has stalled at/.test(x.title) && !(R.p.adapt.items.breakfast && /^Protein hit/.test(x.title)));
  { const i = ins.findIndex(x => x.area && x.area !== "train" && x.pri <= 3); if (i > 0) ins.unshift(ins.splice(i, 1)[0]); }
  const KS = linkStats(k).keystone, KTIP = {sleep: "Protect tonight's bedtime above everything else.", bed: "Be in bed on time tonight; it matters most for you.", dry: "An alcohol-free night pays off tomorrow for you.", caf: "Keep caffeine before the cut-off; your sleep depends on it.", phone: "Phone down on time tonight; it moves your sleep.", train: "Get the session in; your mood follows it.", out: "Get daylight early; your energy follows it.", people: "See or call someone today; your mood follows it.", calm: "Wind down properly tonight; stress costs you sleep.", protein: "Hit protein today; your energy follows it."};
  const AD2 = KS ? Object.assign({}, R.p.adapt, {notes: [{area: LEVERS[KS.lv].area, t: `Your keystone: ${LEVERS[KS.lv].t.toLowerCase()}`, why: `${KTIP[KS.lv]} In your days it goes with better ${KS.links.map(x => OUTCOMES[x.oc].t).join(" and ")} (${KS.links.map(linkTxt).join("; ")}). See System for the full map.`}].concat(R.p.adapt.notes)}) : R.p.adapt;
  h += adjCard(AD2, k, n, ins.length ? insRow(ins[0], 0) : "");
  if (rv.html) h += `<a class="card prow rvlink" href="#week" data-key="review">${icon("week", "ic sm")}<span><b>Review your week</b><span class="small muted">Five minutes. It sets up next week.</span></span>${icon("arrow", "ic xs")}</a>`;
  if (!evening) h += close;
  return h;
}

// what each area asks of you today, for tiles that have no read yet
function areaToday(id, n) {
  const p = dayPlan(n, runKey()), at = sid => { const x = p.items.find(y => y.id === sid); return x ? tclock(x.m) : ""; }, DN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  if (id === "sleep") return `Tonight: in bed ${tclock(p.bedM)}`;
  if (id === "train") { if (p.trainDay) return `Train today, ${at("train")}`; const d = new Date(); for (let i = 1; i <= 7; i++) { const w = (d.getDay() + i) % 7; if (state.char.trainDays.includes(w)) return `Rest day. Next: ${DN[w]}`; } return "Pick your training days"; }
  if (id === "fuel") return `${n.meal} g protein, 4 meals`;
  if (id === "focus") return `Focus block ${at("focus")}`;
  if (id === "mood") return "One word on how you feel, tonight";
  if (id === "people") return "Reach out to one person";
  if (id === "limits") return "4 drinks max";
  if (id === "looks") return "SPF before you go out";
  return "";
}

function adjCard(AD, k, n, lead) {
  const lifts = [], rows = AD.notes.map(a => [a.area, a.t, a.why]).concat(lifts.map(y => ["train", `${y.ex} ${tgtTxt(y)}`, y.adj]));
  if (!rows.length && !AD.props.length && !lead) return "";
  const row = ([area, t, why]) => `<details class="adjr"><summary>${icon(area, "ic sm")}<span>${esc(t)}</span></summary><p class="small muted">${esc(why)}</p></details>`;
  return `<section class="sec" data-key="adj"><header><h2>For today</h2></header><div class="card list adjc">${lead || ""}
    ${AD.props.map(pp => `<div class="prop"><b>${esc(pp.t)}</b><span class="small muted">${esc(pp.why)}</span><div class="row"><button class="btn sm" data-act="prop" data-id="${pp.id}" data-from="${pp.from}" data-to="${pp.to}">Move it</button><button class="btn ghost sm" data-act="propno" data-id="${pp.id}" data-k="${k}">Keep it</button></div></div>`).join("")}
    ${rows.slice(0, 3).map(row).join("")}${rows.length > 3 ? `<details class="moreins"><summary>${rows.length - 3} more</summary>${rows.slice(3).map(row).join("")}</details>` : ""}</div></section>`;
}

/* ---------- character: the person you're becoming ---------- */
function charDefaults() {
  return {who: "", trainAt: "17:30", trainDays: [1, 3, 5],
    rules: [
      {t: "Same wake time every day.", m: "wake"},
      {t: "Train three times a week.", m: "train3"},
      {t: "Protein target most days.", m: "protein"},
      {t: "Daylight every day.", m: "out"},
      {t: "Plans with people every week.", m: "social"},
      {t: "Judge the weekly average.", m: "none"},
      {t: "Low for two weeks: see a GP.", m: "none"},
      {t: "Evidence before supplements.", m: "none"}],
    wont: [
      {t: "No phone in bed.", m: "phone"},
      {t: "No caffeine after {coffee}.", m: "caf"},
      {t: "No more than 4 drinks.", m: "drinks4"},
      {t: "No vaping or betting.", m: "vice"},
      {t: "No skipping sunscreen.", m: "sun"},
      {t: "No driving tired or drunk.", m: "none"},
      {t: "No training through injury.", m: "none"},
      {t: "No crash diets.", m: "none"}]};
}
function charRename() { return {"Same wake time every day, weekends too.": "Same wake time every day.", "Train three times a week, whatever the week looks like.": "Train three times a week.", "Protein target most days.": "Protein target most days.", "Outside in daylight every day.": "Daylight every day.", "Make plans with people every week.": "Plans with people every week.", "Judge the weekly average, not one weigh-in.": "Judge the weekly average.", "Two weeks of low mood means a GP visit, not pushing through.": "Low for two weeks: see a GP.", "Check the evidence before buying any supplement.": "Evidence before supplements.", "No more than 4 drinks in a night.": "No more than 4 drinks.", "No vaping, no betting apps.": "No vaping or betting.", "No skipping sunscreen when UV is 3 or above.": "No skipping sunscreen.", "No driving tired or after drinking.": "No driving tired or drunk.", "No training through injury or illness to hit a number.": "No training through injury.", "No fasting or crash diets while building muscle.": "No crash diets."}; }
function normChar(c) {
  const d = charDefaults(); if (!c || typeof c !== "object") return d;
  const list = x => Array.isArray(x) ? x.filter(r => r && typeof r.t === "string").map(r => ({t: (charRename()[r.t] || r.t).slice(0, 120), m: CMKEYS_().includes(r.m) ? r.m : "none", own: r.own ? 1 : 0})) : null;
  return {who: typeof c.who === "string" ? c.who.slice(0, 160) : "", trainAt: TIME.test(c.trainAt || "") ? c.trainAt : d.trainAt,
    trainDays: Array.isArray(c.trainDays) ? c.trainDays.filter(n => n >= 0 && n <= 6) : d.trainDays, rules: list(c.rules) || d.rules, wont: list(c.wont) || d.wont};
}
function CMKEYS_() { return ["none", "wake", "bed", "sleep7", "phone", "caf", "drinks4", "dry", "vice", "protein", "veg", "crea", "out", "social", "steps", "blocks", "sun", "skin", "train3"]; }
var CMKEYS = CMKEYS_();
const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
const dMin = (a, b) => ((toMin(a) - toMin(b) + 720 + 1440) % 1440) - 720;
const f1 = (k, f, p) => { const v = L(k)[f]; return v === undefined ? null : p(v); };
const CM = {
  none: ["Not tracked"],
  wake: ["Woke within 30 min of plan", k => { const s = state.sleep[k]; return s && TIME.test(s.w || "") ? Math.abs(dMin(s.w, state.profile.wake)) <= 30 : null; }],
  bed: ["In bed within 30 min of plan", k => { const s = state.sleep[k]; return s && TIME.test(s.b || "") ? Math.abs(dMin(s.b, state.profile.bed)) <= 30 : null; }],
  sleep7: ["Slept 7+ hours", k => slept(k) ? slept(k) >= 7 : null],
  phone: ["Phone down on time", k => f1(k, "phone", v => v === 1)],
  caf: ["No caffeine after the cut-off", k => f1(k, "caf", v => v !== 2)],
  drinks4: ["4 drinks or fewer", k => f1(k, "drinks", v => v <= 4)],
  dry: ["Alcohol-free day", k => f1(k, "drinks", v => v === 0)],
  vice: ["No nicotine or betting", k => f1(k, "vice", v => v === 0)],
  protein: ["Protein hit", k => f1(k, "protein", v => v === 2)],
  veg: ["4+ serves of veg and fruit", k => f1(k, "veg", v => v >= 2)],
  crea: ["Creatine taken", k => f1(k, "crea", v => v === 1)],
  blocks: ["Focus block done", k => f1(k, "blocks", v => v >= 1)],
  out: ["Outside in daylight", k => f1(k, "out", v => v >= 1)],
  social: ["Time with people", k => f1(k, "social", v => v >= 1)],
  steps: ["7,000+ steps", k => f1(k, "steps", v => v >= 3)],
  sun: ["Sunscreen on UV days", k => { const v = L(k).sun; return v === undefined || v === 0 ? null : v === 1; }],
  skin: ["Skincare done", k => f1(k, "skin", v => v === 1)],
  train3: ["Sessions this week", null, e => ({c: Math.min(3, trainDays(e).c), n: 3, wk: 1})]
};
function held(m, e) { const d = CM[m]; if (!d || m === "none") return null; if (d[2]) return d[2](e);
  let c = 0, n = 0; for (const k of days(e, 14)) { const r = d[1](k); if (r === null) continue; n++; if (r) c++; } return {c, n}; }
function heldTag(h) { if (!h) return ""; if (h.wk) return `<span class="held ${h.c >= 3 ? "w" : h.c >= 2 ? "l" : "a"}">${h.c} of 3 sessions this week</span>`;
  if (h.n < 3) return `<span class="held s">Check in to track</span>`; const r = h.c / h.n; return `<span class="held ${r >= .85 ? "w" : r >= .6 ? "l" : "a"}">Held ${h.c} of ${h.n} days</span>`; }
const cfill = (s, n) => fill(s, n).replace(/\{train\}/g, clock(state.char.trainAt, 0).txt);
function weakest(e, n, minN = 5) { const all = state.char.rules.map(r => [r, "rule"]).concat(state.char.wont.map(r => [r, "wont"]));
  let w = null; for (const [r, kind] of all) { const h = held(r.m, e); if (!h || h.wk || h.n < minN) continue; const p = h.c / h.n; if (!w || p < w.p) w = {r, kind, h, p}; } return w; }

/* his day, ordered from wake */
const on0 = id => state.areas.includes(id);
function dayPlan(n, k) {
  const AD = adapt(k, n), W = clock(state.profile.wake, -AD.wake).hhmm, wm = toMin(W), dow = fromKey(k).getDay(), trainDay = on0("train") && (state.char.trainDays.includes(dow) || !!(state.moved || {})[k]), tm = toMin(state.char.trainAt), on = id => state.areas.includes(id);
  const morningTrain = trainDay && ((tm - wm + 1440) % 1440) < 180, it = [], at = (m, id, label, area, d, why) => it.push({m: ((m % 1440) + 1440) % 1440, id, label, area, do: d, why, note: d + " " + why});
  const bedM = (toMin(n.bed) + AD.bed + 1440) % 1440, win = ((bedM - wm + 1440) % 1440) && (((wm - bedM) + 1440) % 1440) / 60, crea = ciFields().includes("crea");
  at(wm, "wake", "Wake up", "sleep", `Up at ${clock(W, 0).txt}. Same time on weekends.`, "A fixed wake time anchors your body clock. Grogginess fades within about 30 minutes.");
  at(wm + 10, "out", "Get outside", "focus", "10 minutes of daylight before screens.", "Morning light shifts a late body clock earlier. In one trial it moved night owls about 2 hours.");
  if (on("looks")) at(wm + 20, "skin", "Cleanse, moisturise, SPF", "looks", "SPF 30 or higher if the UV index is 3 or more.", "Daily sunscreen is the best-evidenced habit for skin ageing and skin cancer.");
  if (on("fuel") || on("train")) at(morningTrain ? tm + 75 : wm + 30, "breakfast", "Breakfast with protein", "fuel", `About ${n.meal} g of protein${crea ? ", plus 3 to 5 g creatine" : ""}.`, "Spreading protein over 3 to 4 meals supports muscle growth better than one big serve.");
  if (trainDay) at(tm, "train", "Train", "train", "Your session is below. Stop 1 to 2 reps short of failure.", "Progressive overload: add a rep or a little weight each session, about 10 hard sets per muscle a week.");
  if (on("focus") || ((state.week || {})[key(monday(fromKey(k)))] || {}).pri) at(morningTrain ? tm + 120 : wm + 120, "focus", "Focus block", "focus", "90 minutes on one task. Notifications off.", "Fewer interruptions means more deep work. Keep breaks under 10 minutes.");
  at(wm + 330, "lunch", on("fuel") || on("train") ? "Lunch, then a walk" : "Walk after lunch", "fuel", on("fuel") || on("train") ? `About ${n.meal} g of protein, then walk 10 minutes.` : "10 minutes outside after you eat.", "A walk after eating lowers the blood-sugar rise.");
  at(AD.cafNoon ? wm + 300 : n.coffee.min, "caf", "Last caffeine", "focus", "Last coffee or energy drink of the day.", "Caffeine lingers for hours. Stopping 9 hours before bed protects your sleep.");
  at(wm + 480, "dip", "Afternoon dip", "focus", trainDay ? "A short walk outside, not more coffee." : "A 10-minute nap or a walk. Aim for 7,000 steps.", "Energy dips after lunch for most people. Light and movement help more than caffeine this late.");
  if (on("people")) at(wm + 600, "social", "Reach out to one person", "people", "Message, call or see a friend.", "Regular contact with people is one of the strongest predictors of mood.");
  if (on("limits")) at(wm + 660, "drinks", "Set your drink limit", "limits", dow === 5 || dow === 6 ? "4 drinks at most tonight, water between each." : "If you drink tonight: 4 at most, water between each.", "Choosing the number before you start works better than deciding after the third drink.");
  if (dow === 0 && state.money) at(wm + 630, "money", "Money check", "week", "10 minutes: what came in, what went out, one thing to change.", "Added, not from your guide: a short weekly look stops small leaks becoming big ones.");
  if (on("fuel") || on("train")) at(wm + 690, "dinner", "Dinner", "fuel", `About ${n.meal} g of protein, half the plate vegetables.`, "Hitting protein at each meal is how the daily target adds up.");
  at(bedM - 60, "wind", "Wind down", "sleep", "Lights low, room cool and dark.", "Dim light in the last hour lets melatonin rise on time.");
  at(bedM - 30, "phone", "Phone down", "sleep", "On the charger outside the bedroom.", "A phone in bed is the most common reason bedtime slips.");
  at(bedM, "bed", "In bed", "sleep", `${hm(win)} before your ${clock(W, 0).txt} wake-up.`, "7 to 9 hours at regular times is the base for training, mood and focus.");
  for (const a of AD.add) { const i = it.findIndex(x => x.id === a.id); if (i >= 0) it.splice(i, 1); at(wm + a.off, a.id, a.label, a.area, a.do, a.why); it[it.length - 1].adj = a.adj; }
  const pri = ((state.week || {})[key(monday(fromKey(k)))] || {}).pri; if (pri) { const f = it.find(x => x.id === "focus"); if (f) f.do = `90 minutes on this week\u2019s priority: ${pri}.`; }
  for (const x of it) { const o = AD.items[x.id]; if (o) { if (o.do) x.do = o.do; if (o.adj) x.adj = o.adj; x.note = x.do + " " + x.why; } }
  return {items: it.sort((a, b) => ((a.m - wm + 1440) % 1440) - ((b.m - wm + 1440) % 1440)), win, trainDay, wm, bedM, adapt: AD};
}
function nextItem(n) { const now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), p = dayPlan(n, key(now)), wm = toMin(state.profile.wake), rel = m => (m - wm + 1440) % 1440;
  return p.items.find(x => rel(x.m) >= rel(nm)) || null; }

function listView(kind, n, e) {
  const M2A = {train3: "train", steps: "train", protein: "fuel", crea: "fuel", veg: "fuel", sun: "looks", skin: "looks", drinks4: "limits", dry: "limits", vice: "limits", social: "people", blocks: "focus"}, L2 = state.char[kind].filter(r => r.own || ui.cedit === kind || !M2A[r.m] || state.areas.includes(M2A[r.m])), edit = ui.cedit === kind, title = kind === "rules" ? "His rules" : "What he won’t do";
  let h = `<section class="sec" id="c-${kind}"><header><h2>${title}</h2><button class="link" data-act="cedit" data-v="${kind}" style="min-height:0" aria-expanded="${edit}">${edit ? "Cancel" : "Edit"}</button></header>`;
  const row = r => `<div class="rule${kind === "wont" ? " no" : ""}"><span class="mk" aria-hidden="true"></span><span class="rt">${esc(cfill(r.t, n))}</span>${dots14(r.m, e)}</div>`, hasData = r => { const h = held(r.m, e); return h && (h.wk || h.n > 0); }, tr0 = L2.filter(r => r.own || (r.m !== "none" && hasData(r))), tr = tr0.length >= 3 ? tr0 : tr0.concat(L2.filter(r => !tr0.includes(r)).slice(0, 3 - tr0.length)), un = L2.filter(r => !tr.includes(r));
  if (!edit) return h + `<div class="card list">${L2.length ? tr.map(row).join("") + (un.length ? `<details class="moreins"><summary>${un.length} more</summary>${un.map(row).join("")}</details>` : "") : `<div class="empty">Nothing here yet. Choose Edit to add one.</div>`}</div></section>`;
  return h + `<form class="card list" data-form="clist" data-list="${kind}">${L2.map((r, i) => `<div class="redit"><label class="skip" for="ct-${kind}-${i}">Line ${i + 1}</label><textarea class="inp ta" id="ct-${kind}-${i}" name="t-${i}" data-orig="${esc(r.t)}" maxlength="120" rows="2">${esc(cfill(r.t, n))}</textarea>
      <label class="skip" for="cm-${kind}-${i}">Track it with</label><select class="inp" id="cm-${kind}-${i}" name="m-${i}">${CMKEYS.map(m => `<option value="${m}"${m === r.m ? " selected" : ""}>${CM[m][0]}</option>`).join("")}</select>
      <button class="btn ghost sm" type="button" data-act="cdel" data-list="${kind}" data-i="${i}" aria-label="Remove line ${i + 1}">Remove</button></div>`).join("")}
    <div class="row" style="padding:12px 16px"><button class="btn ghost sm" type="button" data-act="cadd" data-list="${kind}">Add a line</button><button class="btn sm" type="submit">Save</button></div></form>
    <p class="tiny">Pick a check-in answer to track a line. Its dots show the last 14 days.</p></section>`;
}
function vChar() {
  const n = nums(), e = key(new Date()), C = state.char, p = dayPlan(n, e), now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), wm = toMin(state.profile.wake), rel = m => (m - wm + 1440) % 1440;
  const nx = (R0 => R0.hero && p.items.find(x => x.id === R0.hero.id))(dayRun(n, runKey())), DN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const tracked = C.rules.concat(C.wont).map(r => held(r.m, e)).filter(h => h && !h.wk && h.n >= 1), keptC = sum(tracked.map(h => h.c)), keptN = sum(tracked.map(h => h.n)), w = weakest(e, n, 1);
  const WHO = {sleep: "Sleeps on schedule.", train: "Trains three times a week.", fuel: "Eats to grow.", people: "Shows up for his people.", limits: "Drinks on his terms.", focus: "Does deep work daily.", mood: "Handles pressure well.", looks: "Looks after his skin."}, who = C.who || state.areas.map(a => WHO[a]).filter(Boolean).slice(0, 3).join(" ") || "Sleeps on schedule. Shows up.";
  let h = youNav("character") + `<div class="head"><p class="tiny">Who you’re becoming</p>`;
  h += ui.cedit === "who" ? `<form class="row" data-form="who" style="margin-top:4px"><label class="skip" for="who">Who you are becoming</label><textarea class="inp ta" id="who" name="who" maxlength="160" rows="2" style="flex:1;min-width:220px">${esc(who)}</textarea><button class="btn sm" type="submit">Save</button><button class="btn ghost sm" type="button" data-act="cedit" data-v="who">Cancel</button></form>`
    : `<h1 class="who">${esc(who)}</h1><div><button class="link" data-act="cedit" data-v="who" style="min-height:0">Edit</button></div>`;
  h += `</div>`;
  const pr = keptN ? keptC / keptN : 0, pc = pr >= .85 ? "w" : pr >= .6 ? "l" : "a";
  h += `<section class="card pad"><div class="gc">${ring(pr, keptN ? pc : "s", `<b class="num">${keptN ? Math.round(pr * 100) + "%" : "–"}</b>`, 84)}<div class="gt"><span class="tiny">Rules kept, 14 days</span>${w && w.p < 1 && pr < .85 ? `<span><b>Weakest:</b> “${esc(cfill(w.r.t, n).replace(/\.$/, ""))}” <span class="ts a">${w.h.c}/${w.h.n}</span></span>` : keptN && keptC === keptN ? `<span class="small">All holding. Add a harder one.</span>` : `<span class="small muted">Tick your day on Today to fill the dots.</span>`}</div></div></section>`;
  h += `<section class="sec"><header><h2>His day</h2></header><ol class="card tl">${p.items.map(x => { const past = rel(x.m) < rel(nm) && x !== nx;
      return `<li class="${x === nx ? "now" : past ? "past" : ""}"><details${x === nx ? " open" : ""}><summary><span class="tt num">${clock(pad(Math.floor(x.m / 60)) + ":" + pad(x.m % 60), 0).txt}</span><span class="tdot">${icon(x.area, "ic sm")}</span><b>${esc(x.label)}</b>${x === nx ? `<span class="pill p">Next</span>` : ""}</summary><p class="small muted">${esc(x.do)}</p></details></li>`; }).join("")}</ol>
    <details class="card more"><summary>Change times and training days</summary><form class="form" data-form="cday"><div class="field"><label for="c-wake">Wakes at</label><input class="inp num" id="c-wake" name="wake" type="time" value="${esc(state.profile.wake)}"></div>
      <div class="field"><label for="c-bed">In bed at</label><input class="inp num" id="c-bed" name="bed" type="time" value="${esc(n.bed)}"></div>
      <div class="field"><label for="c-train">Trains at</label><input class="inp num" id="c-train" name="train" type="time" value="${esc(C.trainAt)}"></div></form>
    <div class="row" role="group" aria-label="Training days" style="padding:0 16px 16px">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="c" data-act="tday" data-v="${d}" aria-pressed="${C.trainDays.includes(d)}">${DN[d]}</button>`).join("")}</div></details>
    ${(w0 => w0 < 7 || w0 > 9.5)(((toMin(state.profile.wake) - toMin(n.bed) + 1440) % 1440) / 60) ? `<p class="small" style="color:var(--mid)">${((toMin(state.profile.wake) - toMin(n.bed) + 1440) % 1440) / 60 < 7 ? `Only ${hm(((toMin(state.profile.wake) - toMin(n.bed) + 1440) % 1440) / 60)} between bed and wake. He needs 7 to 9.` : `Over 9 hours between bed and wake.`}</p>` : ""}</section>`;
  const TD = d => state.areas.includes("train") && C.trainDays.includes(d);
  h += `<section class="sec"><h2>His week</h2><div class="card wkstrip">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="wd${TD(d) ? " on" : ""}"><span class="tiny">${DN[d]}</span>${TD(d) ? icon("train") : d === 0 ? icon("week") : `<span class="wdot"></span>`}<span class="wl">${TD(d) ? "Train" : d === 0 ? "Review" : ""}</span></div>`).join("")}</div>
    </section>`;
  h += listView("rules", n, e) + listView("wont", n, e);
  return h;
}
function readList(f) { const kind = f.dataset.list, out = [], n = nums();
  state.char[kind].forEach((r, i) => { const inp = f.elements["t-" + i], sel = f.elements["m-" + i]; if (!inp) return; const v = inp.value.trim(); if (!v) return;
    const same = v === cfill(inp.dataset.orig, n); out.push({t: same ? inp.dataset.orig : v.slice(0, 120), m: sel && CMKEYS.includes(sel.value) ? sel.value : "none", own: !same || r.own ? 1 : 0}); });
  state.char[kind] = out; }

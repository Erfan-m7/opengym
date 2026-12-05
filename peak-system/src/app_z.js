/* ---------- shell ---------- */
const VIEWS = {today: vToday, week: vWeek, system: vSystem, simulate: vSim, character: vChar, you: vSystem, areas: vAreas, verdicts: vClaims, know: vClaims, protocol: vProtocol};
const TAB_OF = {you: "system", character: "system", areas: "system", simulate: "system", know: "protocol", verdicts: "protocol"};
function route() { const h = location.hash.slice(1); return VIEWS[h] || AREA[h] ? h : "today"; }
function render(keep) { const fs = ui.focusStat; ui.focusStat = false;
  const r = route(), y = window.scrollY, tab = "#" + (TAB_OF[r] || (AREA[r] ? "system" : r));
  document.querySelectorAll(".tab").forEach(a => a.getAttribute("href") === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.body.classList.toggle("nosetup", !state.setup); document.body.dataset.route = AREA[r] ? "area" : r;
  const html = AREA[r] ? vArea(AREA[r]) : VIEWS[r](), view = $("#view");
  if (keep && ui.lastRoute === r) { const t = document.createElement("div"); t.innerHTML = html; morph(view, t); } else view.innerHTML = html;
  ui.lastRoute = r;
  if (keep) window.scrollTo(0, y);
  if (fs) { const st = $("#saystat"); if (st) st.focus({preventScroll: true}); }
}
/* patch the live DOM to match fresh markup: nodes survive, so focus, open details, typed values and transitions do too */
function sameNode(x, y) { return x.nodeType === y.nodeType && x.nodeName === y.nodeName && (x.nodeType !== 1 || (x.dataset.key || "") === (y.dataset.key || "")); }
function morph(a, b) {
  const keyed = new Map(); for (const n of a.childNodes) if (n.nodeType === 1 && n.dataset.key) keyed.set(n.dataset.key, n);
  let i = 0;
  for (const y of [...b.childNodes]) {
    const k = y.nodeType === 1 && y.dataset.key, ref = a.childNodes[i] || null;
    let x = k ? keyed.get(k) : ref; if (k) keyed.delete(k); else if (x && x.nodeType === 1 && x.dataset.key) x = null;
    if (!x || !sameNode(x, y)) { a.insertBefore(y, ref); i++; continue; }
    if (x !== ref) a.insertBefore(x, ref);
    patchNode(x, y); i++;
  }
  while (a.childNodes.length > i) a.removeChild(a.lastChild);
}
function patchNode(x, y) {
  if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
  const field = /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName), active = x === document.activeElement;
  const userVal = field && x.tagName === "INPUT" && !/checkbox|radio/.test(x.type) && x.value !== (x.getAttribute("value") || "") && (y.getAttribute("value") || "") === (x.getAttribute("value") || "");
  const userChk = field && /checkbox|radio/.test(x.type) && x.checked !== x.defaultChecked && y.defaultChecked === x.defaultChecked;
  for (const at of [...x.attributes]) if (!y.hasAttribute(at.name) && !(at.name === "open" && x.tagName === "DETAILS")) x.removeAttribute(at.name);
  for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
  if (x.tagName === "TEXTAREA") { if (!active && x.value !== y.value) x.value = y.value; return; }
  morph(x, y);
  if (field && !active) { if (/checkbox|radio/.test(x.type)) { if (!userChk) x.checked = y.checked; } else if (!userVal) x.value = y.value; }
}
function soft(sel) {   // re-render around a form the person is still typing in
  const tmp = document.createElement("div"); tmp.innerHTML = AREA[route()] ? vArea(AREA[route()]) : VIEWS[route()]();
  const swap = (a, b) => { if (!b || a.matches(sel)) return; if (!a.querySelector(sel)) return a.replaceWith(b);
    const ca = [...a.children], cb = [...b.children]; if (ca.length !== cb.length) return; ca.forEach((c, i) => swap(c, cb[i])); };
  const a = [...$("#view").children], b = [...tmp.children]; if (a.length !== b.length) return render(1);
  a.forEach((c, i) => swap(c, b[i]));
}
function flash() { ui.saved = true; clearTimeout(flash.t); flash.t = setTimeout(() => { ui.saved = false; const s = $("#ci-saved"); if (s) s.textContent = "One tap each, skip any. Saves as you go"; }, 1800); }
function toastHide() { const t = $("#toast"); t.classList.remove("show", "u"); clearTimeout(toast.t); setTimeout(() => { if (!t.classList.contains("show")) t.textContent = ""; }, 250); }
function toastArm(ms) { const t = $("#toast"); clearTimeout(toast.t); toast.t = setTimeout(function f() { if (t.matches(":hover") || t.contains(document.activeElement)) { toast.t = setTimeout(f, 1000); return; } toastHide(); }, ms); }
function toast(msg) { const t = $("#toast"); t.classList.remove("u"); t.classList.add("show"); t.textContent = msg; toastArm(2400); }
function focusBack(sel) { const el = $(sel); if (el) el.focus({preventScroll: true}); return el; }
function go(view, to) { ui.to = to || null; if (to && /^k-/.test(to)) ui.liftEdit = true; if (location.hash.slice(1) === view) { render(); arrive(); } else location.hash = view; }
function arrive() { window.scrollTo(0, 0); const el = ui.to && document.getElementById(ui.to); ui.to = null; if (el) { const d = el.closest("details"); if (d) d.open = true; }
  if (el) { el.scrollIntoView({block: "center"}); (el.matches("input,select,button") ? el : el.querySelector("input,select,button") || el).focus({preventScroll: true}); }
  else $("#view").focus({preventScroll: true}); }
const matchV = () => { const q = ui.q.trim().toLowerCase(); return VERDICTS.filter(r => (ui.fc < 0 || r[2] === ui.fc) && (!q || (r[0] + " " + r[3] + " " + CATS[r[2]]).toLowerCase().includes(q))); };
const parseV = v => /^\d+$/.test(v) ? +v : v;
function areaOn(id) { if (!state.areas.includes(id)) state.areas.push(id); state.areas.sort((x, y) => LIFE.indexOf(AREA[x]) - LIFE.indexOf(AREA[y])); save(); toast(state.areas.length > 3 ? `Added ${AREA[id].t}. That is ${state.areas.length} areas; three at a time holds better` : `Added ${AREA[id].t} to your check-in`); }

document.addEventListener("click", e => {
  const vv = !e.target.closest("a,button") && e.target.closest(".v"); if (vv) { vv.classList.toggle("open"); vv.setAttribute("aria-expanded", vv.classList.contains("open")); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act, id = b.dataset.id;
  if (a.startsWith("ppl") && pplAct(a, b)) return;
  if (a.startsWith("claim") && claimAct(a, b)) return;
  if (a === "water") { waterAct(b); return; }
  if (b.dataset.review) { state.reviewed = reviewDue().due; save(); }
  if (a === "ci") { const v = parseV(b.dataset.v), f = b.dataset.f; const F = FIELDS[f], cur = L(ui.day)[f]; setL(ui.day, f, F.multi ? (v === 0 ? (cur === 0 ? undefined : 0) : ((cur || 0) ^ v) || 0) : cur === v ? undefined : v); save(); flash(); render(1); focusBack(`[data-act="ci"][data-f="${f}"][data-v="${b.dataset.v}"]`); }
  else if (a === "step") { const f = b.dataset.f, cur = L(ui.day)[f], d = +b.dataset.d; setL(ui.day, f, cur === undefined ? (d > 0 ? 1 : 0) : Math.max(0, Math.min(30, cur + d))); save(); flash(); render(1); focusBack(`[data-act="step"][data-f="${f}"][data-d="${b.dataset.d}"]`); }
  else if (a === "ack") { state.ack = key(new Date()); save(); render(1); toast("Good. The alert stays quiet for a week"); }
  else if (a === "asplan") { state.sleep[ui.day] = {b: state.profile.bed, w: state.profile.wake, p: 1}; save(); flash(); render(1); }
  else if (a === "asplan2") { const f = $('form[data-form="log"]'); if (TIME.test(f.elements.b.value) && TIME.test(f.elements.k.value)) state.sleep[ui.day] = {b: f.elements.b.value, w: f.elements.k.value}; ui.asplan = null; save(); flash(); render(1); }
  else if (a === "sameasy") { const y = key(addDays(fromKey(ui.day), -1)); for (const f of ciFields()) if (f !== "mood" && f !== "energy" && L(y)[f] !== undefined && L(ui.day)[f] === undefined) setL(ui.day, f, L(y)[f]); save(); flash(); render(1); toast("Copied from yesterday. Change any that differ"); }
  else if (a === "liftedit") { ui.liftEdit = true; render(1); focusBack("#k-squat"); }
  else if (a === "gedit") { ui.gedit = ui.gedit === id ? null : id; render(1); focusBack(ui.gedit ? `[data-act="setgoal"][aria-pressed="true"]` : `[data-act="gedit"]`); }
  else if (a === "setgoal") { state.goals[id] = b.dataset.v; ui.gedit = null; save(); render(1); toast("Goal changed"); focusBack(`[data-act="gedit"]`); }
  else if (a === "goaledit") { ui.goalEdit = true; render(1); focusBack("#goal"); }
  else if (a === "tel") { location.href = "tel:" + b.dataset.v; }
  else if (a === "tick") { const k = b.dataset.k, id = b.dataset.id, cur = stepState(k, id), how = b.dataset.how !== undefined ? b.dataset.how : (cur === "d" ? "" : "d"); const hero = !!b.closest(".now"); if (hero) { const it = dayPlan(nums(), k).items.find(x => x.id === id); if (it) ui.floor = {k, r: (it.m - dayPlan(nums(), k).wm + 1440) % 1440}; } doStep(k, id, how); if (hero) focusBack('.now [data-how="d"]') || focusBack(".now .btn"); else { const r = $(`.srow [data-act="tick"][data-id="${id}"]`); if (r && r.offsetParent) r.focus({preventScroll: true}); else focusBack('.now [data-how="d"]'); } }
  else if (a === "money") { state.money = !state.money; save(); render(1); toast(state.money ? "Money check added to Sundays" : "Money check off"); }
  else if (a === "priedit") { ui.priEdit = true; render(1); focusBack("#pri"); }
  else if (a === "weekok") { state.week = state.week || {}; state.week[b.dataset.k] = Object.assign(state.week[b.dataset.k] || {}, {ok: 1}); save(); render(1); toast("Week set"); }
  else if (a === "energy") { const k = key(new Date()); setL(k, "energy", +b.dataset.v); save(); flash(); render(1); const c = capacity(k); toast(c.mode ? MODES[c.mode].t : "Saved"); focusBack('.now [data-how="d"]'); }
  else if (a === "moodtap") { const k = runKey(); setL(k, "mood", +b.dataset.v); save(); flash(); render(1); toast("Saved. It feeds your patterns."); focusBack('.now [data-how="d"]'); }
  else if (a === "modewhy") { ui.modeWhy = !ui.modeWhy; render(1); focusBack(".mode"); }
  else if (a === "expstart") { if (expActive()) { toast("Finish the running experiment first"); return; } state.exps = state.exps || []; state.exps.push({id: b.dataset.id, start: b.dataset.now ? runKey() : key(addDays(fromKey(runKey()), 1))}); save(); render(1); toast(b.dataset.now ? "Experiment started. Today's plan changed." : "Experiment starts tomorrow"); }
  else if (a === "expstop") { const x = (state.exps || []).find(y => !y.closed && !y.stopped); if (x) x.stopped = runKey(); save(); render(1); toast("Experiment stopped"); }
  else if (a === "expclose") { const x = (state.exps || []).slice().reverse().find(y => !y.closed); if (x) x.closed = true; save(); render(1); }
  else if (a === "expkeep") { const x = (state.exps || []).slice().reverse().find(y => !y.closed); if (x) { const r = EXP[x.id].rule, list = state.char[r.kind]; if (!list.some(y => y.t === r.t)) list.unshift({t: r.t, m: r.m, own: 1}); x.closed = true; x.kept = true; } save(); render(1); toast("Added to his rules"); }
  else if (a === "seasonedit") { ui.seasonEdit = true; render(1); focusBack("#sn"); }
  else if (a === "calask") { ui.calConfirm = true; render(1); focusBack('[data-act="calgo"]'); }
  else if (a === "calno") { ui.calConfirm = false; render(1); focusBack('[data-act="calask"]'); }
  else if (a === "calgo") { calAdd(); }
  else if (a === "simtog") { const s = new Set(ui.sim || ["train3", "creatine"]); s.has(b.dataset.s) ? s.delete(b.dataset.s) : s.add(b.dataset.s); if (b.dataset.s === "train30" && s.has("train30")) s.delete("train3"); if (b.dataset.s === "train3" && s.has("train3")) s.delete("train30"); ui.sim = [...s]; render(1); focusBack(`[data-act="simtog"][data-s="${b.dataset.s}"]`); }
  else if (a === "simh") { ui.simT = +b.dataset.v; render(1); focusBack(`[data-act="simh"][data-v="${b.dataset.v}"]`); }
  else if (a === "simm") { ui.simM = b.dataset.v; render(1); focusBack(`[data-act="simm"][data-v="${b.dataset.v}"]`); }
  else if (a === "trainadj") { const k = b.dataset.k; doStep(k, "train", "d"); ui.day = k; ui.liftFix = true; render(1); focusBack(".lfix input"); }
  else if (a === "liftfix") { ui.day = runKey(); ui.liftFix = true; render(1); focusBack(".lfix input"); }
  else if (a === "skinrun") { skinAnalyse(); }
  else if (a === "skinstop") { if (ui.skinCtl) ui.skinCtl.abort(); }
  else if (a === "skinclear") { (ui.skinUrls || []).forEach(u => u && URL.revokeObjectURL(u)); ui.skinImgs = []; ui.skinUrls = []; render(1); }
  else if (a === "skinshow") { ui.skinShow = +b.dataset.v; render(1); }
  else if (a === "twinbuild") { twinBuild(); }
  else if (a === "twinsim") { twinSimulate(); }
  else if (a === "twinstop") { if (ui.twinCtl) ui.twinCtl.abort(); }
  else if (a === "twinex") { ui.twinQ = b.dataset.v; render(1); focusBack("#twq"); }
  else if (a === "twinshow") { ui.twinShow = +b.dataset.v; render(1); }
  else if (a === "twinrebuild") { ui.twinRebuild = true; render(1); focusBack("#twtext"); }
  else if (a === "twincancel") { ui.twinRebuild = false; ui.twinPosts = []; ui.twinFiles = []; ui.twinImgs = []; render(1); }
  else if (a === "twinforget") { delete state.twin; delete state.twinRuns; ui.twinRebuild = false; save(); render(1); toast("Twin and its simulations deleted"); }
  else if (a === "undo") { const id = ui.undo && ui.undo.id; undoStep(); toastHide(); if (id) { const h = $(`.now [data-id="${id}"][data-how="d"]`), r = $(`.srow [data-act="tick"][data-id="${id}"]`); if (h) h.focus({preventScroll: true}); else if (r && r.offsetParent) r.focus({preventScroll: true}); } }
  else if (a === "prop") { const f = +b.dataset.from, t = +b.dataset.to, DN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]; state.char.trainDays = state.char.trainDays.filter(x => x !== f).concat(t).sort(); save(); render(1); toast(`Training moved from ${DN[f]} to ${DN[t]}. Change it any time on Character.`); }
  else if (a === "propno") { state.dismiss = state.dismiss || {}; state.dismiss[b.dataset.id] = b.dataset.k; save(); render(1); toast("Kept as it is. Asking again in 2 weeks."); }
  else if (a === "movetrain") { const k = b.dataset.k, nk = nextK(k); ui.undo = {k, nk, snap: JSON.stringify({l: state.log[k], s: state.sleep[k], s2: state.sleep[nk], d: (state.done || {})[k], li: state.lifts[k]}), mv: nk}; state.moved = state.moved || {}; state.moved[nk] = 1; setL(k, "train", "rest"); save(); toastU(`Training moved to ${nice(nk, {weekday: "long"})}`); render(1); focusBack(".now .btn"); }
  else if (a === "pclose") { const f = ui.pf; ui.pf = null; render(1); focusBack(`[data-act="pedit2"][data-f="${f}"]`); }
  else if (a === "rvopen") { ui.rvOpen = true; render(1); focusBack(".review h2"); }
  else if (a === "waist") { ui.waist = true; render(1); focusBack("#waist"); }
  else if (a === "taps") { ui.taps = !ui.taps; render(1); }
  else if (a === "pedit2") { ui.pf = ui.pf === b.dataset.f ? null : b.dataset.f; render(1); focusBack(`[data-act="pedit2"][data-f="${b.dataset.f}"]`); }
  else if (a === "mic") { const d = ui.dict; if (!d) return; if (ui.listening) { d.stop().catch(() => {}); } else { const t = $("#say"); ui.base = t && t.value ? t.value.trim() + " " : ""; d.start().catch(err => { if (err && ["not_granted", "unavailable"].includes(err.code)) { ui.mic = false; render(1); } }); } }
  else if (a === "allf") { ui.allf = !ui.allf; render(1); focusBack('[data-act="allf"]'); }
  else if (a === "day" && route() === "week") { ui.day = b.dataset.k; location.hash = "today"; }
  else if (a === "day") { ui.day = b.dataset.k; render(1); if (AREA[route()]) document.getElementById("lifts")?.scrollIntoView({block: "start"}); else focusBack(`[data-act="day"][data-k="${ui.day}"]`); }
  else if (a === "area-on") { areaOn(id); render(1); }
  else if (a === "area-off") { state.areas = state.areas.filter(x => x !== id); save(); render(1); toast(`${AREA[id].t} removed from your check-in. Its data stays.`); }
  else if (a === "reviewed") { state.reviewed = reviewDue().due; save(); render(1); toast("Plans kept. Next review on Sunday evening"); }
  else if (a === "go") go(b.dataset.v, b.dataset.to);
  else if (a === "plan") { ui.pedit = id; go(id, "plan-" + id); }
  else if (a === "pedit") { ui.pedit = ui.pedit === id ? null : id; render(1); focusBack(ui.pedit ? "#plan-" + id : `[data-act="pedit"][data-id="${id}"]`); }
  else if (a === "bed") { state.profile.bed = b.dataset.v; save(); render(1); toast("Bedtime set to " + clock(b.dataset.v, 0).txt + ". Cut-offs moved with it"); }
  else if (a === "lib") { ui.fc = b.dataset.c != null ? +b.dataset.c : -1; ui.q = b.dataset.q || ""; ui.fv = ""; ui.all = false; go("verdicts"); }
  else if (a === "cedit") { const v = b.dataset.v; ui.cedit = ui.cedit === v ? null : v; render(1); focusBack(v === "who" && ui.cedit ? "#who" : ui.cedit ? `#ct-${v}-0` : `[data-act="cedit"][data-v="${v}"]`); }
  else if (a === "cdel" || a === "cadd") { const f = b.closest("form"), kind = b.dataset.list; readList(f); if (a === "cdel") state.char[kind].splice(+b.dataset.i, 1); else state.char[kind].push({t: kind === "wont" ? "No " : "", m: "none"}); render(1); focusBack(a === "cadd" ? `#ct-${kind}-${state.char[kind].length - 1}` : `#c-${kind} [data-act="cadd"]`); }
  else if (a === "tday") { const d = +b.dataset.v, t = state.char.trainDays, i = t.indexOf(d); i < 0 ? t.push(d) : t.splice(i, 1); save(); render(1); focusBack(`[data-act="tday"][data-v="${d}"]`); }
  else if (a === "goto") { ui.acc = id; }
  else if (a === "acc") { ui.acc = ui.acc === id ? null : id; render(1); focusBack(`#acc-${id}>button`); }
  else if (a === "fv") { ui.fv = b.dataset.v; render(1); focusBack(`[data-act="fv"][data-v="${ui.fv}"]`); }
  else if (a === "fc") { ui.fc = +b.dataset.c; render(1); focusBack(`[data-act="fc"][data-c="${ui.fc}"]`); }
  else if (a === "all") { ui.all = true; render(1); }
  else if (a === "clear") { ui.q = ""; ui.fv = ""; ui.fc = -1; render(1); focusBack("#q"); }
  else if (a === "once") { const i = state.once.indexOf(id); i < 0 ? state.once.push(id) : state.once.splice(i, 1); save(); render(1); focusBack(`[data-act="once"][data-id="${id}"]`); }
  else if (a === "dellift") { delete state.lifts[ui.day]; if (L(ui.day).train === "lift") setL(ui.day, "train", undefined); save(); render(1); toast("Session deleted"); }
  else if (a === "copy") { const v = b.dataset.v; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast("Copied " + v), () => toast("Select the number to copy it")); }
});
document.addEventListener("keydown", e => { const v = e.target.closest && e.target.closest(".v"); if (v && e.target === v && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); v.click(); } });
document.addEventListener("submit", e => {
  e.preventDefault(); const f = e.target, el = f.elements, kind = f.dataset.form;
  if (kind === "ppl") { pplAdd(el); return; }
  if (kind === "claim") { ui.claimQ = el.claimq.value; if (!ui.claimBusy) claimCheck(); return; }
  if (kind === "liftq") { ui.liftFix = false; const cur = state.lifts[ui.day] || {}; for (const [id] of SLOTS) if (cur[id] && el["reps-" + id]) { const r = +el["reps-" + id].value, kg = +el["kg-" + id].value || 0; if (r > 0) cur[id] = Object.assign({}, cur[id], {reps: r, kg}); } state.lifts[ui.day] = cur; ui.pf = null; save(); flash(); render(1); toast("Lifts updated"); return; }
  if (kind === "say") { const v = el.say.value.trim(); if (v && !ui.parsing) { if (ui.listening && ui.dict) ui.dict.stop().catch(() => {}); sayDay(v); } else if (!v) { ui.sayMsg = "Write or say a sentence about your day first."; render(1); focusBack("#say"); } return; }
  if (kind === "plan") { const v = el.plan.value.trim(), id = f.dataset.id; if (v) state.plans[id] = v; else delete state.plans[id]; ui.pedit = null; let msg = "Plan saved";
    if (v && !state.areas.includes(id)) { const add = AREA[id].fields.filter(x => !(state.xf || []).includes(x)); if (add.length) { state.xf = (state.xf || []).concat(add); msg = `Plan saved. Added ${add.map(x => FIELDS[x].t.toLowerCase()).join(" and ")} to your check-in`; } }
    save(); render(1); toast(msg); }
  else if (kind === "who") { state.char.who = el.who.value.trim().slice(0, 160); ui.cedit = null; save(); render(1); toast("Saved"); }
  else if (kind === "clist") { readList(f); ui.cedit = null; save(); render(1); toast("Saved"); focusBack(`[data-act="cedit"][data-v="${f.dataset.list}"]`); }
  else if (kind === "pri") { const mk = key(monday(fromKey(runKey()))); state.week = state.week || {}; state.week[mk] = Object.assign(state.week[mk] || {}, {pri: el.pri.value.trim().slice(0, 60)}); ui.priEdit = false; save(); render(1); toast(el.pri.value.trim() ? "Priority set. Focus blocks go to it." : "Priority cleared"); }
  else if (kind === "season") { state.season = Object.assign(state.season || {}, {name: el.name.value.trim().slice(0, 40) || "Build momentum", start: (state.season && state.season.start) || key(monday(new Date())), prio: [el.p0.value, el.p1.value, el.p2.value].map(v => v.trim().slice(0, 60))}); ui.seasonEdit = false; save(); render(1); toast("Season saved"); }
  else if (kind === "waist") { const v = +el.waist.value; if (v >= 50 && v <= 160) { state.waist[key(new Date())] = v; ui.waist = false; save(); render(1); toast("Waist saved"); } }
  else if (kind === "goal") { state.goal = el.goal.value.trim(); ui.goalEdit = false; save(); render(1); toast(state.goal ? "Goal saved" : "Goal cleared"); }
  else if (kind === "setup") {
    const picks = [...f.querySelectorAll('input[name="h"]:checked')].map(i => i.value);
    if (!picks.length) { $("#s-err").textContent = "Pick at least one area to start."; $("#s-err").hidden = false; return; }
    const d0 = new Date(); state.startedAt = d0.getHours() * 60 + d0.getMinutes(); const kg = +el.kg.value, cm = +el.cm.value; if (kg >= 40 && kg <= 200) state.profile.kg = kg; if (cm >= 140 && cm <= 220) state.profile.cm = cm;
    if (TIME.test(el.bed.value)) state.profile.bed = el.bed.value; if (TIME.test(el.wake.value)) state.profile.wake = el.wake.value;
    state.areas = picks; state.setup = true; state.started = key(new Date()); save(); render(); window.scrollTo(0, 0);
  }
  else if (kind === "lift") {
    const s = {}; for (const [id] of SLOTS) { const reps = +el["reps-" + id].value; if (reps > 0) { s[id] = {ex: el["ex-" + id].value, kg: +el["kg-" + id].value || 0, reps, sets: +el["sets-" + id].value || 1}; state.ex[id] = s[id].ex; } }
    if (!Object.keys(s).length) { $("#lift-err").hidden = false; return; }
    state.lifts[ui.day] = s; setL(ui.day, "train", "lift"); ui.liftEdit = false; save(); render(1); toast("Session saved");
  }
});
document.addEventListener("change", e => { if (e.target.matches && e.target.matches("[data-skinfile]")) { const i = +e.target.dataset.skinfile, f = e.target.files && e.target.files[0], lim = SAMPLE_LIMITS && SAMPLE_LIMITS.images; if (!f) return; if (!lim || !lim.mediaTypes.includes(f.type) || f.size > lim.maxInputBytes) { toast("That photo type or size can't be sent"); return; } ui.skinImgs = ui.skinImgs || []; ui.skinUrls = ui.skinUrls || []; if (ui.skinUrls[i]) URL.revokeObjectURL(ui.skinUrls[i]); ui.skinImgs[i] = f; ui.skinUrls[i] = URL.createObjectURL(f); render(1); return; } if (e.target.matches && e.target.matches("[data-twfile]")) { twinFiles(e.target); return; } if (e.target.matches && e.target.matches("[data-simsup]")) { ui.simSup = e.target.value; render(1); focusBack("#simsup"); return; } const t = e.target; if (t.name === "h" && t.closest('form[data-form="setup"]')) { const on = t.form.querySelectorAll('input[name="h"]:checked'), err = $("#s-err");
  if (on.length > 3) { t.checked = false; err.textContent = "Three at most to start. Add more once these hold."; err.hidden = false; } else err.hidden = true; } });
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#toast").classList.contains("show")) { const inT = $("#toast").contains(document.activeElement); toastHide(); if (inT) focusBack('.now [data-how="d"]'); if (!ui.pf) return; }
  if (e.key === "Escape" && ui.pf) { const f = ui.pf; ui.pf = null; render(1); focusBack(`[data-act="pedit2"][data-f="${f}"]`); return; }
  const dy = e.target.closest && e.target.closest(".week .day"); if (dy && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); const all = [...document.querySelectorAll(".week .day")], i = all.indexOf(dy) + (e.key === "ArrowRight" ? 1 : -1); if (all[i]) { all[i].click(); focusBack(`[data-act="day"][data-k="${all[i].dataset.k}"]`); } return; }
  if (e.target.id === "say" && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.target.form.requestSubmit(); } });
document.addEventListener("input", e => { if (e.target.id === "say") ui.draft = e.target.value; if (e.target.id === "claimq") ui.claimQ = e.target.value; if (e.target.matches && e.target.matches("[data-twtext]")) ui.twinText = e.target.value; if (e.target.matches && e.target.matches("[data-twq]")) ui.twinQ = e.target.value; if (e.target.matches && e.target.matches("[data-sknote]")) ui.skinNote = e.target.value; if (e.target.id === "q") { ui.q = e.target.value; const base = matchV(); $("#vlist").innerHTML = vList(base.filter(r => !ui.fv || r[1] === ui.fv));
  document.querySelectorAll('[data-act="fv"]').forEach(b => { const s = b.querySelector(".num"); if (s) s.textContent = b.dataset.v ? base.filter(r => r[1] === b.dataset.v).length : base.length; }); } });
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.topic) { ui.fc = +t.value; render(1); focusBack("#topic"); return; }
  if (t.dataset.goal) { state.goals[t.dataset.goal] = t.value; save(); render(1); focusBack("#" + t.id); toast("Goal changed"); return; }
  const f = t.closest("form[data-form]"); if (!f) return; const el = f.elements, id = t.id;
  if (f.dataset.form === "profile") {
    const kg = +el.kg.value, cm = +el.cm.value;
    if (kg >= 40 && kg <= 200) state.profile.kg = kg;
    if (cm >= 140 && cm <= 220) state.profile.cm = cm;
    if (TIME.test(el.bed.value)) state.profile.bed = el.bed.value;
    save(); soft('form[data-form="profile"]');
  } else if (f.dataset.form === "cday") {
    if (TIME.test(el.wake.value)) state.profile.wake = el.wake.value;
    if (TIME.test(el.bed.value)) state.profile.bed = el.bed.value;
    if (TIME.test(el.train.value)) state.char.trainAt = el.train.value;
    save(); soft('form[data-form="cday"]');
  } else if (f.dataset.form === "log") {
    const k = ui.day;
    if (el.w) { const w = +el.w.value; if (w >= 40 && w <= 200) state.w[k] = Math.round(w * 10) / 10; else if (!el.w.value) delete state.w[k]; }
    if (TIME.test(el.b.value) || TIME.test(el.k.value)) state.sleep[k] = {b: el.b.value, w: el.k.value}; else delete state.sleep[k];
    save(); flash(); soft("form.log"); const sv = $("#ci-saved"); if (sv) sv.textContent = "Saved";
  }
});
window.addEventListener("hashchange", () => { render(); if (route() === "protocol" && ui.acc) { const el = $("#acc-" + ui.acc); window.scrollTo(0, 0); if (el) el.scrollIntoView({block: "start"}); return; } arrive(); });
document.addEventListener("toggle", e => { const d = e.target; if (d.dataset && d.dataset.dk) { ui.so = ui.so || {}; ui.so[d.dataset.dk] = d.open; } }, true);
document.addEventListener("visibilitychange", () => { if (!document.hidden && route() === "today" && !(document.activeElement && document.activeElement.closest("form"))) { const t = key(new Date()); if (ui.day !== t) ui.day = t; render(1); } });

render(); setSync(0);
setInterval(() => { const a = document.activeElement; if (route() === "today" && !ui.pf && !ui.parsing && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && !document.querySelector("details[open].why")) render(1); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && route() === "today") { const a = document.activeElement; if (!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) render(1); } }); connect(); initLlm(); initVoice(); twinInit();

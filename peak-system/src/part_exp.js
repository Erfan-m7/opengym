/* ---------- experiments: one 7-day change at a time, judged against your own previous two weeks ---------- */
const EXPS = [
  {id: "cafnoon", t: "Last coffee by noon", hyp: "Earlier caffeine means more sleep", metric: "sleepH", target: 1 / 3, lever: "caf", rule: {t: "No caffeine after noon.", m: "caf", kind: "wont"}, step: {id: "caf", m: 300, do: "Last coffee or energy drink now. Experiment: nothing after noon."}},
  {id: "phoneout", t: "Phone charges outside the bedroom", hyp: "No phone in bed means more sleep", metric: "sleepH", target: 1 / 3, lever: "phone", rule: {t: "No phone in the bedroom.", m: "phone", kind: "wont"}, step: {id: "phone", do: "Experiment: phone goes on the charger outside the bedroom."}},
  {id: "earlybed", t: "In bed 30 minutes earlier", hyp: "More sleep lifts next-day energy", metric: "energy", target: .5, lever: "sleep", rule: {t: "In bed 30 minutes earlier.", m: "bed", kind: "rules"}, bed: -30},
  {id: "morninglight", t: "15 minutes outside before 9", hyp: "Morning daylight lifts energy", metric: "energy", target: .5, lever: "out", rule: {t: "Daylight before 9 every day.", m: "out", kind: "rules"}, step: {id: "out", do: "Experiment: 15 minutes outside before 9."}},
  {id: "weekdaydry", t: "No alcohol Monday to Thursday", hyp: "Dry weeknights lift next-day energy", metric: "energy", target: .5, lever: "dry", rule: {t: "No drinks Monday to Thursday.", m: "dry", kind: "wont"}, dry: [1, 2, 3, 4]},
  {id: "inperson", t: "See someone in person 3 times", hyp: "Time with people lifts mood", metric: "mood", target: .5, lever: "people", rule: {t: "See a friend in person three times a week.", m: "social", kind: "rules"}, add: {id: "social", label: "See someone in person", area: "people", off: 600, do: "Experiment: plan a meal, a session or a walk with someone.", why: "Part of this week's experiment."}}
];
const EXP = Object.fromEntries(EXPS.map(x => [x.id, x]));
const expEnd = x => key(addDays(fromKey(x.start), 7));
function expOn(k) { return (state.exps || []).find(x => !x.stopped && k >= x.start && k < expEnd(x)) || null; }
function expActive() { return expOn(runKey()); }
// how a running experiment changes the plan for day k (called from adapt; past days keep their own range)
function applyExp(A, k, n) {
  const x = expOn(k); if (!x) return; const e = EXP[x.id]; if (!e) return;
  const tag = `Experiment, day ${Math.round((fromKey(k) - fromKey(x.start)) / 864e5) + 1} of 7: ${e.t.toLowerCase()}.`;
  if (e.bed) { A.bed = (A.bed || 0) + e.bed; (A.bedWhy = A.bedWhy || []).push("this week's experiment, 30 minutes earlier"); }
  if (e.step) A.items[e.step.id] = Object.assign({}, A.items[e.step.id], {do: e.step.do, adj: tag});
  if (e.step && e.step.id === "caf") A.cafNoon = true;
  if (e.dry && e.dry.includes(fromKey(k).getDay())) A.add.push({id: "drinks", label: "No drinks tonight", area: "limits", off: 660, do: "Experiment: alcohol-free tonight.", why: "Part of this week's experiment.", adj: tag});
  if (e.add) A.add.push(Object.assign({}, e.add, {adj: tag}));
  A.notes.unshift({area: e.lever === "people" ? "people" : e.lever === "dry" ? "limits" : "sleep", t: `Experiment: ${e.t}`, why: `${e.hyp}? Day ${Math.round((fromKey(k) - fromKey(x.start)) / 864e5) + 1} of 7. The result compares with your previous two weeks.`});
}
// result: mean outcome in the 7 days vs the 14 days before; needs >= 4 and >= 5 readings
function expAdh(x) { let c = 0, n = 0;
  for (let i = 0; i < 7; i++) { const d = key(addDays(fromKey(x.start), i)); if (d > runKey()) break; const l = L(d); let f = null;
    if (x.id === "cafnoon") f = l.caf === undefined ? null : l.caf !== 2;
    else if (x.id === "phoneout") f = l.phone === undefined ? null : l.phone === 1;
    else if (x.id === "earlybed") { const s = state.sleep[nextK(d)]; f = s && TIME.test(s.b || "") ? dMin(s.b, state.profile.bed) <= -15 : null; }
    else if (x.id === "morninglight") f = l.out === undefined ? null : l.out >= 1;
    else if (x.id === "weekdaydry") f = [1, 2, 3, 4].includes(fromKey(d).getDay()) && l.drinks !== undefined ? l.drinks === 0 : null;
    else if (x.id === "inperson") f = l.social === undefined ? null : l.social >= 2 ? true : null;
    if (f !== null) { n++; if (f) c++; } }
  return {c, n}; }
function expResult(x) {
  const e = EXP[x.id], f = OV[e.metric], during = [], base = [];
  for (let i = 0; i < 7; i++) { const d = key(addDays(fromKey(x.start), i)); if (d > runKey()) break; const v = f(d); if (v !== null) during.push(v); }
  for (let i = 1; i <= 14; i++) { const v = f(key(addDays(fromKey(x.start), -i))); if (v !== null) base.push(v); }
  const done = runKey() >= expEnd(x) || x.stopped;
  if (during.length < 4 || base.length < 5) return {status: done ? "unclear" : "running", during, base, diff: null};
  const diff = avg(during) - avg(base), adh = expAdh(x), followed = x.id === "inperson" ? adh.c >= 2 : !(adh.n >= 3 && adh.c / adh.n < .6);
  const status = !done ? "running" : !followed ? "notdone" : diff >= e.target ? "worked" : diff <= -e.target ? "worse" : "nochange";
  return {status, during, base, diff, adh};
}
const EXP_STATUS = {running: "Running", worked: "Worked for you", nochange: "No clear change", worse: "Worse", unclear: "Not enough data", notdone: "Not followed"};
const expDiffTxt = (e, d) => d === null ? "not enough data yet" : e.metric === "sleepH" ? `${d >= 0 ? "+" : "−"}${Math.round(Math.abs(d) * 60)} min sleep` : `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} ${e.metric}`;
// the suggestion: aimed at the keystone if there is one, else at the weakest outcome
function expSuggest() {
  const done = new Set((state.exps || []).map(x => x.id)), L0 = linkStats(runKey());
  const byLever = {sleep: "earlybed", bed: "earlybed", caf: "cafnoon", phone: "phoneout", out: "morninglight", dry: "weekdaydry", people: "inperson"};
  const pick = L0.keystone && byLever[L0.keystone.lv];
  if (pick && !done.has(pick)) return {e: EXP[pick], why: `Your data links ${LEVERS[L0.keystone.lv].t.toLowerCase()} with ${L0.keystone.links.map(x => OUTCOMES[x.oc].t).join(" and ")}. Test it on purpose.`};
  const sl = series(runKey(), 14, "energy"), order = avg(sl) && avg(sl) < 3.2 ? ["earlybed", "morninglight", "cafnoon", "weekdaydry", "phoneout", "inperson"] : ["cafnoon", "phoneout", "morninglight", "inperson", "earlybed", "weekdaydry"];
  const id = order.find(i => !done.has(i)); return id ? {e: EXP[id], why: EXP[id].hyp + "? One week tells you whether it holds for you."} : null;
}
function expCard(k) {
  const x = (state.exps || []).slice().reverse().find(y => !y.closed), s = !x && expSuggest();
  if (x) { const e = EXP[x.id], r = expResult(x), day = Math.min(7, Math.round((fromKey(runKey()) - fromKey(x.start)) / 864e5) + 1);
    if (r.status === "running") return `<div class="card exp" data-key="exp"><span class="eyebrow">Experiment · day ${day} of 7</span><b class="et">${esc(e.t)}</b><span class="small muted">${esc(e.hyp)}. Measured by your ${e.metric === "sleepH" ? "sleep" : e.metric}.</span><div class="ebar"><i style="width:${Math.round(day / 7 * 100)}%"></i></div><div class="row"><button class="btn ghost sm" data-act="expstop">Stop early</button></div></div>`;
    return `<div class="card exp ${r.status}" data-key="exp"><span class="eyebrow">Experiment result</span><b class="et">${esc(e.t)}: ${esc(EXP_STATUS[r.status])}</b><span class="small muted">${r.status === "notdone" ? `You followed it on ${r.adh.c} of ${r.adh.n} days, so this can't tell whether it works. Try it again when the week suits.` : r.diff === null ? "Too few readings to tell. Log energy, mood and sleep for a fair test." : `${esc(expDiffTxt(e, r.diff))} vs your previous two weeks (${r.during.length} days vs ${r.base.length}). One week is a hint, not proof.`}</span>
      <div class="row">${r.status === "worked" ? `<button class="btn sm" data-act="expkeep">Keep it as a rule</button>` : ""}<button class="btn ghost sm" data-act="expclose">${r.status === "worked" ? "Not now" : "Close"}</button></div></div>`; }
  if (!s) return "";
  return `<div class="card exp" data-key="exp"><span class="eyebrow">Try for 7 days</span><b class="et">${esc(s.e.t)}</b><span class="small muted">${esc(s.why)}</span><div class="row"><button class="btn sm" data-act="expstart" data-id="${s.e.id}">Start tomorrow</button><button class="btn ghost sm" data-act="expstart" data-id="${s.e.id}" data-now="1">Start today</button></div></div>`;
}

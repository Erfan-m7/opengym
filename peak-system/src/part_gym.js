/* ---------- the gym program: two full-body sessions, alternating; double progression ---------- */
const PROG = {
  A: {t: "Session A", sub: "Squat, bench, row", main: [
    {id: "squat", ex: "Back squat", sets: 3, lo: 5, hi: 8, inc: 5, bw: .5},
    {id: "push", ex: "Bench press", sets: 3, lo: 6, hi: 10, inc: 2.5, bw: .4},
    {id: "pull", ex: "Barbell row", sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .35}],
    acc: [["Lateral raise", "2 × 12–15"], ["Plank", "3 × 30–45 s"]]},
  B: {t: "Session B", sub: "Deadlift, press, pull-up", main: [
    {id: "hinge", ex: "Romanian deadlift", sets: 3, lo: 6, hi: 10, inc: 5, bw: .5},
    {id: "press", ex: "Overhead press", sets: 3, lo: 6, hi: 10, inc: 2.5, bw: .25},
    {id: "pull", ex: "Pull-up", sets: 3, lo: 5, hi: 10, inc: 2.5, bw: 0}],
    acc: [["Split squat", "2 × 8–12 each leg"], ["Curl, then triceps pushdown", "2 × 10–15"]]}
};
const r25 = v => Math.max(2.5, Math.round(v / 2.5) * 2.5);
// which session a day gets: alternate with every lifting day before it
function sessionFor(k) { const n = Object.keys(state.lifts).filter(d => d < k && state.lifts[d]).length; return n % 2 ? "B" : "A"; }
function exTarget(m, k, mode) {
  const h = liftHist(m.id).filter(r => r.k < k && (r.ex || "") === m.ex), r = h[h.length - 1], kg0 = state.profile.kg || nums().kg || 70;
  let t;
  if (!r) t = m.bw ? {kg: Math.max(20, r25(kg0 * m.bw)), reps: m.lo, start: 1, note: `Starting estimate. If 3+ reps are left in the tank, add ${m.inc} kg next time.`} : {kg: 0, reps: m.lo, start: 1, note: "Can't do 5? Use a band, or lat pulldown at about 40% of body weight."};
  else {
    const fails = h.slice(-2).filter(x => +x.reps < m.lo).length, stall = liftStalled(h);
    if (r.kg && (fails >= 2 || stall)) t = {kg: r25(r.kg * .9), reps: fails >= 2 ? m.lo : Math.min(m.hi, +r.reps), adj: fails >= 2 ? `Below ${m.lo} reps twice, so 10% lighter to build back.` : `Stalled 3 sessions at ${liftTxt(r, 1)}, so 10% lighter.`};
    else if (+r.reps >= m.hi) t = r.kg || m.bw ? {kg: +r.kg + m.inc, reps: m.lo, up: 1} : {kg: 2.5, reps: m.lo, up: 1, note: "Top of the range: add 2.5 kg with a belt or a dumbbell."};
    else t = {kg: +r.kg || 0, reps: Math.max(m.lo, +r.reps + 1)};
  }
  let sets = m.sets;
  if (mode === "recover") sets = Math.max(2, sets - 1);
  return Object.assign({id: m.id, ex: m.ex, sets, lo: m.lo, hi: m.hi}, t);
}
function sessionTargets(k) {
  const S = PROG[sessionFor(k)], mode = capacity(k).mode, out = S.main.map(m => exTarget(m, k, mode));
  if (mode === "push" && out[0] && out[0].reps < out[0].hi) out[0].reps += 1;
  return out;
}
const tgtTxt = t => `${t.sets} × ${t.reps}${t.kg ? ` @ ${t.kg} kg` : ""}`;
function tgtList(k, fold) {
  const S = PROG[sessionFor(k)], t = sessionTargets(k);
  return `<p class="small sess"><b>${S.t}</b> · ${esc(S.sub)} · about 50 minutes</p>
    <ul class="tgts">${t.map(y => `<li${y.start ? ' class="new"' : ""}><span>${esc(y.ex)}${y.up ? ` <span class="upt">↑</span>` : ""}${y.adj ? ` <span class="adjd" title="${esc(y.adj)}" aria-hidden="true"></span>` : ""}<span class="tiny rr">${y.lo}–${y.hi} reps${y.start ? " · start" : ""}</span></span><b class="num">${esc(tgtTxt(y))}</b></li>`).join("")}
    ${fold ? "" : S.acc.map(([a, sr]) => `<li class="acc"><span>${esc(a)}</span><span class="num">${sr}</span></li>`).join("")}</ul>
    ${t.filter(y => y.adj).map(y => `<p class="adjl"><span class="adjd" aria-hidden="true"></span>${esc(y.ex)}: ${esc(y.adj)}</p>`).join("")}
    ${(extra => fold ? `<details class="why gx"><summary>Warm-up, accessories and notes</summary>${extra}</details>` : extra)(`${fold ? `<ul class="tgts">${S.acc.map(([a, sr]) => `<li class="acc"><span>${esc(a)}</span><span class="num">${sr}</span></li>`).join("")}</ul>` : ""}${t.filter(y => y.note).map(y => `<p class="adjl nt"><span class="adjd" aria-hidden="true"></span>${esc(y.ex)}: ${esc(y.note)}</p>`).join("")}<p class="tiny">Warm up: 5 minutes easy, then 2 lighter sets of the first lift. Rest 2–3 minutes between heavy sets. Stop 1–2 reps short of failure.</p>`)}`;
}
// the whole program, for the Training page
function programCard() {
  const k0 = runKey(), k = state.lifts[k0] ? key(addDays(fromKey(k0), 1)) : k0, nextS = sessionFor(k), mode = state.lifts[k0] ? null : capacity(k0).mode;
  const col = key2 => { const S = PROG[key2]; return `<div class="pcol${key2 === nextS ? " nx" : ""}"><span class="eyebrow">${key2 === nextS ? "Next" : "Then"}</span><b>${S.t}</b><span class="small muted">${esc(S.sub)}</span>
    <ul>${S.main.map(m => { const t = exTarget(m, k, mode); return `<li><span>${esc(m.ex)}</span><b class="num">${esc(tgtTxt(t))}</b></li>`; }).join("")}${S.acc.map(([a, sr]) => `<li class="acc"><span>${esc(a)}</span><span class="num">${sr}</span></li>`).join("")}</ul></div>`; };
  const td = state.char.trainDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ");
  return `<section class="sec" id="program"><header><h2>Your program</h2><span class="tiny">${td || "Pick training days"} · A and B alternate</span></header>
    <div class="card pad prog"><div class="pcols">${col(nextS)}<details class="pcol pfold"><summary><span class="eyebrow">Then</span><b>${PROG[nextS === "A" ? "B" : "A"].t}</b><span class="small muted">${esc(PROG[nextS === "A" ? "B" : "A"].sub)}</span></summary>${col(nextS === "A" ? "B" : "A").replace(/^<div class="pcol[^"]*">[\s\S]*?<ul>/, "<ul>").replace(/<\/div>$/, "")}</details></div>
    <details class="why"><summary>How the weights move</summary><ul class="small muted rules2">
      <li>Every set at the top of the range: next time add 5 kg on squat and deadlift, 2.5 kg on upper-body lifts.</li>
      <li>Otherwise: same weight, one more rep.</li>
      <li>Below the bottom of the range twice, or no progress for 3 sessions: 10% lighter, then build back past it.</li>
      <li>Recover days drop a set. Push days aim one rep higher on the first lift.</li>
      <li>About 10 hard sets per muscle a week comes from the main lifts plus accessories.</li></ul></details></div></section>`;
}

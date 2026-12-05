/* ---------- visual layer: icons, rings, fact tiles ---------- */
const ICONS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  sleep: '<path d="M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.2 6.2 0 0 0 10.1 10.1z"/>',
  train: '<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  fuel: '<path d="M7 3v7a2 2 0 0 0 2 2v9M5 3v4.5M9 3v4.5M17.5 3c-1.8 1.6-2.6 3.6-2.6 6.2V13h2.6v8"/>',
  focus: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  mood: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5c.7-3 2.9-4.6 5.5-4.6s4.8 1.6 5.5 4.6"/><circle cx="17" cy="9" r="2.4"/><path d="M16.2 14.7c2.2 0 3.8 1.3 4.3 4.3"/>',
  limits: '<path d="M7 4h10l-1.2 7.5a3.8 3.8 0 0 1-7.6 0zM12 15.5V20M8.5 20h7"/>',
  looks: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  arrow: '<path d="M5 12h13M13 7l5 5-5 5"/>',
  week: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  scale: '<path d="M5 20h14l-1.5-11h-11z"/><path d="M9.5 13.5 12 11"/><circle cx="12" cy="6" r="2"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5c.7-3 2.9-4.6 5.5-4.6s4.8 1.6 5.5 4.6M16 6.5h5M18.5 4v5"/>'
};
const icon = (id, cls = "ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] || ""}</svg>`;
function ring(p, c, inner, size = 56) { const r = 22, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p || 0));
  return `<span class="ring ${c}" style="width:${size}px;height:${size}px"><svg class="rg" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="${r}" class="rt"/>${v ? `<circle cx="26" cy="26" r="${r}" class="ra" stroke-dasharray="${(C * v).toFixed(1)} ${C.toFixed(1)}"/>` : ""}</svg><span class="ri">${inner}</span></span>`; }
const STATS = {
  sleep: [["6 h", "", "for two weeks blunted thinking like two nights awake"], ["−30%", "", "mortality in the most regular sleepers (older adults)"], ["+385", "kcal", "eaten the day after short sleep"], ["−18%", "", "muscle building after one night without sleep"]],
  train: [["10+", "sets", "per muscle a week drives growth"], ["1–2", "reps", "short of failure is hard enough"], ["6–12", "reps", "a practical range; any range grows if sets are hard"], ["7,000", "steps", "a day gets most of the benefit"]],
  fuel: [["{p}", "g", "protein a day, 1.6 g per kg"], ["0.25–0.5%", "", "of body weight gained a week"], ["57%", "", "of men your age miss calcium"], ["+508", "kcal", "a day eaten on ultra-processed food"]],
  focus: [["9 h", "", "between last coffee and bed"], ["45", "min", "of sleep lost to caffeine on average"], ["<10", "min", "breaks raised vigour and cut fatigue"], ["+1 h", "", "outdoors went with easier waking"]],
  mood: [["148", "studies", "link strong relationships to a longer life"], ["≈", "therapy", "exercise for depression in pooled trials"], ["120", "min", "a week in nature, better reported health"], ["2", "weeks", "of low mood: time to see a GP"]],
  limits: [["10", "a week", "standard drinks at most, 4 in a day"], ["−24–37%", "", "muscle building after 12 drinks post-training"], ["70%", "", "of regular online bettors reported harm"], ["≈0", "", "lowest-risk alcohol for under-40s"]],
  looks: [["−24%", "", "skin ageing with daily sunscreen"], ["SPF 50", "", "whenever UV is 3 or above"], ["7", "tsp", "of sunscreen covers the whole body"], ["6", "weeks", "of extra fruit and veg visibly improved skin"]]
};
const fact = (s, n) => `<div class="fact"><b class="fn">${esc(fill(s[0], n))}${s[1] ? `<small>${esc(s[1])}</small>` : ""}</b><span class="small muted">${esc(s[2])}</span></div>`;
function splitBody(b) { const s = b.split(/(?<=[.!?])\s+(?=[A-Z0-9“])/); return s.length < 2 ? ["", b] : [s.slice(0, -1).join(" "), s[s.length - 1]]; }
function arow(a, e, n) { const {lg, m, st, fixes: fx} = areaStatus(a, e, n || nums());
  const line = !m ? (lg >= 3 ? "No data for this goal yet" : areaToday(a.id, n || nums())) : m.p >= .85 && fx ? `On track \u00b7 ${plural(fx, "tip")}` : fx ? `${plural(fx, "change")} to make` : st.t, cls = !m ? "s" : m.p >= .85 ? st.c : fx ? "l" : st.c;
  return `<a class="arow2" href="#${a.id}">${ring(m ? m.p : lg >= 3 ? 0 : lg / 3, m ? st.c : "s", icon(a.id, "ic sm"), 40)}<span class="an">${esc(a.t)}</span><span class="ts ${cls}">${esc(line)}</span>${icon("arrow", "ic xs")}</a>`; }
function tile(a, e, n, dim) { const {lg, m, st, fixes: fx} = areaStatus(a, e, n || nums());
  const line = !m ? (lg >= 3 ? "No data for this goal yet" : areaToday(a.id, n || nums())) : m.p >= .85 && fx ? `On track \u00b7 ${plural(fx, "tip")}` : fx ? `${plural(fx, "change")} to make` : st.t, cls = !m ? "s" : m.p >= .85 ? st.c : fx ? "l" : st.c;
  return `<a class="tile${dim ? " dim" : ""}" href="#${a.id}">${ring(m ? m.p : lg >= 3 ? 0 : lg / 3, m ? st.c : "s", icon(a.id))}<span class="tn">${esc(a.t)}</span><span class="ts ${cls}">${esc(line)}</span></a>`; }
function bedChart(e, n) {
  const ks = days(e, 14).reverse(), pts2 = ks.map(k => state.sleep[k] && TIME.test(state.sleep[k].b || "") ? dMin(state.sleep[k].b, n.bed) : null), got = pts2.filter(v => v !== null).length;
  if (got < 3) return `<p class="note">${3 - got} more nights to draw your bedtimes.</p>`;
  const lo = -150, hi = 150, y = v => (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 100, on = pts2.filter(v => v !== null && Math.abs(v) <= 30).length;
  return `<section class="sec"><div class="card pad"><div class="ch-h"><span class="tiny">Bedtime, last 14 nights</span><span class="small"><b>${got ? on + " of " + got + " on time" : ""}</b></span></div>
    <div class="bedc" role="img" aria-label="Bedtimes: ${on} of ${got} within 30 minutes of ${n.bedTxt}"><span class="win" style="bottom:${y(-30)}%;height:${y(30) - y(-30)}%"></span><span class="ax t">${clock(n.bed, 150).txt.replace(":00", "")}</span><span class="ax m">${n.bedTxt.replace(":00", "")}</span><span class="ax b">${clock(n.bed, -150).txt.replace(":00", "")}</span>
    ${pts2.map((v, i) => v === null ? "" : `<i class="${Math.abs(v) <= 30 ? "" : "late"}" style="left:${(i + .5) / 14 * 100}%;bottom:${(100 - y(v))}%"></i>`).join("")}</div>
    <div class="ch-x tiny"><span>${esc(nice(ks[0], {day: "numeric", month: "short"}))}</span><span>Shaded = on time</span><span>Today</span></div></div></section>`; }
function strengthChart(e) {
  const W = 84, start = key(addDays(fromKey(e), -W)), rows = SLOTS.map(([id, label]) => { const h = liftHist(id).filter(r => r.k >= start && score(r) > 0); return {label, h}; }).filter(r => r.h.length >= 2);
  if (!rows.length) return "";
  const k0 = rows.map(r => r.h[0].k).sort()[0], span = Math.max(1, (fromKey(e) - fromKey(k0)) / 864e5), x = k => ((fromKey(k) - fromKey(k0)) / 864e5 / span * 296 + 2).toFixed(1);
  return `<section class="sec"><div class="card pad"><div class="ch-h"><span class="tiny">Estimated strength since ${esc(nice(k0, {day: "numeric", month: "short"}))}</span></div>
    <div class="slines">${rows.map(r => { const v = r.h.map(score), lo = Math.min(...v), hi = Math.max(...v), d = Math.round((v[v.length - 1] / v[0] - 1) * 100), y = s => (34 - (hi > lo ? (s - lo) / (hi - lo) : .5) * 30).toFixed(1);
      return `<div class="sl"><span class="sn">${esc(r.h[r.h.length - 1].ex || r.label)}</span><svg viewBox="0 0 300 38" preserveAspectRatio="none" role="img" aria-label="${esc(r.label)} ${d >= 0 ? "up" : "down"} ${Math.abs(d)}% since ${esc(nice(r.h[0].k, {day: "numeric", month: "short"}))}"><polyline points="${r.h.map(p => x(p.k) + "," + y(score(p))).join(" ")}"/></svg><b class="num ${d > 0 ? "up" : d < 0 ? "down" : ""}">${d > 0 ? "+" : ""}${d}%</b></div>`; }).join("")}</div></div></section>`; }
const LIFT_ALIAS = [["Back squat", ["back squat", "squat"]], ["Leg press", ["leg press"]], ["Goblet squat", ["goblet"]], ["Romanian deadlift", ["romanian", "rdl"]], ["Deadlift", ["deadlift"]], ["Hip thrust", ["hip thrust"]],
  ["Bench press", ["bench"]], ["Dumbbell press", ["dumbbell press", "db press"]], ["Push-up", ["push-up", "pushup", "push up"]], ["Barbell row", ["barbell row", "row"]], ["Pull-up", ["pull-up", "pullup", "pull up", "chin"]],
  ["Lat pulldown", ["pulldown"]], ["Overhead press", ["overhead", "ohp"]], ["Dumbbell shoulder press", ["shoulder press"]]];
function liftGoal() { const g = (state.goal || "").toLowerCase(), m = g.match(/(\d+(?:\.\d+)?)\s*kg\D{0,12}?(\d{1,2})/), mr = g.match(/(\d{1,3})\s*(reps|rep|x\b)/); if (!g) return null;
  let ex = null, best = 0; for (const [name, al] of LIFT_ALIAS) for (const a of al) if (g.includes(a) && a.length > best && !(a === "squat" && /goblet/.test(g)) && !(a === "deadlift" && /romanian|rdl/.test(g)) && !(a === "row" && /barbell row/.test(g) && name !== "Barbell row")) { ex = name; best = a.length; }
  if (!ex) return {miss: "Name the lift in your goal (bench, squat, deadlift, row, pull-up, overhead press) to track it."};
  const bw = /Pull-up|Push-up/.test(ex);
  if (bw && !m) { if (!mr) return {miss: `Add reps to track it, e.g. “${ex} 12 reps”.`}; const hit = SLOTS.map(s => liftHist(s[0])).flat().filter(r => r.ex === ex && !r.kg); if (!hit.length) return {miss: `Log ${ex.toLowerCase()} reps to start tracking this goal.`}; const top = Math.max(...hit.map(r => r.reps)); return {p: Math.min(1, top / +mr[1]), best: hit.sort((a, b) => a.k < b.k ? -1 : 1)[hit.length - 1], ex}; }
  if (!m) return {miss: `Add a weight and reps to track it, e.g. “${ex} 60 kg for 8”.`};
  const hit = SLOTS.map(s => liftHist(s[0])).flat().filter(r => r.ex === ex && (!bw || r.kg > 0)).sort((a, b) => a.k < b.k ? -1 : 1);
  if (!hit.length) return {miss: `Log ${/^[aeiou]/i.test(ex) ? "an" : "a"} ${ex.toLowerCase()} session to start tracking this goal.`};
  const target = +m[1] * (1 + +m[2] / 30), top = Math.max(...hit.map(score)); return {p: Math.min(1, top / target), best: hit[hit.length - 1], ex}; }
function dots14(m, e) { const d = CM[m]; if (!d || m === "none") return "";
  if (d[2]) { const h = d[2](e); return `<span class="d14 wkc" title="${h.c} of 3 sessions this week">${[0, 1, 2].map(i => `<i class="${i < h.c ? "on" : ""}"></i>`).join("")}<b>${h.c}/3</b></span>`; }
  let c = 0, nn = 0; const cells = days(e, 14).reverse().map(k => { const r = d[1](k); if (r === null) return `<i></i>`; nn++; if (r) c++; return `<i class="${r ? "on" : "off"}"></i>`; }).join("");
  if (!nn) { const fm = {phone: "phone", caf: "caf", drinks4: "drinks", dry: "drinks", vice: "vice", protein: "protein", veg: "veg", crea: "crea", out: "out", social: "social", steps: "steps", blocks: "blocks", sun: "sun", skin: "skin"}[m]; return `<span class="tiny">${!fm || ciFields().includes(fm) ? "Not answered yet" : "Not in your check-in yet"}</span>`; }
  return `<span class="d14" title="Held ${c} of ${nn} logged days">${cells}<b>${c}/${nn}</b></span>`; }

/* ---------- visual helpers: say it with shapes ---------- */
// "If X, then Y" -> a when/then graphic
function ifThen(plan) { const m = String(plan || "").match(/^\s*if\s+(?:it is\s+)?(.+?),\s*then\s+(?:I\s+|my\s+)?(.+?)\.?\s*$/i);
  if (!m) return `<p>${esc(plan)}</p>`;
  return `<div class="ift"><span class="ifc"><i>When</i><b>${esc(m[1])}</b></span><span class="ifa" aria-hidden="true">${icon("arrow", "ic sm")}</span><span class="ifd"><i>Then</i><b>${esc(m[2].charAt(0).toUpperCase() + m[2].slice(1))}</b></span></div>`; }
// a range on a scale: now (dot) and the likely band (bar)
function rangeBar(now, lo, hi) { const v = [now, lo, hi].map(x => parseFloat(String(x).replace(/[^\d.\-]/g, ""))); if (v.some(isNaN)) return "";
  const mn = Math.min(...v), mx = Math.max(...v), pad = (mx - mn) * .25 || Math.abs(mx) * .1 || 1, a = mn - pad, b = mx + pad, X = x => ((x - a) / (b - a) * 100).toFixed(1);
  return `<span class="rgb" aria-hidden="true"><i class="band" style="left:${X(Math.min(v[1], v[2]))}%;width:${Math.max(2, X(Math.max(v[1], v[2])) - X(Math.min(v[1], v[2])))}%"></i><i class="rnow" style="left:${X(v[0])}%"></i></span>`; }
// a small directed graph: nodes on a ring, arrows for effects
function flowMap(edges) { const names = [...new Set(edges.flatMap(e => [e.from, e.to]))].slice(0, 8); if (names.length < 2) return "";
  const W = 320, H = 220, cx = W / 2, cy = H / 2, R = 78, pos = {}; names.forEach((nm, i) => { const t = -Math.PI / 2 + i * 2 * Math.PI / names.length; pos[nm] = [cx + R * 1.45 * Math.cos(t), cy + R * Math.sin(t)]; });
  const ed = edges.filter(e => pos[e.from] && pos[e.to] && e.from !== e.to).map(e => { const [x1, y1] = pos[e.from], [x2, y2] = pos[e.to], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, k = 30 / L;
    return `<path class="fe" d="M${(x1 + dx * k).toFixed(1)} ${(y1 + dy * k).toFixed(1)} Q${((x1 + x2) / 2 - dy * .18).toFixed(1)} ${((y1 + y2) / 2 + dx * .18).toFixed(1)} ${(x2 - dx * k).toFixed(1)} ${(y2 - dy * k).toFixed(1)}" marker-end="url(#fa)"/>`; }).join("");
  const nd = names.map(nm => { const [x, y] = pos[nm]; return `<g class="fn"><rect x="${(x - 46).toFixed(1)}" y="${(y - 14).toFixed(1)}" width="92" height="28" rx="14"/><text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle">${esc(nm.slice(0, 13))}</text></g>`; }).join("");
  return `<svg class="flow" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(edges.map(e => e.from + " affects " + e.to).join("; "))}"><defs><marker id="fa" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>${ed}${nd}</svg>`; }

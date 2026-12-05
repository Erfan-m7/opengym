/* ---------- water: a target from your weight and day, a pace through the day, a nudge when behind ---------- */
const WATER_ML = 250;
// glasses of 250 ml from drinks (food adds about a fifth more): ~30 ml/kg, +2 on training days, +1 after a night of 3+ drinks
function waterTarget(k) {
  const n = nums(), dow = fromKey(k).getDay(), tr = L(k).train ? L(k).train !== "rest" : (state.char.trainDays || []).includes(dow) && !(state.moved || {})[k];
  let g = Math.round(n.kg * 30 / WATER_ML) + (tr ? 2 : 0) + ((L(key(addDays(fromKey(k), -1))).drinks || 0) >= 3 ? 1 : 0);
  return Math.max(6, Math.min(14, g));
}
function waterPace(k) {
  const t = waterTarget(k), c = L(k).water || 0, now = new Date(), live = k === runKey();
  if (!live) return {t, c, exp: t, behind: Math.max(0, t - c)};
  const wm = toMin(state.profile.wake || "07:00"), span = ((toMin(nums().bed) - 60 - wm) + 1440) % 1440 || 900, el = ((now.getHours() * 60 + now.getMinutes() - wm) + 1440) % 1440;
  const exp = Math.floor(t * Math.min(1, el > span + 120 ? 1 : el / span));
  return {t, c, exp, behind: Math.max(0, exp - c)};
}
const DROP = `<svg class="drop" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5C8 1.5 3 7 3 10a5 5 0 0 0 10 0c0-3-5-8.5-5-8.5z"/></svg>`;
function waterStrip(k) {
  const P = waterPace(k), seg = Array.from({length: P.t}, (_, i) => `<i class="${i < P.c ? "wf" : i < P.exp ? "wp" : ""}"></i>`).join("");
  const st = P.c >= P.t ? "Target hit" : P.behind >= 2 ? `${P.behind} behind. Have one now` : P.behind === 1 ? "1 behind" : "On pace";
  return `<section class="card wstrip${P.behind >= 2 && P.c < P.t ? " behind" : ""}" data-key="water" aria-label="Water">${DROP}<div class="wmid"><div class="wtop"><b>Water</b><span class="num">${P.c}<small>/${P.t} glasses</small></span><span class="tiny wst">${st}</span></div>
    <div class="wbar" role="img" aria-label="${P.c} of ${P.t} glasses; ${P.exp} expected by now">${seg}</div></div>
    <div class="wbtns"><button class="sb" data-act="water" data-v="-1" aria-label="One fewer glass"${P.c ? "" : " disabled"}>−</button><button class="btn sm" data-act="water" data-v="1" aria-label="Add a glass of water">+ Glass</button></div></section>`;
}
function waterAct(b) { const k = runKey(), c = L(k).water || 0, d = +b.dataset.v, v = Math.max(0, Math.min(30, c + d)); setL(k, "water", v); save(); render(1);
  if (d > 0 && v === waterTarget(k)) toast("Water target hit for today"); focusBack(`[data-act="water"][data-v="${b.dataset.v}"]`); }
// coach rule for Food: low water days
function waterRule(e) {
  const ds = days(e, 7).slice(1).filter(k => L(k).water !== undefined), low = ds.filter(k => L(k).water < waterTarget(k) * .6).length;
  if (ds.length >= 3 && low >= 3) return I(2, "fix", `Water low on ${plural(low, "day")}`, "Losing 1 to 2% of body water lowers mood, attention and training output, and brings on headaches. A glass when you wake, one with each meal, a bottle on your desk.", null);
  if (ds.length >= 5 && !low) return I(9, "win", "Water on target most days", "Keep the bottle where you work.", null);
  return null;
}
// parse "2 litres of water", "6 glasses of water", "a bottle of water"
function waterParse(t, o) {
  const W = {one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10}, num = s => W[s] !== undefined ? W[s] : parseFloat(s);
  let m = t.match(/(\d+(?:\.\d+)?)\s*(?:l|litres?|liters?)\b(?:\s+of)?\s+water/); if (m) { o.water = Math.round(num(m[1]) * 1000 / WATER_ML); return; }
  m = t.match(/(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|a|an)\s+(glass(?:es)?|bottles?|cups?)\s+of\s+water/);
  if (m) o.water = Math.round(num(m[1]) * (/bottle/.test(m[2]) ? 2.4 : 1));
}

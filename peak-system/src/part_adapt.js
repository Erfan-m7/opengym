/* ---------- personal plan: the day adapts to what you actually do ---------- */
const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r15 = m => Math.round(m / 15) * 15;
const prevK = k => key(addDays(fromKey(k), -1));
const wkndNight = k => [5, 6].includes(fromKey(k).getDay());          // the night after day k is a Fri or Sat night
const DNL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function stepRate(k, id, nd) { let d = 0, s = 0; for (const x of days(prevK(k), nd)) { const st = stepState(x, id); if (st === "d") d++; else if (st === "s") s++; } return {d, s, n: d + s}; }
const LITE = {out: "5 minutes outside. Coffee on the step counts.", focus: "45 minutes on one task. Just start.", wind: "Lights low. That is all.", skin: "SPF only. Ten seconds.", social: "Send one message.", lunch: "Protein at lunch. Walk if you can.", dip: "Stand up and step outside for 2 minutes."};
const GROW = {out: "20 minutes outside. Walk if you can.", focus: "90 minutes now, then a second hour after lunch."};

// Returns how today's plan differs from the template, and why. Reads only days before k (plus last night's sleep).
function adapt(k, n) {
  const A = {bed: 0, wake: 0, items: {}, add: [], notes: [], props: []}, p = state.profile, dow = fromKey(k).getDay(), pk = prevK(k), lp = L(pk);
  const note = (area, t, why) => A.notes.push({area, t, why});
  // 1. bedtime: meet your recent nights of the same kind, then 15 minutes earlier each time
  const same = days(pk, 14).filter(x => wkndNight(x) === wkndNight(k)).map(x => state.sleep[nextK(x)]).filter(s => s && TIME.test(s.b || "")).map(s => dMin(s.b, p.bed));
  if (same.length >= 3 && med(same) > 30) { A.bed = Math.min(60, r15(med(same)) - 15);
    note("sleep", `In bed ${fmtTime((toMin(p.bed) + A.bed) % 1440)} tonight`, `Your ${wkndNight(k) ? "Friday and Saturday" : "weeknight"} bedtimes have run about ${fmtTime((toMin(p.bed) + r15(med(same))) % 1440)}. Tonight is 15 minutes earlier than that, and it keeps stepping back toward ${clock(p.bed, 0).txt}.`); }
  // 2. weekend lie-ins: cap them at an hour
  if (dow === 6 || dow === 0) { const w = days(pk, 21).filter(x => [0, 6].includes(fromKey(x).getDay())).map(x => state.sleep[x]).filter(s => s && TIME.test(s.w || "")).map(s => dMin(s.w, p.wake));
    if (w.length >= 2 && med(w) > 90) { A.wake = 60; note("sleep", `Up by ${fmtTime((toMin(p.wake) + 60) % 1440)} at the latest`, `Your weekend wake-ups have been about ${fmtTime((toMin(p.wake) + r15(med(w))) % 1440)}. Sleeping in 2 hours shifts your body clock like a time-zone change; an hour is the compromise.`); A.items.wake = {do: `Up by ${fmtTime((toMin(p.wake) + 60) % 1440)}, even after a late night.`}; } }
  // 3. last night was short
  const sl = slept(k);
  if (sl && sl < 6.5) { A.short = sl; A.bed = Math.max(-30, A.bed - 30);
    A.items.caf = {do: "Last coffee by noon today.", adj: `Only ${hm(sl)} of sleep. Caffeine now would cost tonight too.`};
    A.items.dip = {do: "A 20-minute nap before 3 pm, or a walk outside.", adj: `Only ${hm(sl)} of sleep. A short nap repays some of it.`};
    A.items.train = {do: "Same weights, one set fewer. Skip anything to failure.", adj: `Only ${hm(sl)} of sleep. Lifting still helps; pushing to failure does not.`};
    note("sleep", `Short night: ${hm(sl)}`, "Coffee cut-off moves to noon, a nap slot goes in, training drops a set and bed comes 30 minutes earlier."); }
  // 4. drinking: the same weekday keeps going over
  const dd = [7, 14, 21].map(i => L(key(addDays(fromKey(k), -i))).drinks).filter(v => v !== undefined);
  if (dd.length >= 2 && med(dd) >= 5) { const lim = Math.max(4, Math.round(med(dd)) - 2);
    A.add.push({id: "drinks", label: "Set your drink limit", area: "limits", off: 660, do: `${lim} drinks at most tonight, water between each.`, why: "Choosing the number before you start works better than deciding after the third drink.", adj: `Your ${DNL[dow]}s have averaged ${Math.round(med(dd))} drinks.`});
    note("limits", `Drink limit tonight: ${lim}`, `Your last ${dd.length} ${DNL[dow]}s averaged ${Math.round(med(dd))} drinks. ${lim} is a step down you can hold.`); }
  if ((lp.drinks || 0) >= 5) { A.add.push({id: "recover", label: "Recover", area: "limits", off: 20, do: "A big glass of water, protein at breakfast, then a walk.", why: "Heavy drinking cuts deep sleep, so today runs on less.", adj: `${lp.drinks} drinks last night.`});
    A.items.train = Object.assign(A.items.train || {}, {do: "Keep the weights, stop 3 reps short of failure.", adj: `${lp.drinks} drinks last night. Train, but leave more in the tank.`});
    note("limits", "Recovery day", `${lp.drinks} drinks last night: water and a walk go in, training eases off.`); }
  // 5. protein keeps falling short
  const pr = series(k, 7, "protein"), hit = pr.filter(v => v === 2).length;
  if (pr.length >= 4 && hit <= pr.length / 2) { A.items.breakfast = {do: `${n.meal} g of protein: 3 eggs, or 200 g Greek yoghurt with milk.`, adj: `Protein hit on ${hit} of your last ${pr.length} days. Breakfast is the easiest meal to fix.`}; }
  // 6. steps you keep skipping get smaller; steps you never miss get harder
  for (const id of Object.keys(LITE)) { if (A.items[id]) continue; const r = stepRate(k, id, 7);
    if (r.n >= 4 && r.s / r.n >= .6) { A.items[id] = {do: LITE[id], adj: `Skipped ${r.s} of ${r.n} times, so it is smaller for now.`}; note("focus", `${id === "out" ? "Get outside" : id === "focus" ? "Focus block" : id[0].toUpperCase() + id.slice(1)}: smaller for now`, `Skipped ${r.s} of ${r.n} times. A version you will do beats one you skip.`); }
    else if (GROW[id] && r.d >= 6) { A.items[id] = {do: GROW[id], adj: `Done ${r.d} of the last 7 days. Time to raise it.`}; note("focus", `${id === "out" ? "Get outside" : "Focus block"}: levelled up`, `Done ${r.d} of the last 7 days.`); } }
  // 7. mood low three logged days running
  const moods = days(pk, 7).map(x => L(x).mood).filter(v => v !== undefined).slice(0, 3);
  if (moods.length === 3 && moods.every(v => v <= 2)) { A.items.out = {do: "20 minutes outside, moving.", adj: "Mood low 3 days running. Daylight and movement help most."};
    if (!state.areas.includes("people")) A.add.push({id: "social", label: "Reach out to one person", area: "people", off: 600, do: "Message, call or see a friend.", why: "Regular contact with people is one of the strongest predictors of mood.", adj: "Mood low 3 days running."});
    note("mood", "Low stretch: outside and people", "Mood low 3 days running, so the day adds time outside and one person to reach out to."); }
  // 8. a training day you keep missing: propose a move (you decide)
  const dis = state.dismiss || {};
  for (const d of state.char.trainDays) { const past = []; for (let i = 1; i <= 28 && past.length < 3; i++) { const x = key(addDays(fromKey(k), -i)); if (fromKey(x).getDay() === d) past.push(x); }
    const miss = past.filter(x => stepState(x, "train") === "s").length, pid = "mv" + d;
    if (past.length === 3 && miss >= 2 && !(dis[pid] && (fromKey(k) - fromKey(dis[pid])) / 864e5 < 14)) { let t = null; for (let j = 1; j < 7 && t === null; j++) { const c = (d + j) % 7; if (!state.char.trainDays.includes(c)) t = c; }
      if (t !== null) A.props.push({id: pid, from: d, to: t, t: `Move ${DNL[d]} training to ${DNL[t]}?`, why: `You missed ${miss} of the last 3 ${DNL[d]} sessions.`}); } }
  return A;
}

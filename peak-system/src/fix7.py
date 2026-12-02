import re
def rd(p): return open(p).read()
def wr(p, s): open(p, 'w').write(s)
def sub(p, a, b, n=1):
    s = rd(p)
    if s.count(a) != n: raise SystemExit(f"{p}: {s.count(a)}x {a[:100]!r}")
    wr(p, s.replace(a, b))
def repl_fn(p, name, new):
    s = rd(p); i = s.index('function ' + name + '(')
    ends = [s.find(t, i + 10) for t in ('\nfunction ', '\nconst ', '\n/* ', '\nvar ', '\nasync function ')]
    j = min([x for x in ends if x != -1] or [len(s)])
    wr(p, s[:i] + new.strip('\n') + s[j:])

A = 'app_a.js'
# ---------- fields: cannabis, focus blocks; vice becomes a multi-select bitmask ----------
sub(A, '  vice:    {t: "Nicotine or betting", o: [[0, "Neither"], [1, "Nicotine"], [2, "Betting"], [3, "Both"]]},',
       '  vice:    {t: "Nicotine, cannabis or betting", multi: 1, o: [[0, "None"], [1, "Nicotine"], [4, "Cannabis"], [2, "Betting"]]},\n  blocks:  {t: "Focus blocks", o: [[0, "None"], [1, "One"], [2, "Two+"]]},')
sub(A, '''  return `<div class="ci"><span class="cl" id="cl-${f}">${esc(fill(F.t, n))}</span><div class="cs" role="group" aria-labelledby="cl-${f}">${F.o.map(([val, lab]) => `<button class="c" data-act="ci" data-f="${f}" data-v="${val}" aria-pressed="${v === val}">${esc(fill(lab, n))}</button>`).join("")}</div></div>`; }''',
       '''  const on = val => F.multi ? (val === 0 ? v === 0 : v !== undefined && (v & val) > 0) : v === val;
  return `<div class="ci"><span class="cl" id="cl-${f}">${esc(fill(F.t, n))}</span><div class="cs" role="group" aria-labelledby="cl-${f}">${F.o.map(([val, lab]) => `<button class="c" data-act="ci" data-f="${f}" data-v="${val}" aria-pressed="${on(val)}">${esc(fill(lab, n))}</button>`).join("")}</div></div>`; }''')

# ---------- sleep: regularity first (default), labelled charts, facts instead of clock ----------
sub(A, '''   ["avg", "Average 7.5 hours a night", e => { const s = sleepStats(e); return s.n < 3 ? null : {p: Math.min(1, s.avg / 7.5), now: hm(s.avg) + " average"}; }],
   ["regular", "All bedtimes inside a 30-minute window", e => { const s = sleepStats(e); return s.nb < 3 ? null : {p: s.spread <= 30 ? 1 : Math.max(0, 1 - (s.spread - 30) / 90), now: "Bedtimes within " + s.spread + " min"}; }],''',
       '''   ["regular", "All bedtimes inside a 30-minute window", e => { const s = sleepStats(e); return s.nb < 3 ? null : {p: s.spread <= 30 ? 1 : Math.max(0, 1 - (s.spread - 30) / 90), now: "Bedtimes spread over " + s.spread + " min"}; }],
   ["avg", "Average 7.5 hours a night", e => { const s = sleepStats(e); return s.n < 3 ? null : {p: Math.min(1, s.avg / 7.5), now: hm(s.avg) + " average"}; }],''')
sub(A, '''{t: "Hours slept, last 14 nights", max: 10, line: 7, warn: v => v < 7, now: (s => s.n ? hm(s.avg) + " average" : "")(sleepStats(e, 14))}''',
       '''{t: "Hours slept, last 14 nights", max: 10, line: 7, lineLab: "7 h", warn: v => v < 7, now: (s => s.n ? hm(s.avg) + " over 14 nights" : "")(sleepStats(e, 14)), empty: "nights"}''')
sub(A, '''  extra: (e, n) => `<section class="sec"><h2>Your evening</h2><div class="card clock"><div><span class="tiny">Last coffee</span><b>${n.coffee.txt}</b></div><div><span class="tiny">Phone down</span><b>${n.phone.txt}</b></div><div><span class="tiny">In bed</span><b>${n.bedTxt}</b></div></div><p class="tiny">Worked out from your bedtime. Change it on <a href="#character">Character</a>.</p></section>`},''',
       '''  extra: (e, n) => `<section class="sec"><header><h2>Your evening</h2><a class="link" href="#character" style="min-height:0">Change times</a></header><div class="facts three">${fact([n.coffee.txt, "", "last caffeine"], n)}${fact([n.phone.txt, "", "phone down"], n)}${fact([n.bedTxt, "", "in bed"], n)}</div></section>`},''')

# ---------- training: cardio goal, set balance rule, uniform bars, start copy ----------
sub(A, '''   ["steps", "7,000+ steps on 5 days a week", e => cnt(e, "steps", v => v >= 3, 5, c => plural(c, "day") + " at 7,000+")]],
  rules: (e, n) => { const r = [], td = trainDays(e);''',
       '''   ["steps", "7,000+ steps on 5 days a week", e => cnt(e, "steps", v => v >= 3, 5, c => plural(c, "day") + " at 7,000+")],
   ["cardio", "Cardio or sport once a week", e => { const t2 = trainDays(e, 0, 14); if (!t2.n) return null; const c = days(e, 7).filter(k => ["cardio", "sport"].includes(L(k).train)).length; return {p: Math.min(1, c), now: plural(c, "cardio or sport day")}; }]],
  rules: (e, n) => { const r = [], td = trainDays(e);
    const lifted = days(e, 7).filter(k => state.lifts[k]); if (lifted.length >= 2) { const miss = SLOTS.filter(([id]) => !lifted.some(k => state.lifts[k][id])); if (miss.length) r.push(I(3, "fix", `No ${miss.map(s => s[1].toLowerCase()).join(" or ")} sets this week`, `Each muscle needs about 10 hard sets a week. Add 3 sets of ${miss[0][2][0].toLowerCase()} next session.`, ["Log a session", 'data-act="go" data-v="train" data-to="k-squat"'])); }''')
sub(A, '''"A 10-minute walk after each meal adds roughly 3,000."''', '''"A 10-minute walk after meals also lowers the blood-sugar rise."''')
sub(A, '''  start: "Tap what you did each day, rest days and sport included. Log your lifts below and each one gets a target for next time.",''',
       '''  start: "Tap what you did each day, rest days and sport included. Log lifts on the Training page and each one gets a target for next time.",''')
sub(A, '''  chart: e => bars(days(e, 14).reverse().map(k => { const t = L(k).train; return state.lifts[k] || t === "lift" ? 1 : t === "cardio" || t === "sport" ? .65 : t === "rest" ? .08 : null; }), {t: "Last 14 days", max: 1, now: plural(trainDays(e, 0, 14).c, "session"), note: "Tall: lifted. Medium: cardio or sport. Flat: rest."}),''',
       '''  chart: e => { const v = days(e, 14).reverse().map(k => { const t = L(k).train; return state.lifts[k] || t === "lift" ? "lift" : t === "cardio" || t === "sport" ? "cardio" : t === "rest" ? "rest" : null; });
    return v.filter(Boolean).length < 3 ? `<p class="note">Log 3 days of training or rest to see your fortnight.</p>` : `<section class="sec"><div class="card pad"><div class="ch-h"><span class="tiny">Last 14 days</span><span class="small"><b>${plural(trainDays(e, 0, 14).c, "session")}</b></span></div><div class="days14">${v.map(x => `<i class="${x || "none"}"></i>`).join("")}</div><div class="ch-x tiny"><span class="lg"><i class="lift"></i>Lifted <i class="cardio"></i>Cardio or sport <i class="rest"></i>Rest</span><span>Today</span></div></div></section>`; },''')

# ---------- food: two-week weight rule, creatine grace, guide-only wording ----------
sub(A, '''   ["gain", "Gain 0.25 to 0.5% of weight a week", e => { const a = wStats(e), b = wStats(key(addDays(fromKey(e), -7))); if (a.n < 2 || b.n < 2) return null;''',
       '''   ["gain", "Gain 0.25 to 0.5% of weight a week", e => { const a = wStats(e), b = wStats(key(addDays(fromKey(e), -7))); if (a.n < 4 || b.n < 4) return null;''')
s = rd(A); i = s.index('  rules: (e, n) => { const r = [], a = wStats(e), b = wStats(key(addDays(fromKey(e), -7)));'); j = s.index("    const p = series(e, 7, \"protein\");", i)
s = s[:i] + '''  rules: (e, n) => { const r = [], w0 = wStats(e), w1 = wStats(key(addDays(fromKey(e), -7))), w2 = wStats(key(addDays(fromKey(e), -14)));
    if (w0.n >= 4 && w1.n >= 4) { const d1 = w0.avg - w1.avg, d0 = w2.n >= 4 ? w1.avg - w2.avg : null, lo = w0.avg * .0025, hi = w0.avg * .005;
      if (d1 < lo * .5 && d0 !== null && d0 < lo * .5) r.push(I(2, "fix", "Weight flat two weeks running", "For a lean lifter, under-eating is the likeliest reason for slow progress. Add full-cream milk, nuts, cheese, olive oil or a smoothie to meals you already eat.", null));
      else if (d1 > hi * 1.6 && d0 !== null && d0 > hi * 1.6 && weekNo() >= 3 && !creaRecent()) r.push(I(3, "fix", "Gaining fast two weeks running", "A bigger surplus mostly added fat in a small trial. Ease off one extra and check again next week.", null));
      else if (d1 >= lo * .5 && d1 <= hi * 1.6) r.push(I(8, "win", `Weight on target: ${sg(d1)} kg this week`, `The aim is +${lo.toFixed(2)} to +${hi.toFixed(2)} kg a week. Keep eating the way you are.`, null)); }
    else r.push(I(5, "start", "Weigh in 4 mornings a week", "Same scale, after the toilet, before food. The coach compares weekly averages, never single days.", ["Add today\\u2019s weight", 'data-act="go" data-v="today" data-to="l-w"']));
''' + s[j:]
wr(A, s)
sub(A, '''"About 3 extra serves a day gave visibly healthier skin colour within 6 weeks, and they carry the magnesium and fibre most men your age miss."''',
       '''"Most men your age miss magnesium and fibre, and about 3 extra serves a day gave visibly healthier skin colour within 6 weeks. Add one serve to lunch."''')

# ---------- focus: focus blocks ----------
sub(A, '''{id: "focus", t: "Focus and energy", sub: "Caffeine timing, daylight and attention", fields: ["caf", "out"],''',
       '''{id: "focus", t: "Focus and energy", sub: "Caffeine timing, daylight and attention", fields: ["caf", "out", "blocks"],''')
sub(A, '''   ["energy", "Energy Good or better 5 days a week", e => cnt(e, "energy", v => v >= 4, 5, c => plural(c, "day") + " Good or better")]],''',
       '''   ["energy", "Energy Good or better 5 days a week", e => cnt(e, "energy", v => v >= 4, 5, c => plural(c, "day") + " Good or better")],
   ["blocks", "A focus block on 5 days a week", e => cnt(e, "blocks", v => v >= 1, 5, c => plural(c, "day") + " with a focus block")]],''')
sub(A, '''{t: "Energy, last 14 days", max: 5, line: 4, warn: v => v <= 2,''', '''{t: "Energy, last 14 days", max: 5, line: 4, lineLab: "Good", empty: "check-ins", warn: v => v <= 2,''')

# ---------- mood: people first, mood not graded by default, no morbidity ----------
s = rd(A); i = s.index('   ["mood", "Average mood Good or better"'); j = s.index('   ["people", "Time with people 4 days a week"'); k = s.index('\n', j)
s = s[:i] + s[j:k + 1] + s[i:j] + s[k + 1:]; wr(A, s)
sub(A, '''   ["stress", "High stress 1 day a week or fewer", e => { const a = series(e, 7, "stress"); if (a.length < 3) return null; const c = a.filter(v => v === 3).length; return {p: c <= 1 ? 1 : Math.max(0, 1 - (c - 1) / 3), now: plural(c, "high-stress day")}; }]],''',
       '''   ["stress", "High stress 1 day a week or fewer", e => { const a = series(e, 7, "stress"); if (a.length < 3) return null; const c = a.filter(v => v === 3).length; return {p: c <= 1 ? 1 : Math.max(0, 1 - (c - 1) / 3), now: plural(c, "high-stress day")}; }],''')
s = rd(A); i = s.index('   ["mood", "Average mood Good or better"'); j = s.index('\n', i)
line = s[i:j]; s = s[:i] + s[j + 1:]
k = s.index('   ["stress", "High stress 1 day a week or fewer"'); k2 = s.index('\n', k)
s = s[:k2 + 1] + line.rstrip(',') + ']],\n' + s[k2 + 1:]
s = s.replace(''' return {p: c <= 1 ? 1 : Math.max(0, 1 - (c - 1) / 3), now: plural(c, "high-stress day")}; }],\n''' + line.rstrip(',') + ']],\n', ''' return {p: c <= 1 ? 1 : Math.max(0, 1 - (c - 1) / 3), now: plural(c, "high-stress day")}; }],\n''' + line.rstrip(',') + ']],\n', 1)
wr(A, s)
sub(A, '''"Contact with people is one of the most reliable mood lifters in the research. Message someone today and plan something specific: a session, a meal, a game."''',
       '''"Stronger relationships went with better long-term health across 148 studies. Message someone today and plan something specific: a session, a meal, a game."''')
sub(A, '''{t: "Mood, last 14 days", max: 5, line: 4, warn: v => v <= 2,''', '''{t: "Mood, last 14 days", max: 5, line: 4, lineLab: "Good", empty: "check-ins", warn: v => v <= 2,''')

# ---------- limits: cannabis ----------
sub(A, '''    const vi = series(e, 7, "vice"), nic = vi.filter(v => v === 1 || v === 3).length, bet = vi.filter(v => v >= 2).length;''',
       '''    const vi = series(e, 7, "vice"), nic = vi.filter(v => v & 1).length, bet = vi.filter(v => v & 2).length, can = vi.filter(v => v & 4).length;
    if (can >= 4) r.push(I(2, "fix", `Cannabis on ${can} of 7 days`, "Daily and high-potency use carry most of the risk, and regular use brings a small thinking deficit that fades after 72 hours off. Pick the days you will not use.", planAct("limits")));''')
sub(A, '''{t: "Standard drinks, last 14 days", max: Math.max(6, ...v.filter(x => x != null)), line: 4, warn: x => x > 4,''',
       '''{t: "Standard drinks, last 14 days", max: Math.max(6, ...v.filter(x => x != null)), line: 4, lineLab: "4", empty: "days", warn: x => x > 4,''')
sub(A, '''["clean", "No nicotine or betting",''', '''["clean", "No nicotine, cannabis or betting",''')
sub(A, '''now: c ? plural(c, "day") + " with nicotine or betting" : "None this week"''', '''now: c ? plural(c, "day") + " with one of them" : "None this week"''')

# ---------- helpers: week number, creatine grace ----------
sub(A, 'const goalOf = a =>', '''function weekNo() { return Math.max(1, Math.floor((fromKey(key(new Date())) - fromKey(state.started)) / 6048e5) + 1); }
function creaRecent() { const k = Object.keys(state.log).filter(x => state.log[x].crea === 1).sort()[0]; return !!k && (fromKey(key(new Date())) - fromKey(k)) / 864e5 < 28; }
const goalOf = a =>''')

# ---------- safety survives silence; patterns hedged ----------
repl_fn(A, 'safety', r'''
function safety(e) {
  const ks = days(e, 60).filter(k => L(k).mood !== undefined), m = ks.slice(0, 10).map(k => L(k).mood), low = m.filter(v => v <= 2).length;
  const gap = ks.length ? Math.round((fromKey(e) - fromKey(ks[0])) / 864e5) : 0, act = ["See support", 'data-act="go" data-v="care"'];
  if (m.length >= 5 && low >= 5) return [Object.assign(I(0, "alert", `Mood was low on ${low} of your last ${m.length} check-ins`, "Low mood that lasts two weeks is a reason to see a GP, not to push through. A mental health treatment plan gives Medicare rebates for up to 10 sessions a year. If you have thoughts of suicide, call Lifeline on 13 11 14 or 000 now.", act), {area: "mood"})];
  if (gap >= 3 && m[0] <= 2) return [Object.assign(I(0, "alert", "Welcome back. Last time, your mood was low", "If low mood has lasted two weeks, see a GP. If you have thoughts of suicide, call Lifeline on 13 11 14 or 000 now.", act), {area: "mood"})];
  return [];
}
''')
sub(A, 'function compare(e, split, val, min = 3) {', 'function compare(e, split, val, min = 6) {')
sub(A, 'return A.length >= min && B.length >= 3 ?', 'return A.length >= min && B.length >= min ?')
s = rd(A)
s = s.replace('const r = [], s5 = x => x.toFixed(1), add = (area, c, gap, title, body) => { if (c && c.a - c.b >= gap)', 'const r = [], s5 = x => x.toFixed(1), add = (area, c, gap, title, body) => { if (c && c.a - c.b >= Math.max(gap, .5))')
for a, b in [("c => `After 7+ hours your energy is ${s5(c.a)} of 5, against ${s5(c.b)}`", "c => `So far: energy ${s5(c.a)} of 5 after 7+ hours of sleep, ${s5(c.b)} after less`"),
             ("c => `Energy the day after no drinks: ${s5(c.a)} of 5, after 3 or more: ${s5(c.b)}`", "c => `So far: energy ${s5(c.a)} of 5 after a night without drinks, ${s5(c.b)} after 3 or more`"),
             ("c => `Mood on training days: ${s5(c.a)} of 5, on rest days ${s5(c.b)}`", "c => `So far: mood ${s5(c.a)} of 5 on training days, ${s5(c.b)} on rest days`"),
             ("c => `Energy on days you get outside: ${s5(c.a)} of 5, against ${s5(c.b)}`", "c => `So far: energy ${s5(c.a)} of 5 on days outside, ${s5(c.b)} indoors`"),
             ("c => `Mood on days with people: ${s5(c.a)} of 5, against ${s5(c.b)}`", "c => `So far: mood ${s5(c.a)} of 5 on days with people, ${s5(c.b)} without`"),
             ("c => `Sleep after early caffeine: ${hm(c.a)}, after late caffeine: ${hm(c.b)}`", "c => `So far: ${hm(c.a)} of sleep after early caffeine, ${hm(c.b)} after late`")]:
    assert a in s, a; s = s.replace(a, b)
s = re.sub(r"c => `From (your last )?\$\{c\.n\}[^`]*`", "c => `From ${c.n} of your check-ins. It could still be chance; it firms up as you log.`", s)
assert s.count("It could still be chance") == 6, s.count("It could still be chance")
wr(A, s)

# ---------- coach: weakest line only when not already covered, gentler wording ----------
s = rd(A); i = s.index('  if (home) { const w = weakest(e, n);'); j = s.index('\n', i)
s = s[:i] + '''  if (home) { const w = weakest(e, n), cov = {wake: "sleep", bed: "sleep", sleep7: "sleep", phone: "sleep", caf: "focus", out: "focus", protein: "fuel", veg: "fuel", steps: "train", social: "mood", drinks4: "limits", dry: "limits", vice: "limits", sun: "looks", skin: "looks"};
    if (w && w.p < .6 && !ids.includes(cov[w.r.m])) out.push(I(3, "fix", `\\u201c${cfill(w.r.t, n).replace(/\\.$/, "")}\\u201d held ${w.h.c} of ${w.h.n} days`, "That is the line he keeps least. Make it smaller for now, or tie it to a cue you meet every day.", ["Open Character", 'data-act="go" data-v="character" data-to="c-' + w.kind + '"'])); }''' + s[j:]
wr(A, s)

# ---------- charts: labelled line, designed empty state ----------
repl_fn(A, 'bars', r'''
function bars(vals, o) { const k0 = days(key(new Date()), vals.length).pop(), got = vals.filter(v => v != null).length;
  if (got < 3) return `<p class="note">${3 - got} more ${o.empty || "days"} to draw this chart.</p>`;
  return `<section class="sec"><div class="card pad"><div class="ch-h"><span class="tiny">${esc(o.t)}</span><span class="small"><b>${esc(o.now || "")}</b></span></div>
  <div class="bars" role="img" aria-label="${esc(o.t)}: ${got} entries">${o.line != null ? `<span class="ln" style="bottom:${(o.line / o.max * 100).toFixed(1)}%"><em>${esc(o.lineLab || "")}</em></span>` : ""}${vals.map(v => `<i class="${v == null ? "none" : o.warn && o.warn(v) ? "warn" : ""}" style="height:${v == null ? 3 : Math.max(4, Math.min(100, v / o.max * 100)).toFixed(1)}%"></i>`).join("")}</div>
  <div class="ch-x tiny"><span>${esc(nice(k0, {day: "numeric", month: "short"}))}</span><span>Today</span></div></div></section>`; }
''')
sub(A, '''  else h += `<p class="small muted">Weigh in from the check-in on Today. After two weeks this shows your weekly gain against the target.</p>`;''',
       '''  else h += `<p class="note">Weigh in from the check-in on Today. After two weeks this shows your weekly gain against the target.</p>`;''')
# fuel extras: one number vocabulary, nutrients folded, waist, body-image line
s = rd(A); i = s.index('  extra: (e, n) => { const st = (l, v, s) =>'); j = s.index("</div></section>`; }},", i) + len("</div></section>`; }},")
s = s[:i] + '''  extra: (e, n) => { const wk = Object.keys(state.waist || {}).sort(), wl = wk.length ? state.waist[wk[wk.length - 1]] : null, wf = wk.length > 1 ? state.waist[wk[0]] : null;
    return `<section class="sec"><h2>Your targets</h2><div class="facts">${fact(["{p}", "g", "protein a day; " + n.proteinMax + " g is the upper bound"], n)}${fact([String(n.meal), "g", "at each of 4 meals"], n)}${fact([n.gainLo + "\\u2013" + n.gainHi, "g", "gained a week"], n)}${fact(["3\\u20135", "g", "creatine a day, any time"], n)}</div></section>
    <section class="sec"><header><h2>Waist</h2><span class="tiny">Once a week, under 94 cm</span></header><form class="card pad row" data-form="waist"><label class="skip" for="waist">Waist, cm</label><input class="inp num" id="waist" name="waist" type="number" inputmode="decimal" min="50" max="160" step="0.5" placeholder="${wl || "cm"}" style="max-width:120px"><button class="btn ghost sm" type="submit">Save waist</button><span class="small muted">${wl ? `Last ${wl} cm${wf != null ? ` \\u00b7 ${sg(wl - wf).replace(".00", "")} cm since ${nice(wk[0], {day: "numeric", month: "short"})}` : ""}` : "A tape at the navel, breathing out"}</span></form></section>
    <details class="card more"><summary>What men your age miss</summary><div class="list">${NUTRIENTS.map(r => `<div class="nut"><b>${r[0]}</b><span class="num small">${r[2]}</span><span class="small muted">${r[1] === "Most" ? "Most fall short" : r[1].includes("over") ? r[1].replace(" over", "") + " eat too much" : r[1] + " fall short"}. ${r[3]}.</span></div>`).join("")}</div></details>
    <p class="tiny">If food rules, training through illness or checking your body start to feel compulsive, talk to someone: Butterfly <a href="tel:1800334673">1800 33 4673</a>.</p>`; }},''' + s[j:]
wr(A, s)
sub(A, '''`<b>Build</b>: your BMI is ${b.toFixed(1)} (healthy range 18.5 to 24.9). Keep your waist under 94 cm as you gain.`, "Acne: benzoyl peroxide with a topical retinoid, given 2 to 3 months. See a GP if it scars or affects your mood."])}</div></section>`; }}''',
       '''`<b>Build</b>: your BMI is ${b.toFixed(1)} (healthy range 18.5 to 24.9). Keep your waist under 94 cm as you gain.`, "Acne: benzoyl peroxide with a topical retinoid, given 2 to 3 months. See a GP if it scars or affects your mood."])}</div></section><p class="tiny">If checking your body or training starts to feel compulsive, talk to someone: Butterfly <a href="tel:1800334673">1800 33 4673</a>.</p>`; }}''')

# ---------- state: waist ----------
sub(A, 'areas: ["sleep"], goals: {}, plans: {}, log: {}, once: [], w: {},', 'areas: ["sleep"], goals: {}, plans: {}, log: {}, once: [], w: {}, waist: {},')
sub(A, 'for (const k of ["goals", "plans", "log", "w", "sleep", "lifts", "ex"]) o[k] = obj(s[k]);', 'for (const k of ["goals", "plans", "log", "w", "waist", "sleep", "lifts", "ex"]) o[k] = obj(s[k]);')

# ---------- help rows: Call first ----------
sub(A, '''const helpRow = r => `<div class="help"><div><span class="nm">${esc(r[0])}</span><a class="ph" href="tel:${r[1].replace(/\\s/g, "")}">${r[1]}</a></div><div class="small muted">${esc(r[2])}</div><button class="btn ghost sm" data-act="copy" data-v="${r[1]}" aria-label="Copy ${esc(r[0])} number">Copy</button></div>`;''',
       '''const helpRow = r => `<div class="help"><div><span class="nm">${esc(r[0])}</span><span class="ph">${r[1]}</span></div><div class="small muted">${esc(r[2])}</div><div class="hb2"><a class="btn sm" href="tel:${r[1].replace(/\\s/g, "")}" aria-label="Call ${esc(r[0])}">Call</a><button class="btn ghost sm" data-act="copy" data-v="${r[1]}" aria-label="Copy ${esc(r[0])} number">Copy</button></div></div>`;''')
print("part 1 ok")

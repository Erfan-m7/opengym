/* ---------- describe your day: text or voice in, structured check-in out ---------- */
const NUMW = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, few: 3};
const toN = w => w == null ? NaN : /^\d/.test(w) ? +w : (NUMW[w.toLowerCase()] ?? NaN);
function hhmm(h, m, ap, kind) { h = +h; m = +(m || 0); if (h > 23 || m > 59) return null;
  if (ap) { ap = ap.toLowerCase(); if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0; }
  else if (kind === "bed") { if (h >= 6 && h <= 11) h += 12; else if (h === 12) h = 0; }
  else if (kind === "caf") { if (h >= 1 && h <= 7) h += 12; }
  return pad(h) + ":" + pad(m); }
const EXALL = SLOTS.flatMap(s => s[2]);
function slotOf(ex) { const s = SLOTS.find(s => s[2].includes(ex)); return s ? s[0] : null; }
function exFromWord(w) { w = w.toLowerCase(); let best = null, len = 0; for (const [name, al] of LIFT_ALIAS) for (const a of al) if (w.includes(a) && a.length > len) { best = name; len = a.length; } return best; }

/* a small rule-based reader: covers common phrasing when Claude is not available */
const CRISIS = /\b(kill(ing)? myself|suicid\w*|end it all|end my life|no point (in )?(living|anymore|going on)|self[- ]?harm|hurt(ing)? myself|cut(ting)? myself|don'?t want to (be here|live|wake up)|better off dead|want to die)\b/i;
function localParse(text, n, prev) {
  const raw = text.toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " "), t = " " + raw + " ", o = {}, has = re => re.test(t);
  if (CRISIS.test(raw)) o.risk = true;
  // sleep: a range first, then single cues; never a bare number followed by "hours"
  let m = t.match(/(?:bed|slept|sleep|asleep|crashed|lights out|up till|up until)\D{0,20}?(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)?(?!\s*(?:h|hrs?|hours?)\b)\s*(?:to|-|until|till|and (?:woke|got up)(?: up)?(?: at)?)\s*(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)?/);
  if (m) { o.bed = hhmm(m[1], m[2], m[3], "bed"); o.wake = hhmm(m[4], m[5], m[6] || "am"); }
  else { const b = t.match(/(?:in bed|bed at|bed around|^ ?bed |[.,;] ?bed |asleep (?:at|around|by)|crashed (?:at |around )?|lights out (?:at |around )?|up till |up until |went to bed (?:at |around )?)(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)?(?!\s*(?:h|hrs?|hours?)\b)/), w = t.match(/(?:woke(?: up)?|got up|up at|[,.;] up|^ up)(?: at| around)? (\d{1,2})(?:[:.](\d\d))?\s*(am|pm)?/);
    if (b) o.bed = hhmm(b[1], b[2], b[3], "bed"); if (w) o.wake = hhmm(w[1], w[2], w[3] || "am"); }
  if ((m = t.match(/\b(?:weighed(?: in)?(?: at)?|weight (?:was|is|today)|scale (?:said|says|showed))\s*(\d{2,3}(?:\.\d)?)\s*(?:kg)?\b/))) o.weight_kg = +m[1];
  // mood: negations first, energy words removed so they are not read as mood
  const ms = t.replace(/low (?:on )?energy|energy (?:was |is )?(?:low|high|good|ok|flat)|high energy|stress(?:ed)? (?:was |is )?(?:high|low)/g, " ");
  if (/\bnot (?:feeling |that |too |so )?(?:great|good|amazing)\b|\bnot great\b|\bbeen better\b/.test(ms)) o.mood = 2;
  else if (/\b(?:didn'?t|did not|don'?t|wasn'?t) feel (?:down|low|sad|bad)\b/.test(ms)) o.mood = 3;
  else if (/\b(?:felt|feeling|feel|mood|i'?m|was|been|pretty|bit|a bit|really|so)\s+(?:a bit |really |pretty |kinda |so )?(?:great|amazing|awesome|fantastic|unreal)\b/.test(ms)) o.mood = 5;
  else if (/\b(?:felt|feeling|feel|mood)\s+(?:a bit |really |pretty |kinda )?(?:good|happy|positive|better)\b|\bgood mood\b/.test(ms)) o.mood = 4;
  else if (/\b(?:felt|feeling|feel|mood)\s+(?:a bit |pretty |kinda )?(?:ok|okay|fine|alright|average|so-so)\b/.test(ms)) o.mood = 3;
  else if (/\b(?:felt|feeling|feel|mood|bit|pretty|kinda)\s+(?:a bit |pretty |kinda )?(?:flat|meh|blah|down|off)\b/.test(ms)) o.mood = 2;
  else if (/\b(?:felt|feeling|feel|mood)\s+(?:really |pretty |so )?(?:low|sad|awful|terrible|depressed|miserable|shit)\b/.test(ms)) o.mood = 1;
  if (o.mood === undefined && (m = ms.match(/\b(great|good|decent|ok|okay|average|meh|bad|rough|awful|terrible|shit) day\b/))) o.mood = {great: 5, good: 4, decent: 4, ok: 3, okay: 3, average: 3, meh: 2, bad: 2, rough: 2, awful: 1, terrible: 1, shit: 1}[m[1]];
  if ((m = t.match(/energy[^.,;]{0,12}?(\d)\s*\/\s*5/))) o.energy = Math.min(5, Math.max(1, +m[1]));
  else if (has(/\b(exhausted|drained|wrecked|knackered|stuffed|cooked|no energy|dead tired)\b/)) o.energy = 1;
  else if (has(/\b(tired|sluggish|low energy|low on energy|energy (?:was |is )?low|lethargic)\b/)) o.energy = 2;
  else if (has(/\b(sharp|energi[sz]ed|wired|heaps of energy|lots of energy|energy (?:was |is )?high|high energy)\b/)) o.energy = 5;
  else if (has(/\benergy (?:was |is )?(?:good|decent)\b/)) o.energy = 4; else if (has(/\benergy (?:was |is )?(?:ok|okay|fine|average)\b/)) o.energy = 3;
  if ((m = t.match(/mood[^.,;]{0,10}?(\d)\s*\/\s*5/))) o.mood = Math.min(5, Math.max(1, +m[1]));
  // training
  if (has(/rest day|didn'?t (?:train|go to the gym|lift|work ?out)|no (?:time for )?(?:the )?gym|(?:skipped|missed) (?:the )?gym|day off training/)) o.train = "rest";
  else if (has(/\b(lift(ed)?|gym|weights session|weights|leg day|push day|pull day|upper day|lower day|squats?|bench|deadlifts?)\b/) && !has(/watch(ed|ing) (the )?(gym|weights)/)) o.train = "lift";
  else if (has(/\b(ran|run|running|jog|jogged|cardio|swim|swam|cycled|bike ride|rode|rowing machine|hiit|spin class)\b/)) o.train = "cardio";
  else if (has(/\b(played|playing|training|trained|game of|match)\b[^.,;]{0,20}\b(footy|football|soccer|basketball|tennis|futsal|cricket|rugby|volleyball|squash|boxing|bjj|climbing)\b|\b(boxing|bjj|climbing|futsal) (session|class)\b/)) o.train = "sport";
  // steps
  if ((m = t.match(/~?\s*(\d+(?:\.\d+)?)\s*(k|,000|000)?\s*steps/))) { let s = +m[1] * (m[2] === "k" ? 1000 : 1); if (m[2] && m[2] !== "k") s = +(m[1] + "000"); if (s < 100) s *= 1000; o.steps = s < 5000 ? 1 : s < 7000 ? 2 : s < 10000 ? 3 : 4; }
  // food
  if (has(/protein (?:was |is )?(?:hit|on target|nailed|done|sorted)|(?:hit|got|nailed) (?:my )?protein/)) o.protein = 2; else if (has(/(?:missed|barely|not enough|low|no) (?:any |my )?protein|protein (?:was )?(?:low|missed)/)) o.protein = 0; else if (has(/protein (?:was )?close|almost (?:hit|got) (?:my )?protein/)) o.protein = 1;
  if ((m = t.match(/(\w+) (?:serves?|servings?|portions?) of (?:veg|vegetables|fruit|veg and fruit|fruit and veg)/))) { const v = toN(m[1]); if (!isNaN(v)) o.veg = v <= 1 ? 0 : v <= 3 ? 1 : v <= 5 ? 2 : 3; }
  else if (has(/no (?:veg|vegetables|fruit)/)) o.veg = 0;
  if (has(/no creatine|forgot (?:my )?creatine|skipped creatine/)) o.crea = 0; else if (has(/\b(took|had|taken) (?:my )?creatine|creatine (?:done|taken|in)\b/)) o.crea = 1;
  // caffeine: only explicit "no caffeine/coffee today", never "no coffee after lunch"
  if (has(/\bno (?:coffee|caffeine)(?! after| past| since)(?: today| at all)?\b/) && !has(/no (?:coffee|caffeine) (?:after|past|since)/)) o.caf = 0;
  else if ((m = t.match(/(?:coffee|caffeine|espresso|latte|flat white|energy drink|pre-?workout|red bull|monster)\D{0,12}(?:at|around|@|by)\s*(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)?/))) { const c = hhmm(m[1], m[2], m[3], "caf"); if (c) o.caf = toMin(c) > n.coffee.min ? 2 : 1; }
  else if (has(/(?:afternoon|arvo|late|evening|night) (?:coffee|caffeine|energy drink)|(?:coffee|energy drink) (?:in the )?(?:afternoon|evening|arvo|at night)/)) o.caf = 2;
  else if (has(/no (?:coffee|caffeine) (?:after|past) (?:lunch|noon|midday|1|2)/)) o.caf = 1;
  // drinks: explicit counts only; "a few" unless a number is given; schooners 1.5, pints 2
  waterParse(t, o);
  if (has(/\b(?:no drinks|didn'?t drink(?! much)|no alcohol|sober|alcohol-free|dry day|off the drink)\b/)) o.drinks = 0;
  else { let d = 0, any = false; const re = /(\d+|one|two|three|four|five|six|seven|eight|nine|ten|couple(?: of)?|few)\s+(?:standard drinks?|drinks?|beers?|schooners?|middies|pints?|wines?|glasses of wine|vodkas?|vodka sodas?|bourbons?|rums?|spirits?|shots?(?! of (?:espresso|coffee))|cocktails?|seltzers?|tinnies|cans? of beer|rtds?|ciders?)/g; let x;
    while ((x = re.exec(t))) { const w = x[1].replace(" of", ""), k = w === "couple" ? 2 : w === "few" ? 3 : toN(w); if (isNaN(k)) continue; any = true; d += /pint/.test(x[0]) ? k * 2 : /schooner|wine|rtd/.test(x[0]) ? k * 1.5 : k; }
    if ((m = t.match(/\((?:like |about |maybe )?(\d+)\)/)) && any) d = +m[1];
    if (any) { o.drinks = Math.round(d); if (prev && prev.drinks !== undefined && /\b(more|another|extra)\b/.test(t)) o.drinks += prev.drinks; } }
  // daylight, people, stress, phone, focus
  if (has(/\b(outside|outdoors|in the sun|sunlight|daylight|park|beach|hike|bushwalk)\b/) && !has(/watch(ed|ing)/)) o.out = has(/\b(hour|hours|30 ?min|long walk|hike|beach|all arvo)\b/) ? 2 : 1;
  else if (has(/(?:stayed|was) (?:inside|indoors) all day|no sun/)) o.out = 0;
  if (has(/\b(saw|hung out with|caught up with|dinner with|lunch with|drinks with|coffee with|visited|met up with|catch-?up with)\b/)) o.social = 2; else if (has(/\b(called|texted|messaged|facetimed|rang)\b/)) o.social = 1; else if (has(/(didn'?t see anyone|no one|nobody|alone all day)/)) o.social = 0;
  if (has(/\b(stressed|stressful|anxious|overwhelmed|under pressure|stress (?:was |is )?high)\b/)) o.stress = 3; else if (has(/\b(relaxed|calm|chill day|easy day|stress (?:was |is )?low)\b/)) o.stress = 1; else if (has(/bit (?:stressed|busy)|busy day/)) o.stress = 2;
  if (has(/phone (?:away|down|off|out of the room) (?:by|at|before)|no phone in bed/)) o.phone = 1; else if (has(/(?:scroll(?:ed|ing)?|doomscroll\w*|tiktok|reels|on my phone) (?:in bed|till|until|late)|phone in bed/)) o.phone = 0;
  if ((m = t.match(/(\w+) (?:focus|deep work|study) (?:blocks?|sessions?)/))) { const b = toN(m[1]); if (!isNaN(b)) o.blocks = Math.min(2, b); }
  // vices: whole words only, mentioned keys only
  const vice = {};
  if (/\b(?:no|didn'?t) (?:vape|vaping|smoke|nicotine)\b/.test(t)) vice.nicotine = false; else if (/\b(vape[sd]?|vaping|ciggies?|cigarettes?|durries|nicotine|zyns?|pouch(?:es)?)\b/.test(t)) vice.nicotine = true;
  if (/\b(?:no|didn'?t) (?:smoke )?(?:weed|cones?|joints?)\b/.test(t)) vice.cannabis = false; else if (/\b(weed|joints?|cannabis|bongs?|cones|spliffs?|stoned|edibles?)\b/.test(t)) vice.cannabis = true;
  if (/\b(?:no|didn'?t) (?:bet|punt)\b/.test(t)) vice.betting = false; else if (/\b(bets?|betting|punt(?:ed|ing)?|sportsbet|pokies|gambl\w*|multi on)\b/.test(t)) vice.betting = true;
  if (Object.keys(vice).length) o.vice = vice;
  if (has(/forgot (?:my )?(?:sunscreen|spf)|no (?:sunscreen|spf)|got (?:sun)?burnt|sunburn/)) o.sun = 2; else if (has(/\b(put on|wore|applied) (?:my )?(?:sunscreen|spf)|\bspf (?:on|50)\b/)) o.sun = 1;
  if (has(/\b(moisturi[sz]ed|cleanser|skincare|skin care|washed my face)\b/)) o.skin = 1;
  // lifts: "bench 60x8", "squat 80x6x3", "3x8 at 70", "3x8 @ 70kg", "rdl @ 60 for 8", "pull ups 3x10"
  const lifts = [], EXW = "(back squats?|squats?|leg press|goblet squats?|romanian deadlifts?|rdls?|deadlifts?|hip thrusts?|bench(?: press)?|dumbbell press|push[- ]?ups?|barbell rows?|rows?|pull[- ]?ups?|chin[- ]?ups?|lat pulldowns?|overhead press|ohp|shoulder press)";
  const re1 = new RegExp(EXW + "\\s*(?:-|:)?\\s*(\\d+)\\s*(?:x|×)\\s*(\\d+)\\s*(?:at|@)\\s*(\\d+(?:\\.\\d+)?)", "g"),
        re2 = new RegExp(EXW + "\\s*(?:-|:)?\\s*(?:at\\s*|@\\s*)?(\\d+(?:\\.\\d+)?)\\s*(kg|kilos?)?\\s*(?:x|×|for)\\s*(\\d+)(?:\\s*(?:x|×)\\s*(\\d+))?", "g"),
        re3 = new RegExp(EXW + "\\s*(?:at|@)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:kg)?(?:\\s*for\\s*(\\d+))?", "g");
  const seen = new Set(); let L2;
  while ((L2 = re1.exec(t))) { const ex = exFromWord(L2[1]); if (!ex) continue; seen.add(ex); lifts.push({exercise: ex, kg: +L2[4], reps: +L2[3], sets: +L2[2]}); }
  while ((L2 = re2.exec(t))) { const ex = exFromWord(L2[1]); if (!ex || seen.has(ex)) continue; seen.add(ex);
    if (/Pull-up|Push-up/.test(ex) && !L2[3]) lifts.push({exercise: ex, kg: 0, reps: +L2[4], sets: L2[5] ? +L2[5] : +L2[2]});
    else lifts.push({exercise: ex, kg: +L2[2], reps: +L2[4], sets: L2[5] ? +L2[5] : undefined}); }
  while ((L2 = re3.exec(t))) { const ex = exFromWord(L2[1]); if (!ex || seen.has(ex) || !L2[3]) continue; seen.add(ex); lifts.push({exercise: ex, kg: +L2[2], reps: +L2[3]}); }
  if (lifts.length) { o.lifts = lifts; if (o.train !== "sport") o.train = "lift"; }
  return o;
}
function llmPrompt(text, n, k) {
  const prev = state.notes && state.notes[k], cur = Object.assign({}, L(k)); delete cur.risk;
  return `You turn one person's description of their day into JSON for a private habit tracker. Reply with one JSON object only.
Date: ${k}. Usual bedtime ${n.bedTxt}, wake ${clock(state.profile.wake, 0).txt}. Caffeine cut-off ${n.coffee.txt}. Phone-down time ${n.phone.txt}. Protein target about ${n.protein} g.
${prev ? `Earlier today they wrote: """${prev.slice(0, 1500)}"""\nAlready logged for today: ${JSON.stringify(cur)}\nReturn TOTALS for the whole day (for example "3 more beers" after 2 means drinks 5).\n` : ""}Include a field ONLY when the text clearly supports it. Never guess. Omit anything not mentioned.
- bed, wake: "HH:MM" 24-hour, last night's sleep. A duration alone ("slept 5 hours") gives neither.
- weight_kg: body weight only, never a lifted weight or a duration.
- mood: how they felt emotionally. 1 low, 2 flat, 3 ok, 4 good, 5 great. "Not great" = 2. Never infer mood from tiredness, energy or a sports result.
- energy: 1 drained, 2 low, 3 ok, 4 good, 5 sharp.
- train: "rest" | "lift" | "cardio" | "sport". Watching sport is not training.
- steps: 1 under 5k, 2 5-7k, 3 7-10k, 4 10k+.
- protein: 0 missed, 1 close, 2 hit (against the target).
- veg: serves of vegetables and fruit: 0 = 0-1, 1 = 2-3, 2 = 4-5, 3 = 6+.
- crea: 1 took creatine, 0 said they did not.
- caf: 0 no caffeine at all, 1 last caffeine before the cut-off, 2 caffeine after the cut-off.
- out: daylight outdoors, 0 none, 1 under 30 min, 2 30 min or more.
- social: 0 no contact, 1 message or call, 2 in person.
- stress: 1 low, 2 some, 3 high.
- drinks: integer standard drinks for the day. Can of beer 1, middy 1, schooner 1.5, pint 2, glass of wine 1.5, bottle of wine 7.5, shot or spirit and mixer 1, RTD can 1.5, cocktail 2.
- water: integer glasses of water (250 ml each) for the day. 1 litre = 4, a 600 ml bottle = 2. Only if water is mentioned.
- vice: include only the keys they mention: {"nicotine": bool, "cannabis": bool, "betting": bool}.
- sun: 1 applied sunscreen, 2 they say they skipped or forgot it or got burnt, 0 only if they say UV was low or they stayed inside.
- skin: 1 cleansed and moisturised, 0 skipped.
- phone: 1 phone down by ${n.phone.txt}, 0 phone in bed or scrolling late.
- blocks: focus blocks done: 0, 1 or 2 (2 = two or more).
- lifts: [{"exercise": one of ${JSON.stringify(EXALL)}, "kg": number (0 for bodyweight), "reps": integer for the best set, "sets": integer}]. "3x8 at 60" = 3 sets of 8 reps at 60 kg.
- risk: true if they mention suicide, self-harm, wanting to die, or feeling there is no point. Otherwise omit.
Description:
"""${text.slice(0, 2000)}"""`;
}
/* clamp and convert anything parsed into the app's own fields */
function cleanParsed(p) {
  const o = {}, int = (v, lo, hi) => Number.isInteger(+v) && +v >= lo && +v <= hi ? +v : undefined, tm = v => typeof v === "string" && TIME.test(v) ? v : undefined;
  if (!p || typeof p !== "object") return o;
  o.bed = tm(p.bed); o.wake = tm(p.wake);
  const w = +p.weight_kg; if (w >= 40 && w <= 200) o.weight_kg = Math.round(w * 10) / 10;
  o.mood = int(p.mood, 1, 5); o.energy = int(p.energy, 1, 5); o.train = ["rest", "lift", "cardio", "sport"].includes(p.train) ? p.train : undefined;
  o.steps = int(p.steps, 1, 4); o.protein = int(p.protein, 0, 2); o.veg = int(p.veg, 0, 3); o.crea = int(p.crea, 0, 1); o.caf = int(p.caf, 0, 2);
  o.out = int(p.out, 0, 2); o.social = int(p.social, 0, 2); o.stress = int(p.stress, 1, 3); o.drinks = int(Math.round(+p.drinks), 0, 40); o.water = int(Math.round(+p.water), 0, 30);
  o.sun = int(p.sun, 0, 2); o.skin = int(p.skin, 0, 1); o.phone = int(p.phone, 0, 1); o.blocks = int(p.blocks, 0, 2);
  if (p.vice && typeof p.vice === "object") { const v = {}; for (const [kk, bit] of [["nicotine", 1], ["betting", 2], ["cannabis", 4]]) if (typeof p.vice[kk] === "boolean") v[bit] = p.vice[kk]; if (Object.keys(v).length) o.vice = v; }
  if (p.risk === true) o.risk = true;
  if (Array.isArray(p.lifts)) o.lifts = p.lifts.map(l => ({ex: EXALL.includes(l && l.exercise) ? l.exercise : null, kg: Math.max(0, Math.min(500, +l.kg || 0)), reps: int(l.reps, 1, 50), sets: int(l.sets, 1, 10)})).filter(l => l.ex && l.reps);
  for (const kk of Object.keys(o)) if (o[kk] === undefined) delete o[kk];
  return o;
}
function applyParsed(k, o) {
  const changed = [];
  if (o.bed || o.wake) { const s = state.sleep[k] || {}; state.sleep[k] = {b: o.bed || s.b || "", w: o.wake || s.w || ""}; changed.push("sleep"); }
  if (o.weight_kg) { state.w[k] = o.weight_kg; changed.push("weight"); }
  for (const f of ["mood", "energy", "train", "steps", "protein", "veg", "crea", "caf", "out", "social", "stress", "drinks", "water", "sun", "skin", "phone", "blocks"]) if (o[f] !== undefined) { setL(k, f, o[f]); changed.push(f); }
  if (o.vice) { let v = L(k).vice || 0; for (const [bit, on] of Object.entries(o.vice)) v = on ? v | +bit : v & ~+bit; setL(k, "vice", v); changed.push("vice"); }
  if (o.risk) { setL(k, "risk", 1); }
  if (o.lifts && o.lifts.length) { const cur = state.lifts[k] || {}; for (const l of o.lifts) { const id = slotOf(l.ex); if (!id) continue; cur[id] = {ex: l.ex, kg: l.kg, reps: l.reps, sets: l.sets || (cur[id] && cur[id].sets) || 3}; state.ex[id] = l.ex; } state.lifts[k] = cur; if (!L(k).train || L(k).train === "rest") setL(k, "train", "lift"); changed.push("lifts"); }
  return changed;
}

/* the logged day as chips */
const PILL = {
  mood: v => ["Mood " + FIELDS.mood.o[v - 1][1].toLowerCase(), v <= 2 ? "lo" : v >= 4 ? "hi" : ""], energy: v => ["Energy " + FIELDS.energy.o[v - 1][1].toLowerCase(), v <= 2 ? "lo" : v >= 4 ? "hi" : ""],
  train: v => [{rest: "Rest day", lift: "Lifted", cardio: "Cardio", sport: "Sport"}[v], v === "rest" ? "" : "hi"], steps: v => [["", "Under 5k steps", "5–7k steps", "7–10k steps", "10k+ steps"][v], v >= 3 ? "hi" : v === 1 ? "lo" : ""],
  protein: v => [["Protein missed", "Protein close", "Protein hit"][v], v === 2 ? "hi" : v === 0 ? "lo" : ""], veg: v => [["Veg 0–1", "Veg 2–3", "Veg 4–5", "Veg 6+"][v], v >= 2 ? "hi" : v === 0 ? "lo" : ""],
  crea: v => [v ? "Creatine" : "No creatine", v ? "hi" : ""], caf: (v, n) => [["No caffeine", "Caffeine early", "Caffeine late"][v], v === 2 ? "lo" : ""], out: v => [["Indoors", "Outside a bit", "Outside 30+ min"][v], v ? "hi" : "lo"],
  social: v => [["No people", "Messaged someone", "Saw people"][v], v ? "hi" : "lo"], stress: v => [["", "Stress low", "Some stress", "Stress high"][v], v === 3 ? "lo" : v === 1 ? "hi" : ""],
  drinks: v => [v ? plural(v, "drink") : "No drinks", v > 4 ? "lo" : v === 0 ? "hi" : ""], vice: v => [v ? ["Nicotine", "Betting", "Cannabis"].filter((_, i) => v & [1, 2, 4][i]).join(", ") : "No vices", v ? "lo" : "hi"],
  sun: v => [["UV low", "SPF on", "SPF skipped"][v], v === 2 ? "lo" : v === 1 ? "hi" : ""], skin: v => [v ? "Skincare done" : "Skincare skipped", v ? "hi" : ""], phone: v => [v ? "Phone down on time" : "Phone in bed", v ? "hi" : "lo"],
  blocks: v => [["No focus block", "1 focus block", "2+ focus blocks"][v], v ? "hi" : ""],
  water: v => [plural(v, "glass").replace("glasss", "glasses") + " of water", v >= 8 ? "hi" : v <= 3 ? "lo" : ""]
};
function pills(k, n) {
  const l = L(k), out = [], hrs = slept(k);
  if (hrs) out.push([`Slept ${hm(hrs)}`, hrs < 7 ? "lo" : "hi", "sleep"]);
  if (state.w[k]) out.push([`${state.w[k]} kg`, "", "weight"]);
  for (const f of Object.keys(PILL)) if (l[f] !== undefined) { const [t, c] = PILL[f](l[f], n); if (t) out.push([t, c, f]); }
  if (state.lifts[k]) for (const [id, label] of SLOTS) { const r = state.lifts[k][id]; if (r) out.push([`${(r.ex || label).replace(/ press$/, "").replace("Romanian deadlift", "RDL")} ${r.kg ? r.kg + " kg \u00d7 " + r.reps : r.reps + " reps"}`, "", "lift:" + id]); }
  return out;
}
function missing(k) { const f = ciFields().filter(x => L(k)[x] === undefined).slice(0, 3); if (!slept(k)) f.unshift("sleep"); return f.slice(0, 3); }
const MISS_LABEL = {sleep: "Sleep times", mood: "Mood", energy: "Energy", phone: "Phone", train: "Training", steps: "Steps", protein: "Protein", veg: "Veg", crea: "Creatine", caf: "Caffeine", out: "Outside", social: "People", stress: "Stress", drinks: "Drinks", vice: "Vices", sun: "Sunscreen", skin: "Skincare", blocks: "Focus", water: "Water"};

function logCard(n, sel, today) {
  const ps = pills(sel, n), miss = missing(sel), busy = ui.parsing, note = state.notes && state.notes[sel];
  let h = `<section class="sec" id="checkin"><div class="card logc"><form data-form="say" class="say">
    <label class="skip" for="say">Describe your day</label>
    <textarea class="inp ta sayt" id="say" name="say" rows="3" maxlength="2000" placeholder="${sel === today ? "How was your day? e.g. bed 11:30, up 7, bench 60x8, two beers" : "Describe that day"}">${esc(ui.draft || "")}</textarea>
    <div class="sayb">${ui.mic ? `<button class="icb mic${ui.listening ? " on" : ""}" type="button" data-act="mic" aria-label="${ui.listening ? "Stop dictation" : "Speak instead"}" aria-pressed="${!!ui.listening}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>` : ""}
      <span class="tiny" aria-live="polite" id="saystat" tabindex="-1">${busy ? "Reading your day…" : ui.sayMsg ? esc(ui.sayMsg) : ui.llm ? "Claude turns this into your log" : ""}</span>
      <button class="btn" type="submit"${busy ? " disabled aria-busy=\"true\"" : ""}>${busy ? `<span class="spin" aria-hidden="true"></span>Logging` : "Log it"}</button></div></form>`;
  if (ps.length || miss.length) h += `<div class="pills" role="group" aria-label="Logged for ${esc(nice(sel, {weekday: "long"}))}">${ps.map(([t, c, f]) => `<button class="pill2 ${c}" data-act="pedit2" data-f="${f}" aria-expanded="${ui.pf === f}">${esc(t)}</button>`).join("")}${miss.map(f => `<button class="pill2 add" data-act="pedit2" data-f="${f}" aria-expanded="${ui.pf === f}">+ ${MISS_LABEL[f] || f}</button>`).join("")}</div>`;
  if (ui.pf) h += `<div class="pedit">${ui.pf === "sleep" ? sleepForm(sel, n) : ui.pf === "weight" ? weightForm(sel) : ui.pf.startsWith("lift:") ? liftQuick(sel, ui.pf.slice(5)) : FIELDS[ui.pf] ? `<div class="cis">${ciRow(ui.pf, sel, n)}</div>` : ""}<div class="pdone"><button class="btn ghost sm" data-act="pclose">Done</button></div></div>`;
  if (note) h += `<details class="said"><summary>What you wrote</summary><p class="small muted">${esc(note)}</p></details>`;
  return h + `</div></section>`;
}
function sleepForm(sel, n) { const sl = state.sleep[sel] || {};
  return `<form class="log two" data-form="log"><div class="field"><label for="l-b">In bed</label><input class="inp num" id="l-b" name="b" type="time" value="${esc(sl.b || "")}"></div>
    <div class="field"><label for="l-k">Woke</label><input class="inp num" id="l-k" name="k" type="time" value="${esc(sl.w || "")}"></div></form>
    <button class="c" data-act="asplan">As planned: ${esc(n.bedTxt)} to ${esc(clock(state.profile.wake, 0).txt)}</button>`; }
function weightForm(sel) { return `<form class="log one" data-form="log"><div class="field"><label for="l-w">Weight, kg</label><input class="inp num" id="l-w" name="w" type="number" inputmode="decimal" min="40" max="200" step="0.1" value="${esc(state.w[sel] || "")}"></div></form>`; }
const RELIABLE = ["bed", "wake", "weight_kg", "drinks", "water", "lifts", "mood", "energy", "protein", "crea", "caf", "train", "steps", "vice", "social", "stress", "phone", "blocks", "risk"];
function liftQuick(sel, only) { const cur = state.lifts[sel] || {};
  return `<form class="liftq" data-form="liftq">${SLOTS.filter(([id]) => cur[id] && (!only || id === only)).map(([id, label]) => `<div class="lq"><span class="ln2">${esc(cur[id].ex || label)}</span><label class="skip" for="q-k-${id}">kg</label><input class="inp num" id="q-k-${id}" name="kg-${id}" type="number" inputmode="decimal" min="0" max="500" step="0.5" value="${esc(cur[id].kg || "")}" placeholder="kg"><span aria-hidden="true">\u00d7</span><label class="skip" for="q-r-${id}">reps</label><input class="inp num" id="q-r-${id}" name="reps-${id}" type="number" inputmode="numeric" min="1" max="50" value="${esc(cur[id].reps)}"></div>`).join("")}<div class="row"><button class="btn sm" type="submit">Save</button></div></form>`; }
async function sayDay(text) {
  const k = ui.day, n = nums(); ui.parsing = true; ui.sayMsg = ""; render(1);
  const loc = cleanParsed(localParse(text, n, L(k)));
  let o = null;
  try { const s = await (window.claude && window.claude.use ? window.claude.use("sample") : null);
    if (s) o = cleanParsed(await s.json(llmPrompt(text, n, k), {modelTier: "quick", cache: false})); }
  catch (e) { ui.llm = !(e && e.code === "not_granted"); o = null; }
  if (!o) { o = {}; for (const f of RELIABLE) if (loc[f] !== undefined) o[f] = loc[f]; }
  if (loc.risk) o.risk = true;
  const ch = applyParsed(k, o); state.notes = state.notes || {}; state.notes[k] = ((state.notes[k] ? state.notes[k] + "\n" : "") + text).slice(-3000);
  ui.parsing = false; ui.draft = ""; ui.pf = L(k).mood === undefined ? "mood" : null;
  const missed = []; if (state.sleep[k] && state.sleep[k].b && !state.sleep[k].w) missed.push("wake time"); if (state.sleep[k] && state.sleep[k].w && !state.sleep[k].b) missed.push("bedtime");
  ui.sayMsg = ch.length ? `Logged ${ch.length}${missed.length ? ". Not caught: " + missed.join(", ") : ""}. Tap a chip to fix.` : "Nothing to log there. Try sleep, food, training or mood.";
  ui.focusStat = true;
  save(); flash(); render(1);
}
async function initVoice() { try { const d = await (window.claude && window.claude.use ? window.claude.use("dictation") : null); if (!d) return; ui.dict = d; ui.mic = true;
  d.onPartial(({text}) => { const t = $("#say"); if (t) t.value = (ui.base || "") + text; });
  d.onFinal(({text}) => { ui.base = ((ui.base || "") + text + " "); ui.draft = ui.base; const t = $("#say"); if (t) t.value = ui.base; });
  d.onState(({state: st, reason}) => { ui.listening = st === "listening" || st === "starting"; if (st === "idle" && ["not_granted", "unavailable"].includes(reason)) ui.mic = false; if (route() === "today") { const b = $(".mic"); if (b) { b.classList.toggle("on", ui.listening); b.setAttribute("aria-pressed", ui.listening); } } });
  if (route() === "today") render(1); } catch (e) {} }
async function initLlm() { try { const s = await (window.claude && window.claude.use ? window.claude.use("sample") : null); ui.llm = !!s;  } catch (e) {} }

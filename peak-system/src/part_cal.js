/* ---------- calendar: the plan as recurring Google Calendar events, so it reaches him when the page is closed ---------- */
const CAL_SERVER = "Google Calendar";
const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
function calEvents() {
  const n = nums(), k = runKey(), p = dayPlan(n, k), at = id => { const x = p.items.find(y => y.id === id); return x ? x.m : null; };
  const iso = (dk, m) => `${dk}T${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}:00`, add = (dk, m, mins) => { const t = m + mins; return t >= 1440 ? iso(key(addDays(fromKey(dk), 1)), t - 1440) : iso(dk, t); };
  const nextDay = days => { for (let i = 0; i < 7; i++) { const d = addDays(fromKey(k), i); if (days.includes(d.getDay())) return key(d); } return k; };
  const ev = [];
  if (state.areas.includes("train") && state.char.trainDays.length) { const m = toMin(state.char.trainAt), d0 = nextDay(state.char.trainDays);
    ev.push({label: `Train, ${state.char.trainDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")} at ${clock(state.char.trainAt, 0).txt}`, input: {summary: "Peak · Train", startTime: iso(d0, m), endTime: add(d0, m, 60), recurrenceData: [`RRULE:FREQ=WEEKLY;BYDAY=${state.char.trainDays.map(d => BYDAY[d]).join(",")}`], overrideReminders: [{method: "popup", minutes: 30}], description: "Today's targets are in Peak System."}}); }
  const fm = at("focus"); if (fm !== null) ev.push({label: `Focus block, weekdays at ${tclock(fm)}`, input: {summary: "Peak · Focus block", startTime: iso(nextDay([1, 2, 3, 4, 5]), fm), endTime: add(nextDay([1, 2, 3, 4, 5]), fm, 90), recurrenceData: ["RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"], eventType: "FOCUS_TIME", overrideReminders: [{method: "popup", minutes: 5}], description: "90 minutes on one task. Notifications off."}});
  const pm = toMin(n.bed) - 30, bm = toMin(n.bed);
  ev.push({label: `Phone down, daily at ${tclock((pm + 1440) % 1440)}`, input: {summary: "Peak · Phone down", startTime: iso(k, (pm + 1440) % 1440), endTime: add(k, (pm + 1440) % 1440, 10), recurrenceData: ["RRULE:FREQ=DAILY"], availability: "AVAILABILITY_FREE", overrideReminders: [{method: "popup", minutes: 0}], description: "On the charger outside the bedroom."}});
  ev.push({label: `In bed, daily at ${tclock(bm)}`, input: {summary: "Peak · In bed", startTime: iso(k, bm), endTime: add(k, bm, 15), recurrenceData: ["RRULE:FREQ=DAILY"], availability: "AVAILABILITY_FREE", overrideReminders: [{method: "popup", minutes: 0}], description: "Lights out. Same wake time tomorrow."}});
  { const wm = toMin(state.profile.wake || "07:00"), ts = [180, 360, 540].map(o => (wm + o) % 1440);
    ev.push({label: `Water, daily at ${ts.map(tclock).join(", ")}`, inputs: ts.map(m => ({summary: "Peak · Glass of water", startTime: iso(k, m), endTime: add(k, m, 5), recurrenceData: ["RRULE:FREQ=DAILY"], availability: "AVAILABILITY_FREE", overrideReminders: [{method: "popup", minutes: 0}], description: `About ${waterTarget(k)} glasses today. Log it on Today.`}))}); }
  return ev;
}
function calRow() {
  if (ui.calOff) return "";
  const done = state.cal && state.cal.added;
  if (ui.calConfirm) { const ev = calEvents(); return `<div class="prow calc" data-key="cal">${icon("week", "ic sm")}<span><b>Add ${ev.reduce((s, x) => s + (x.inputs ? x.inputs.length : 1), 0)} repeating events to Google Calendar?</b><span class="small muted">${ev.map(e => esc(e.label)).join(" · ")}. They start today. If your plan changes, edit or delete them in Google Calendar.</span><span class="row" style="margin-top:6px"><button class="btn sm" data-act="calgo">Add ${ev.length} events</button><button class="btn ghost sm" data-act="calno">Cancel</button></span></span></div>`; }
  return `<button class="prow pbtn" data-act="calask" data-key="cal">${icon("week", "ic sm")}<span><b>${done ? "In your Google Calendar" : "Put my plan in Google Calendar"}</b><span class="small muted">${done ? `Added ${esc(nice(state.cal.added, {day: "numeric", month: "short"}))}. Reminders arrive even with this page closed.` : "Reminders for training, focus, phone down and bed"}</span></span>${icon("arrow", "ic xs")}</button>`;
}
async function calAdd() {
  const ev = calEvents(); ui.calConfirm = false; ui.calBusy = true; render(1);
  let mcp = null; try { mcp = window.claude && window.claude.use ? await window.claude.use("mcp") : null; } catch (e) { mcp = null; }
  if (!mcp) { ui.calBusy = false; ui.calOff = true; render(1); toast("Calendar isn't available in this view"); return; }
  try { const lt = await mcp.listTools(CAL_SERVER), s = (lt.servers || []).find(x => x.server === CAL_SERVER); if (!s || !(s.tools || []).some(t => t.name === "create_event")) throw {code: "server_not_connected"}; }
  catch (e) { ui.calBusy = false; render(1); toast(e && e.code === "blocked_by_policy" ? "Your organisation blocks calendar access here" : "Connect Google Calendar in claude.ai Settings, Connectors"); return; }
  let ok = 0;
  const all = ev.flatMap(x => x.inputs || [x.input]);
  for (const inp of all) { try { await mcp.callTool(CAL_SERVER, "create_event", inp); ok++; } catch (e) { if (e && (e.code === "needs_reauth" || e.code === "server_not_connected")) { toast("Reconnect Google Calendar in claude.ai Settings, Connectors"); break; } } }
  ui.calBusy = false; if (ok) { state.cal = {added: runKey(), n: ok}; save(); }
  render(1); toast(ok === all.length ? `Added ${ok} repeating events` : ok ? `Added ${ok} of ${all.length} events` : "Nothing was added");
}

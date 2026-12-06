/* calendar: the plan as repeating calendar events, so it reaches him when the page is closed */
import {
  state, ui, save, touch, toast,
  pad, key, addDays, fromKey, nice,
  clock, nums, toMin,
} from './core.js'
import { dayPlan } from './char.js'
import { runKey, tclock } from './run.js'
import { waterTarget } from './water.js'

export const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/* The repeating events for the current plan. Each entry has a `label` for the confirmation text
   and either one `input` or several `inputs`:
   {summary, startTime, endTime ("YYYY-MM-DDTHH:MM:00", local), recurrenceData: ["RRULE:…"],
    overrideReminders: [{method, minutes}], description, availability?, eventType?} */
export function calEvents() {
  const n = nums(), k = runKey(), p = dayPlan(n, k)
  const at = id => {
    const x = p.items.find(y => y.id === id)
    return x ? x.m : null
  }
  const iso = (dk, m) => `${dk}T${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}:00`
  const add = (dk, m, mins) => {
    const t = m + mins
    return t >= 1440 ? iso(key(addDays(fromKey(dk), 1)), t - 1440) : iso(dk, t)
  }
  // the first day from today that falls on one of these weekdays
  const nextDay = days => {
    for (let i = 0; i < 7; i++) {
      const d = addDays(fromKey(k), i)
      if (days.includes(d.getDay())) return key(d)
    }
    return k
  }
  const ev = []
  if (state.areas.includes('train') && state.char.trainDays.length) {
    const m = toMin(state.char.trainAt), d0 = nextDay(state.char.trainDays)
    ev.push({
      label: `Train, ${state.char.trainDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')} at ${clock(state.char.trainAt, 0).txt}`,
      input: {summary: 'Peak · Train', startTime: iso(d0, m), endTime: add(d0, m, 60), recurrenceData: [`RRULE:FREQ=WEEKLY;BYDAY=${state.char.trainDays.map(d => BYDAY[d]).join(',')}`], overrideReminders: [{method: 'popup', minutes: 30}], description: "Today's targets are in Peak System."},
    })
  }
  const fm = at('focus')
  if (fm !== null) {
    ev.push({
      label: `Focus block, weekdays at ${tclock(fm)}`,
      input: {summary: 'Peak · Focus block', startTime: iso(nextDay([1, 2, 3, 4, 5]), fm), endTime: add(nextDay([1, 2, 3, 4, 5]), fm, 90), recurrenceData: ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'], eventType: 'FOCUS_TIME', overrideReminders: [{method: 'popup', minutes: 5}], description: '90 minutes on one task. Notifications off.'},
    })
  }
  const pm = toMin(n.bed) - 30, bm = toMin(n.bed)
  ev.push({
    label: `Phone down, daily at ${tclock((pm + 1440) % 1440)}`,
    input: {summary: 'Peak · Phone down', startTime: iso(k, (pm + 1440) % 1440), endTime: add(k, (pm + 1440) % 1440, 10), recurrenceData: ['RRULE:FREQ=DAILY'], availability: 'AVAILABILITY_FREE', overrideReminders: [{method: 'popup', minutes: 0}], description: 'On the charger outside the bedroom.'},
  })
  ev.push({
    label: `In bed, daily at ${tclock(bm)}`,
    input: {summary: 'Peak · In bed', startTime: iso(k, bm), endTime: add(k, bm, 15), recurrenceData: ['RRULE:FREQ=DAILY'], availability: 'AVAILABILITY_FREE', overrideReminders: [{method: 'popup', minutes: 0}], description: 'Lights out. Same wake time tomorrow.'},
  })
  {
    const wm = toMin(state.profile.wake || '07:00'), ts = [180, 360, 540].map(o => (wm + o) % 1440)
    ev.push({
      label: `Water, daily at ${ts.map(tclock).join(', ')}`,
      inputs: ts.map(m => ({summary: 'Peak · Glass of water', startTime: iso(k, m), endTime: add(k, m, 5), recurrenceData: ['RRULE:FREQ=DAILY'], availability: 'AVAILABILITY_FREE', overrideReminders: [{method: 'popup', minutes: 0}], description: `About ${waterTarget(k)} glasses today. Log it on Today.`})),
    })
  }
  return ev
}

/* ---------- the same events as an iCalendar file ---------- */

// TEXT values: backslash, semicolon, comma and line breaks are escaped (RFC 5545, 3.3.11)
export function icsText(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

// content lines are folded at 75 octets; a continuation starts with one space
export function icsFold(line) {
  const enc = new TextEncoder()
  const out = []
  let cur = '', bytes = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    if (bytes + b > 75) {
      out.push(cur)
      cur = ' '
      bytes = 1
    }
    cur += ch
    bytes += b
  }
  out.push(cur)
  return out.join('\r\n')
}

// "2026-12-05T17:30:00" -> "20261205T173000": a floating local time, no zone, so it follows the phone
const icsLocal = t => t.replace(/[-:]/g, '')
const icsStamp = d => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'

/* The text of an .ics file holding calEvents(). UIDs are the same on every export, so importing a
   newer file updates the earlier events instead of doubling them. */
export function calICS(now) {
  const stamp = icsStamp(now || new Date())
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Peak System//Plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Peak System']
  for (const x of calEvents()) {
    const list = x.inputs || [x.input]
    list.forEach((inp, i) => {
      const slug = inp.summary.replace(/^Peak · /, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
      lines.push(
        'BEGIN:VEVENT',
        `UID:peak-${slug}${list.length > 1 ? '-' + (i + 1) : ''}@peak-system`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${icsLocal(inp.startTime)}`,
        `DTEND:${icsLocal(inp.endTime)}`,
        ...inp.recurrenceData,
        `SUMMARY:${icsText(inp.summary)}`,
        `DESCRIPTION:${icsText(inp.description)}`,
        `TRANSP:${inp.availability === 'AVAILABILITY_FREE' ? 'TRANSPARENT' : 'OPAQUE'}`,
      )
      for (const r of inp.overrideReminders || []) {
        lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(inp.summary)}`, `TRIGGER:${r.minutes ? '-' : ''}PT${r.minutes}M`, 'END:VALARM')
      }
      lines.push('END:VEVENT')
    })
  }
  lines.push('END:VCALENDAR')
  return lines.map(icsFold).join('\r\n') + '\r\n'
}

export function calDownloadName() { return 'peak-system-plan.ics' }

/* The calendar row under "More for your week". ui.calConfirm switches it to the confirmation
   listing what the file will hold. */
export function calRowModel() {
  const done = !!(state.cal && state.cal.added)
  if (ui.calConfirm) {
    const ev = calEvents()
    return {
      confirm: true, done,
      count: ev.reduce((s, x) => s + (x.inputs ? x.inputs.length : 1), 0),
      groups: ev.length,
      labels: ev.map(e => e.label),
      file: calDownloadName(),
    }
  }
  return {
    confirm: false, done,
    added: done ? state.cal.added : '',
    addedTxt: done ? nice(state.cal.added, {day: 'numeric', month: 'short'}) : '',
    sub: done ? '' : 'Reminders for training, focus, phone down and bed',
  }
}

/* ---------- actions ---------- */

export function actCalask() {
  ui.calConfirm = true
  touch()
}

export function actCalno() {
  ui.calConfirm = false
  touch()
}

/* Confirmed: returns {name, text, count} for the view to hand to the browser as a download, and
   remembers that the plan was exported (state.cal = {added: day, n: events}). */
export function actCalgo(now) {
  const text = calICS(now), count = (text.match(/BEGIN:VEVENT/g) || []).length
  ui.calConfirm = false
  state.cal = {added: runKey(), n: count}
  save()
  toast(`Calendar file ready: ${count} repeating events`)
  return {name: calDownloadName(), text, count}
}

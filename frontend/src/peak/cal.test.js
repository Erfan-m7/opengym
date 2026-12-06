import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, ui, setToast } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { BYDAY, calEvents, icsText, icsFold, calICS, calDownloadName, calRowModel, actCalask, actCalno, actCalgo } from './cal.js'

const K = '2026-11-30'
const ALL = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks']
const STAMP = new Date(Date.UTC(2026, 10, 30, 1, 2, 3))
const flush = () => { for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k] }
const octets = s => new TextEncoder().encode(s).length

/* Read an .ics text back: unfold, then one {NAME: value} per VEVENT, with its alarm under ALARM. */
function parseICS(text) {
  const lines = text.replace(/\r\n[ \t]/g, '').split('\r\n')
  const events = []
  let ev = null, alarm = null
  for (const line of lines) {
    const i = line.indexOf(':'), name = line.slice(0, i), value = line.slice(i + 1)
    if (line === 'BEGIN:VEVENT') ev = {}
    else if (line === 'END:VEVENT') { events.push(ev); ev = null }
    else if (line === 'BEGIN:VALARM') alarm = {}
    else if (line === 'END:VALARM') { ev.ALARM = alarm; alarm = null }
    else if (alarm) alarm[name] = value
    else if (ev) ev[name] = value
  }
  return { lines, events }
}

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
  ui.calConfirm = false
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('calEvents', () => {
  it('builds training, phone-down, bed and water events for the seeded plan', () => {
    const ev = calEvents()
    expect(ev.map(e => e.label)).toEqual([
      'Train, Mon, Wed, Fri at 5:30 pm',
      'Phone down, daily at 10:30 pm',
      'In bed, daily at 11:00 pm',
      'Water, daily at 10:00 am, 1:00 pm, 4:00 pm'
    ])
    expect(ev[0].input).toEqual({
      summary: 'Peak · Train', startTime: '2026-11-30T17:30:00', endTime: '2026-11-30T18:30:00',
      recurrenceData: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR'], overrideReminders: [{ method: 'popup', minutes: 30 }],
      description: "Today's targets are in Peak System."
    })
    expect(ev[1].input).toEqual({
      summary: 'Peak · Phone down', startTime: '2026-11-30T22:30:00', endTime: '2026-11-30T22:40:00',
      recurrenceData: ['RRULE:FREQ=DAILY'], availability: 'AVAILABILITY_FREE', overrideReminders: [{ method: 'popup', minutes: 0 }],
      description: 'On the charger outside the bedroom.'
    })
    expect(ev[2].input).toMatchObject({ summary: 'Peak · In bed', startTime: '2026-11-30T23:00:00', endTime: '2026-11-30T23:15:00' })
    expect(ev[3].inputs.map(x => [x.startTime, x.endTime])).toEqual([
      ['2026-11-30T10:00:00', '2026-11-30T10:05:00'],
      ['2026-11-30T13:00:00', '2026-11-30T13:05:00'],
      ['2026-11-30T16:00:00', '2026-11-30T16:05:00']
    ])
    expect(ev[3].inputs[0].description).toBe('About 11 glasses today. Log it on Today.')
  })

  it('adds a weekday focus block when that area is on', () => {
    state.areas = ALL.slice()
    flush()
    const focus = calEvents()[1]
    expect(focus.label).toBe('Focus block, weekdays at 9:00 am')
    expect(focus.input).toEqual({
      summary: 'Peak · Focus block', startTime: '2026-11-30T09:00:00', endTime: '2026-11-30T10:30:00',
      recurrenceData: ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'], eventType: 'FOCUS_TIME',
      overrideReminders: [{ method: 'popup', minutes: 5 }], description: '90 minutes on one task. Notifications off.'
    })
  })

  it('starts weekly events on the next day they fall on', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 9))
    seed(threeWeeks())
    state.areas = ['sleep', 'train', 'fuel', 'focus']
    flush()
    const ev = calEvents()
    // Saturday: training and focus begin on Monday, the daily ones today
    expect(ev[0].input.startTime).toBe('2026-11-30T17:30:00')
    expect(ev[1].input.startTime).toBe('2026-11-30T10:00:00')
    expect(ev[2].input.startTime).toBe('2026-11-28T22:30:00')
  })

  it('carries an event past midnight and orders BYDAY as stored', () => {
    vi.setSystemTime(new Date(2026, 10, 27, 21))
    seed(threeWeeks())
    state.profile.bed = '00:15'
    state.profile.wake = '23:10'
    state.char.trainAt = '23:30'
    state.char.trainDays = [0, 6]
    flush()
    const ev = calEvents()
    expect(ev[0].label).toBe('Train, Sat, Sun at 11:30 pm')
    expect(ev[0].input).toMatchObject({
      startTime: '2026-11-28T23:30:00', endTime: '2026-11-29T00:30:00', recurrenceData: ['RRULE:FREQ=WEEKLY;BYDAY=SU,SA']
    })
    expect(ev.find(e => /^Phone down/.test(e.label)).input).toMatchObject({ startTime: '2026-11-27T23:45:00', endTime: '2026-11-27T23:55:00' })
    expect(ev.find(e => /^In bed/.test(e.label)).label).toBe('In bed, daily at 12:15 am')
    expect(ev.find(e => /^Water/.test(e.label)).label).toBe('Water, daily at 2:10 am, 5:10 am, 8:10 am')
  })

  it('leaves training out without the area or without days', () => {
    state.char.trainDays = []
    expect(calEvents().map(e => e.label.split(',')[0])).toEqual(['Phone down', 'In bed', 'Water'])
    // with no training days today is a rest day: 9 glasses
    expect(calEvents()[2].inputs[0].description).toBe('About 9 glasses today. Log it on Today.')
    state.char.trainDays = [1, 3, 5]
    state.areas = ['sleep']
    flush()
    expect(calEvents().map(e => e.label.split(',')[0])).toEqual(['Phone down', 'In bed', 'Water'])
  })

  it('names the weekdays the iCalendar way', () => {
    expect(BYDAY).toEqual(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'])
  })
})

describe('icsText and icsFold', () => {
  it('escapes backslash, semicolon, comma and line breaks', () => {
    expect(icsText('a, b; c\\d\ne\r\nf')).toBe('a\\, b\\; c\\\\d\\ne\\nf')
    expect(icsText(12)).toBe('12')
  })

  it('leaves a line of 75 octets whole and folds a longer one', () => {
    const l75 = 'X'.repeat(75)
    expect(icsFold(l75)).toBe(l75)
    const folded = icsFold('DESCRIPTION:' + 'a'.repeat(200))
    const parts = folded.split('\r\n')
    expect(parts).toHaveLength(3)
    expect(parts.map(p => p.length)).toEqual([75, 75, 64])
    expect(parts[1][0]).toBe(' ')
    expect(folded.replace(/\r\n /g, '')).toBe('DESCRIPTION:' + 'a'.repeat(200))
  })

  it('counts octets, not characters, and never splits a character', () => {
    const line = 'SUMMARY:' + '·'.repeat(60)
    const parts = icsFold(line).split('\r\n')
    expect(parts.every(p => octets(p) <= 75)).toBe(true)
    expect(parts.length).toBe(2)
    expect(parts.join('').replace(/ /g, '')).toBe(line)
  })
})

describe('calICS', () => {
  it('is a calendar with CRLF line ends and no line over 75 octets', () => {
    const text = calICS(STAMP)
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    const raw = text.split('\r\n')
    expect(raw.every(l => octets(l) <= 75)).toBe(true)
    expect(raw.slice(0, 6)).toEqual([
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Peak System//Plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Peak System'
    ])
  })

  it('parses back to the events of calEvents()', () => {
    const { events } = parseICS(calICS(STAMP))
    expect(events).toHaveLength(6)
    expect(events[0]).toEqual({
      UID: 'peak-train@peak-system',
      DTSTAMP: '20261130T010203Z',
      DTSTART: '20261130T173000',
      DTEND: '20261130T183000',
      RRULE: 'FREQ=WEEKLY;BYDAY=MO,WE,FR',
      SUMMARY: 'Peak · Train',
      DESCRIPTION: "Today's targets are in Peak System.",
      TRANSP: 'OPAQUE',
      ALARM: { ACTION: 'DISPLAY', DESCRIPTION: 'Peak · Train', TRIGGER: '-PT30M' }
    })
    expect(events[1]).toMatchObject({
      UID: 'peak-phone-down@peak-system', DTSTART: '20261130T223000', DTEND: '20261130T224000', RRULE: 'FREQ=DAILY',
      SUMMARY: 'Peak · Phone down', TRANSP: 'TRANSPARENT', ALARM: { TRIGGER: 'PT0M' }
    })
    expect(events[2]).toMatchObject({ UID: 'peak-in-bed@peak-system', DTSTART: '20261130T230000', DTEND: '20261130T231500' })
    expect(events.slice(3).map(e => [e.UID, e.DTSTART, e.DTEND])).toEqual([
      ['peak-glass-of-water-1@peak-system', '20261130T100000', '20261130T100500'],
      ['peak-glass-of-water-2@peak-system', '20261130T130000', '20261130T130500'],
      ['peak-glass-of-water-3@peak-system', '20261130T160000', '20261130T160500']
    ])
    expect(events[3].DESCRIPTION).toBe('About 11 glasses today. Log it on Today.')
  })

  it('uses floating local times: no zone suffix and no TZID', () => {
    const text = calICS(STAMP)
    expect(text).not.toMatch(/TZID|VTIMEZONE/)
    for (const e of parseICS(text).events) {
      expect(e.DTSTART).toMatch(/^\d{8}T\d{6}$/)
      expect(e.DTEND).toMatch(/^\d{8}T\d{6}$/)
    }
  })

  it('keeps the same UIDs from one export to the next', () => {
    const uids = t => parseICS(t).events.map(e => e.UID)
    const first = uids(calICS(STAMP))
    state.profile.bed = '22:30'
    state.char.trainAt = '06:30'
    flush()
    expect(uids(calICS(new Date(Date.UTC(2027, 0, 5))))).toEqual(first)
    expect(new Set(first).size).toBe(first.length)
  })

  it('includes the focus block with a 5-minute reminder', () => {
    state.areas = ALL.slice()
    flush()
    const { events } = parseICS(calICS(STAMP))
    expect(events).toHaveLength(7)
    expect(events[1]).toMatchObject({
      UID: 'peak-focus-block@peak-system', DTSTART: '20261130T090000', DTEND: '20261130T103000',
      RRULE: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', TRANSP: 'OPAQUE', ALARM: { TRIGGER: '-PT5M' }
    })
  })

  it('stamps with the current time when none is given', () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 10, 30, 9, 8, 7)))
    expect(parseICS(calICS()).events[0].DTSTAMP).toBe('20261130T090807Z')
  })
})

describe('the calendar row', () => {
  it('offers the export, then lists what the file will hold', () => {
    expect(calRowModel()).toEqual({ confirm: false, done: false, added: '', addedTxt: '', sub: 'Reminders for training, focus, phone down and bed' })
    actCalask()
    expect(ui.calConfirm).toBe(true)
    expect(calRowModel()).toEqual({
      confirm: true, done: false, count: 6, groups: 4,
      labels: ['Train, Mon, Wed, Fri at 5:30 pm', 'Phone down, daily at 10:30 pm', 'In bed, daily at 11:00 pm', 'Water, daily at 10:00 am, 1:00 pm, 4:00 pm'],
      file: 'peak-system-plan.ics'
    })
    actCalno()
    expect(ui.calConfirm).toBe(false)
    expect(state.cal).toBeFalsy()
  })

  it('hands back the file and remembers the export', () => {
    actCalask()
    const res = actCalgo(STAMP)
    expect(res.name).toBe('peak-system-plan.ics')
    expect(res.name).toBe(calDownloadName())
    expect(res.count).toBe(6)
    expect(res.text).toBe(calICS(STAMP))
    expect(state.cal).toEqual({ added: K, n: 6 })
    expect(ui.calConfirm).toBe(false)
    expect(toasts).toEqual(['Calendar file ready: 6 repeating events'])
    const m = calRowModel()
    expect(m).toMatchObject({ confirm: false, done: true, added: K, sub: '' })
    expect(m.addedTxt).toContain('30')
  })
})

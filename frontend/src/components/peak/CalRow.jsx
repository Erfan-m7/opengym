// The calendar row (legacy calRow): the plan as repeating events, so reminders reach him when the app
// is closed. The prototype wrote them into Google Calendar through a connector; here the same events
// leave as one .ics file. Tapping the row lists what the file will hold before anything is downloaded.
import { useEffect, useId, useRef } from 'react'
import Icon from '../Icon.jsx'
import { Button, Row } from '../ui.jsx'
import { usePeak } from '../../peak/store.js'
import { calRowModel, actCalask, actCalno, actCalgo } from '../../peak/cal.js'
import '../../styles/week.css'

const TINT = 'var(--red)'

// hand a text file to the browser as a download
function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], {type}))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function CalRow() {
  usePeak()
  const m = calRowModel()
  const box = useRef(null)
  const moveFocus = useRef(false)
  const titleId = useId()

  // asking moves focus to "Download file"; cancelling or downloading hands it back to the row
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    const el = m.confirm ? box.current && box.current.querySelector('button') : document.querySelector('.wk-cal-open')
    if (el) el.focus()
  }, [m.confirm])

  const step = fn => () => {
    moveFocus.current = true
    fn()
  }
  const download = step(() => {
    const file = actCalgo()
    saveFile(file.name, file.text, 'text/calendar;charset=utf-8')
  })

  if (m.confirm) {
    return (
      <div className="lrow wk-calc" ref={box} role="group" aria-labelledby={titleId}>
        <span className="lrow-i" style={{'--tint': TINT}}><Icon name="calendar" /></span>
        <div className="lrow-m">
          <span className="lrow-t" id={titleId}>Download {m.count} repeating events as a calendar file?</span>
          <ul className="lrow-s wk-cal-l">
            {m.labels.map(t => <li key={t}>{t}</li>)}
          </ul>
          <p className="lrow-s">
            The file imports into Apple, Google or Outlook calendars as repeating events. They start today.
            If your plan changes, edit or delete them in your calendar.
          </p>
          <div className="wk-acts">
            <Button variant="primary" size="sm" icon="download" onClick={download}>Download file</Button>
            <Button variant="tinted" size="sm" onClick={step(actCalno)}>Cancel</Button>
          </div>
        </div>
      </div>
    )
  }
  return (
    <Row
      className="wk-cal-open" icon="calendar" iconTint={TINT} accessory="chevron" onClick={step(actCalask)}
      title="Download calendar file (.ics)"
      subtitle={m.done ? `Downloaded ${m.addedTxt}. Open the file to add the events to your calendar.` : m.sub}
    />
  )
}

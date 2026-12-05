// "Close the day": the evening mood tap and the day note. Before the evening the same note box
// sits folded under "Describe your day instead", with the one-tap list of every question.
import { useState } from 'react'
import { CiRow } from '../Shared.jsx'
import { LogCard } from '../LogForms.jsx'
import { FeelTaps } from './Timeline.jsx'
import { ui } from '../../../peak/core.js'
import { actMoodtap } from '../../../peak/run.js'

/* "Prefer tapping? Show every question": one row per check-in field for day k. */
export function TapList({ fields, k, n }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {open && (
        <div className="td-taps">
          {fields.map(f => <CiRow key={f} f={f} k={k} n={n} />)}
        </div>
      )}
      <div className="td-tapsw">
        <button type="button" className="td-link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide the tap list' : 'Prefer tapping? Show every question'}
        </button>
      </div>
    </>
  )
}

/* close = vRunModel().close; k = the day being lived. */
export default function CloseDay({ close, k, n, today }) {
  if (close.evening) {
    return (
      <section className="sect td-close" aria-labelledby="td-close-h">
        <h2 className="sect-t" id="td-close-h">{close.title}</h2>
        {close.moodTap && (
          <FeelTaps card label="How was today?" aria="How was today?" options={close.moodTap} onPick={actMoodtap} />
        )}
        <LogCard n={n} sel={k} today={today} />
      </section>
    )
  }
  const so = ui.so || {}
  return (
    <section className="td-close">
      <details className="card td-more" open={!!so.note} onToggle={e => { ui.so = {...(ui.so || {}), note: e.currentTarget.open} }}>
        <summary>{close.title}</summary>
        <div className="td-moreb">
          <LogCard n={n} sel={k} today={today} bare />
          <TapList fields={close.tapFields} k={k} n={n} />
        </div>
      </details>
    </section>
  )
}

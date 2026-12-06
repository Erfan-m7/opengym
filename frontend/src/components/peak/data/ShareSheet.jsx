// "Share your plan": the plan as a small file for someone else, a printable page, and the way
// in for a plan someone sent you. The file is built and read by peak/share.js; this is the UI.
import { useEffect, useRef, useState } from 'react'
import { usePeak } from '../../../peak/store.js'
import { useUI, confirmSheet } from '../../../store/useUI.js'
import { buildPlanBundle, planFileName, parsePlanBundle, previewPlanMerge, mergePlan, PLAN_MAX_BYTES } from '../../../peak/share.js'
import { shareOrDownload, loadExerciseNames } from '../../../lib/plan-share.js'
import { fmtDate } from '../../../lib/format.js'
import { Button } from '../../ui.jsx'
import '../../../styles/data.css'

const toast = msg => useUI.getState().toast(msg)
const changesTxt = c => `${c} ${c === 1 ? 'change' : 'changes'}`

// exercise names for the "Session A extras" rows (one per session of the plan's program); the library loads only when a plan has picks
function useNames(need) {
  const [nameOf, setNameOf] = useState(null)
  useEffect(() => {
    let live = true
    if (need) loadExerciseNames().then(fn => { if (live) setNameOf(() => fn) }).catch(() => {})
    return () => { live = false }
  }, [need])
  return nameOf
}

function PlanImport({ bundle, dropped, close }) {
  usePeak()
  const picks = bundle.plan.gym.picks
  const nameOf = useNames(Object.values(picks).some(l => l.length > 0))
  const pv = previewPlanMerge(bundle, { nameOf })
  // {msg, refused}: with a plan running, what the engine did not apply and why stays on screen
  const [done, setDone] = useState(null)

  // say what happened; when the engine refused something, keep the sheet open to say what and why
  const finish = (r, msg) => {
    const refused = !r.nothing && r.engine ? r.engine.refusedTxt : ''
    if (refused) setDone({ msg, refused })
    else { close(); toast(msg) }
  }
  const merge = () => {
    const r = mergePlan(bundle, { nameOf })
    finish(r, r.nothing ? 'Nothing new in that plan' : `Plan merged: ${changesTxt(r.changes)}`)
  }
  const replace = () => confirmSheet({
    title: 'Replace your plan?',
    message: 'Your rules and won’ts, goals, if-then plans, day times, training days, season and Gym choices are replaced by the ones in this file. Everything you logged and measured stays.',
    confirmText: 'Replace my plan',
    danger: true,
    onConfirm: () => {
      const r = mergePlan(bundle, { replace: true, nameOf })
      finish(r, r.nothing ? 'That plan is the one you have' : `Plan replaced: ${changesTxt(r.changes)}`)
    },
  })

  if (done) {
    return (
      <div className="da-sheet">
        <h3>{done.msg}</h3>
        <p className="da-warn" role="status">{done.refused}</p>
        <p className="muted small da-lead">The rest is in your plan, recorded as one change in your Mentor’s history. It can be reverted there.</p>
        <div className="da-actions">
          <Button variant="primary" onClick={close}>Done</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="da-sheet">
      <h3>Import this plan</h3>
      <p className="muted small da-lead">
        {bundle.created ? `Made on ${fmtDate(bundle.created)} ${bundle.created.slice(0, 4)}. ` : ''}
        Merging adds what you do not have yet. Nothing you already have is changed.
      </p>

      {pv.nothing
        ? <p className="da-none">Everything in this plan is already in yours.</p>
        : (
          <div className="da-rows" aria-label="What merging adds">
            {pv.rows.map(r => (
              <div key={r.k} className="da-row">
                <div className="da-row-l">{r.label}<span className="da-row-n">{r.add.length}</span></div>
                <ul>{r.add.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            ))}
          </div>
        )}
      {dropped > 0 && (
        <p className="da-warn">{dropped === 1 ? '1 exercise in the file is' : `${dropped} exercises in the file are`} not in this library and {dropped === 1 ? 'was' : 'were'} left out.</p>
      )}

      <div className="da-actions">
        <Button variant="primary" disabled={pv.nothing} onClick={merge}>
          {pv.nothing ? 'Nothing new to merge' : `Merge into my plan (${changesTxt(pv.changes)})`}
        </Button>
        <Button variant="ghost" className="da-replace" onClick={replace}>Replace my plan instead</Button>
        <Button variant="ghost" className="dim" onClick={close}>Cancel</Button>
      </div>
    </div>
  )
}

function ShareSheet({ onPrint, close }) {
  const fileRef = useRef(null)
  const [error, setError] = useState('')

  const share = async () => {
    const res = await shareOrDownload(planFileName(), JSON.stringify(buildPlanBundle(), null, 2), { title: 'Peak System plan' })
    if (res === 'cancelled') return
    close()
    toast(res === 'shared' ? 'Plan shared' : 'Plan file saved. Send it to whoever you like')
  }

  const pick = async e => {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    setError('')
    let text = ''
    try {
      if (file.size > PLAN_MAX_BYTES) { setError('That file is too large to be a plan.'); return }
      text = await file.text()
    } catch {
      setError('That file could not be read.')
      return
    }
    // picks and a program name library exercises: ones this build does not have are left out, and said so
    let known
    if (/"picks"|"program"/.test(text)) {
      try { const nameOf = await loadExerciseNames(); known = id => !!nameOf(id) } catch { /* offline: keep them all */ }
    }
    const r = parsePlanBundle(text, { known })
    if (r.error) { setError(r.error); return }
    close()
    useUI.getState().openSheet(c => <PlanImport bundle={r.bundle} dropped={r.dropped} close={c} />)
  }

  return (
    <div className="da-sheet">
      <h3>Share your plan</h3>
      <p className="muted small da-lead">
        One small file with what you intend to do: your rules and won’ts, who you’re becoming, the shape of your day,
        training days, areas, goals, if-then plans, season, this week’s priority and your Gym choices.
      </p>
      <p className="dim small da-lead">
        It leaves out everything you logged or measured, your weight and height, your people, the AI twin, skin checks and claims.
      </p>

      <div className="da-actions">
        <Button variant="primary" icon="upload" onClick={share}>Share</Button>
        <Button variant="tinted" icon="clipboard" onClick={() => { close(); onPrint && onPrint() }}>Print or save as PDF</Button>
      </div>

      <h4 className="sec">Got a plan from someone?</h4>
      <Button variant="ghost" icon="folder" onClick={() => fileRef.current.click()}>Import a plan</Button>
      <input ref={fileRef} id="da-plan-file" type="file" accept=".json,application/json" hidden onChange={pick} aria-label="Plan file" />
      {error && <p className="da-err" role="alert">{error}</p>}
      <div style={{ height: 6 }} />
    </div>
  )
}

/** Open the share sheet. opts.onPrint: called (after the sheet closes) when "Print or save as PDF" is tapped. */
export function openShareSheet({ onPrint } = {}) {
  return useUI.getState().openSheet(close => <ShareSheet onPrint={onPrint} close={close} />)
}

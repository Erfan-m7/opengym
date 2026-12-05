// "Import training history": choose an export, see what importing it would do, confirm.
//
// An import is the one action where "just try it" is expensive (it is someone's whole training
// history), so the numbers, the unit and the exercises the library does not know are all on
// screen before the Import button.
//
// This module pulls in lib/import-csv.js and with it the exercise dataset (888 KB). Settings
// loads it with import() when the row is tapped; nothing in the first chunk may import it.
import { useRef, useState } from 'react'
import { usePeak } from '../../../peak/store.js'
import { useUI } from '../../../store/useUI.js'
import { readImportFile, parseImport, IMPORT_ERRORS } from '../../../lib/import-csv.js'
import { previewImport, applyImport, importSummary } from '../../../peak/importer.js'
import { fmtDate } from '../../../lib/format.js'
import { Button, Segmented } from '../../ui.jsx'
import '../../../styles/data.css'

const n = (c, one, many) => `${c} ${c === 1 ? one : many || one + 's'}`
const span = p => (!p.from ? '' : p.from === p.to ? fmtDate(p.from) + ' ' + p.from.slice(0, 4)
  : `${fmtDate(p.from)} ${p.from.slice(0, 4)} to ${fmtDate(p.to)} ${p.to.slice(0, 4)}`)

function Tile({ label, value }) {
  return <div className="tile da-tile"><div className="l">{label}</div><div className="v">{value}</div></div>
}

function Summary({ parsed, pv, unit, onUnit }) {
  const bw = pv.kind === 'bodyweight'
  const since = fmtDate(pv.keepFrom) + ' ' + pv.keepFrom.slice(0, 4)
  return <>
    <div className="da-src">
      <span className="tag acc">{parsed.source || 'CSV file'}</span>
      <span className="muted small">{span(parsed)}</span>
    </div>

    <div className="tiles da-tiles">
      {bw ? <>
        <Tile label="Weigh-ins in the file" value={pv.weighIns} />
        <Tile label="New days" value={pv.newWeighIns} />
      </> : <>
        <Tile label="Sessions" value={pv.sessions} />
        <Tile label="Sets" value={pv.sets} />
        <Tile label="Exercises matched" value={pv.matched} />
        <Tile label="Kept by name" value={pv.unmatched.length} />
      </>}
    </div>

    {parsed.askUnit && (
      <div className="da-unit">
        <span id="da-unit-l">The file does not say its unit. Weights are in</span>
        <Segmented className="seg-inline" options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} value={unit} onChange={onUnit} />
      </div>
    )}

    <ul className="da-notes">
      {parsed.converted && <li>Weights in lb are converted to kg.</li>}
      {!bw && pv.duplicates > 0 && <li>{n(pv.duplicates, 'session is', 'sessions are')} already here and will be skipped.</li>}
      {!bw && pv.newSessions > 0 && <li>{n(pv.newSessions, 'session goes', 'sessions go')} into your Gym history.</li>}
      {!bw && pv.liftDays > 0 && <li>{n(pv.liftDays, 'day feeds', 'days feed')} your lift log: squat, hinge, push, pull and press, so the program picks up from where you are. Lifts you logged here stay as they are.</li>}
      {!bw && pv.newSessions > 0 && !pv.liftDays && <li>None of the new sessions adds to your lift log.</li>}
      {!bw && pv.trainDays > 0 && <li>{n(pv.trainDays, 'day gets its', 'days get their')} Training answer filled in.</li>}
      {!bw && pv.older > 0 && <li>Peak keeps {pv.keepDays} days of its own logs. {n(pv.older, 'session', 'sessions')} from before {since} {pv.older === 1 ? 'goes' : 'go'} into your Gym history only.</li>}
      {bw && pv.newWeighIns > 0 && <li>{n(pv.newWeighIns, 'day gets', 'days get')} a weight, in kg.</li>}
      {bw && pv.duplicates > 0 && <li>{n(pv.duplicates, 'day already has', 'days already have')} a weight here and {pv.duplicates === 1 ? 'keeps' : 'keep'} it.</li>}
      {bw && pv.older > 0 && <li>Peak keeps {pv.keepDays} days of weights. {n(pv.older, 'weigh-in', 'weigh-ins')} from before {since} {pv.older === 1 ? 'is' : 'are'} left out.</li>}
      {parsed.skipped > 0 && <li>{n(parsed.skipped, 'row', 'rows')} had no date, exercise or numbers and {parsed.skipped === 1 ? 'was' : 'were'} left out.</li>}
    </ul>

    {!bw && pv.unmatched.length > 0 && <>
      <h4 className="sec">Not in the library: kept under the name in the file</h4>
      <div className="mchips da-names">
        {pv.unmatched.slice(0, 14).map(x => <span key={x} className="mchip">{x}</span>)}
        {pv.unmatched.length > 14 && <span className="mchip">+{pv.unmatched.length - 14} more</span>}
      </div>
    </>}
  </>
}

function ImportSheet({ close }) {
  usePeak()                                  // the preview counts depend on what is already here
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [parsed, setParsed] = useState(null)
  const [unit, setUnit] = useState('kg')

  const pick = async e => {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''                      // so choosing the same file again fires a change
    if (!file) return
    setBusy(true)
    setError('')
    setParsed(null)
    setUnit('kg')
    const p = await readImportFile(file, { assume: 'kg' })
    setBusy(false)
    if (p.error) setError(IMPORT_ERRORS[p.error] || IMPORT_ERRORS.unreadable)
    else setParsed(p)
  }

  const changeUnit = u => {
    setUnit(u)
    const p = parseImport(parsed.text, { assume: u })
    if (!p.error) setParsed({ ...p, text: parsed.text })
  }

  const pv = parsed ? previewImport(parsed) : null
  const count = pv ? (pv.kind === 'bodyweight' ? pv.newWeighIns : pv.newSessions) : 0

  const doImport = () => {
    const r = applyImport(parsed)
    close()
    useUI.getState().toast(importSummary(r))
  }

  return (
    <div className="da-sheet">
      <h3>Import training history</h3>
      {!parsed && <p className="muted small da-lead">
        Bring your sessions over from FitNotes, Strong or Hevy (their CSV export), or from any CSV with a date,
        an exercise and weight or reps. Apple Health’s <i>export.xml</i> brings your body weight.
      </p>}

      <Button variant={parsed ? 'tinted' : 'primary'} icon="folder" disabled={busy} onClick={() => fileRef.current.click()}>
        {busy ? 'Reading the file…' : parsed ? 'Choose another file' : 'Choose a file'}
      </Button>
      <input ref={fileRef} id="da-import-file" type="file" accept=".csv,.xml,text/csv,text/xml" hidden onChange={pick} aria-label="Export file" />

      {error && <p className="da-err" role="alert">{error}</p>}

      {parsed && pv && <>
        <Summary parsed={parsed} pv={pv} unit={unit} onUnit={changeUnit} />
        <div className="da-actions">
          <Button variant="primary" disabled={!count} onClick={doImport}>
            {!count ? 'Nothing new to import'
              : pv.kind === 'bodyweight' ? `Import ${n(count, 'weigh-in')}` : `Import ${n(count, 'session')}`}
          </Button>
          <Button variant="ghost" className="dim" onClick={close}>Cancel</Button>
        </div>
      </>}
      {!parsed && <div className="da-actions"><Button variant="ghost" className="dim" onClick={close}>Cancel</Button></div>}
    </div>
  )
}

/** Open the import sheet. */
export function openImportSheet() {
  return useUI.getState().openSheet(close => <ImportSheet close={close} />)
}

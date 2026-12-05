// Skin check on the Looks area page: photos → Claude → an evidence-graded routine.
// Photos live in memory for the one request (ui.skinImgs); only the result is saved.
import { useEffect, useState } from 'react'
import Icon from '../Icon.jsx'
import { Button, TextArea } from '../ui.jsx'
import Busy from './agents/Busy.jsx'
import SkinResult from './agents/SkinResult.jsx'
import { usePeak } from '../../peak/store.js'
import { skinSectionModel, actSkinFile, actSkinNote, actSkinRun, actSkinStop, actSkinClear } from '../../peak/skin.js'
import '../../styles/agents.css'

// One photo slot. The preview URL lives as long as this file is in the slot.
function Shot({ shot, accept }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!shot.file) return
    const u = URL.createObjectURL(shot.file)
    setUrl(u)
    return () => { URL.revokeObjectURL(u); setUrl(null) }
  }, [shot.file])

  const pick = e => {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''            // picking the same photo again must fire a change
    if (file) actSkinFile(shot.i, file)     // a photo that cannot be sent is toasted by the engine
  }
  return (
    <label className={'ag-shot' + (shot.file ? ' has' : '')}>
      {shot.file && url ? <img alt="" src={url} /> : <Icon name="plus" />}
      <span>{shot.t}</span>
      <input type="file" className="ag-sr" accept={accept} capture="user"
        aria-label={shot.file ? `${shot.t}: photo added. Choose another` : `${shot.t}: add a photo`} onChange={pick} />
    </label>
  )
}

export function SkinSection() {
  usePeak()
  const m = skinSectionModel()
  return (
    <section className="sect ag-skin" id="skincheck">
      <h2 className="sect-t ag-st">Skin check <span>{m.sub}</span></h2>
      {!m.can ? (
        <div className="card">
          <p className="small muted">Needs Claude with photo access: sign in on a server with a Claude key.</p>
        </div>
      ) : (
        <div className="card ag-card">
          <div className="ag-shots" role="group" aria-label="Photos">
            {m.shots.map(s => <Shot key={s.i} shot={s} accept={m.accept} />)}
          </div>
          <label className="ag-sr" htmlFor="sknote">Anything to add</label>
          {/* two lines tall, so the hint is not cut off on a phone */}
          <TextArea id="sknote" rows={2} maxLength={300} placeholder="Optional: what bothers you, what you use now"
            value={m.note} onChange={e => actSkinNote(e.target.value)} />
          <p className="ag-fine">Daylight, no filter, face the window. Photos are not saved, only the results.</p>
          <div className={m.busy ? 'ag-row' : 'ag-sr'}>
            <Busy on={m.busy}>{m.stat}</Busy>
            {m.busy && <Button variant="plain" size="sm" className="ag-tap" onClick={actSkinStop}>Stop</Button>}
          </div>
          {!m.busy && (
            <div className="ag-row">
              <Button variant="primary" size="sm" className="ag-tap" disabled={!m.canRun} onClick={actSkinRun}>Analyse my skin</Button>
              {m.nImg > 0 && <Button variant="plain" size="sm" className="ag-tap" onClick={actSkinClear}>Clear photos</Button>}
            </div>
          )}
          {m.err && <p className="ag-err" role="alert">{m.err}</p>}
        </div>
      )}
      {m.result && <SkinResult m={m.result} />}
    </section>
  )
}

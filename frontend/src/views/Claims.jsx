import Header from '../components/Header.jsx'
import { Button, TextArea } from '../components/ui.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import KnowNav from '../components/peak/agents/KnowNav.jsx'
import Busy from '../components/peak/agents/Busy.jsx'
import ClaimResult, { VerdictPill } from '../components/peak/agents/ClaimResult.jsx'
import { usePeak } from '../peak/store.js'
import { vClaimsModel, actClaimQ, actClaim, actClaimStop, actClaimShow } from '../peak/claim.js'
import '../styles/agents.css'

// Claims: type anything you've heard, an agent checks it against the guide and your data.
export default function Claims() {
  usePeak()
  const m = vClaimsModel()

  const submit = e => {
    e.preventDefault()
    actClaim({ claimq: m.q })      // an empty claim is toasted by the engine
  }
  const show = i => {
    actClaimShow(i)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <>
      <Header title="Claims" subtitle="Heard something? Check it against the research and your data." />
      <SysNav cur="verdicts" />
      <KnowNav cur="verdicts" />
      <div className="cols ag-know">
        <div>
          <form className="ag-cform" onSubmit={submit}>
            <label className="ag-sr" htmlFor="claimq">A claim to check</label>
            <TextArea id="claimq" rows={2} maxLength={300} placeholder="e.g. Cold showers raise testosterone"
              value={m.q} onChange={e => actClaimQ(e.target.value)} />
            {!m.busy && <Button variant="primary" type="submit">Check it</Button>}
            {/* the status region stays in the page while idle, so its text is announced when a check starts */}
            <div className={m.busy ? 'ag-row' : 'ag-sr'}>
              <Busy on={m.busy}>{m.stat}</Busy>
              {m.busy && <Button variant="plain" size="sm" className="ag-tap" type="button" onClick={actClaimStop}>Stop</Button>}
            </div>
            {!m.can && (
              <p className="ag-fine">
                Needs Claude for a full check: sign in on a server with a Claude key. Without it, you get the closest match in your guide.
              </p>
            )}
            {m.err && <p className="ag-err" role="alert">{m.err}</p>}
          </form>

          {m.local && (
            <div className="card ag-card" id="claimlocal">
              {m.local.empty ? (
                <p className="small muted">Nothing close in your guide. A full check needs Claude.</p>
              ) : (
                <>
                  <span className="ag-dl">Closest in your guide</span>
                  {m.local.rows.map(x => (
                    <div className="ag-cloc" key={x.name}>
                      <VerdictPill v={x.cls}>{x.verdict}</VerdictPill>
                      <b>{x.name}</b>
                      <span className="ag-fine">{x.detail}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {m.result && <ClaimResult m={m.result} />}
        </div>

        {m.rows.length > 0 && (
          <section className="sect ag-claims">
            <h2 className="sect-t ag-st">Checked <span>{m.rows.length}</span></h2>
            <div className="sect-b">
              {m.rows.map(r => (
                <button key={r.i} type="button" className={'lrow tap' + (r.on ? ' on' : '')} aria-current={r.on ? 'true' : undefined} onClick={() => show(r.i)}>
                  <span className="lrow-m"><span className="lrow-t">{r.claim}</span></span>
                  <VerdictPill v={r.v}>{r.label}</VerdictPill>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}

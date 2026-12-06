// "Him" (legacy vChar): who he is becoming, how many of his rules he kept, the shape of his day
// and week, and the two lists he lives by. Everything shown comes from vCharModel().
import { useState } from 'react'
import Header from '../components/Header.jsx'
import Icon from '../components/Icon.jsx'
import { Button, TextArea, Section, Row, SelectRow } from '../components/ui.jsx'
import { Ring, Dots14 } from '../components/peak/Vis.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import { Sec } from '../components/peak/system/Parts.jsx'
import { usePeak } from '../peak/core.js'
import { vCharModel, actCedit, actWho, actCdel, actCadd, actClist, actTday, actCday } from '../peak/char.js'
import '../styles/system.css'

/* ---------- who ---------- */

function Who({ m }) {
  const submit = e => {
    e.preventDefault()
    actWho(new FormData(e.currentTarget).get('who'))
  }
  return (
    <section className="card sy-who" aria-label="Who you’re becoming">
      <span className="pk-tiny">Who you’re becoming</span>
      {m.whoEdit ? (
        <form className="sy-form" onSubmit={submit}>
          <TextArea className="sy-ta" id="who" name="who" maxLength={160} rows={2} defaultValue={m.who}
            aria-label="Who you are becoming" autoFocus />
          <div className="sy-acts">
            <Button variant="primary" size="sm" type="submit">Save</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => actCedit('who')}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          <p className="sy-whot">{m.who}</p>
          <div className="sy-acts">
            <Button variant="tinted" size="sm" type="button" aria-label="Edit who you are becoming" onClick={() => actCedit('who')}>Edit</Button>
          </div>
        </>
      )}
    </section>
  )
}

/* ---------- rules kept ---------- */

function Kept({ kept }) {
  return (
    <section className="card sy-gc" aria-label="Rules kept">
      <Ring p={kept.p} c={kept.cls} size={84}><b className="num">{kept.label}</b></Ring>
      <div className="sy-gt">
        <span className="pk-tiny">Rules kept, 14 days</span>
        {kept.weakest ? (
          <span>
            <b>Weakest:</b> “{kept.weakest.text}” <span className="pk-ts a">{kept.weakest.c}/{kept.weakest.n}</span>
          </span>
        ) : (
          <span className={'small' + (kept.allHolding ? '' : ' muted')}>{kept.note}</span>
        )}
      </div>
    </section>
  )
}

/* ---------- the day ---------- */

function Day({ m }) {
  // each field keeps what was typed; actCday applies a value only once it is a full HH:MM
  const [t, setT] = useState(m.times)
  const set = (k, v) => {
    const next = { ...t, [k]: v }
    setT(next)
    actCday(next)
  }
  const time = (k, id, label) => (
    <Row title={label}>
      <input className="timef" id={id} name={k} type="time" aria-label={label} value={t[k]} onChange={e => set(k, e.target.value)} />
    </Row>
  )
  return (
    <Sec title="His day">
      <ol className="sect-b sy-tl">
        {m.day.map(x => (
          <li key={x.id} className={x.next ? 'now' : x.past ? 'past' : ''}>
            <details open={x.next || undefined}>
              <summary>
                <span className="sy-tt num">{x.time}</span>
                <span className="sy-tdot"><Icon name={x.area} /></span>
                <b>{x.label}</b>
                {x.next && <span className="pk-pill p">Next</span>}
              </summary>
              <p className="small muted">{x.do}</p>
            </details>
          </li>
        ))}
      </ol>

      <Section title="Change times and training days" className="sy-times">
        {time('wake', 'c-wake', 'Wakes at')}
        {time('bed', 'c-bed', 'In bed at')}
        {time('train', 'c-train', 'Trains at')}
        <div className="sy-days" role="group" aria-label="Training days">
          {m.trainDays.map(d => (
            <button key={d.d} type="button" className={'chip nocap' + (d.on ? ' on' : '')} aria-pressed={d.on} onClick={() => actTday(d.d)}>
              {d.label}
            </button>
          ))}
        </div>
      </Section>
      {m.windowWarn && <p className="small sy-warn">{m.windowWarn}</p>}
    </Sec>
  )
}

function Week({ week }) {
  return (
    <Sec title="His week">
      <div className="card sy-wk">
        {week.map(d => (
          <div key={d.d} className={'sy-wd' + (d.train ? ' on' : '')}>
            <span className="pk-tiny">{d.label}</span>
            {d.train ? <Icon name="train" /> : d.review ? <Icon name="week" /> : <span className="sy-wdot" />}
            <span className="sy-wl">{d.text}</span>
          </div>
        ))}
      </div>
    </Sec>
  )
}

/* ---------- his rules / what he won't do ---------- */

function RuleRow({ r, no, e }) {
  return (
    <div className={'sy-rule' + (no ? ' no' : '')}>
      <span className="sy-mk" aria-hidden="true" />
      <span className="sy-rt">{r.text}</span>
      <Dots14 m={r.m} e={e} />
    </div>
  )
}

// The list editor. It holds what is typed; Add and Remove hand the half-edited rows to the engine,
// which rewrites the list, and the editor is then mounted again on the new lines (the key in ListView).
// focus: which control takes focus when it mounts: the first line (just opened), the last (just added)
// or the Add button (a line was removed).
function ListEditor({ l, focus, onStructure }) {
  const [rows, setRows] = useState(() => l.lines.map(r => ({ i: r.i, t: r.text, m: r.m })))
  // rows for the engine: indexed like state.char[kind]
  const out = () => {
    const a = []
    for (const r of rows) a[r.i] = { t: r.t, m: r.m }
    return a
  }
  const patch = (i, p) => setRows(rows.map(r => r.i === i ? { ...r, ...p } : r))
  const last = rows.length - 1
  // a group, not a <form>: the shared rows are plain buttons and would submit one
  return (
    <>
      <div className="sy-redit" role="group" aria-label={'Edit: ' + l.title}>
        {rows.map((r, n) => (
          <div className="sect-b sy-rline" key={r.i}>
            <div className="sy-rtop">
              <TextArea className="sy-ta" id={`ct-${l.kind}-${r.i}`} name={'t-' + r.i} maxLength={120} rows={2}
                aria-label={'Line ' + (n + 1)} value={r.t} onChange={e => patch(r.i, { t: e.target.value })}
                autoFocus={focus === 'first' ? n === 0 : focus === 'last' && n === last} />
              <button type="button" className="sy-rm" aria-label={'Remove line ' + (n + 1)}
                onClick={() => { actCdel(l.kind, r.i, out()); onStructure('add') }}>
                <Icon name="trash" />
              </button>
            </div>
            <SelectRow title="Track it with" sheetTitle="Track it with" value={r.m}
              options={l.options.map(o => ({ value: o.m, label: o.label }))} onChange={v => patch(r.i, { m: v })} />
          </div>
        ))}
        <div className="sy-acts">
          <Button variant="tinted" size="sm" type="button" icon="plus" autoFocus={focus === 'add'}
            onClick={() => { actCadd(l.kind, out()); onStructure('last') }}>Add a line</Button>
          <Button variant="primary" size="sm" type="button" onClick={() => actClist(l.kind, out())}>Save</Button>
        </div>
      </div>
      <p className="pk-tiny sy-under">Pick a check-in answer to track a line. Its dots show the last 14 days.</p>
    </>
  )
}

function ListView({ l, e }) {
  // bumped by Add / Remove so the editor starts again from the engine's new lines
  const [gen, setGen] = useState({ n: 0, focus: 'first' })
  const toggle = () => {
    setGen({ n: gen.n + 1, focus: 'first' })
    actCedit(l.kind)
  }
  return (
    <Sec id={'c-' + l.kind} title={l.title}
      note={(
        <button type="button" className="sy-link" aria-expanded={l.edit} aria-label={(l.edit ? 'Cancel editing: ' : 'Edit: ') + l.title} onClick={toggle}>
          {l.edit ? 'Cancel' : 'Edit'}
        </button>
      )}>
      {l.edit ? (
        <ListEditor key={gen.n} l={l} focus={gen.focus} onStructure={focus => setGen({ n: gen.n + 1, focus })} />
      ) : (
        <div className="sect-b">
          {l.empty ? (
            <div className="empty">Nothing here yet. Choose Edit to add one.</div>
          ) : (
            <>
              {l.shown.map(r => <RuleRow key={r.i} r={r} no={l.no} e={e} />)}
              {l.more.length > 0 && (
                <details className="sy-moreins">
                  <summary>{l.more.length} more</summary>
                  {l.more.map(r => <RuleRow key={r.i} r={r} no={l.no} e={e} />)}
                </details>
              )}
            </>
          )}
        </div>
      )}
    </Sec>
  )
}

/* ---------- the page ---------- */

export default function Character() {
  usePeak()
  useArrive()
  const m = vCharModel()
  return <>
    <Header title="Him" />
    <SysNav cur="character" />

    <div className="cols sy-cols">
      <div>
        <Who m={m} />
        <Kept kept={m.kept} />
        <Day m={m} />
      </div>
      <div>
        <Week week={m.week} />
        <ListView l={m.rules} e={m.e} />
        <ListView l={m.wont} e={m.e} />
      </div>
    </div>
  </>
}

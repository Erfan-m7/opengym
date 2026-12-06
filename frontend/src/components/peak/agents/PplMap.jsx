// The circle: you in the middle, closer roles on inner rings. m = pplMapModel(k, recs, needs).
// A dashed "+" is a kind of person the data calls for; onGap(role) opens the form on that role.
export default function PplMap({ m, onGap }) {
  return (
    <>
      <div className="ag-pmap" role="group" aria-label={m.label}>
        {m.rings.map(r => <i key={r} className="ag-pring" style={{ width: r * 2 + '%', height: r * 2 + '%' }} />)}
        <span className="ag-pyou">You</span>
        {m.dots.map(d => d.kind === 'gap' ? (
          <button key={'gap-' + d.role} type="button" className="ag-pdot gap" style={{ left: d.left + '%', top: d.top + '%' }}
            aria-label={d.label} onClick={() => onGap(d.role)}>
            <span aria-hidden="true">+</span>
            <em>{d.t}</em>
          </button>
        ) : (
          <span key={d.id} className={'ag-pdot ' + d.cls + (d.isTop ? ' top' : '')} style={{ left: d.left + '%', top: d.top + '%' }} title={d.title}>
            <span aria-hidden="true">{d.init}</span>
            <em>{d.first}<span className="ag-sr">: {d.status}, {d.title}</span></em>
          </span>
        ))}
      </div>
      {m.showKey && (
        <ul className="ag-pkey" aria-label="Key">
          {m.key.map(x => <li key={x.cls}><i className={x.cls} aria-hidden="true" />{x.t}</li>)}
        </ul>
      )}
    </>
  )
}

// The simulator's projection for one metric: the likely path, the range around it and the
// dashed "where you are now" line. Every coordinate and label comes from simChartModel()
// (peak/sim.js); this file only draws them and follows the pointer.
import { useLayoutEffect, useRef, useState } from 'react'

// c: simChartModel(...); name: the metric as the tiles call it ("Body weight").
export default function SimChart({ c, name }) {
  const svgRef = useRef(null)
  const wrapRef = useRef(null)
  const tipRef = useRef(null)
  const [at, setAt] = useState(null)   // index into c.rows, or null
  const row = at !== null && c.rows[at] ? c.rows[at] : null

  // Placed from its measured size so it never hangs off either edge (same approach as LineChart).
  useLayoutEffect(() => {
    const tip = tipRef.current, wrap = wrapRef.current
    if (!row || !tip || !wrap) return
    const cw = wrap.clientWidth, tw = tip.offsetWidth, M = 4
    tip.style.left = Math.max(M, Math.min(cw - tw - M, row.x / c.W * cw - tw / 2)) + 'px'
  })

  const onMove = e => {
    const p = e.touches ? e.touches[0] : e
    if (!p || p.clientX === undefined || !svgRef.current) return
    const r = svgRef.current.getBoundingClientRect()
    const vx = (p.clientX - r.left) / (r.width || c.W) * c.W
    let best = 0
    c.rows.forEach((x, i) => { if (Math.abs(x.x - vx) < Math.abs(c.rows[best].x - vx)) best = i })
    setAt(best)
  }
  const off = () => setAt(null)

  return (
    <div className="sm-chart">
      <div className="sm-chart-i" ref={wrapRef}
        onMouseMove={onMove} onMouseDown={onMove} onMouseLeave={off}
        onTouchStart={onMove} onTouchMove={onMove} onTouchEnd={off} onTouchCancel={off}>
        <svg ref={svgRef} viewBox={`0 0 ${c.W} ${c.H}`} role="img" aria-label={`${c.label}. ${c.value} by day ${c.T}.`}>
          <line className="sm-base" x1={c.x1} x2={c.x2} y1={c.baseY} y2={c.baseY} />
          <polygon className="sm-band" points={c.band} />
          <polyline className="sm-line" points={c.line} />
          {row && (
            <g>
              <line className="sm-cross" x1={row.x} x2={row.x} y1={12} y2={c.H - 22} />
              <line className="sm-span" x1={row.x} x2={row.x} y1={row.yHi} y2={row.yLo} />
              <circle className="sm-dot" cx={row.x} cy={row.yMid} r="4.5" />
            </g>
          )}
          <text x={c.x1} y={c.H - 4}>Now</text>
          <text x={c.x2} y={c.H - 4} textAnchor="end">Day {c.T}</text>
          {!row && <text className="sm-end" x={c.x2} y={c.valueY} textAnchor="end">{c.value}</text>}
        </svg>
        {row && (
          <div className="ctip sm-tip" ref={tipRef}>
            {row.day} · {row.loTxt === row.hiTxt ? row.midTxt : `${row.loTxt} to ${row.hiTxt}`}
          </div>
        )}
      </div>
      <p className="pk-tiny">Dashed: where you are now. Green: the likely path, with its range.</p>
      <details className="pk-why sm-tbl">
        <summary>Show as a table</summary>
        <table>
          <caption className="sm-vh">{name}: likely range by day, over {c.T} days. Now: {c.baseTxt}.</caption>
          <thead>
            <tr><th scope="col">Day</th><th scope="col">Low</th><th scope="col">Likely</th><th scope="col">High</th></tr>
          </thead>
          <tbody>
            {c.table.map(r => (
              <tr key={r.t}>
                <th scope="row">{r.day}</th><td>{r.loTxt}</td><td>{r.midTxt}</td><td>{r.hiTxt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

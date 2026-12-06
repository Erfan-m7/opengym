// Links between habits and outcomes in the person's own days (legacy part_links.js views).
// The numbers and every sentence come from peak/links.js; nothing here claims cause.
import { linkMapModel, linkRowsModel, drinkChainModel } from '../../peak/links.js'
import '../../styles/system.css'

// The map: twelve nodes on a ring, one curve per link that shows. A solid line is a clear link,
// a dashed one an early sign; the keystone node is the largest.
// L0 is linkStats(e); pass `model` when linkMapModel(L0) is already at hand.
export function LinkMap({ L0, model }) {
  const m = model || linkMapModel(L0)
  return (
    <figure className="sy-lmapf">
      <svg className="sy-lmap" viewBox={m.viewBox} role="img" aria-label={m.label}>
        {m.edges.map(x => (
          <path key={x.lv + x.oc} className={'lk ' + x.cls} d={x.d} strokeWidth={x.width} />
        ))}
        {m.nodes.map(nd => (
          <g key={nd.name} className={'nd' + (nd.on ? ' on' : '') + (nd.key ? ' key' : '')}>
            <circle cx={nd.x} cy={nd.y} r={nd.r} />
            <text x={nd.x} y={nd.ty} textAnchor="middle">{nd.name}</text>
          </g>
        ))}
      </svg>
      {m.edges.length > 0 && (
        <figcaption className="sy-lleg pk-tiny" aria-hidden="true">
          <span><i className="clr" />Clear</span>
          <span><i className="erl" />Early sign</span>
        </figcaption>
      )}
    </figure>
  )
}

// "Links in your data": one row per link, at most n. Pass `rows` when linkRowsModel() is already at hand.
export function LinkRows({ shown, n = 5, rows }) {
  const list = rows || linkRowsModel(shown, n)
  if (!list.length) return null
  return (
    <ul className="sy-lkl">
      {list.map(x => (
        <li key={x.lv + x.oc} className="sy-lkr">
          <span><b>{x.lbl}</b> <span aria-hidden="true">→</span><span className="sy-vh"> goes with </span> {x.outcome}</span>
          <span className="small muted">{x.txt} · {x.days} · {x.strength}</span>
        </li>
      ))}
    </ul>
  )
}

// Tonight → tomorrow, under the drink-limit step: what a dry night went with in his own days.
export function DrinkChain({ k }) {
  const m = drinkChainModel(k)
  if (!m) return null
  return (
    <p className="sy-chain pk-tiny">
      <span className="sy-chain-d" aria-hidden="true" />
      {m.txt}
    </p>
  )
}

function acc(id, head, body, plain) {
  const open = ui.acc === id;
  return `<div class="acc${plain ? " plain" : ""}" id="acc-${id}"><button aria-expanded="${open}" data-act="acc" data-id="${id}">${head}<span class="chev" aria-hidden="true" aria-expanded="${open}">${CHEV}</span></button>${open ? `<div class="body">${body}</div>` : ""}</div>`;
}
const pts = a => `<ul class="pts">${a.map(p => `<li>${p}</li>`).join("")}</ul>`;
function vProtocol() {
  const n = nums();
  let h = `${knowNav("protocol")}<div class="head"><h1>The protocol</h1><p class="muted">Highest return first.</p></div>`;
  h += `<div class="card list">` + HABITS.map(x => acc(x.id,
    `<span class="rk">${pad(x.rank)}</span><span class="t">${esc(x.t)}</span>`,
    `<p class="small" style="max-width:62ch"><b>Target:</b> ${esc(fill(x.target, n))}. ${esc(x.why)}</p>${pts(x.pts)}` + (a => state.areas.includes(a.id) ? `<p class="tiny">Part of <a href="#${a.id}">${esc(a.t)}</a>, which you are working on.</p>` : `<div class="row"><button class="btn ghost sm" data-act="area-on" data-id="${a.id}">Work on ${esc(a.t)}</button></div>`)(AREA[HAB_AREA[x.id]]))).join("") + `</div>`;
  h += `<section class="sec"><h2>Outside the ranking</h2><div class="card list">${insRow(Object.assign(I(0, "pattern", "Keep up your friendships", "People with stronger relationships lived longer across 148 studies. Make one standing plan a week.", ["Open People", 'data-act="go" data-v="people"']), {area: "people"}))}${insRow(Object.assign(I(0, "pattern", "Write each habit as an if-then plan", "Plans with a cue had the largest effect of the habit techniques compared. Track it, and expect two to five months.", null), {area: "focus"}))}</div></section>`;
  h += `<section class="sec"><h2>Stop spending on</h2><div class="chips">${STOP.map(s => `<span class="chip">${esc(s)}</span>`).join("")}</div></section>`;
  h += `<section class="sec"><h2>More areas</h2><div class="card list">` + AREAS.map((a, i) => acc("a" + i, `<span class="t">${esc(a.t)}</span>`, `<p class="small muted">${esc(a.lead)}</p>` + pts(a.pts), 1)).join("") + `</div></section>`;
  return h;
}

function vVerdicts() {
  const base = matchV();
  const rows = base.filter(r => !ui.fv || r[1] === ui.fv);
  const cnt = v => base.filter(r => r[1] === v).length;
  let h = `${knowNav("verdicts")}<div class="head"><h1>Claims</h1></div>
   <div class="qbar"><label class="skip" for="q">Search claims</label><input class="inp" id="q" type="search" placeholder="Search creatine, cold plunge, mewing\u2026" value="${esc(ui.q)}" autocomplete="off" style="background:var(--surface)"></div><div class="tools">
   <div class="fwrap" role="group" aria-label="Filter by verdict"><button class="f" data-act="fv" data-v="" aria-pressed="${!ui.fv}">All <span class="num">${base.length}</span></button>${["w", "l", "s", "a"].map(v => `<button class="f" data-act="fv" data-v="${v}" aria-pressed="${ui.fv === v}">${VLABEL[v]} <span class="num">${cnt(v)}</span></button>`).join("")}</div>
   <label class="skip" for="topic">Topic</label><select class="inp topic" id="topic" data-topic="1"><option value="-1"${ui.fc < 0 ? " selected" : ""}>Every topic</option>${CATS.map((c, i) => `<option value="${i}"${ui.fc === i ? " selected" : ""}>${c}</option>`).join("")}</select></div>
   <div id="vlist">${vList(rows)}</div>`;
  return h;
}
function vList(all) {
  const cap = !ui.all && !ui.q.trim() && all.length > 24, rows = cap ? all.slice(0, 24) : all;
  if (!rows.length) return `<div class="card empty">Nothing matches. Try a shorter search, or <button class="link" data-act="clear" style="min-height:0">clear the filters</button>.</div>`;
  return `<div class="card list">` + rows.map(r => `<div class="v" tabindex="0" role="button" aria-expanded="false"><div class="n"><span>${esc(r[0])}</span>${r[5] ? `<span class="tag" title="Not from your guide; checked separately">Added</span>` : ""}</div><span class="pill ${r[1]}">${VLABEL[r[1]]}</span><p>${esc(r[3])}</p>
    <div class="meta">${r[6] ? `<a href="${esc(r[6])}" target="_blank" rel="noopener">Source</a>` : ""}</div></div>`).join("") + `</div>` + (cap ? `<div><button class="btn ghost" data-act="all">Show all ${all.length}</button></div>` : "");
}


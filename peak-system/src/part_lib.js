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



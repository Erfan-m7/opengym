function vCare() {
  return knowNav("care") + `<div class="head"><h1>Care</h1></div>
  <div class="sos"><span><strong>In an emergency</strong><br><span class="small">Call triple zero</span></span><a class="sosn" href="tel:000">000</a></div>
  <section class="sec"><header><h2>Free help lines</h2><span class="tiny">Australia</span></header><div class="card list">${HELPLINES.map(helpRow).join("")}</div></section>
  <section class="sec"><header><h2>Do once, now</h2><span class="tiny">${state.once.length} of ${ONCE.length} done</span></header><div class="card list">${ONCE.map(r => { const on = state.once.includes(r[0]); return `<div class="once"><button class="tick" role="checkbox" aria-checked="${on}" aria-label="${esc(r[1])}" data-act="once" data-id="${r[0]}"><span>${CHECK}</span></button><details class="oned"><summary>${esc(r[1])}</summary><p class="small muted">${esc(r[2])}</p></details></div>`; }).join("")}</div>
   <details class="card more"><summary>Not worth asking for</summary><p class="small muted pad">Without symptoms: routine cholesterol tests before 45, thyroid screening, diabetes screening before 40, annual skin checks, \u201cfull bloods\u201d and testosterone tests.</p></details></section>
  <details class="card more gp"><summary>When to see a GP <span class="tiny">${SYMPTOMS.length} signs</span></summary><div class="list">${SYMPTOMS.map(r => `<details class="sym"><summary>${esc(r[0])}</summary><p class="small muted">${esc(r[1])}</p></details>`).join("")}</div></details>
  <details class="card more"><summary>About this app</summary><div class="pad" style="display:flex;flex-direction:column;gap:10px"><p class="small muted">General information for a healthy young man, not medical advice. See a GP before starting any medicine or acting on a symptom.</p>
   <p class="small muted">Condensed from your Peak Performance Guide. Its verification re-checked about 465 claims: 335 confirmed, 96 corrected or softened (most fixed). The checkers were AI agents; this is not a clinical review. Rows tagged Added are not from the guide.</p>
   <div><a class="link" href="${GUIDE_URL}" target="_blank" rel="noopener">Open the full guide and its sources</a></div></div></details>
  <p class="tiny">General information, not medical advice.</p>`;
}


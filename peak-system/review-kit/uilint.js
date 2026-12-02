// Strict UI lint. node uilint.js [--json]. Budgets per screen at 390x844.
const kit = require('./kit.js');
const VIEWS = ['today', 'week', 'character', 'areas', 'sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks', 'verdicts', 'protocol', 'care'];
const BUDGET = {density: 50, pageWords: 200, pageWordsRef: 400, inputs: 2, small: 0, tap: 0, contrast: 0, longLines: 0, overflow: 0};
const REF = ['verdicts', 'protocol', 'care'];
async function measure(page) {
  return page.evaluate(() => {
    const vis = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden]') && !el.closest('details:not([open]) > :not(summary)'); };
    const nav = document.querySelector('.rail'), fold = innerHeight - (nav && getComputedStyle(nav).position === 'fixed' && nav.getBoundingClientRect().top > 100 ? nav.offsetHeight : 0);
    const walker = document.createTreeWalker(document.getElementById('view'), NodeFilter.SHOW_TEXT); let fw = 0, pw = 0, n;
    while ((n = walker.nextNode())) { const el = n.parentElement; if (!el || !vis(el) || el.closest('.skip,svg,select,option,textarea,script,style')) continue; const w = n.textContent.trim().split(/\s+/).filter(x => /[A-Za-z]/.test(x)).length; if (!w) continue; pw += w; const r = el.getBoundingClientRect(); if (r.top + scrollY < fold) fw += w; }
    const ctrls = [...document.querySelectorAll('#view input:not([type=hidden]):not([type=checkbox]), #view select, #view textarea')].filter(vis);
    const taps = [...document.querySelectorAll('#view a, #view button, #view summary, #view input, #view select, #view textarea, .rail .tab')].filter(vis).map(el => { const r = el.getBoundingClientRect(), a = getComputedStyle(el, '::after'); let w = r.width, h = r.height;
      if (a.content && a.content !== 'none' && a.position === 'absolute') { const t = parseFloat(a.top) || 0, b = parseFloat(a.bottom) || 0, l = parseFloat(a.left) || 0, rr = parseFloat(a.right) || 0; h = Math.max(h, h - t - b); w = Math.max(w, w - l - rr); }
      const inline = el.tagName === 'A' && el.closest('p,li') && !el.classList.contains('btn'); return {el, w, h, inline, txt: (el.textContent || el.getAttribute('aria-label') || el.id || el.tagName).trim().slice(0, 28)}; }).filter(x => !x.inline && (x.h < 44 || x.w < 24));
    const lum = c => { const u = c.startsWith('color(') ? 1 : 255; const m = c.replace('color(srgb ', '').replace(' / ', ' ').match(/[\d.]+/g); if (!m) return null; const [r, g, b, a = 1] = m.map(Number); if (a < .5) return null; const f = v => { v /= u; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
    const bgOf = el => { for (let e = el; e; e = e.parentElement) { const l = lum(getComputedStyle(e).backgroundColor); if (l !== null) return l; } return lum(getComputedStyle(document.body).backgroundColor); };
    const small = [], low = [], long = [];
    for (const el of document.querySelectorAll('#view *')) { if (!vis(el) || el.closest('svg')) continue; const own = [...el.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()); if (!own) continue; const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
      if (fs < 12) small.push(el.textContent.trim().slice(0, 24) + ' ' + fs + 'px');
      const fg = lum(cs.color), bg = bgOf(el); if (fg !== null && bg !== null) { const ratio = (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05); const big = fs >= 18.66 || (fs >= 14 && +cs.fontWeight >= 700); if (ratio < (big ? 3 : 4.5)) low.push(el.textContent.trim().slice(0, 24) + ' ' + ratio.toFixed(2)); }
      if (['P', 'LI', 'SPAN'].includes(el.tagName) && cs.display !== 'inline' && el.getBoundingClientRect().width / (fs * .5) > 82 && el.textContent.length > 90) long.push(el.textContent.trim().slice(0, 24)); }
    return {foldWords: fw, pageWords: pw, inputs: ctrls.length, tap: taps.length, tapList: taps.slice(0, 6).map(t => `${t.txt} ${Math.round(t.w)}x${Math.round(t.h)}`), small: small.length, smallList: small.slice(0, 4), contrast: low.length, lowList: low.slice(0, 4), longLines: long.length, longList: long.slice(0, 3), overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth), height: document.documentElement.scrollHeight};
  });
}
(async () => {
  const rows = [];
  for (const seed of ['fresh', '3weeks']) for (const scheme of ['light', 'dark']) {
    const {page} = await kit.open({seed, scheme, at: process.env.AT || '13:30'});
    if (seed === 'fresh') { await page.fill('#s-kg', '70'); await page.fill('#s-cm', '180'); await page.click('form[data-form=setup] button[type=submit]'); await page.waitForTimeout(300); }
    for (const v of VIEWS) { await kit.go(page, v); await page.evaluate(() => scrollTo(0, 0)); const m = await measure(page); m.view = v; m.seed = seed; m.scheme = scheme;
      const pb = REF.includes(v) ? BUDGET.pageWordsRef : BUDGET.pageWords; m.fails = [];
      m.density = Math.round(m.pageWords / Math.max(1, m.height / 774)); if (m.density > BUDGET.density) m.fails.push(`words/screen ${m.density}>${BUDGET.density}`); if (m.pageWords > pb) m.fails.push(`page words ${m.pageWords}>${pb}`);
      if (m.inputs > BUDGET.inputs) m.fails.push(`inputs ${m.inputs}>${BUDGET.inputs}`); for (const k of ['tap', 'small', 'contrast', 'longLines', 'overflow']) if (m[k] > 0) m.fails.push(`${k} ${m[k]}`);
      rows.push(m); }
    if (page.errors.length) rows.push({view: 'ERRORS', seed, scheme, fails: page.errors});
  }
  await kit.done();
  if (process.argv.includes('--json')) return console.log(JSON.stringify(rows, null, 1));
  const pass = rows.filter(r => !r.fails.length).length;
  console.log(`UI lint: ${pass}/${rows.length} screen checks pass (390x844, fresh+3weeks, light+dark)`);
  for (const r of rows.filter(r => r.seed === '3weeks' && r.scheme === 'light' || r.fails.length && r.scheme === 'light')) console.log(`${(r.seed + ' ' + r.view).padEnd(18)} dens ${String(r.density).padStart(3)}w/scr fold ${String(r.foldWords).padStart(3)}w page ${String(r.pageWords).padStart(4)}w inputs ${r.inputs} h ${r.height}${r.fails.length ? '  FAIL: ' + r.fails.join('; ') : ''}${r.tapList && r.tap ? '\n      taps: ' + r.tapList.join(' | ') : ''}${r.lowList && r.contrast ? '\n      contrast: ' + r.lowList.join(' | ') : ''}${r.smallList && r.small ? '\n      small: ' + r.smallList.join(' | ') : ''}${r.longList && r.longLines ? '\n      long: ' + r.longList.join(' | ') : ''}`);
  const dark = rows.filter(r => r.scheme === 'dark' && r.fails.length); if (dark.length) console.log('DARK fails:', dark.map(r => r.seed + ' ' + r.view + ': ' + r.fails.join('; ')).join('\n  '));
})();

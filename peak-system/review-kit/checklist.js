// Senior review checklist (from research/ui-engineering.md §3) plus product gates. Run: node checklist.js
const kit = require('./kit.js');
const R = [];
const ok = (id, name, pass, info = '') => { R.push({id, name, pass, info}); };
const HELP = `
window.__lum = c => { const m = c.match(/[\\d.]+/g); if (!m) return null; const unit = c.startsWith('color(') ? 1 : 255; const [r,g,b] = m.slice(0,3).map(v => { v = +v / unit; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126*r + .7152*g + .0722*b; };
window.__cr = (a, b) => { const x = __lum(a), y = __lum(b); if (x == null || y == null) return 99; return (Math.max(x,y) + .05) / (Math.min(x,y) + .05); };
window.__bg = el => { while (el && el.nodeType === 1) { const c = getComputedStyle(el).backgroundColor; const m = c.replace('color(srgb ','').match(/[\\d.]+/g); if (m && (m.length < 4 || +m[3] > .5)) return c; el = el.parentElement; } return getComputedStyle(document.body).backgroundColor; };
`;
async function today(o = {}) { const {page} = await kit.open(Object.assign({seed: '3weeks', at: '07:40'}, o)); await page.addScriptTag({content: HELP}); await kit.go(page, o.view || 'today'); await page.addScriptTag({content: HELP}); return page; }
const tickSel = '[data-act="tick"]';

(async () => {
  for (const scheme of ['light', 'dark']) {
    const page = await today({scheme});
    // 1 focus ring visible and contrasting
    const fr = []; for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); const r = await page.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return null; const s = getComputedStyle(a); const w = parseFloat(s.outlineWidth) || 0; const c = __cr(s.outlineColor, __bg(a.parentElement || a)); return {t: (a.className || a.tagName) + '', ok: s.outlineStyle !== 'none' && w >= 2 && c >= 3, c: c.toFixed(2), w}; }); if (r && !r.ok) fr.push(`${r.t} ${r.c}:1 ${r.w}px`); }
    ok(1, `focus ring ≥2px ≥3:1 (${scheme})`, !fr.length, [...new Set(fr)].slice(0, 4).join('; '));
    // 2 control boundaries ≥3:1
    const cb = await page.evaluate(() => { const bad = []; for (const el of document.querySelectorAll('.chk, .inp, .c, .icb, .stepper')) { const s = getComputedStyle(el, el.classList.contains('chk') ? '::before' : null), col = s.borderTopColor, w = parseFloat(s.borderTopWidth); if (!w) continue; const c = __cr(col, __bg(el.parentElement)); if (c < 3) bad.push(el.className.split(' ')[0] + ' ' + c.toFixed(2)); } return [...new Set(bad)]; });
    ok(2, `control boundaries ≥3:1 (${scheme})`, !cb.length, cb.slice(0, 4).join('; '));
    // 25 ring neutral during the day after one tick
    const t1 = page.locator('.steps ' + tickSel + ':visible').first(); if (await t1.count()) { await t1.click(); await page.waitForTimeout(300); }
    const st = await page.evaluate(() => { const a = document.querySelector('.score .ra, .score circle:nth-child(2)'); return a ? getComputedStyle(a).stroke : 'none'; }), acc = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    ok(25, `score ring uses the progress colour (${scheme})`, st === 'none' || /rgb/.test(st) && await page.evaluate(([s]) => { const d = document.createElement('i'); d.style.color = 'var(--go, var(--accent))'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c === s; }, [st]), st + ' vs ' + acc);
    await page.context().close();
  }
  // 3 targets
  { const page = await today(); const t = await page.evaluate(() => { const small = [], prim = []; for (const el of document.querySelectorAll('#view button, #view a, #view summary, #view input, .rail a, .rail button')) { const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).visibility === 'hidden' || el.closest('details:not([open])') && el.tagName !== 'SUMMARY') continue; if (r.width < 24 || r.height < 24) small.push((el.className || el.tagName) + ` ${Math.round(r.width)}x${Math.round(r.height)}`); if (el.matches('.btn, .chk, .tab, .day, summary') && r.height < 44) prim.push((el.className || el.tagName) + ` h${Math.round(r.height)}`); } return {small: [...new Set(small)], prim: [...new Set(prim)]}; });
    ok(3, 'targets ≥24, primary ≥44', !t.small.length && !t.prim.length, t.small.concat(t.prim).slice(0, 5).join('; ')); await page.context().close(); }
  // 4 overflow at widths, every view
  { const bad = []; for (const w of [320, 390, 768, 1440]) { const page = await today({width: w, height: 900}); for (const v of ['today', 'character', 'areas', 'sleep', 'train', 'verdicts', 'care', 'week', 'system', 'know']) { await kit.go(page, v); const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) bad.push(`${v}@${w}+${o}`); } await page.context().close(); } ok(4, 'no horizontal overflow', !bad.length, bad.join(' ')); }
  // 5/6/7/10 tick behaviour on a visible row and the hero
  { const page = await today({at: '09:20'});
    const before = await page.evaluate(() => { document.querySelectorAll('#view > section, #view > .card, .week').forEach(e => e.__mark = 1); const hs = [...document.querySelectorAll('#view section > header')].map(h => Math.round(h.getBoundingClientRect().top + scrollY)); return hs; });
    const row = page.locator('.steps .srow:not(.d) ' + tickSel + ':visible').first(); const lab = await row.getAttribute('aria-label').catch(() => null);
    if (lab) { await row.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(450); }
    const after = await page.evaluate(() => ({hs: [...document.querySelectorAll('#view section > header')].map(h => Math.round(h.getBoundingClientRect().top + scrollY)), marks: [...document.querySelectorAll('#view > section, #view > .card, .week')].filter(e => e.__mark).length, total: document.querySelectorAll('#view > section, #view > .card, .week').length, act: document.activeElement && (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent).trim().slice(0, 40)}));
    const shift = before.filter((y, i) => after.hs[i] !== undefined && Math.abs(after.hs[i] - y) > 1 && i > 1).length;
    ok(5, 'row tick moves nothing outside the step list', !shift, `${shift} headers moved`);
    ok(6, 'tick patches (nodes survive)', after.marks === after.total, `${after.marks}/${after.total} survived`);
    ok(10, 'focus stays on the ticked step (row)', !!lab && after.act && lab.split(':')[0] && after.act.startsWith(lab.split(':')[0]), `focus: ${after.act}`);
    const hb = page.locator('.now [data-how="d"], .cur [data-how="d"]').first(); await hb.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(450);
    const hf = await page.evaluate(() => document.activeElement && document.activeElement.tagName);
    ok('10b', 'focus kept after hero Done', hf !== 'BODY', `focus: ${hf}`);
    // 12/13/14 toast
    const vis = await page.evaluate(() => { const t = document.getElementById('toast'); return !t.hidden && getComputedStyle(t).display !== 'none'; });
    await page.focus('#toast [data-act="undo"]').catch(() => {}); await page.clock.runFor(10000).catch(() => {}); const still = await page.evaluate(() => { const t = document.getElementById('toast'); return !t.hidden && getComputedStyle(t).display !== 'none' && /Undo/.test(t.textContent); });
    ok(13, 'undo toast persists while focused', vis && still, `vis ${vis} still ${still}`);
    const snap0 = await page.evaluate(() => localStorage.getItem('peak-system-v1'));
    await page.context().close(); }
  { const page = await today({at: '09:20'}); let s0 = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('peak-system-v1')); delete s.updated; return JSON.stringify(s); });
    const b = page.locator('.now [data-how="d"], .cur [data-how="d"]').first(); const id = await b.getAttribute('data-id'); await b.click(); await page.waitForTimeout(300); await page.click('#toast [data-act="undo"]'); await page.waitForTimeout(300);
    const s1 = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('peak-system-v1')); delete s.updated; return JSON.stringify(s); }); const f = await page.evaluate(() => document.activeElement && document.activeElement.dataset && document.activeElement.dataset.id);
    const norm = x => JSON.stringify(JSON.parse(x), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) ? undefined : v);
    const A0 = JSON.parse(s0), A1 = JSON.parse(s1); for (const k of Object.keys(A1)) if (!(k in A0)) delete A1[k]; s0 = JSON.stringify(A0); const s1n = JSON.stringify(A1);
    ok(14, 'undo restores state and focus', norm(s0) === norm(s1n) && f === id, `state ${norm(s0) === norm(s1n)} focus ${f} want ${id}`); await page.context().close(); }
  // 11 focus never under the tab bar
  { const page = await today(); const bad = []; for (let i = 0; i < 30; i++) { await page.keyboard.press('Tab'); const r = await page.evaluate(() => { const a = document.activeElement, rail = document.querySelector('.rail'); if (!a || !a.closest('#view')) return null; const r = a.getBoundingClientRect(), t = rail.getBoundingClientRect().top; return r.bottom > t + 1 ? (a.getAttribute('aria-label') || a.textContent).slice(0, 30) : null; }); if (r) bad.push(r); } ok(11, 'focus never under tab bar', !bad.length, bad.slice(0, 3).join('; ')); await page.context().close(); }
  // 16/18/19/20/23/24 static style audits
  { const page = await today(); const a = await page.evaluate(() => { const fs = new Set(), fw = new Set(), rad = new Set(), dur = new Set(), small = []; for (const el of document.querySelectorAll('#view *, .rail *')) { const s = getComputedStyle(el); if (el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) { fs.add(parseFloat(s.fontSize)); fw.add(s.fontWeight); } for (const r of [s.borderTopLeftRadius]) if (r && r !== '0px') rad.add(r); if (s.transitionDuration && s.transitionDuration !== '0s') s.transitionDuration.split(',').forEach(d => dur.add(Math.round(parseFloat(d) * (d.includes('ms') ? 1 : 1000)))); }
      for (const el of document.querySelectorAll('input, select, textarea')) if (parseFloat(getComputedStyle(el).fontSize) < 16) small.push(el.id || el.name || el.tagName);
      const h1 = document.querySelectorAll('#view h1'), nh = document.querySelector('#view .now h2, #view .cur h3, #view .cur h2'), others = [...document.querySelectorAll('#view h2')].filter(h => h !== nh).map(h => parseFloat(getComputedStyle(h).fontSize));
      return {fs: [...fs].sort((x, y) => x - y), fw: [...fw], rad: [...rad], dur: [...dur], small, h1: h1.length, hero: nh ? parseFloat(getComputedStyle(nh).fontSize) : 0, maxOther: Math.max(0, ...others), h1s: h1[0] ? parseFloat(getComputedStyle(h1[0]).fontSize) : 0}; });
    const FS = [11, 12, 13, 14, 16, 18, 22, 24, 28, 32], RAD = ['4px', '8px', '12px', '16px', '50%'];
    ok(16, 'type scale closed', a.fs.every(x => FS.includes(x)), 'sizes ' + a.fs.join(','));
    ok(18, 'radius scale closed', a.rad.every(r => RAD.includes(r) || parseFloat(r) >= 999), a.rad.join(','));
    ok(19, 'inputs ≥16px', !a.small.length, a.small.join(','));
    ok(20, 'hero outranks other headings, one h1', a.h1 === 1 && a.hero > a.maxOther, `h1 ${a.h1} hero ${a.hero} others ${a.maxOther}`);
    ok(23, 'motion tokens', a.dur.every(d => [0, 100, 150, 200, 250, 300, 500].includes(d)), a.dur.join(','));
    // 21 timer: open details & focus survive 61s
    await page.evaluate(() => { const d = document.querySelector('#view details'); if (d) d.open = true; }); const c = page.locator('#view ' + tickSel + ':visible').first(); await c.focus().catch(() => {}); const fid = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('aria-label'));
    await page.clock.runFor(61000); await page.waitForTimeout(100);
    const t21 = await page.evaluate(() => ({open: !!document.querySelector('#view details[open]'), f: document.activeElement && document.activeElement.getAttribute('aria-label')}));
    ok(21, '60s refresh keeps details open and focus', t21.open && t21.f === fid, JSON.stringify(t21)); await page.context().close(); }
  // gate A: current step's Done is above the tab bar on the first screen at every time
  { const bad = []; for (const at of ['06:40', '07:40', '09:20', '13:30', '17:20', '19:40', '22:15']) { const page = await today({at}); const r = await page.evaluate(() => { const b = document.querySelector('.now [data-how="d"], .cur [data-how="d"]'), rail = document.querySelector('.rail'); if (!b) return 'no-done'; return b.getBoundingClientRect().bottom <= rail.getBoundingClientRect().top ? '' : 'below:' + Math.round(b.getBoundingClientRect().bottom); }); if (r) bad.push(at + ' ' + r); await page.context().close(); } ok('A', 'Done above the tab bar at all times', !bad.length, bad.join('; ')); }
  // gate B: helplines one tap from Today
  { const page = await today(); const links = await page.evaluate(() => [...document.querySelectorAll('.rail a')].map(a => a.getAttribute('href'))); let okb = false; for (const h of links) { await page.goto(kit.URL + h); await page.reload(); await page.waitForTimeout(200); if (await page.locator('a[href^="tel:131114"], [data-v="131114"]').count()) { okb = true; break; } } ok('B', 'Lifeline one tap from the tab bar', okb, links.join(' ')); await page.context().close(); }
  // gate C: v14 data carries over
  { const {page} = await kit.open({seed: 'v14', at: '08:00'}); await kit.go(page, 'today'); const t = await page.evaluate(() => ({setup: !!document.querySelector('form[data-form=setup]'), s: JSON.parse(localStorage.getItem('peak-system-v1'))})); ok('C', 'v14 state loads without setup and keeps history', !t.setup && Object.keys(t.s.log).length >= 21 && t.s.char.rules.some(r => r.own) && t.s.plans.looks, `setup ${t.setup} logs ${Object.keys(t.s.log).length}`); ok('E', 'no page errors on v14', !page.errors.length, page.errors.join(' ')); await page.context().close(); }
  await kit.done();
  const pass = R.filter(r => r.pass).length; console.log(`CHECKLIST ${pass}/${R.length}`); for (const r of R) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${String(r.id).padEnd(3)} ${r.name}${r.pass ? '' : '  -> ' + r.info}`);
})();

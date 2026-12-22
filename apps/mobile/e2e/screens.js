// Screenshots der Hauptbildschirme auf Handy (hoch/quer) und Tablet. Prüft auch, dass sich Knöpfe nicht überlappen.
// Ablauf: node e2e/serve.js dist & node e2e/screens.js <Ordner>
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');
const outDir = process.argv[2] || '/tmp/screens';
require('fs').mkdirSync(outDir, { recursive: true });
const SIZES = {
  handy: { ...devices['iPhone 13'] },
  handy_quer: { ...devices['iPhone 13 landscape'] },
  tablet: { ...devices['iPad (gen 7)'] },
};
const ROUTES = [['start', '/'], ['aemtli', '/tasks'], ['einkauf', '/shopping'], ['finanzen', '/savings']];
// Der Plus-Knopf schwebt (spec 20, D10). Er darf beim Scrollen über Inhalt liegen, aber am Ende der Seite nichts verdecken:
// Überlappungen mit ihm zählen erst, wenn alles ganz nach unten gescrollt ist.
const FLOATING = 'Neu hinzufügen';

async function overlaps(page, mode) {
  return page.evaluate(({ mode, floating }) => {
    // Sichtbarer Teil eines Elements: abgeschnitten von scrollenden/abschneidenden Vorfahren
    const vis = (e) => {
      let r = e.getBoundingClientRect(); let l = r.left, t = r.top, rt = r.right, b = r.bottom;
      for (let p = e.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflow !== 'visible' || s.overflowX !== 'visible' || s.overflowY !== 'visible') {
          const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); rt = Math.min(rt, q.right); b = Math.min(b, q.bottom);
        }
      }
      return { left: l, top: t, right: rt, bottom: b, width: rt - l, height: b - t };
    };
    const els = [...document.querySelectorAll('[role=button],[role=checkbox],[role=switch],[role=tab],a,input,button')]
      .filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return !e.closest('[aria-hidden=true]') && r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight; });
    const res = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const a = els[i], b = els[j];
      if (a.contains(b) || b.contains(a)) continue;
      const withFloat = a.getAttribute('aria-label') === floating || b.getAttribute('aria-label') === floating;
      if ((mode === 'top') === withFloat) continue;
      const r1 = vis(a), r2 = vis(b);
      if (r1.width <= 0 || r1.height <= 0 || r2.width <= 0 || r2.height <= 0) continue;
      const w = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left), h = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
      if (w > 4 && h > 4) {
        // Nur zählen, wenn das obere Element das untere an dessen Mitte wirklich verdeckt
        const cx = Math.max(r1.left, r2.left) + w / 2, cy = Math.max(r1.top, r2.top) + h / 2;
        const top = document.elementFromPoint(cx, cy);
        if (top && !(a.contains(top) && b.contains(top))) res.push(`${(a.innerText || a.getAttribute('aria-label') || a.tagName).slice(0, 30)} ⟂ ${(b.innerText || b.getAttribute('aria-label') || b.tagName).slice(0, 30)}`);
      }
    }
    const small = els.filter((e) => { const r = e.getBoundingClientRect(); return (r.height < 40 || r.width < 40) && e.getAttribute('role') !== 'tab' && e.tagName !== 'INPUT'; })
      .map((e) => `${(e.innerText || e.getAttribute('aria-label') || e.tagName).slice(0, 25)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
    return { overlaps: [...new Set(res)], small: [...new Set(small)] };
  }, { mode, floating: FLOATING });
}

(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  for (const [sizeName, opts] of Object.entries(SIZES)) {
    const db = seed();
    const page = await loggedInPage(browser, db, db.users[0], { ...opts, colorScheme: process.env.DARK ? 'dark' : 'light' });
    for (const [name, route] of ROUTES) {
      await page.goto('http://127.0.0.1:8081' + route); await page.waitForTimeout(2200);
      await page.screenshot({ path: `${outDir}/${sizeName}-${name}.png` });
      const r = await overlaps(page, 'top');
      await page.evaluate(() => document.querySelectorAll('*').forEach((e) => { if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = e.scrollHeight; }));
      await page.waitForTimeout(300);
      r.overlaps.push(...(await overlaps(page, 'bottom')).overlaps);
      if (r.overlaps.length) { bad++; console.log(`ÜBERLAPPT ${sizeName}/${name}: ${r.overlaps.slice(0, 6).join(' | ')}`); }
      if (process.env.SMALL && r.small.length) console.log(`klein ${sizeName}/${name}: ${r.small.slice(0, 8).join(' | ')}`);
    }
    await page.context().close();
  }
  console.log(bad ? `${bad} Bildschirme mit Überlappungen` : 'Keine Überlappungen');
  await browser.close();
})();

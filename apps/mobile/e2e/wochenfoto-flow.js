// Testkunden Runde 23: Sonntagsrückblick mit Foto der Woche (ohne Datenbank-Änderung, Bild im Bucket).
// Ablauf: node e2e/serve.js dist & node e2e/wochenfoto-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage, SB } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
// 1x1 JPEG
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const files = new Map();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'], timezoneId: 'Europe/Zurich' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.context().route(SB + '/storage/v1/**', async (route) => {
    const req = route.request();
    const p = decodeURIComponent(new URL(req.url()).pathname).replace('/storage/v1/object/', '');
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(data) });
    if (req.method() === 'OPTIONS') return json({});
    if (p === 'list/attachments') {
      const { prefix, search } = req.postDataJSON();
      const names = [...files.keys()].filter((k) => k.startsWith(prefix + '/')).map((k) => k.slice(prefix.length + 1)).filter((n) => !search || n.includes(search));
      return json(names.map((name) => ({ name, id: name })));
    }
    if (p.startsWith('sign/attachments/') && req.method() === 'POST') return json({ signedURL: `/object/sign/${p.replace('sign/', '')}?token=t` });
    if (p.startsWith('sign/attachments/')) { const f = files.get(p.replace('sign/attachments/', '')); return f ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: f }) : json({}, 404); }
    if (req.method() === 'DELETE') { req.postDataJSON().prefixes.forEach((x) => files.delete(x)); return json([]); }
    files.set(p.replace('attachments/', ''), req.postDataBuffer());
    return json({ Key: p });
  });
  // Sonntag
  await page.clock.setFixedTime(new Date('2027-01-03T17:00:00+01:00'));
  const B = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').first();
  const V = (t) => page.getByText(t).locator('visible=true').first();

  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  // Start zeigt höchstens 2 Hinweise, der Rest ist eingeklappt
  { const more = page.getByText(/^\d+ weitere$/).locator('visible=true').first(); if (await more.isVisible().catch(() => false)) { await more.click(); await page.waitForTimeout(400); } }
  ok(await V('Eure Woche im Rückblick, mit Foto der Woche').isVisible(), 'Sonntag: Hinweis auf dem Start');
  await V('Eure Woche im Rückblick, mit Foto der Woche').click(); await page.waitForTimeout(2000);
  ok(new URL(page.url()).pathname === '/week', 'öffnet «Eure Woche»');
  const chooser = page.waitForEvent('filechooser');
  await B('📸 Foto der Woche').click();
  await (await chooser).setFiles({ name: 'woche.jpg', mimeType: 'image/jpeg', buffer: JPG });
  await page.waitForTimeout(2000);
  const saved = [...files.keys()];
  ok(saved.length === 1 && /^[^/]+\/woche\/2026-12-28-/.test(saved[0]), `Foto liegt unter <haushalt>/woche/<montag> (${saved[0]})`);
  ok(await page.getByRole('img', { name: 'Foto der Woche' }).locator('visible=true').first().isVisible(), 'Foto wird gezeigt');

  // Ersetzen löscht das alte
  const chooser2 = page.waitForEvent('filechooser');
  await B('Foto ändern').click();
  await (await chooser2).setFiles({ name: 'neu.jpg', mimeType: 'image/jpeg', buffer: JPG });
  await page.waitForTimeout(2000);
  ok(files.size === 1 && !files.has(saved[0]), 'Ersetzen löscht das alte Bild');

  await B('Foto entfernen').click(); await page.waitForTimeout(1000);
  ok(files.size === 0, 'Entfernen löscht die Datei');

  // Montag: Rückblick auf die letzte Woche
  await page.clock.setFixedTime(new Date('2027-01-04T08:00:00+01:00'));
  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  // Start zeigt höchstens 2 Hinweise, der Rest ist eingeklappt
  { const more = page.getByText(/^\d+ weitere$/).locator('visible=true').first(); if (await more.isVisible().catch(() => false)) { await more.click(); await page.waitForTimeout(400); } }
  ok(await V('Eure letzte Woche im Rückblick').isVisible(), 'Montag: Hinweis auf die letzte Woche');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

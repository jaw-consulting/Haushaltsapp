// spec 34: Foto beim Eintrag der Einkaufsliste. Ablauf: node e2e/serve.js dist & node e2e/einkauf-foto-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage, SB } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const db = seed();
  db.shopping_items.forEach((x) => { x.photo_path = null; });
  const files = new Map(); // Pfad -> Bild, wie im Bucket
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'], permissions: ['camera'] });
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let broken = false;
  await page.context().route(SB + '/storage/v1/**', async (route) => {
    const req = route.request();
    const p = decodeURIComponent(new URL(req.url()).pathname).replace('/storage/v1/object/', '');
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(data) });
    if (req.method() === 'OPTIONS') return json({});
    if (p === 'sign/attachments') return json(req.postDataJSON().paths.map((path) => ({ path, error: null, signedURL: `/object/sign/attachments/${path}?token=t` })));
    if (p.startsWith('sign/attachments/')) { const f = files.get(p.replace('sign/attachments/', '')); return f ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: f }) : json({}, 404); }
    if (req.method() === 'DELETE') { req.postDataJSON().prefixes.forEach((x) => files.delete(x)); return json([]); }
    if (broken) return route.abort('internetdisconnected');
    files.set(p.replace('attachments/', ''), req.postDataBuffer());
    return json({ Key: p });
  });
  const row = (id) => db.shopping_items.find((x) => x.id === id);
  const B = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').last();
  const open = async (t) => { await page.getByText(t, { exact: true }).locator('visible=true').first().click(); await B('Speichern').waitFor(); };
  const closed = () => B('Speichern').waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false);
  const shot = async (n) => { if (process.env.SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };
  const snap = async () => {
    await B('Fotografieren').click();
    // Auslösen geht erst, wenn die Kamera ein Bild liefert
    await page.waitForFunction(() => (document.querySelector('[role=dialog] video')?.videoWidth ?? 0) > 0);
    await page.locator('button[aria-label="Foto aufnehmen"]').click();
    await page.getByRole('button', { name: 'Foto verwenden' }).click();
    await B('Foto entfernen').waitFor();
  };

  await page.goto(APP + '/shopping');
  await open('Milch');
  await page.getByRole('textbox', { name: 'Was?' }).fill('Hafermilch');
  await snap();
  ok((await page.getByRole('textbox', { name: 'Was?' }).inputValue()) === 'Hafermilch', 'Nach dem Foto ist die Karte noch offen, Text noch da');
  broken = true;
  await B('Speichern').click(); await page.waitForTimeout(1200);
  ok(await B('Speichern').isVisible() && row('s0').title === 'Milch' && !row('s0').photo_path, 'Hochladen scheitert: Karte bleibt offen');
  broken = false;
  await B('Speichern').click();
  ok(await closed(), 'Speichern schliesst die Karte');
  const first = row('s0').photo_path;
  ok(/^hh-1\/einkauf\/[\w-]+\.jpg$/.test(first || '') && files.has(first) && row('s0').title === 'Hafermilch', `Foto gespeichert (${first})`);
  const thumb = page.getByLabel('Foto von Hafermilch').locator('visible=true').first();
  await thumb.waitFor({ timeout: 5000 }).catch(() => {});
  ok(await thumb.isVisible(), 'Kleines Bild in der Liste');
  await shot('3-liste-foto');

  await open('Hafermilch');
  ok(await B('Speichern').isDisabled(), 'Unverändert: Speichern gesperrt');
  ok(await page.getByLabel('Foto von Hafermilch').count() === 2, 'Antippen zeigt das Foto gross');
  await shot('4-foto');
  await B('Foto entfernen').click(); await snap();
  await B('Speichern').click(); await closed();
  ok(row('s0').photo_path !== first && files.size === 1 && files.has(row('s0').photo_path), 'Ersetzen löscht das alte Bild');
  await open('Hafermilch');
  await B('Foto entfernen').click(); await B('Speichern').click(); await closed();
  ok(row('s0').photo_path === null && files.size === 0, 'Entfernen löscht auch die Datei');

  await open('Brot'); await snap(); await B('Speichern').click(); await closed();
  await open('Brot'); await B('Löschen').click(); await closed();
  ok(!row('s1') && files.size === 0, 'Eintrag löschen löscht das Foto mit');
  await open('Eier'); await snap(); await B('Speichern').click(); await closed();
  await page.getByRole('checkbox', { name: 'Eier' }).locator('visible=true').first().click();
  await B('Gekauftes entfernen').click(); await page.waitForTimeout(1200);
  ok(!row('s2') && files.size === 0, '«Gekauftes entfernen» löscht das Foto mit');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

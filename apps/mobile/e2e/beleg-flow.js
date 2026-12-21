// Belegfoto in der Kasse: Kamera direkt in der App, Foto verkleinert, Entwurf übersteht einen Neustart.
// Ablauf: node e2e/serve.js dist & node e2e/beleg-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage, SB } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  // Kamera des Testbrowsers: künstliches Bild, Erlaubnis ohne Rückfrage
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const db = seed();
  const uploads = [];
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'], permissions: ['camera'] });
  await page.context().route(SB + '/storage/v1/object/**', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') uploads.push({ path: new URL(req.url()).pathname, size: (req.postDataBuffer() || Buffer.alloc(0)).length, type: req.headers()['content-type'] });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ Key: 'x' }) });
  });
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();

  // 1) Foto in der App aufnehmen und mit der Ausgabe speichern
  await page.goto(APP + '/kasse/expense?category=groceries&title=Einkauf'); await page.waitForTimeout(2000);
  await page.getByLabel('Betrag in CHF').fill('47.85');
  await page.getByLabel('Geschäft (optional)').fill('Migros');
  await page.getByRole('button', { name: 'Fotografieren' }).locator('visible=true').click();
  await page.waitForTimeout(1500);
  const shutter = page.locator('button[aria-label="Foto aufnehmen"]');
  ok(await shutter.isVisible(), 'Kamera öffnet sich in der App (keine Kamera-App, kein Seitenwechsel)');
  await page.screenshot({ path: '/tmp/beleg-kamera.png' });
  await shutter.click(); await page.waitForTimeout(800);
  ok(await page.getByRole('button', { name: 'Foto verwenden' }).isVisible(), 'Nach dem Auslösen: Vorschau mit «Foto verwenden» und «Nochmals»');
  await page.getByRole('button', { name: 'Foto verwenden' }).click(); await page.waitForTimeout(800);
  ok(new URL(page.url()).pathname === '/kasse/expense', 'Nach dem Foto bleibt das Formular offen');
  ok(await page.getByLabel('Betrag in CHF').inputValue() === '47.85', 'Betrag ist noch da');
  ok(await page.getByLabel('Foto vom Beleg').locator('visible=true').count() > 0, 'Vorschau des Belegs im Formular');
  await page.screenshot({ path: '/tmp/beleg-formular.png' });
  await page.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await page.waitForTimeout(2000);
  const e = db.household_expenses.find((x) => x.shop === 'Migros');
  ok(e && /^\/?[\w-]+\/kasse\/.+\.jpg$/.test(e.receipt_path || ''), `Ausgabe mit Beleg gespeichert (${e && e.receipt_path})`);
  ok(uploads.length === 1 && uploads[0].type === 'image/jpeg' && uploads[0].size > 1000 && uploads[0].size < 700_000, `Beleg als JPEG hochgeladen, ${uploads[0] && Math.round(uploads[0].size / 1024)} KB`);
  ok(await page.evaluate(() => localStorage.getItem('kasse-entwurf-v1')) === null, 'Entwurf nach dem Speichern gelöscht');

  // 2) Neustart, während die Kamera offen ist (wie wenn Android den Browser beendet)
  await page.goto(APP + '/kasse/expense?category=groceries&title=Einkauf'); await page.waitForTimeout(2000);
  await page.getByLabel('Betrag in CHF').fill('12.50');
  await page.getByLabel('Geschäft (optional)').fill('Coop');
  await page.getByRole('button', { name: 'Fotografieren' }).locator('visible=true').click(); await page.waitForTimeout(800);
  await page.goto(APP + '/'); await page.waitForTimeout(3500);
  ok(new URL(page.url()).pathname === '/kasse/expense', 'Nach dem Neustart öffnet die App das Formular wieder');
  ok(await page.getByLabel('Betrag in CHF').locator('visible=true').inputValue() === '12.50', 'Betrag nach dem Neustart wieder da');
  ok(await V('Deine angefangene Ausgabe ist wieder da.').isVisible(), 'Hinweis «angefangene Ausgabe»');
  await page.screenshot({ path: '/tmp/beleg-entwurf.png' });
  await V('Neu beginnen').click(); await page.waitForTimeout(500);
  ok(await page.getByLabel('Betrag in CHF').locator('visible=true').inputValue() === '', '«Neu beginnen» leert das Formular');

  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

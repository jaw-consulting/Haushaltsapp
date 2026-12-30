// Testkunden Runde 23: Familien-Jahresrückblick («Wrapped») zum Teilen, ohne Datenbank-Änderung.
// Ablauf: node e2e/serve.js dist & node e2e/jahr-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  db.members.find((m) => m.id === 'm-lia').avatar = null; // Kind hat noch kein Tier gewählt
  db.completions.push({ ...db.completions[0], id: 'c-lia', member_id: 'm-lia', together_of: null });
  const year = new Date().getFullYear();
  const anna = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], timezoneId: 'Europe/Zurich', permissions: ['clipboard-read', 'clipboard-write'] });
  const errors = [];
  anna.on('pageerror', (e) => errors.push(e.message));
  const V = (t) => anna.getByText(t).locator('visible=true').first();

  await anna.goto(APP + '/'); await anna.waitForTimeout(2500);
  // Start zeigt höchstens 2 Hinweise, der Rest ist eingeklappt
  { const more = anna.getByText(/^\d+ weitere$/).locator('visible=true').first(); if (await more.isVisible().catch(() => false)) { await more.click(); await anna.waitForTimeout(400); } }
  const season = new Date().getMonth() === 11 && new Date().getDate() >= 15;
  if (season) {
    ok(await V(`Euer Jahr ${year} im Rückblick`).isVisible(), 'Start: Hinweis auf den Jahresrückblick');
    await V(`Euer Jahr ${year} im Rückblick`).click(); await anna.waitForTimeout(2500);
  } else {
    await anna.goto(APP + '/stats'); await anna.waitForTimeout(2000);
    await V('Jahresrückblick').click(); await anna.waitForTimeout(2500);
  }
  ok(new URL(anna.url()).pathname === '/jahr', 'öffnet den Rückblick');
  ok(await V(`Unser Jahr ${year}`).isVisible(), 'Titel «Unser Jahr»');
  ok(await V('Ämtli erledigt').isVisible(), 'Zahl der erledigten Ämtli');
  ok(await V('Alle haben mitgeholfen').isVisible(), 'alle im Haushalt mit Balken');
  ok(await V('🥚').isVisible(), 'Kind ohne Tier erscheint als Ei');
  await anna.screenshot({ path: '/tmp/jahr-1.png', fullPage: true });
  // Bild: im Browser ohne Teilen-Menü wird es heruntergeladen
  ok(await anna.getByRole('img', { name: 'Rückblick als Bild' }).locator('visible=true').first().isVisible(), 'Vorschau des Bildes');
  const dl = anna.waitForEvent('download', { timeout: 10000 }).catch(() => null);
  await anna.getByRole('button', { name: 'Bild teilen' }).click();
  const file = await dl;
  const png = file ? require('fs').readFileSync(await file.path()) : Buffer.alloc(0);
  ok(png.slice(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1350, `Bild als PNG 1080×1350 (${file && file.suggestedFilename()})`);
  if (file) require('fs').copyFileSync(await file.path(), '/tmp/jahr-bild.png');
  ok(await anna.getByText('Bild gespeichert, jetzt teilen').locator('visible=true').first().isVisible(), 'sagt, dass das Bild gespeichert ist');
  await anna.getByRole('button', { name: 'Als Text teilen' }).click(); await anna.waitForTimeout(800);
  const text = await anna.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  ok(text.includes(`unser Jahr ${year}`) && /Ämtli erledigt/.test(text), 'Teilen: kurzer Text');
  const kids = db.members.filter((m) => !m.user_id && !m.is_adult).map((m) => m.display_name);
  ok(kids.every((k) => !text.includes(k)), 'Teilen: keine Kindernamen');
  ok(!/CHF/.test(text), 'Teilen: keine Beträge');
  ok(/Gemacht mit Diheime 🏡/.test(text), 'Teilen: App-Name und Link');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

// spec 34: Eintrag der Einkaufsliste bearbeiten. Ablauf: node e2e/serve.js dist & node e2e/einkauf-bearbeiten-flow.js
// SHOTS=<ordner> legt Bilder ab, DARK=1 dunkel
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const row = (id) => db.shopping_items.find((x) => x.id === id);
  const V = (t) => page.getByText(t, { exact: true }).locator('visible=true').first();
  const B = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').last();
  const open = async (title) => { await V(title).click(); await B('Speichern').waitFor(); };
  const closed = () => B('Speichern').waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false);
  const shot = async (n) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };

  await page.goto(APP + '/shopping');
  await V('Milch').waitFor();
  await open('Milch');
  ok(!row('s0').checked_at, 'Antippen öffnet die Karte und hakt nicht ab');
  ok(await B('Speichern').isDisabled(), 'Ohne Änderung ist Speichern gesperrt');
  const was = page.getByRole('textbox', { name: 'Was?' });
  const notiz = page.getByRole('textbox', { name: 'Notiz' });
  await was.fill('  ');
  ok(await B('Speichern').isDisabled(), 'Leerer Name lässt sich nicht speichern');
  await was.fill('Vollmilch');
  await notiz.fill('2 Liter, Bio');
  await shot('2-bearbeiten');

  // Ohne Netz bleibt das Getippte stehen
  const cut = (r) => (r.request().method() === 'PATCH' ? r.abort('internetdisconnected') : r.fallback());
  await page.route('**/rest/v1/shopping_items**', cut);
  await B('Speichern').click(); await page.waitForTimeout(1200);
  ok((await was.inputValue()) === 'Vollmilch' && row('s0').title === 'Milch', 'Ohne Netz: Karte bleibt offen, nichts verloren');
  await page.unroute('**/rest/v1/shopping_items**', cut);

  await B('Speichern').click();
  ok(await closed(), 'Speichern schliesst die Karte');
  ok(row('s0').title === 'Vollmilch' && row('s0').note === '2 Liter, Bio' && !row('s0').checked_at, 'Name und Notiz gespeichert');
  ok(await V('Vollmilch').isVisible() && await V('2 Liter, Bio').isVisible(), 'Name und Notiz stehen in der Liste');
  ok(await page.getByRole('button', { name: 'Infos zu Vollmilch' }).isVisible(), 'ⓘ neben dem Produkt');
  await shot('1-liste');

  await open('Vollmilch');
  await notiz.fill('');
  await B('Speichern').click(); await closed();
  ok(row('s0').note === null, 'Notiz lässt sich wieder leeren');

  await open('Brot');
  await was.fill('Zopf'); await was.press('Enter'); await closed();
  ok(row('s1').title === 'Zopf', 'Enter speichert den Namen');

  await open('Eier');
  await B('Löschen').click(); await closed();
  ok(!row('s2') && db.shopping_items.length === 4, 'Löschen entfernt nur diesen Eintrag');

  await page.getByRole('checkbox', { name: 'Äpfel' }).locator('visible=true').first().click(); await page.waitForTimeout(1000);
  ok(!!row('s3').checked_at, 'Kreis hakt weiterhin ab');
  await open('Äpfel');
  await was.fill('Birnen'); await B('Speichern').click(); await closed();
  ok(row('s3').title === 'Birnen' && !!row('s3').checked_at, 'Auch im Korb änderbar, bleibt abgehakt');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

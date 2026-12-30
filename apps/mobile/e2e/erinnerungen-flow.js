// spec 36: Seite «Erinnerungen». Ablauf: node e2e/serve.js dist & node e2e/erinnerungen-flow.js
// SHOTS=<ordner> legt Bilder ab, DARK=1 dunkel
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], timezoneId: 'Europe/Zurich', colorScheme: process.env.DARK ? 'dark' : 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const V = (t) => page.getByText(t, { exact: true }).locator('visible=true').first();
  const B = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').first();
  const seen = (l) => l.waitFor({ timeout: 6000 }).then(() => true, () => false);
  const shot = async (n) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: false }); } };
  const profile = () => db.profiles[0] ?? {};

  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  // Start zeigt höchstens 2 Hinweise, der Rest ist eingeklappt
  { const more = page.getByText(/^\d+ weitere$/).locator('visible=true').first(); if (await more.isVisible().catch(() => false)) { await more.click(); await page.waitForTimeout(400); } }
  const notice = page.getByText(/^Neu: Ich erinnere dich/).locator('visible=true').first();
  ok(await seen(notice), 'Start bietet die Erinnerungen an');
  await shot('1-start');
  await notice.click();
  ok(await seen(V('Wie soll ich mit dir reden?')), 'Hinweis öffnet die Seite');
  ok(await seen(V('Darf ich dich erinnern?')), 'Ohne Erlaubnis fragt die Seite zuerst');
  await shot('2-seite');
  const bubble = () => page.locator('[aria-live=polite]').locator('visible=true').first().innerText();
  const a = await bubble();
  ok(/«.+»/.test(a), 'Vorschau nennt ein Ämtli: ' + a.replace(/\n/g, ' / '));
  await B('Noch ein Beispiel').click(); await page.waitForTimeout(300);
  ok((await bubble()) !== a, 'Noch ein Beispiel zeigt einen anderen Text');
  await page.getByRole('tab', { name: 'Klartext' }).click(); await page.waitForTimeout(600);
  ok(profile().reminder_tone === 'straight' && profile().lang === 'de', 'Ton gespeichert');
  await shot('3-klartext');
  const midday = page.getByRole('switch', { name: 'Am Mittag' });
  // Runde 23 E69: Mittag ist am Anfang aus (höchstens zwei am Tag)
  ok((await midday.getAttribute('aria-checked')) === 'false', 'E69: Mittag ist standardmässig aus');
  await midday.click(); await page.waitForTimeout(500);
  ok(profile().midday_push === true && profile().reminder_tone === 'straight', 'Mittag ein, Ton bleibt');
  await page.getByText('17:30', { exact: true }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: '+15 Min' }).last().click(); await page.waitForTimeout(500);
  ok(profile().evening_time === '17:45:00' && await seen(V('17:45')), 'Abendzeit verschoben');
  await page.getByRole('switch', { name: 'Einkauf' }).click(); await page.waitForTimeout(500);
  ok(profile().shopping_push === false, 'Einkauf ausgeschaltet');
  await shot('4-zeiten');
  await page.reload();
  ok(await seen(V('17:45')) && (await midday.getAttribute('aria-checked')) === 'true', 'Nach dem Neuladen noch da');
  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  ok((await page.getByText(/^Neu: Ich erinnere dich/).count()) === 0, 'Hinweis ist nach dem Öffnen weg');
  await page.goto(APP + '/settings');
  ok(await seen(page.getByText('Ton, Zeiten und Einkauf').first()), 'Einstellungen verweisen auf die Seite');
  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

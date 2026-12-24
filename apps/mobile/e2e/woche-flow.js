// spec 28: «Woche» mit Terminen. Ablauf: node e2e/serve.js dist & node e2e/woche-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const HH = db.households[0].id;
  const today = iso(new Date());
  db.events.push({ id: 'ev1', household_id: HH, title: 'Zahnarzt', starts_on: today, starts_at: '14:00:00', member_ids: ['m-lia'], created_by: 'm-anna', created_at: today });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/');
  ok(/Heute: 14:00 Zahnarzt \(Lia\)/.test(await body()), 'W3: Start zeigt Termin von heute');
  await page.getByText(/Heute: 14:00 Zahnarzt/).click();
  await page.waitForTimeout(2000);
  ok(page.url().includes('/kalender'), 'W3: Tippen öffnet die Woche');
  const w = await body();
  ok(/Nächste 7 Tage/.test(w) && /Zahnarzt/.test(w) && /14:00 · Lia/.test(w), 'W1: Woche zeigt Termin mit Zeit und Person');
  ok(/Holz heizen/.test(w), 'W1: Woche zeigt die Ämtli');

  // W2: neuen Termin eintragen
  await page.getByRole('button', { name: 'Termin eintragen' }).first().click();
  await page.waitForTimeout(1500);
  await page.getByLabel('Was?').fill('Elternabend');
  await page.getByRole('button', { name: 'Morgen', exact: true }).last().click();
  await page.getByLabel('Zeit (freiwillig)').fill('19.30');
  await page.getByRole('button', { name: 'Ben', exact: true }).last().click();
  await page.getByRole('button', { name: 'Termin eintragen' }).last().click();
  await page.waitForTimeout(2500);
  const saved = db.events.find((e) => e.title === 'Elternabend');
  ok(saved && saved.starts_at === '19:30' && saved.member_ids.join() === 'm-ben', 'W2: Termin gespeichert (Zeit 19:30, Ben)');
  ok(/Elternabend/.test(await body()), 'W2: zurück in der Woche, neuer Termin sichtbar');

  // ändern und löschen
  await page.getByText('Elternabend').click();
  await page.waitForTimeout(2000);
  ok((await page.getByLabel('Was?').inputValue()) === 'Elternabend', 'W2: Termin öffnet zum Ändern');
  await page.getByLabel('Zeit (freiwillig)').fill('25:00');
  ok(/Bitte die Zeit so eingeben/.test(await body()), 'W2: falsche Zeit wird erklärt');
  await page.getByRole('button', { name: 'Termin löschen' }).click();
  await page.waitForTimeout(2000);
  ok(!db.events.some((e) => e.title === 'Elternabend'), 'W2: Termin gelöscht');

  // W4: Termin im Wochenplan zum Ausdrucken
  const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 10000 }), page.getByText('Wochenplan drucken').click()]);
  await popup.waitForLoadState().catch(() => {});
  ok(/14:00 Zahnarzt \(Lia\)/.test(await popup.content()), 'W4: Termin im Wochenplan');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

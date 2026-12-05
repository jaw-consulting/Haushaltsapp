// Auftrag 12 (spec 13): Erledigt eintragen, Beitrag nach Bereichen, Bauplaner, Kinder-Modus, Schnellerfassung.
// Ablauf: node e2e/serve.js dist & node e2e/haushalt-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();

  // H3: Erledigt eintragen
  await V('Erledigt eintragen').click();
  await page.waitForTimeout(1200);
  ok(await V('Oft gebraucht').isVisible(), 'Erledigt eintragen: Schnellwahl ohne Tippen');
  await page.keyboard.type('wind');
  await page.waitForTimeout(400);
  ok(await V('Windeln und Feuchttücher kaufen').isVisible(), 'Suche «wind» findet Windeln');
  const before = db.completions.length;
  await page.getByRole('button', { name: /^Windeln und Feuchttücher kaufen/ }).locator('visible=true').first().click();
  await page.waitForTimeout(1000);
  ok(db.completions.length === before + 1 && db.tasks.some((t) => t.logged && t.title === 'Windeln und Feuchttücher kaufen'), 'Mit zwei Tipps eingetragen');
  ok(await V('Rückgängig').isVisible(), 'Rückgängig angeboten');
  await page.keyboard.type('Velo geflickt');
  await page.waitForTimeout(300);
  await V('«Velo geflickt» eintragen').click();
  await page.waitForTimeout(800);
  ok(db.tasks.some((t) => t.logged && t.title === 'Velo geflickt' && t.category === 'other'), 'Eigener Eintrag ohne Vorlage');
  await page.getByRole('button', { name: 'Lia' }).locator('visible=true').click();
  await page.getByLabel('Was hast du gemacht?').fill('Zimmer');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Kinderzimmer aufräumen/ }).locator('visible=true').first().click();
  await page.waitForTimeout(800);
  ok(db.completions[0].member_id === 'm-lia', 'Für ein Kind eingetragen');

  // H4: Beitrag nach Bereichen
  await page.goto(APP + '/household'); await page.waitForTimeout(2500);
  await V('Nach Bereichen ansehen').click(); await page.waitForTimeout(800);
  const txt = await page.locator('body').innerText();
  ok(/Einkauf & Vorrat/.test(txt) && /Anna \d+ %/.test(txt), 'Statistik zeigt Beitrag nach Bereichen in Prozent');
  await page.screenshot({ path: '/tmp/h4.png' });

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

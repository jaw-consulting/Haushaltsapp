// Auftrag 13 (spec 12, E-A bis E-D). Ablauf: node e2e/serve.js dist & node e2e/ergaenzungen-flow.js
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

  // spec 17: Raum-Ansicht (E-A) und «Woche verteilen» (E-C) sind entfallen

  // E-D: Schnell-Runde
  await page.goto(APP + '/quick-round'); await page.waitForTimeout(2500);
  ok(await V('Wie viel Zeit hast du?').isVisible() && await V(/kleines? Ämtli, zusammen etwa \d+ Minuten/).isVisible(), 'Schnell-Runde schlägt kleine Ämtli vor');
  await page.getByRole('button', { name: "Los geht's" }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok(await page.getByLabel(/^Noch (9|10):\d\d/).locator('visible=true').count() > 0, 'Timer läuft');
  const before = db.completions.length;
  await page.getByRole('checkbox').locator('visible=true').first().click(); await page.waitForTimeout(1000);
  ok(db.completions.length === before + 1 && await V(/1 von \d+ erledigt|Alles geschafft/).isVisible(), 'Abhaken während der Runde');
  await page.screenshot({ path: '/tmp/e-d-runde.png' });

  // E-B: Team-Ziel
  await page.goto(APP + '/team'); await page.waitForTimeout(2000);
  await V('Pizza-Abend').click();
  await V('Eigene Zahl').click();
  await page.getByLabel('XP pro Woche').fill('100');
  await page.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await page.waitForTimeout(1200);
  ok(db.team_goals.length === 1 && db.team_goals[0].reward === 'Pizza-Abend' && db.team_goals[0].weekly_points === 10, 'Gemeinsames Ziel (100 XP) mit Belohnung gespeichert');
  await page.goto(APP + '/week'); await page.waitForTimeout(2500);
  ok(await V(/Diese Woche als Haushalt \d+ % geschafft|Wochenziel geschafft!/).isVisible(), 'Team-Ring zeigt den Fortschritt');
  ok(await V('Eure Woche').isVisible() && await V(/Ämtli erledigt/).isVisible() && await page.getByRole('button', { name: 'Teilen' }).locator('visible=true').count() > 0, 'Sonntags-Karte mit Teilen');
  await page.screenshot({ path: '/tmp/e-b-woche.png' });

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

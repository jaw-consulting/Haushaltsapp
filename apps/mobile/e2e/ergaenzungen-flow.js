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

  // E-A: Räume
  await page.goto(APP + '/tasks'); await page.waitForTimeout(2500);
  const kitchen = page.getByRole('button', { name: /^Küche, / }).locator('visible=true').first();
  ok(await kitchen.isVisible(), 'Zuhause zeigt Raum-Kacheln');
  ok((await page.getByRole('button', { name: /^Bad & WC, (bald dran|wartet)/ }).count()) > 0, 'Bad mit überfälligem Ämtli ist orange oder rot');
  await page.screenshot({ path: '/tmp/e-a-raeume.png' });
  await kitchen.click(); await page.waitForTimeout(1500);
  ok(await V('Geschirrspüler ausräumen').isVisible() && await V(/täglich|ungefähr alle/).isVisible(), 'Raum zeigt seine Ämtli mit «ungefähr alle X Tage»');
  await page.goto(APP + '/tasks'); await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Bereiche', exact: true }).locator('visible=true').click(); await page.waitForTimeout(500);
  ok(await V('Einkauf & Vorrat').isVisible(), 'Umschalten auf Bereiche');

  // E-C: Woche verteilen
  await page.goto(APP + '/plan-week'); await page.waitForTimeout(2500);
  ok(await V(/^1 von \d+/).isVisible(), 'Karten-Stapel mit Zähler');
  await page.screenshot({ path: '/tmp/e-c-karte.png' });
  await page.getByRole('button', { name: "Ich mach's" }).locator('visible=true').click(); await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Du (Ben)' }).locator('visible=true').click(); await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Später' }).locator('visible=true').click(); await page.waitForTimeout(800);
  const p = db.planned || [];
  ok(p.length === 3 && p[0].member === 'm-anna' && p[1].member === 'm-ben' && p[2].later, 'Ich mach\'s, Du und Später gespeichert');
  // Wischen nach rechts
  const card = page.getByLabel(/^Karte /).locator('visible=true').first();
  const box = await card.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * 20, box.y + box.height / 2, { steps: 2 });
  await page.mouse.up(); await page.waitForTimeout(1200);
  ok((db.planned || []).length === 4 && db.planned[3].member === 'm-anna', 'Nach rechts wischen = Ich mach\'s');
  while ((await page.getByRole('button', { name: 'Später' }).locator('visible=true').count()) > 0) {
    await page.getByRole('button', { name: 'Später' }).locator('visible=true').click(); await page.waitForTimeout(300);
  }
  ok(await V('Woche verteilt').isVisible(), 'Zusammenfassung am Ende');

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
  await page.getByLabel('Punkte pro Woche').fill('10');
  await page.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await page.waitForTimeout(1200);
  ok(db.team_goals.length === 1 && db.team_goals[0].reward === 'Pizza-Abend' && db.team_goals[0].weekly_points === 10, 'Team-Ziel mit Belohnung gespeichert');
  await page.goto(APP + '/week'); await page.waitForTimeout(2500);
  ok(await V(/Diese Woche als Haushalt \d+ % geschafft|Wochenziel geschafft!/).isVisible(), 'Team-Ring zeigt den Fortschritt');
  ok(await V('Eure Woche').isVisible() && await V(/Ämtli erledigt/).isVisible() && await page.getByRole('button', { name: 'Teilen' }).locator('visible=true').count() > 0, 'Sonntags-Karte mit Teilen');
  await page.screenshot({ path: '/tmp/e-b-woche.png' });

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

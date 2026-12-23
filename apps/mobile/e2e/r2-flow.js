// Nutzertest R2: D1 Hinweis auf Prio 2/3, E16 Abwesenheit der anderen, E17 Tage-Text.
// Ablauf: node e2e/serve.js dist & node e2e/r2-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const iso = (d) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  db.absences.push({ id: 'ab1', household_id: 'hh-1', member_id: 'm-ben', starts_on: iso(0), ends_on: iso(2), reason: 'other', created_at: new Date().toISOString() });
  const anna = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'] });
  const errors = [];
  anna.on('pageerror', (e) => errors.push(e.message));
  const V = (t, o) => anna.getByText(t, o).locator('visible=true').first();
  const body = () => anna.locator('body').innerText();

  // D1 (im Konzept von Jamal): die Radmitte nennt, was heute in Prio 2 und 3 noch offen ist
  await anna.getByRole('button', { name: /^Das Wichtigste:/ }).click(); await anna.waitForTimeout(1500);
  ok(await V(/^Dazu heute \d+ in Prio 2 und 3: ansehen$/).isVisible(), 'D1: Hinweis auf weitere Stufen in der Schnellübersicht');
  await anna.keyboard.press('Escape'); await anna.goto(APP + '/'); await anna.waitForTimeout(2500);
  // E16: Anna sieht, dass Ben weg ist
  ok(/Ben ist bis .+ weg\. Die Ämtli sind auf euch verteilt\./.test(await body()), 'E16: Hinweis «Ben ist bis … weg»');
  await anna.screenshot({ path: '/tmp/r2-start.png' });
  await V(/Ben ist bis/).click(); await anna.waitForTimeout(2000);
  ok(anna.url().includes('/absence') && (await V(/Ben: Unterwegs/).isVisible()), 'E17: Abwesenheit «Unterwegs»');
  ok(await V(/^7 Tage\. Deine Ämtli/).isVisible(), 'E17: «7 Tage» statt «Tag(e)»');

  ok(errors.length === 0, 'Keine JS-Fehler ' + errors.join(' | '));
  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

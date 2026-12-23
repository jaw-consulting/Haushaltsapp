// Nutzertest R9 E32: Kind ab 12 sieht eine schlichte Liste ohne Tierbaby und ohne Spiel-Szene.
// Ablauf: node e2e/serve.js dist & node e2e/teen-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const lia = db.members.find((m) => m.id === 'm-lia');
  lia.avatar = null;
  lia.age_band = '12+';
  const t0 = db.tasks.find((t) => t.id === 't12');
  db.tasks.push({ ...t0, id: 'k1', title: 'Tisch decken', category: 'other', effort: 'm' });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const B = (n, exact = true) => page.getByRole('button', { name: n, exact }).locator('visible=true').first();
  const V = (t) => page.getByText(t).locator('visible=true').first();
  await page.goto(APP + '/kids'); await page.waitForTimeout(2000);
  await B('Ich bin Lia').click(); await page.waitForTimeout(1500);
  ok(!(await V('Welches Tier kommt zu dir?').isVisible().catch(() => false)), 'E32: ab 12 keine Tierwahl');
  ok(await V('Tisch decken').isVisible(), 'E32: Ämtli-Liste ist da');
  ok((await page.getByRole('button', { name: /streicheln/ }).count()) === 0, 'E32: kein Tierbaby zum Streicheln');
  await V('Tisch decken').click(); await page.waitForTimeout(1200);
  ok(await V('Schon fertig?').isVisible(), 'E32: Melden fragt nur «Schon fertig?»');
  ok(!(await V('Hilf mir! Tippe alles an.').isVisible().catch(() => false)), 'E32: keine Spiel-Szene');
  await B('Tisch decken ist fertig').click(); await page.waitForTimeout(2500);
  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

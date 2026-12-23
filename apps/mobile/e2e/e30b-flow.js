// Nachtest E30b: Erwachsene ohne Handy (is_adult) erscheinen in der Haushaltskasse, Kinder nicht.
// Ablauf: node e2e/serve.js dist & node e2e/e30b-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const HH = db.households[0].id;
  db.members.push({ id: 'm-hans', household_id: HH, user_id: null, display_name: 'Hans', role: 'member', share_weight: 1, is_adult: true, created_at: '2026-12-04T00:00:00Z' });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/kasse/expense');
  const e = await body();
  ok(/Hans/.test(e), 'Ausgabe erfassen: Hans wählbar');
  ok(!/Lia/.test(e), 'Ausgabe erfassen: Kind Lia nicht wählbar');

  await go('/kasse/plan');
  ok(/Hans/.test(await body()), 'Einzahlungsplan: Hans dabei');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

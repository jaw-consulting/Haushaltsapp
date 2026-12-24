// Nutzertest R13: E47 Hinweis auf dem Start, wenn jemand meinen Gefallen erledigt hat; E48 Danke-Vorschläge ohne Kinder.
// Ablauf: node e2e/serve.js dist & node e2e/r13-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const HH = db.households[0].id;
  const at = new Date(Date.now() - 3600000).toISOString();
  db.todos.push({ id: 'td1', household_id: HH, member_id: 'm-anna', title: 'Paket abholen', done_at: at, done_by: 'm-ben', favor_to: 'm-ben', favor_status: 'accepted', created_at: at });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/');
  ok(/Ben hat deinen Gefallen erledigt: Paket abholen/.test(await body()), 'E47: Hinweis auf dem Start');
  await page.getByText(/hat deinen Gefallen erledigt/).click();
  await page.waitForTimeout(2000);
  ok(page.url().includes('/thanks'), 'E47: Tippen führt zum Danke');
  await go('/');
  ok(!/hat deinen Gefallen erledigt/.test(await body()), 'E47: nach dem Antippen weg');

  // E48: Haushalt mit Kind Lia zeigt Familien-Vorschläge, ohne Kinder nicht
  await go('/thanks?to=m-ben');
  ok(/Kinder ins Bett gebracht/.test(await body()), 'E48: Familie sieht Kinder-Vorschlag');
  db.members = db.members.filter((m) => m.id !== 'm-lia');
  await go('/thanks?to=m-ben');
  const t = await body();
  ok(!/Kinder ins Bett gebracht|Znüni/.test(t) && /Bad geputzt/.test(t), 'E48: ohne Kinder passende Vorschläge');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

// Nutzertest R10: Single «Claire». Auto direkt einschalten (E37), Single-Texte (E38), Krankenkasse (E39).
// Ablauf: node e2e/serve.js dist & node e2e/r10-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  db.households[0].household_type = 'single';
  db.members = db.members.filter((m) => m.id === 'm-anna');
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const B = (n, exact = true) => page.getByRole('button', { name: n, exact }).locator('visible=true').first();
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2000); };

  await go('/savings');
  await page.getByRole('button', { name: 'Mehr', exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(500);
  ok(/Nur von Hand erfasst, keine Bankanbindung\./.test(await body()) && !/Alle Erwachsenen/.test(await body()), 'E38: Kasse ohne «alle Erwachsenen»');
  await B('Auto dazunehmen', false).click(); await page.waitForTimeout(2000);
  ok(db.households[0].enabled_modules.includes('car'), 'E37: Auto eingeschaltet');
  ok(page.url().includes('/savings') && (await page.getByRole('tab', { name: 'Auto' }).or(page.getByRole('button', { name: 'Auto', exact: true })).count()) > 0, 'E37: bleibt in Finanzen, Auto ist da');

  await go('/kasse/recurring');
  ok(await B('Krankenkasse').isVisible(), 'E39: Krankenkasse bei den häufigen Fixkosten');
  await B('Miete').click(); await page.waitForTimeout(800);
  ok(!/alle Erwachsenen/.test(await body()), 'E38: Fixkosten ohne «auf alle Erwachsenen»');

  await go('/settings');
  await B('Rundgang durch die App', false).click(); await page.waitForTimeout(2000);
  ok(/Rundgang 1 von 4/.test(await body()), 'E38: Rundgang allein ohne «Danke sagen» (4 Schritte)');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

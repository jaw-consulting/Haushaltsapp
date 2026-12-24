// Nutzertest R13 Idee 3: Wochenplan zum Ausdrucken (Ämtli-Seite).
// Ablauf: node e2e/serve.js dist & node e2e/wochenplan-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP + '/tasks');
  await page.waitForTimeout(2500);
  const row = page.getByText('Wochenplan drucken');
  ok(await row.count() > 0, 'Ämtli-Seite zeigt «Wochenplan drucken»');
  const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 10000 }), row.first().click()]);
  await popup.waitForLoadState().catch(() => {});
  const html = await popup.content();
  ok(/Wochenplan/.test(html) && /Montag/.test(html) && /Sonntag/.test(html), 'Seite mit sieben Tagen');
  ok(/Holz heizen/.test(html), 'Tägliches Ämtli steht drin');
  ok(/class="box"/.test(html), 'Kästchen zum Abhaken');
  if (process.env.SAVE_HTML) require('fs').writeFileSync(process.env.SAVE_HTML, html);
  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

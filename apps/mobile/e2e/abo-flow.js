// Web-Verkauf Ultra mit nachgebautem Stripe. Build mit EXPO_PUBLIC_WEB_SALES=1, dann: node e2e/serve.js dist & node e2e/abo-flow.js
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
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/plus');
  await page.getByRole('button', { name: 'Ultra abonnieren' }).click();
  await page.waitForTimeout(2000);
  ok(page.url().includes('/abo'), 'Plus-Seite führt zum Abo');
  let t = await body();
  ok(/verlängert sich automatisch/.test(t) && /Jederzeit auf das Ende der Laufzeit kündbar/.test(t), 'Vor dem Kauf: Verlängerung und Kündigung klar');
  await page.getByRole('button', { name: 'CHF 79 pro Jahr' }).click();
  ok(/CHF 79 pro Jahr, verlängert/.test(await body()), 'Jahr gewählt');
  await page.getByRole('button', { name: 'Kostenpflichtig abonnieren' }).click();
  await page.waitForTimeout(1500);
  ok(db.checkouts?.[0]?.billing === 'year' && db.checkouts[0].product === 'ultra', 'Bezahlseite für Ultra, Jahr geöffnet');
  ok(/Deine Zahlung wird bestätigt/.test(await body()), 'Zurück: Zahlung wird bestätigt');
  await page.waitForTimeout(5000);
  t = await body();
  ok(/Ultra ist aktiv/.test(t) && /Du bezahlst das Abo/.test(t), 'Nach der Meldung von Stripe: Ultra aktiv');
  ok(await page.getByRole('button', { name: 'Abo verwalten' }).count() === 1, 'Zahlende Person sieht «Abo verwalten»');

  // Andere Person: sieht, wer bezahlt, kann nicht verwalten
  db.subscription = { ...db.subscription, mine: false, payer: 'Ben' };
  await go('/abo');
  t = await body();
  ok(/Ben bezahlt das Abo/.test(t) && (await page.getByRole('button', { name: 'Abo verwalten' }).count()) === 0, 'Andere sehen nur, wer bezahlt');

  // Gekündigt
  db.subscription = { ...db.subscription, mine: true, cancel_at_period_end: true };
  await go('/abo');
  ok(/Gekündigt\. Ultra läuft noch bis/.test(await body()), 'Gekündigt: läuft bis Datum');

  // Abgebrochen
  db.subscription = null;
  await go('/abo?kauf=abbruch');
  ok(/Kein Abo abgeschlossen, es wurde nichts abgebucht/.test(await body()), 'Abbruch erklärt');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

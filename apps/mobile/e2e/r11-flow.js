// Nutzertest R11: WG teilt Kosten. Ausgaben nur für eine Person (E40/E41), Ausgleich erhalten (E42).
// Ablauf: node e2e/serve.js dist & node e2e/r11-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const today = new Date().toISOString().slice(0, 10);
  const HH = db.households[0].id;
  const ex = (id, title, amount, paid_by, category) => ({ id, household_id: HH, title, category, amount, spent_on: today, paid_by, split_mode: 'equal', shop: null, receipt_path: null, recurring_id: null, project_expense_id: null, created_at: new Date().toISOString() });
  db.household_expenses.push(ex('e1', 'Wocheneinkauf', 84.6, 'm-ben', 'groceries'), ex('e2', 'Pizza', 30, 'm-ben', 'leisure'));
  db.expense_shares.push(
    { expense_id: 'e1', household_id: HH, member_id: 'm-anna', amount: 42.3 },
    { expense_id: 'e1', household_id: HH, member_id: 'm-ben', amount: 42.3 },
    { expense_id: 'e2', household_id: HH, member_id: 'm-ben', amount: 30 },
  );
  db.settlements.push({ id: 's1', household_id: HH, from_member: 'm-ben', to_member: 'm-anna', amount: 12.8, month: today.slice(0, 7) + '-01', settled_on: today });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/savings');
  await page.getByRole('button', { name: /^Ausgaben / }).locator('visible=true').first().click(); await page.waitForTimeout(400);
  const t = await body();
  ok(/84\.60/.test(t) && /Dazu CHF 30\.00 nur für einzelne Personen/.test(t), 'E40: gemeinsam 84.60, Pizza separat');
  ok(/nur für Ben/.test(t), 'E41: Zeile zeigt «nur für Ben»');
  ok(/Ben hat dir CHF 12\.80 geschickt/.test(t), 'E42: Hinweis zum erhaltenen Ausgleich');

  await go('/kasse/month');
  const m = await body();
  ok(/Ausgaben nach Kategorie \(CHF 84\.60\)/.test(m) && /Dazu CHF 30\.00 nur für einzelne Personen/.test(m), 'E40: Monatsabschluss trennt gemeinsam und einzeln');

  ok(!/(?<!Bezahlt )CHF 114\.60/.test(m), 'E43: Fix/Variabel ohne Einzelausgaben (keine zweite Summe)');
  // R11 E44: Konto ist schon weg, die Funktion meldet trotzdem einen Fehler (401): als gelöscht behandeln
  page.on('dialog', (d) => d.accept());
  await page.route('**/functions/v1/delete-account', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"Nicht angemeldet"}' }));
  await page.route('**/auth/v1/user', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }));
  await go('/delete-account');
  await page.getByLabel(/Zum Bestätigen/).fill('LÖSCHEN');
  await page.getByRole('button', { name: 'Konto löschen', exact: true }).locator('visible=true').last().click();
  await page.waitForTimeout(3000);
  ok(page.url().includes('/sign-in') && !/nicht geklappt/.test(await body()), 'E44: bereits gelöschtes Konto landet bei der Anmeldung, ohne Fehler');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

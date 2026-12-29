// Auftrag 14 (spec 14): Haushaltskasse. Ablauf: node e2e/serve.js dist & node e2e/kasse-flow.js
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
  const body = () => page.locator('body').innerText();

  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  const tile = page.getByRole('button', { name: /^Finanzen:/ });
  ok(await tile.isVisible(), 'Start: Kachel heisst «Finanzen»');
  await tile.click(); await page.waitForTimeout(2000);
  ok(await V(/^Ausgaben /).isVisible() && /CHF 0\.00/.test(await body()), 'Finanzen ohne gemeinsame Kasse: Ausgaben des Monats statt Kassenstand');

  ok(!(await V('Monatliche Einzahlung').isVisible()), 'Seltenes steht erst unter «Mehr»');

  // K1: Einzahlung nach Anteil 60/40
  await page.getByRole('button', { name: 'Mehr', exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(500);
  await V('Monatliche Einzahlung').click(); await page.waitForTimeout(1500);
  await V('Nach Anteil, z. B. 60/40').click();
  await page.getByLabel('Gesamt pro Monat (CHF)').fill('2000');
  await page.getByLabel('Anteil Anna in %').fill('60');
  await page.getByLabel('Anteil Ben in %').fill('40');
  ok(await V('Anna: CHF 1’200.00 · Ben: CHF 800.00').isVisible(), 'Anteil 60/40 wird in Beträge umgerechnet');
  await page.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok(db.cash_plans.length === 2 && db.cash_plans.find((p) => p.member_id === 'm-anna').amount === 1200, 'Plan gespeichert');

  // Erinnerung und Bestätigung
  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  ok(await V(/Einzahlung (Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)/).isVisible(), 'Heute erinnert an die Einzahlung');
  await page.getByRole('button', { name: 'Eingezahlt' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok(db.cash_deposits.length === 1 && db.cash_deposits[0].amount === 1200 && /-01$/.test(db.cash_deposits[0].month), 'Einzahlung mit einem Tipp bestätigt');

  // K2: Ausgabe aus der Kasse und privat bezahlt
  await page.goto(APP + '/kasse/expense'); await page.waitForTimeout(2000);
  await page.getByLabel('Betrag in CHF').fill('90');
  await page.getByLabel('Wofür?').fill('Migros');
  ok(await V('Anna: CHF 45.00 · Ben: CHF 45.00').isVisible(), 'Vorschau der Aufteilung');
  await page.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok(db.household_expenses.length === 1 && db.household_expenses[0].paid_by === null && db.expense_shares.length === 2, 'Ausgabe aus der Kasse gespeichert');

  await page.goto(APP + '/kasse/expense'); await page.waitForTimeout(2000);
  await page.getByLabel('Betrag in CHF').fill('60');
  await page.getByLabel('Wofür?').fill('Strom');
  await V('⚡ Energie').click();
  await page.getByRole('button', { name: 'Ben', exact: true }).first().click();
  await V('Anders').click();
  await page.getByLabel('Anna in %').fill('70');
  await page.getByLabel('Ben in %').fill('20');
  ok(await V('Die Prozente müssen zusammen 100 ergeben.').isVisible(), 'Prozente werden geprüft');
  await page.getByLabel('Ben in %').fill('30');
  await page.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  const strom = db.household_expenses.find((e) => e.title === 'Strom');
  ok(strom && strom.paid_by === 'm-ben' && strom.category === 'energy' && db.expense_shares.find((s) => s.expense_id === strom.id && s.member_id === 'm-anna').amount === 42, 'Privat von Ben bezahlt, 70/30 aufgeteilt');

  // K4: Bilanz
  await page.goto(APP + '/savings'); await page.waitForTimeout(2500);
  ok(await V('Ben gibt dir noch').isVisible(), 'Ganz oben: wer gibt wem wie viel');
  await page.getByRole('button', { name: 'Mehr', exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(500);
  const t = await body();
  ok(/CHF 1’110\.00/.test(t), 'Kassenstand 1200 − 90 = 1110');
  ok(/gleicht CHF 3\.00 aus/.test(t) && /bekommt CHF 3\.00/.test(t) && !/schuld/i.test(t), 'Bilanz neutral: Ben gleicht 3 aus, Anna bekommt 3');
  await page.screenshot({ path: '/tmp/kasse.png' });

  // K5: Monatsabschluss
  await V('Monatsbilanz').click(); await page.waitForTimeout(2000);
  ok(await V('Ben gibt dir noch CHF 3.00').isVisible(), 'Ausgleichsvorschlag mit einer Zahlung');
  ok(await V('🛒 Lebensmittel').isVisible() && await V('⚡ Energie').isVisible(), 'Ausgaben nach Kategorie');
  await page.screenshot({ path: '/tmp/kasse-monat.png' });
  await page.getByRole('button', { name: 'Geld erhalten' }).locator('visible=true').click();
  await page.getByRole('button', { name: 'Eingang bestätigen' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok(db.settlements.length === 1 && db.settlements[0].from_member === 'm-ben' && db.settlements[0].amount === 3, 'Eingang bestätigt');
  ok(await V('🎉 Alles ausgeglichen').isVisible(), 'Danach ist alles ausgeglichen');

  // K6: nach dem Einkauf
  await page.goto(APP + '/shopping'); await page.waitForTimeout(2500);
  for (const n of ['Milch', 'Brot', 'Eier', 'Äpfel', 'WC-Papier']) { await page.getByRole('checkbox', { name: n }).locator('visible=true').first().click(); await page.waitForTimeout(400); }
  await page.waitForTimeout(800);
  ok(await V('Einkauf erledigt. Betrag erfassen?').isVisible(), 'Nach dem Einkauf: «Betrag erfassen?»');
  // R16 E59: Neues auf der Liste, dann ist der Einkauf nicht erledigt
  const neu = page.getByRole('textbox', { name: 'Hinzufügen' }).locator('visible=true').first();
  await neu.fill('Senf'); await neu.press('Enter'); await page.waitForTimeout(1200);
  ok(!(await V('Einkauf erledigt. Betrag erfassen?').isVisible()), 'E59: Frage verschwindet, sobald wieder etwas offen ist');
  await page.getByRole('checkbox', { name: 'Senf' }).locator('visible=true').first().click(); await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Betrag erfassen' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok((await page.getByLabel('Wofür?').inputValue()) === 'Einkauf', 'Ausgabe ist mit «Einkauf» vorausgefüllt');

  // R14 E56: ein Tipp für die übliche Aufteilung wie die Einzahlung (60/40)
  await page.getByLabel('Betrag in CHF').fill('100');
  await V('Wie die Einzahlung: Anna 60 % · Ben 40 %').click();
  ok(await V('Anna: CHF 60.00 · Ben: CHF 40.00').isVisible(), 'E56: Aufteilung wie die Einzahlung');

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

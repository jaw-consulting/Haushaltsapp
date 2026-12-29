// spec 37: Aufteilen, Geld fordern, Teilzahlung, Monatsbilanz. Ablauf: node e2e/serve.js dist & node e2e/geld-flow.js [Bilderordner]
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const OUT = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const errors = [];
  const [anna, ben] = await Promise.all(db.users.map((u) => loggedInPage(browser, db, u, { ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' })));
  [anna, ben].forEach((p) => p.on('pageerror', (e) => errors.push(e.message)));
  const V = (p, t) => p.getByText(t).locator('visible=true').first();
  const B = (p, name) => p.getByRole('button', { name, exact: true }).locator('visible=true').first();
  const has = async (p, t) => V(p, t).waitFor({ timeout: 6000 }).then(() => true, () => false);
  const shot = (p, n) => (OUT ? p.screenshot({ path: `${OUT}/${n}.png` }) : null);
  const go = async (p, r) => { await p.goto(APP + r); await p.waitForTimeout(1500); };

  // Halb/halb
  await go(anna, '/kasse/expense');
  await anna.getByLabel('Betrag in CHF').fill('90');
  await anna.getByLabel('Wofür?').fill('Wocheneinkauf');
  ok(await has(anna, 'Anna: CHF 45.00 · Ben: CHF 45.00'), 'Halb/halb ist vorgewählt');
  await B(anna, 'Speichern').click(); await anna.waitForTimeout(800);

  // Eine Person zahlt alles
  await go(anna, '/kasse/expense');
  await anna.getByLabel('Betrag in CHF').fill('60');
  await anna.getByLabel('Wofür?').fill('Pizzaabend');
  await V(anna, '🎁 Eine Person zahlt alles').click();
  ok(await has(anna, /Niemand muss etwas zurückzahlen.*Anna spendiert/), 'Wer bezahlt hat, ist vorgewählt');
  await V(anna, '🎁 Eine Person zahlt alles').scrollIntoViewIfNeeded();
  await shot(anna, '1-aufteilen');
  await B(anna, 'Speichern').click(); await anna.waitForTimeout(800);
  const pizza = db.household_expenses.find((e) => e.title === 'Pizzaabend');
  ok(pizza?.split_mode === 'treat' && db.expense_shares.filter((s) => s.expense_id === pizza.id).length === 1, 'als spendiert gespeichert');
  await go(anna, `/kasse/expense?id=${pizza.id}`);
  ok(await has(anna, /Niemand muss etwas zurückzahlen/), 'Beim Bearbeiten bleibt «zahlt alles» gewählt');

  // Fordern
  await go(anna, '/savings');
  const amount = (p, chf) => has(p, new RegExp(`^CHF ${chf.replace('.', '\\.')}$`));
  ok((await has(anna, 'Ben gibt dir noch')) && (await amount(anna, '45.00')), 'Kasse: Ben gibt noch 45, die Pizza zählt nicht');
  await V(anna, /^Ausgaben /).click();
  ok(await has(anna, /spendiert von Anna/), 'Liste zeigt «spendiert von Anna»');
  await V(anna, 'Ben gibt dir noch').scrollIntoViewIfNeeded();
  await shot(anna, '2-kasse');
  await B(anna, 'Geld fordern').click();
  ok(await has(anna, '💸 Angefragt bei Ben: CHF 45.00'), 'Mit einem Tipp gefordert');
  ok((await anna.getByRole('button', { name: 'Geld fordern', exact: true }).locator('visible=true').count()) === 0, 'Nicht doppelt forderbar');

  // Neuer Betrag
  await go(anna, '/kasse/request');
  await anna.getByLabel('Betrag in CHF').fill('20');
  await anna.getByLabel('Wofür?').fill('Kinobillett');
  await shot(anna, '3-fordern');
  await B(anna, 'CHF 20.00 fordern').click(); await anna.waitForTimeout(800);
  ok(db.money_requests.length === 2, 'Neuer Betrag gefordert');

  // Ben sieht und bezahlt
  await go(ben, '/');
  ok(await has(ben, 'Anna bittet dich um CHF 45.00'), 'Start: Ben sieht die Forderung');
  await shot(ben, '4-start-ben');
  await V(ben, 'Anna bittet dich um CHF 45.00').click(); await ben.waitForTimeout(1200);
  ok(await has(ben, '💸 Anna bittet dich um CHF 20.00'), 'Kasse: beide Forderungen');
  await shot(ben, '5-kasse-ben');
  await B(ben, 'Ich habe bezahlt').click();
  ok(await has(ben, 'CHF 45.00 unterwegs, wartet auf Anna'), 'Ben meldet bezahlt');
  ok(!(await has(ben, 'Anna bestätigt noch, dass es angekommen ist.')), 'keine doppelte Zeile «bestätigt noch»');
  ok(db.settlements.length === 0, 'Gebucht wird erst nach der Bestätigung');
  // Runde 23 E67/E68: eine Zahl oben, Bezahltes als «unterwegs»
  ok(await has(ben, 'Du gibst Anna noch'), 'E67: oben steht, was Ben insgesamt gibt');
  ok(await has(ben, 'davon CHF 20.00 für «Kinobillett»') && (await has(ben, 'CHF 45.00 unterwegs, wartet auf Anna')), 'E67/E68: Anfrage und Unterwegs darunter');
  await B(ben, 'Mehr').click();
  ok(await has(ben, /gleicht CHF [\d.’]+ aus, CHF 45\.00 unterwegs/), 'E68: Ausgleich zeigt «unterwegs»');
  await shot(ben, '5b-eine-zahl');
  await B(ben, 'Stimmt nicht').click(); await ben.waitForTimeout(800);
  ok(!db.household_expenses.some((e) => e.title === 'Kinobillett'), 'Stimmt nicht: Betrag ist wieder weg');

  // Anna bestätigt eine Teilzahlung
  await go(anna, '/');
  ok(await has(anna, 'Ben hat dir CHF 45.00 überwiesen. Angekommen?'), 'Start: Anna wird gefragt');
  await go(anna, '/savings');
  ok(await has(anna, 'Ben ist mit «Kinobillett» nicht einverstanden.'), 'Anna sieht «nicht einverstanden»');
  await B(anna, 'Verstanden').click(); await anna.waitForTimeout(600);
  await anna.getByLabel('Erhaltener Betrag in CHF').fill('30');
  ok(await has(anna, 'Teilzahlung: CHF 15.00 bleiben offen.'), 'Teilzahlung wird erklärt');
  await shot(anna, '6-teilzahlung');
  await B(anna, 'Eingang bestätigen').click();
  ok(await has(anna, 'CHF 30.00 sind schon da, es fehlen noch CHF 15.00.'), 'Rest bleibt offen');
  ok(db.settlements.length === 1 && db.settlements[0].amount === 30, 'Teilzahlung gebucht');
  await shot(anna, '7-rest-offen');

  // Bilanz aus Sicht von Ben
  await go(ben, '/kasse/month');
  ok(await has(ben, 'Du gibst Anna noch CHF 15.00') && (await has(ben, 'Schon angefragt.')), 'Bilanz: wer gibt wem noch wie viel');
  ok(await has(ben, 'Anna hat CHF 60.00 für alle übernommen'), 'Bilanz zeigt die Grosszügigkeit');
  await shot(ben, '8-bilanz');
  await B(ben, 'Danke sagen').click();
  ok(await ben.waitForURL(/thanks/, { timeout: 5000 }).then(() => true, () => false), 'Danke sagen öffnet Danke');

  // Am 1. des nächsten Monats: Hinweis auf Start
  const n = new Date(); const next = new Date(n.getFullYear(), n.getMonth() + 1, 1, 9, 30);
  await ben.clock.setFixedTime(next);
  await go(ben, '/');
  ok(await has(ben, /^Die Bilanz für .* ist da$/), 'Am 1.: Bilanz auf Start');
  await shot(ben, '9-start-bilanz');
  await V(ben, /^Die Bilanz für .* ist da$/).click(); await ben.waitForTimeout(1500);
  ok(await has(ben, 'Anna hat CHF 60.00 für alle übernommen'), 'öffnet den vergangenen Monat');
  await go(ben, '/');
  ok(!(await V(ben, /^Die Bilanz für .* ist da$/).isVisible()), 'Nach dem Ansehen ist der Hinweis weg');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

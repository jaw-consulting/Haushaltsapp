// Auftrag 20 (Fixkosten) und 21 (Auto). Ablauf: node e2e/serve.js dist & node e2e/auto-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const OUT = process.env.OUT || '/tmp/auto';

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const db = seed();
  db.households[0].enabled_modules = ['car', 'chores', 'renovation', 'savings'];
  db.households[0].plus_until = '2000-01-01'; // Fixkosten und Auto müssen ohne Plus gehen
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], deviceScaleFactor: 2, colorScheme: process.env.DARK ? 'dark' : 'light' });
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();
  const body = () => page.locator('body').innerText();
  const save = async () => { await page.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await page.waitForTimeout(1500); };

  // ---------- Fixkosten ----------
  await page.goto(APP + '/savings'); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Mehr', exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(500);
  ok(await page.getByRole('button', { name: /^Fixkosten erfassen/ }).locator('visible=true').first().isVisible(), 'Kasse zeigt die Zeile «Fixkosten» unter dem Kassenstand');
  await page.screenshot({ path: `${OUT}/kasse-fixkosten-leer.png` });
  await page.getByRole('button', { name: /^Fixkosten erfassen/ }).locator('visible=true').first().click(); await page.waitForTimeout(1500);
  ok(!/Haushalt Plus/.test(await body()), 'Fixkosten ohne Plus-Hinweis');
  await V('Serafe', { exact: true }).click(); await page.waitForTimeout(500);
  ok((await page.getByLabel('Betrag in CHF').inputValue()) === '312', 'Serafe mit CHF 312 vorausgefüllt');
  await save();
  const serafe = db.recurring_expenses.find((r) => r.title === 'Serafe');
  ok(serafe && serafe.every_months === 12 && serafe.category === 'fees', 'Serafe jährlich, Abgaben & Gebühren');

  await V('Strom', { exact: true }).click(); await page.waitForTimeout(500);
  await page.getByLabel('Ungefährer Betrag in CHF').fill('240');
  await page.getByRole('tab', { name: 'In Prozent' }).locator('visible=true').click();
  await page.getByLabel('Anna in %').fill('60');
  await page.getByLabel('Ben in %').fill('30');
  ok(await V('Die Prozente müssen zusammen 100 ergeben.').isVisible(), 'Prozente werden geprüft');
  await page.getByLabel('Ben in %').fill('40');
  ok(await V('Anna: CHF 144.00 · Ben: CHF 96.00').isVisible(), 'Vorschau 60/40');
  await save();
  const strom = db.recurring_expenses.find((r) => r.title === 'Strom');
  ok(strom && strom.split_mode === 'percent' && strom.ask_amount && strom.split.length === 2, 'Strom 60/40, fragt nach Betrag');
  await page.reload(); await page.waitForTimeout(2500);
  ok(await V('CHF 106.00').isVisible(), 'Fixkosten pro Monat: 312/12 + 240/3 = 106');
  await page.screenshot({ path: `${OUT}/fixkosten.png` });

  await page.goto(APP + '/savings'); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Mehr', exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(500);
  ok(/CHF 106\.00 pro Monat/.test(await body()) && /Serafe/.test(await body()), 'Kasse zeigt Fixkosten pro Monat und nächste Fälligkeiten');
  await page.screenshot({ path: `${OUT}/kasse-fixkosten.png` });

  // Nutzertest R2 E12/E13: WG-Miete in festen Beträgen, fällig am Monatsersten
  await page.goto(APP + '/kasse/recurring'); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Neue Fixkosten' }).locator('visible=true').click(); await page.waitForTimeout(500);
  await page.getByLabel('Was?').fill('Miete Zimmer');
  await page.getByLabel('Betrag in CHF').fill("2'400");
  await page.getByRole('tab', { name: 'In Beträgen' }).locator('visible=true').click();
  await page.getByLabel('Anna in CHF').fill('1300');
  await page.getByLabel('Ben in CHF').fill('1000');
  ok(/Die Beträge müssen zusammen CHF 2.?400.00 ergeben/.test(await body()), 'Beträge werden geprüft');
  await page.getByLabel('Ben in CHF').fill('1100');
  ok(/Anna: CHF 1.?300\.00 · Ben: CHF 1.?100\.00/.test(await body()), 'Vorschau in Beträgen');
  await save();
  const miete = db.recurring_expenses.find((r) => r.title === 'Miete Zimmer');
  ok(miete && miete.split_mode === 'amount' && miete.split.map((x) => x.value).join('/') === '1300/1100', 'Miete in Beträgen gespeichert');
  ok(miete && miete.next_on.endsWith('-01'), 'Neue Fixkosten fällig am Monatsersten');

  // ---------- Auto ----------
  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  // Auto liegt im Bereich Finanzen (Rad auf Start)
  await page.getByRole('button', { name: /^Finanzen:/ }).click(); await page.waitForTimeout(2000);
  const autoTab = page.getByText('Auto', { exact: true }).locator('visible=true').first();
  ok(await autoTab.isVisible(), 'Finanzen: Bereich «Auto»');
  await autoTab.click(); await page.waitForTimeout(2000);
  ok(await V('Autokosten im Griff').isVisible(), 'Auto: leerer Zustand mit Erklärung');
  await page.screenshot({ path: `${OUT}/auto-leer.png` });
  await page.getByRole('button', { name: 'Fahrzeug hinzufügen' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  await page.getByLabel('Name', { exact: true }).fill('Zoe');
  await page.getByLabel('Budget pro Monat in CHF (optional)').fill('150');
  ok((await page.getByLabel('Strompreis zuhause in Rp./kWh').inputValue()) === '27', 'Strompreis-Vorschlag 27 Rp./kWh');
  await page.getByRole('switch', { name: /Gemeinsames Auto/ }).locator('visible=true').click().catch(async () => { await V('Gemeinsames Auto: Kosten auch in der Haushaltskasse').click(); });
  await save();
  const zoe = db.vehicles.find((v) => v.name === 'Zoe');
  ok(zoe && zoe.drive === 'electric' && Number(zoe.home_kwh_price) === 0.27 && zoe.monthly_budget === 150, 'Elektroauto mit Budget und Strompreis');
  ok(zoe && zoe.share_to_kasse === true, 'Gemeinsames Auto: bucht in die Kasse');

  // Laden zuhause: Betrag aus kWh
  await page.goto(APP + `/auto/cost?vehicle=${zoe.id}`); await page.waitForTimeout(2000);
  await page.getByLabel('Geladen in kWh').fill('40');
  ok((await page.getByLabel('Betrag in CHF').inputValue()) === '10.80', 'Laden zuhause: 40 kWh × 27 Rp. = 10.80');
  await save();
  // Laden auswärts, geschäftlich
  await page.goto(APP + `/auto/cost?vehicle=${zoe.id}`); await page.waitForTimeout(2000);
  await page.getByRole('tab', { name: 'Auswärts' }).locator('visible=true').click();
  await page.getByLabel('Geladen in kWh').fill('50');
  await page.getByLabel('Betrag in CHF').fill('24.50');
  ok(await V('Das sind 49 Rp./kWh.').isVisible(), 'Laden auswärts: Preis pro kWh');
  await page.getByRole('switch', { name: 'Geschäftlich' }).locator('visible=true').click();
  await page.getByLabel('Notiz (optional)').fill('Kunde Bern');
  await save();
  // Service, sprengt das Budget
  await page.goto(APP + `/auto/cost?vehicle=${zoe.id}`); await page.waitForTimeout(2000);
  await V('Service & Reparatur', { exact: true }).click();
  await page.getByLabel('Betrag in CHF').fill('180');
  await save();
  ok(db.vehicle_costs.length === 3 && db.vehicle_costs.some((c) => c.charge_place === 'away' && c.business && c.kwh === 50), 'Drei Autokosten gespeichert, auswärts geschäftlich');
  ok(db.household_expenses.filter((e) => e.category === 'mobility').length === 3, 'Gemeinsames Auto: alle drei auch in der Kasse');

  // Fahrtenbuch
  await page.goto(APP + `/auto/trip?vehicle=${zoe.id}`); await page.waitForTimeout(2000);
  await page.getByLabel('Zweck').fill('Kunde Bern');
  await page.getByLabel('Distanz in km').fill('84.5');
  await save();
  ok(db.vehicle_trips.length === 1 && db.vehicle_trips[0].business, 'Geschäftsfahrt erfasst');

  await page.goto(APP + '/savings?tab=auto'); await page.waitForTimeout(2500);
  const t = await body();
  ok(/CHF 215\.30/.test(t), 'Monat: 10.80 + 24.50 + 180 = 215.30');
  ok(/Budget CHF 150\.00 um CHF 65\.30 überschritten/.test(t), 'Budget überschritten wird angezeigt');
  ok(/Zuhause: 40 kWh/.test(t) && /Auswärts: 50 kWh/.test(t) && /44 % zuhause geladen/.test(t), 'Laden zuhause/auswärts getrennt');
  ok(/84\.5 km geschäftlich/.test(t), 'Geschäftliche km im Monat');
  await page.screenshot({ path: `${OUT}/auto-monat.png`, fullPage: true });

  // Verbrenner daneben
  await page.goto(APP + '/auto/vehicle'); await page.waitForTimeout(1500);
  await page.getByLabel('Name', { exact: true }).fill('Golf');
  await V('Diesel', { exact: true }).click();
  ok(!(await page.getByLabel('Strompreis zuhause in Rp./kWh').count()), 'Diesel: kein Strompreis');
  await save();
  const golf = db.vehicles.find((v) => v.name === 'Golf');
  await page.goto(APP + `/auto/cost?vehicle=${golf.id}`); await page.waitForTimeout(2000);
  ok(!(await page.getByLabel('Geladen in kWh').count()), 'Diesel: Tanken statt Laden');
  await page.getByLabel('Liter (optional)').fill('45');
  await page.getByLabel('Betrag in CHF').fill('85.40');
  await save();
  ok(db.vehicle_costs.some((c) => c.vehicle_id === golf.id && c.liters === 45 && c.charge_place === null), 'Tanken mit Litern gespeichert');
  ok(db.household_expenses.filter((e) => e.category === 'mobility').length === 3, 'Privates Auto bleibt aus der Kasse');

  // Export braucht Plus
  await page.goto(APP + '/savings?tab=auto'); await page.waitForTimeout(2500);
  ok(await V('Export für Steuern und Spesen (Plus)').isVisible(), 'Export ist als Plus gekennzeichnet');

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

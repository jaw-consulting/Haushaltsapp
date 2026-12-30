// Testkunden Runde 23, Wunsch 1: Menüplan der Woche, Zutaten mit einem Tipp auf die Einkaufsliste.
// Ablauf: node e2e/serve.js dist & node e2e/menueplan-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], timezoneId: 'Europe/Zurich' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const V = (t) => page.getByText(t).locator('visible=true').first();
  const B = (n, o = {}) => page.getByRole('button', { name: n, ...o }).locator('visible=true').first();
  const shot = async (n) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };
  const openTitles = () => db.shopping_items.filter((i) => !i.checked_at && !i.list_id).map((i) => i.title.toLowerCase());

  // Einstieg im Einkauf
  await page.goto(APP + '/shopping'); await page.waitForTimeout(2200);
  ok(await V('Menüplan der Woche').isVisible(), 'Einkauf: Eintrag «Menüplan der Woche»');
  await V('Menüplan der Woche').click(); await page.waitForTimeout(1500);
  ok(new URL(page.url()).pathname === '/menu', 'öffnet den Menüplan');
  ok(await V('Noch nichts geplant').isVisible(), 'leere Woche');
  await shot('menu-1-leer');

  // Gericht für heute mit Zutaten
  await V('Heute').click(); await page.waitForTimeout(1200);
  await page.getByRole('textbox', { name: 'Gericht' }).fill('Spaghetti Bolognese');
  await page.getByRole('textbox', { name: 'Zutaten' }).fill('Spaghetti, Hackfleisch\nTomaten, Parmesan');
  ok(await V('4 Zutaten. Komma oder neue Zeile trennt.').isVisible(), 'zählt die Zutaten');
  await shot('menu-2-gericht');
  await B('Speichern', { exact: true }).click(); await page.waitForTimeout(1500);
  const m1 = db.meals[0];
  ok(m1 && m1.title === 'Spaghetti Bolognese' && m1.ingredients.length === 4, 'Gericht mit Zutaten gespeichert');
  ok(await V(/Heute: Spaghetti Bolognese/).isVisible(), 'steht beim heutigen Tag');

  // Morgen: früheres Gericht als Vorschlag, gleich einkaufen
  await page.goto(APP + '/meal?day=' + new Date(Date.now() + 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' })); await page.waitForTimeout(1500);
  ok(await V('Schon mal gekocht').isVisible(), 'Vorschläge aus früheren Gerichten');
  await page.getByRole('button', { name: 'Spaghetti Bolognese' }).locator('visible=true').first().click().catch(() => V('Spaghetti Bolognese').click());
  ok((await page.getByRole('textbox', { name: 'Zutaten' }).inputValue()).includes('Hackfleisch'), 'Vorschlag füllt Zutaten');
  await page.getByRole('textbox', { name: 'Gericht' }).fill('Lasagne');
  await page.getByRole('textbox', { name: 'Zutaten' }).fill('Lasagneblätter, Hackfleisch, Milch');
  await B('Speichern und Zutaten einkaufen').click(); await page.waitForTimeout(1500);
  ok(db.meals.length === 2 && openTitles().includes('lasagneblätter'), 'Speichern und einkaufen setzt Zutaten auf die Liste');

  // Alle Zutaten der Woche, nichts doppelt
  await page.goto(APP + '/menu'); await page.waitForTimeout(1500);
  const before = db.shopping_items.length;
  await B(/Alle Zutaten einkaufen/).click(); await page.waitForTimeout(1500);
  const titles = openTitles();
  ok(titles.includes('spaghetti') && titles.includes('parmesan'), 'Zutaten der Woche auf der Liste');
  ok(titles.filter((t) => t === 'hackfleisch').length === 1, 'Hackfleisch nur einmal');
  ok(await V(/Steht schon drauf: .*Lasagneblätter/).isVisible(), 'sagt, was schon draufsteht');
  ok(db.shopping_items.length - before === 3, 'nur Neues kommt dazu');
  await shot('menu-3-eingekauft');

  // Woche zeigt das Gericht
  await page.goto(APP + '/kalender'); await page.waitForTimeout(1800);
  ok(await V('Spaghetti Bolognese').isVisible(), 'Woche zeigt das Gericht');

  // Ändern und löschen
  await page.goto(APP + '/menu'); await page.waitForTimeout(1500);
  await V(/Heute: Spaghetti Bolognese/).click(); await page.waitForTimeout(1200);
  await B('Gericht löschen').click(); await page.waitForTimeout(1200);
  ok(db.meals.length === 1, 'Gericht gelöscht');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

// spec 33: Schnelle Eingabe, das Ziel der Widgets. Einkauf und To-do eintragen, Rückgängig, Fehler, Familientablet.
// Ablauf: node e2e/serve.js dist & node e2e/eintragen-flow.js   (SHOTS=ordner legt Bilder ab)
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  if (SHOTS) require('fs').mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  const V = (t) => page.getByText(t).locator('visible=true').first();
  const B = (n) => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first();
  const box = (n) => page.getByRole('textbox', { name: n }).locator('visible=true').first();
  const wait = (ms) => page.waitForTimeout(ms);
  const at = () => new URL(page.url()).pathname;
  const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
  const items = () => db.shopping_items.map((i) => i.title);

  await page.goto(APP + '/eintragen?was=einkauf'); await wait(1800);
  ok(await box('Auf die Einkaufsliste').evaluate((e) => e === document.activeElement), 'Einkauf: Eingabefeld ist gleich bereit');
  await page.keyboard.type('Butter, Milch, Rüebli'); await page.keyboard.press('Enter'); await wait(800);
  ok(items().includes('Butter') && items().includes('Rüebli') && items().filter((t) => t === 'Milch').length === 1, 'Zwei neue Produkte, Milch steht nicht doppelt');
  ok(await V('Steht schon drauf: Milch').isVisible() && (await box('Auf die Einkaufsliste').inputValue()) === '', 'Hinweis auf Doppeltes, Feld wieder leer');
  await shot('eintragen-einkauf');
  await B('Butter wieder entfernen').click(); await wait(500);
  ok(!items().includes('Butter'), 'Wieder entfernen');

  // Ohne Netz geht nichts verloren
  await page.context().route('**/rest/v1/shopping_items*', (r) => r.abort());
  await box('Auf die Einkaufsliste').fill('Käse'); await B('Fertig').click();
  // supabase-js versucht es einige Sekunden lang selbst nochmals
  await V(/Verbindung|Internet|Netz/).waitFor({ timeout: 20000 });
  ok(at() === '/eintragen' && (await box('Auf die Einkaufsliste').inputValue()) === 'Käse', 'Ohne Netz bleibt der Text stehen, «Fertig» schliesst nicht');
  await page.context().unroute('**/rest/v1/shopping_items*');
  await B('Fertig').click(); await wait(1200);
  ok(items().includes('Käse') && at() === '/', '«Fertig» trägt ein, was noch im Feld steht, und geht zurück');

  await page.goto(APP + '/eintragen?was=todo'); await wait(1800);
  await page.keyboard.type('Geschenk für Ben, blau'); await page.keyboard.press('Enter'); await wait(800);
  ok(db.todos.length === 1 && db.todos[0].title === 'Geschenk für Ben, blau' && db.todos[0].member_id === 'm-anna', 'To-do: Komma trennt nicht, gehört Anna');
  await shot('eintragen-todo');

  // Familientablet: erst fragen, dann direkt zur Eingabe
  await page.goto(APP + '/settings'); await wait(1500);
  await page.getByRole('switch', { name: 'Familientablet' }).click(); await wait(400);
  await page.goto(APP + '/eintragen?was=einkauf');
  await V('Wer bist du?').waitFor();
  await B('Ich bin Anna').click(); await wait(500);
  await B('Ohne PIN').click(); await wait(2500);
  ok(at() === '/eintragen' && await box('Auf die Einkaufsliste').isVisible(), 'Familientablet: nach der Auswahl geht die Eingabe auf');

  ok(errors.length === 0, `Keine Fehler auf der Seite ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

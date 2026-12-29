// Nutzertest R16 W4: frühere Artikel beim Tippen vorschlagen. Ablauf: node e2e/serve.js dist & node e2e/einkauf-vorschlag-flow.js
// SHOTS=<ordner> legt Bilder ab, DARK=1 dunkel
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  Object.assign(db.shopping_items[0], { note: '2 Liter, Bio' });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const by = (t) => db.shopping_items.filter((x) => x.title === t);
  const V = (t) => page.getByText(t, { exact: true }).locator('visible=true').first();
  const B = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').last();
  const tip = (t) => page.getByRole('button', { name: `${t} auf die Liste`, exact: true }).locator('visible=true');
  const field = page.getByRole('textbox', { name: 'Hinzufügen' }).locator('visible=true').first();

  await page.goto(APP + '/shopping');
  await V('Milch').waitFor();
  await field.fill('mi'); await page.waitForTimeout(300);
  ok((await tip('Milch').count()) === 0, 'Was offen auf der Liste steht, wird nicht vorgeschlagen');
  await field.fill('');

  // Einkauf erledigt und weggeräumt, danach App neu geöffnet
  for (const t of ['Milch', 'Brot']) { await page.getByRole('checkbox', { name: t }).locator('visible=true').first().click(); await page.waitForTimeout(700); }
  await B('Gekauftes entfernen').click(); await page.waitForTimeout(1000);
  ok(by('Milch').length === 0, 'Milch und Brot sind weg');
  await page.reload(); await V('Eier').waitFor();

  await field.fill('Zucker, mi'); await tip('Milch').waitFor({ timeout: 5000 });
  ok(await V('Milch · 2 Liter, Bio').isVisible(), 'Vorschlag zeigt die alte Notiz');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/vorschlag.png` });
  await tip('Milch').click(); await page.waitForTimeout(1000);
  ok(by('Milch').length === 1 && by('Milch')[0].note === '2 Liter, Bio', 'Antippen setzt Milch mit Notiz auf die Liste');
  ok((await field.inputValue()) === 'Zucker, ', 'Davor Getipptes bleibt stehen');
  await field.press('Enter'); await page.waitForTimeout(1000);
  ok(by('Zucker').length === 1, 'Rest lässt sich normal eintragen');

  await field.fill('br'); await tip('Brot').waitFor();
  await page.route('**/rest/v1/shopping_items**', (r) => (r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.fallback()));
  await tip('Brot').click(); await page.waitForTimeout(1200);
  ok((await field.inputValue()) === 'br' && by('Brot').length === 0, 'Ohne Netz: Eingabe kommt zurück');
  await page.unroute('**/rest/v1/shopping_items**');

  // Löschen vergisst (Tippfehler)
  await V('Zucker').click(); await B('Löschen').click(); await page.waitForTimeout(1000);
  await field.fill('zu'); await page.waitForTimeout(400);
  ok((await tip('Zucker').count()) === 0, 'Gelöschtes wird nicht mehr vorgeschlagen');

  await V('Online').click(); await field.fill('br'); await page.waitForTimeout(400);
  ok((await tip('Brot').count()) === 0, '«Online» schlägt nur Online-Artikel vor');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

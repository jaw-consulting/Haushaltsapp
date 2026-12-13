// Wunsch Jamal: Sonne/Mond-Knopf, Design-Einstellung, installierbare Web-App, Neuladen beim Zurückkommen.
// Ablauf: node e2e/serve.js dist & node e2e/design-app-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], colorScheme: 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  const moon = page.getByRole('button', { name: 'Dunkles Design einschalten' }).locator('visible=true').first();
  ok(await moon.isVisible(), 'Mond-Knopf oben auf Heute');
  await moon.click(); await page.waitForTimeout(400);
  ok((await bg()) === 'rgb(17, 19, 22)', 'Dunkel nach Tipp auf Mond');
  ok(await page.getByRole('button', { name: 'Helles Design einschalten' }).locator('visible=true').first().isVisible(), 'Jetzt Sonne sichtbar');

  await page.reload(); await page.waitForTimeout(2500);
  ok((await bg()) === 'rgb(17, 19, 22)', 'Wahl bleibt nach Neuladen');

  await page.goto(APP + '/settings'); await page.waitForTimeout(2000);
  const design = page.getByText('Design', { exact: true }).locator('visible=true').first();
  ok(await design.isVisible(), 'Einstellungen › Design vorhanden');
  await design.click(); await page.waitForTimeout(300); // dunkel -> wie das Gerät
  ok(await page.getByText('Wie das Gerät').locator('visible=true').first().isVisible(), 'Design: wie das Gerät');
  ok((await bg()) === 'rgb(244, 243, 239)', 'Folgt dem hellen Gerät');

  const install = page.getByText('Als App installieren').locator('visible=true').first();
  ok(await install.isVisible(), 'Einstellungen › Als App installieren');
  await install.click(); await page.waitForTimeout(1200);
  ok(await page.getByText('Zum Home-Bildschirm').locator('visible=true').first().isVisible(), 'Anleitung für iPhone');

  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
  ok(manifest.display === 'standalone' && manifest.icons.length === 3, 'Manifest: Vollbild und Symbole');
  const icon = await page.evaluate(async () => (await fetch('/icons/apple-touch-icon.png')).ok);
  ok(icon, 'Apple-Symbol vorhanden');

  // Neuladen beim Zurückkommen: Anna kommt in die App zurück
  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  const tasksReq = [];
  page.on('request', (r) => r.url().includes('/rest/v1/tasks') && tasksReq.push(r.url()));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1500);
  ok(tasksReq.length > 0, 'Lädt beim Zurückkommen frisch');

  // Sprache: Mehr › Einstellungen › Sprache › Français, App lädt neu auf Französisch
  await page.goto(APP + '/settings'); await page.waitForTimeout(2000);
  await page.getByText('Sprache', { exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(1000);
  await page.getByText('Français', { exact: true }).locator('visible=true').first().click();
  await page.waitForTimeout(3500);
  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  ok(await page.getByText('Aujourd’hui').locator('visible=true').first().isVisible(), 'Französisch nach Wechsel');
  await page.goto(APP + '/language'); await page.waitForTimeout(1500);
  await page.getByText('English', { exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(3500);
  await page.goto(APP + '/'); await page.waitForTimeout(2500);
  ok(await page.getByText('Today').locator('visible=true').first().isVisible(), 'Englisch nach Wechsel');
  await page.evaluate(() => localStorage.removeItem('pref:lang'));

  ok(errors.length === 0, 'Keine Fehler im Browser' + (errors.length ? ': ' + errors[0] : ''));
  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

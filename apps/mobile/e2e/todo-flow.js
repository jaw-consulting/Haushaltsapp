// spec 26: private To-do-Liste. Aufschreiben, abhaken, um einen Gefallen bitten, antworten, für jemanden erledigen.
// Ablauf: node e2e/serve.js dist & node e2e/todo-flow.js   (SHOTS=ordner legt Bilder ab)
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
  const [anna, ben] = await Promise.all([
    loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] }),
    loggedInPage(browser, db, db.users[1], { ...devices['iPhone 13'] }),
  ]);
  const errors = [];
  for (const p of [anna, ben]) p.on('pageerror', (e) => errors.push(e.message));
  const V = (p, t, o) => p.getByText(t, o).locator('visible=true').first();
  const B = (p, name, o) => p.getByRole('button', { name, ...o }).locator('visible=true').first();
  const box = (p, name) => p.getByRole('checkbox', { name }).locator('visible=true').first();
  const go = async (p, r) => { await p.goto(APP + r); await p.waitForTimeout(1800); };
  const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
  const add = async (p, text) => { await p.getByRole('textbox', { name: 'Neues To-do' }).fill(text); await p.keyboard.press('Enter'); await p.waitForTimeout(600); };
  const todo = (title) => db.todos.find((t) => t.title === title);

  // Rad -> To-do, aufschreiben
  await B(anna, /^To-do:/).click(); await anna.waitForTimeout(1200);
  ok(new URL(anna.url()).pathname === '/todo', 'Rad: Segment «To-do» öffnet die Liste');
  ok(await V(anna, 'Privat, nur du siehst diese Liste').isVisible() && await V(anna, 'Kopf frei').isVisible(), 'Leere Liste sagt, dass sie privat ist');
  await shot(anna, '2-leer');
  for (const t of ['Zahnarzt anrufen', 'Geschenk für Ben, blau', 'Paket zur Post bringen']) await add(anna, t);
  ok(db.todos.length === 3 && todo('Geschenk für Ben, blau')?.member_id === 'm-anna', 'Drei To-dos, Komma trennt nicht');

  // Ben sieht nichts davon
  await go(ben, '/todo');
  ok(await V(ben, 'Kopf frei').isVisible() && !(await V(ben, 'Zahnarzt anrufen').isVisible()), 'Ben sieht Annas To-dos nicht');

  // Abhaken und Rückgängig
  await box(anna, 'Zahnarzt anrufen erledigt').click(); await anna.waitForTimeout(700);
  ok(!!todo('Zahnarzt anrufen').done_at && await V(anna, 'Erledigt (1)').isVisible(), 'Abhaken');
  await B(anna, 'Rückgängig').click(); await anna.waitForTimeout(700);
  ok(!todo('Zahnarzt anrufen').done_at, 'Rückgängig');

  // Gefallen: nur Personen mit Login zur Wahl
  await B(anna, 'Um Gefallen bitten: Paket zur Post bringen').click(); await anna.waitForTimeout(600);
  ok(await B(anna, 'Ben', { exact: true }).isVisible() && !(await B(anna, 'Lia', { exact: true }).isVisible()), 'Zur Wahl steht Ben, nicht das Kind ohne Login');
  await shot(anna, '4-gefallen-bitten');
  await B(anna, 'Ben', { exact: true }).click(); await anna.waitForTimeout(900);
  ok(todo('Paket zur Post bringen').favor_status === 'asked' && await B(anna, /Paket zur Post bringen, Ben ist gefragt/).isVisible(), 'Anfrage an Ben, Anna sieht den Stand');
  await anna.waitForTimeout(5500);
  await shot(anna, '3-liste');

  // Ben: Hinweis auf dem Start, ablehnen
  await go(ben, '/');
  ok(await V(ben, 'Anna bittet dich um einen Gefallen: Paket zur Post bringen').isVisible(), 'Ben sieht die Bitte auf dem Start');
  await shot(ben, '5-start-ben');
  await V(ben, 'Anna bittet dich um einen Gefallen: Paket zur Post bringen').click(); await ben.waitForTimeout(1200);
  await shot(ben, '6-anfrage');
  await B(ben, 'Geht gerade nicht').click(); await ben.waitForTimeout(800);
  ok(todo('Paket zur Post bringen').favor_status === 'declined' && !(await V(ben, 'Paket zur Post bringen').isVisible()), 'Ablehnen: bei Ben weg');
  await go(anna, '/todo');
  ok(await V(anna, 'Ben kann gerade nicht').isVisible(), 'Anna sieht die Absage');

  // Nochmals fragen, zusagen, erledigen
  await B(anna, 'Um Gefallen bitten: Paket zur Post bringen').click(); await anna.waitForTimeout(500);
  await B(anna, 'Ben', { exact: true }).click(); await anna.waitForTimeout(700);
  await go(ben, '/todo');
  await B(ben, 'Mache ich').click(); await ben.waitForTimeout(800);
  ok(await V(ben, 'Gefallen für Anna').isVisible(), 'Zugesagt: steht auf Bens Liste');
  await shot(ben, '8-gefallen-fuer-andere');
  await go(anna, '/');
  ok(await B(anna, 'To-do: 2 offen, nur für dich').isVisible(), 'Übernommenes zählt bei Anna nicht mehr');
  await shot(anna, '1-start');
  await box(ben, 'Paket zur Post bringen erledigt').click(); await ben.waitForTimeout(800);
  await go(anna, '/todo');
  ok(todo('Paket zur Post bringen').done_by === 'm-ben' && await V(anna, 'Für dich erledigt').isVisible(), 'Anna sieht: für dich erledigt');
  await shot(anna, '7-fuer-dich-erledigt');
  await B(anna, /hat das für dich gemacht/).click(); await anna.waitForTimeout(1200);
  ok(new URL(anna.url()).pathname === '/thanks' && !decodeURIComponent(anna.url()).includes('Paket'), 'Danke sagen, ohne den privaten Text');

  // Ändern, löschen, zurückholen
  await go(anna, '/todo');
  await B(anna, 'Zahnarzt anrufen', { exact: true }).click(); await anna.waitForTimeout(500);
  await anna.getByRole('textbox', { name: 'Was?' }).fill('Zahnarzt für Lia anrufen');
  await B(anna, 'Speichern').click(); await anna.waitForTimeout(700);
  ok(!!todo('Zahnarzt für Lia anrufen'), 'Text ändern');
  await B(anna, 'Zahnarzt für Lia anrufen', { exact: true }).click(); await anna.waitForTimeout(500);
  await B(anna, 'Löschen').click(); await anna.waitForTimeout(700);
  ok(!todo('Zahnarzt für Lia anrufen'), 'Löschen');
  await B(anna, 'Rückgängig').click(); await anna.waitForTimeout(700);
  ok(!!todo('Zahnarzt für Lia anrufen'), 'Gelöschtes zurückholen');

  // Plus-Menü: gleich im Eingabefeld
  await go(anna, '/');
  await B(anna, 'Neu hinzufügen').click(); await anna.waitForTimeout(400);
  await anna.getByRole('menuitem', { name: 'Neues To-do' }).click(); await anna.waitForTimeout(1300);
  ok((await anna.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Neues To-do', 'Plus › Neues To-do: Cursor steht im Feld');

  // Ohne Netz geht kein Gedanke verloren
  await anna.route('**/rest/v1/todos*', (r) => (r.request().method() === 'POST' ? r.abort() : r.fallback()));
  await add(anna, 'Idee ohne Netz');
  ok((await anna.getByRole('textbox', { name: 'Neues To-do' }).inputValue()) === 'Idee ohne Netz' && await anna.getByRole('alert').isVisible(), 'Fehler: Text bleibt im Feld');

  // Single: niemand zum Fragen
  const solo = seed();
  solo.members = solo.members.filter((m) => m.id === 'm-anna'); solo.households[0].household_type = 'single';
  const p1 = await loggedInPage(browser, solo, solo.users[0], { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } });
  await p1.goto(APP + '/todo'); await p1.waitForTimeout(1800);
  await add(p1, 'Velo pumpen');
  ok(await V(p1, 'Velo pumpen').isVisible() && !(await B(p1, /Um Gefallen bitten/).isVisible()), 'Single: kein Gefallen-Knopf');

  ok(errors.length === 0, `Keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'Alles OK');
  process.exit(failed ? 1 : 0);
})();

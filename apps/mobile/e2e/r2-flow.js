// Nutzertest R2: D1 Hinweis auf Prio 2/3, E16 Abwesenheit der anderen, E17 Tage-Text.
// Ablauf: node e2e/serve.js dist & node e2e/r2-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const iso = (d) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  db.absences.push({ id: 'ab1', household_id: 'hh-1', member_id: 'm-ben', starts_on: iso(0), ends_on: iso(2), reason: 'other', created_at: new Date().toISOString() });
  Object.assign(db.tasks.find((t) => t.id === 't9'), { assignee_id: 'm-anna', stand_in_for: 'm-ben' }); // Bens Wäsche ist jetzt bei Anna
  const anna = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'] });
  const errors = [];
  anna.on('pageerror', (e) => errors.push(e.message));
  const V = (t, o) => anna.getByText(t, o).locator('visible=true').first();
  const body = () => anna.locator('body').innerText();

  // D1 (im Konzept von Jamal): die Radmitte nennt, was heute in Prio 2 und 3 noch offen ist
  await anna.getByRole('button', { name: /^Das Wichtigste:/ }).click(); await anna.waitForTimeout(1500);
  ok(await V(/^Dazu heute \d+ in Prio 2 und 3: ansehen$/).isVisible(), 'D1: Hinweis auf weitere Stufen in der Schnellübersicht');
  await anna.keyboard.press('Escape'); await anna.goto(APP + '/'); await anna.waitForTimeout(2500);
  // E16: Anna sieht, dass Ben weg ist
  ok(/Ben ist bis .+ weg\. Du übernimmst: Wäsche waschen und aufhängen\./.test(await body()), 'E16: «Ben ist bis … weg. Du übernimmst: …»');
  await anna.screenshot({ path: '/tmp/r2-start.png' });
  await V(/Ben ist bis/).click(); await anna.waitForTimeout(2000);
  ok(anna.url().includes('/absence') && (await V(/Ben: Unterwegs/).isVisible()), 'E17: Abwesenheit «Unterwegs»');
  ok(await V(/^7 Tage\. Deine Ämtli/).isVisible(), 'E17: «7 Tage» statt «Tag(e)»');

  // E23: beide weg
  db.absences.push({ id: 'ab2', household_id: 'hh-1', member_id: 'm-anna', starts_on: iso(0), ends_on: iso(1), reason: 'vacation', created_at: new Date().toISOString() });
  await anna.goto(APP + '/'); await anna.waitForTimeout(2500);
  ok(/Du und Ben seid weg\. Die Ämtli warten/.test(await body()), 'E23: beide weg, keine falsche «verteilt»-Meldung');
  db.absences.pop();

  // D5: «Person ändern» zeigt nur die Personenwahl
  await anna.goto(APP + '/task/t8'); await anna.waitForTimeout(2200);
  await anna.getByRole('button', { name: 'Person ändern' }).locator('visible=true').last().click(); await anna.waitForTimeout(500);
  ok(anna.url().includes('/task/t8') && (await V('Wer macht es?').isVisible()), 'D5: Personenwahl direkt auf der Ämtli-Seite');
  await anna.getByRole('button', { name: 'Ben', exact: true }).locator('visible=true').last().click(); await anna.waitForTimeout(1200);
  ok(db.tasks.find((x) => x.id === 't8').assignee_id === 'm-ben' && (await V('Jetzt bei Ben.').isVisible()), 'D5: «Abfall rausbringen» jetzt bei Ben');

  // E21/E22: Ziel mit Grund, XP mit Herkunft
  await anna.goto(APP + '/stats'); await anna.waitForTimeout(2500);
  ok(/XP aus: Ämtli \d+/.test(await body()), 'E22: «XP aus: Ämtli …»');
  ok(/Ziel 50 % \(bis heute \d+ Tage? weg\)/.test(await body()), 'E21: Ziel mit «… Tage weg» bei Ben');

  // E18: Sparziel mit Datum zeigt die Monatsrate
  await anna.goto(APP + '/savings/edit'); await anna.waitForTimeout(2000);
  await anna.getByLabel('Wofür spart ihr?').fill('Sommerferien');
  await anna.getByLabel('Zielbetrag in CHF').fill('3000');
  await anna.getByRole('button', { name: 'In einem Jahr' }).locator('visible=true').click(); await anna.waitForTimeout(300);
  ok(/Das sind etwa CHF 250(\.00)? pro Monat\./.test(await body()), 'E18: «etwa CHF 250 pro Monat»');

  // E14/E15/D7: Kinderzimmer-Vorlage mit Einzelbett, Farbmenge und nur passenden Hinweisen
  await anna.goto(APP + '/project/new?category=house&template=kidsroom'); await anna.waitForTimeout(2500);
  await anna.getByRole('button', { name: 'Projekt starten' }).locator('visible=true').click(); await anna.waitForTimeout(3000);
  const paint = db.materials.find((m) => m.title === 'Wandfarbe (2 Anstriche)');
  ok(paint && paint.quantity === 8 && paint.unit === 'l', 'E15: Wandfarbe 8 l aus 3.5 × 3 × 2.4 m (' + JSON.stringify(paint) + ')');
  ok(db.materials.some((m) => m.title === 'Abdeckband'), 'E15: Abdeckband dabei');
  const pid = db.projects[db.projects.length - 1].id;
  await anna.goto(APP + '/project/' + pid + '?section=tasks'); await anna.waitForTimeout(3000);
  const txt = await body();
  ok(/Eigentum oder Miete klären/.test(txt) && !/Baubewilligung abklären/.test(txt) && !/Asbest/.test(txt), 'E14: Kinderzimmer ohne Baubewilligung/Asbest-Hinweis');

  // E27: Einkauf ohne Doppelte
  await anna.goto(APP + '/shopping'); await anna.waitForTimeout(2500);
  const nShop = db.shopping_items.length;
  const inp = anna.getByPlaceholder('Milch, Brot, Äpfel …').locator('visible=true').first();
  await inp.fill('milch 2l, Brot, Kaffee'); await inp.press('Enter'); await anna.waitForTimeout(1500);
  ok(db.shopping_items.length === nShop + 1 && db.shopping_items.some((x) => x.title === 'Kaffee'), 'E27: nur «Kaffee» neu');
  ok(/Steht schon drauf: milch 2l, Brot/.test(await body()), 'E27: «Steht schon drauf» genannt');

  // R9 E35: offline im Laden abhaken
  // Der Mock antwortet auch offline, darum das Abhaken selbst scheitern lassen
  const cut = (r) => (r.request().method() === 'PATCH' ? r.abort('internetdisconnected') : r.fallback());
  await anna.route('**/rest/v1/shopping_items**', cut);
  await anna.getByRole('checkbox', { name: 'Eier' }).locator('visible=true').first().click(); await anna.waitForTimeout(1500);
  ok(/Kein Netz\. Abgehakt bleibt abgehakt/.test(await body()), 'E35: Hinweis «Kein Netz»');
  ok(await anna.getByRole('checkbox', { name: 'Eier', checked: true }).count() > 0, 'E35: Eier bleibt abgehakt');
  ok(!db.shopping_items.find((x) => x.title === 'Eier').checked_at, 'E35: offline noch nicht gespeichert');
  await anna.unroute('**/rest/v1/shopping_items**', cut);
  await anna.evaluate(() => window.dispatchEvent(new Event('online'))); await anna.waitForTimeout(2500);
  ok(!!db.shopping_items.find((x) => x.title === 'Eier').checked_at, 'E35: wieder online nachgeschickt');
  ok(!/Kein Netz\./.test(await body()), 'E35: Hinweis wieder weg');

  ok(errors.length === 0, 'Keine JS-Fehler ' + errors.join(' | '));
  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

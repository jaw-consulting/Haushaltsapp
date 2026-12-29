// Nutzertest R16 W2/W3: «Ich hole es» und Liste nach Laden. Ablauf: node e2e/serve.js dist & node e2e/einkauf-laden-flow.js
// SHOTS=<ordner> legt Bilder ab, DARK=1 dunkel
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const meId = db.members.find((m) => m.user_id === db.users[0].id).id;
  const other = db.members.find((m) => m.user_id && m.id !== meId);
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], timezoneId: 'Europe/Zurich', colorScheme: process.env.DARK ? 'dark' : 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const item = (t) => db.shopping_items.find((x) => x.title === t);
  const V = (t) => page.getByText(t, { exact: true }).locator('visible=true').first();
  const B = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').last();
  const seen = (t) => V(t).waitFor({ timeout: 5000 }).then(() => true, () => false);
  const open = async (title) => { await V(title).click(); await B('Speichern').waitFor(); };
  const closed = () => B('Speichern').waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false);
  const shot = async (n) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };
  const field = page.getByRole('textbox', { name: 'Hinzufügen' }).locator('visible=true').first();
  const store = page.getByRole('textbox', { name: 'Laden' });

  await page.goto(APP + '/shopping');
  await V('Milch').waitFor();
  ok((await page.getByText(/^Egal wo/).count()) === 0, 'Ohne Läden sieht die Liste aus wie bisher');

  // W2
  await open('Milch');
  await page.getByRole('textbox', { name: 'Notiz' }).fill('2 Liter');
  await B('Ich hole es').click();
  ok(await closed(), '«Ich hole es» schliesst die Karte');
  ok(item('Milch').claimed_by === meId && item('Milch').note === '2 Liter', 'Person gespeichert, Notiz dabei nicht verloren');
  ok(await seen('🙋 Du holst es'), 'Steht am Artikel');
  item('Brot').claimed_by = other.id;
  await page.reload();
  ok(await seen(`🙋 ${other.display_name} holt es`), 'Andere Person steht mit Namen da');
  await open('Milch');
  await B('Doch nicht').click(); await closed();
  ok(item('Milch').claimed_by === null, '«Doch nicht» nimmt es zurück');
  await open('Brot'); await B('Ich hole es').click(); await closed();
  ok(item('Brot').claimed_by === meId, 'Lässt sich übernehmen');

  // W3
  await open('Milch'); await B('Migros').click();
  await shot('laden-karte');
  await B('Speichern').click(); await closed();
  ok(item('Milch').store === 'Migros' && await seen('Migros (1)') && await seen('Egal wo (4)'), 'Liste ist nach Laden geordnet');
  await open('Eier'); await store.fill('hofladen'); await B('Speichern').click(); await closed();
  ok(item('Eier').store === 'hofladen' && await seen('hofladen (1)'), 'Eigener Laden geht auch');
  await field.fill('migros: Käse, Butter'); await field.press('Enter'); await page.waitForTimeout(1000);
  ok(item('Käse')?.store === 'Migros' && item('Butter')?.store === 'Migros' && await seen('Migros (3)'), '«Migros: Käse, Butter» landet beim Laden');
  await shot('laden-liste');
  await open('Eier'); await B('hofladen').click(); await B('Speichern').click(); await closed();
  ok(item('Eier').store === null, 'Nochmals antippen entfernt den Laden');

  // W10: ganzer Laden auf einmal, E64: eigener Laden beim Eintippen
  item('Butter').claimed_by = other.id;
  await page.reload();
  await B('Migros: Ich gehe hin').click(); await B('Migros: Doch nicht').waitFor();
  ok(item('Milch').claimed_by === meId && item('Käse').claimed_by === meId && item('Butter').claimed_by === other.id, '«Ich gehe hin» übernimmt alles Freie');
  await shot('laden-gruppe');
  await B('Migros: Doch nicht').click(); await B('Migros: Ich gehe hin').waitFor();
  ok(item('Milch').claimed_by === null && item('Butter').claimed_by === other.id, '«Doch nicht» gibt nur meine zurück');
  await field.fill('Gärtnerei: Erde'); await field.press('Enter'); await page.waitForTimeout(1000);
  ok(item('Erde')?.store === 'Gärtnerei' && await seen('Gärtnerei (1)'), 'Unbekannter Laden wird beim Eintippen erkannt');
  ok(await page.getByText(/Tipp: «Migros: Milch/).locator('visible=true').count() === 1, 'Tipp nennt einen Lebensmittelladen');

  // Der Laden wird beim nächsten Mal wieder vorgeschlagen
  await page.getByRole('checkbox', { name: 'Käse' }).locator('visible=true').first().click(); await page.waitForTimeout(800);
  await B('Gekauftes entfernen').click(); await page.waitForTimeout(800);
  await field.fill('Käse'); await field.press('Enter'); await page.waitForTimeout(1000);
  ok(item('Käse')?.store === 'Migros', 'Käse steht beim nächsten Mal wieder bei Migros');

  // Online hat keinen Laden
  await open('Butter'); await page.getByRole('button', { name: 'Online', exact: true }).locator('visible=true').last().click();
  ok((await store.count()) === 0, 'Online fragt nicht nach dem Laden');
  await B('Speichern').click(); await closed();
  ok(item('Butter').online && item('Butter').store === null, 'Online ohne Laden gespeichert');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

// spec 34: Bereich «Online» der Einkaufsliste. Ablauf: node e2e/serve.js dist & node e2e/einkauf-online-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], timezoneId: 'Europe/Zurich', colorScheme: process.env.DARK ? 'dark' : 'light' });
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const item = (t) => db.shopping_items.find((x) => x.title === t);
  const V = (t) => page.getByText(t, { exact: true }).locator('visible=true').first();
  const B = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').last();
  const add = async (t) => { const i = page.getByRole('textbox', { name: 'Hinzufügen' }).locator('visible=true').first(); await i.fill(t); await i.press('Enter'); await page.waitForTimeout(900); };
  const closed = () => B('Speichern').waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false);
  const shot = async (n) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };

  await page.goto(APP + '/shopping');
  await V('Milch').waitFor();
  await B('Online').click();
  ok(await V('Nichts zu bestellen').isVisible() && !(await V('Milch').isVisible()), 'Online ist ein eigener Bereich, Laden-Sachen fehlen dort');
  await add('Druckerpatronen, Kissen');
  ok(item('Druckerpatronen')?.online === true && item('Kissen')?.online === true && item('Kissen').list_id === null, 'Eintragen unter Online');

  // Link im Laden einfügen: landet trotzdem bei Online
  await B('Im Laden').click();
  ok(!(await V('Kissen').isVisible()) && await V('Milch').isVisible(), 'Im Laden stört nichts von Online');
  await add('Kopfhörer https://www.digitec.ch/de/s1/product/kopfhoerer-1,2');
  ok(item('Kopfhörer')?.link === 'https://www.digitec.ch/de/s1/product/kopfhoerer-1,2' && item('Kopfhörer').online, 'Eingefügter Link wird ein Online-Eintrag, Komma im Link bleibt');
  ok(await V('Kopfhörer').isVisible() && await V('digitec.ch').isVisible(), 'App wechselt zu Online und zeigt den Shop');
  await shot('6-online');

  await add('https://www.digitec.ch/de/s1/product/varta-longlife-batterien-5768811?utm_source=x');
  ok(!!item('Varta Longlife Batterien')?.link, 'E60: nur ein Link, der Name kommt aus der Adresse');

  await V('Kopfhörer').click(); await B('Speichern').waitFor();
  await shot('7-online-karte');
  const popup = page.waitForEvent('popup', { timeout: 5000 }).then((p) => p.url(), () => null);
  await page.context().route('https://www.digitec.ch/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'Shop' }));
  await B('Im Shop öffnen').click();
  const url = (await popup) ?? page.url();
  ok(/digitec\.ch/.test(url), 'Im Shop öffnen');
  const link = page.getByRole('textbox', { name: 'Link zum Shop' });
  await link.fill('keinlink');
  ok(await B('Speichern').isDisabled() && await page.getByText('Das ist noch kein ganzer Link').isVisible(), 'Ungültiger Link: erklärt und gesperrt');
  await link.fill('galaxus.ch/x'); await B('Speichern').click(); await closed();
  ok(item('Kopfhörer').link === 'https://galaxus.ch/x', 'Link ohne https wird ergänzt');

  // Zwischen Laden und Online verschieben
  await V('Kissen').click(); await B('Im Laden').click(); await B('Speichern').click(); await closed();
  ok(item('Kissen').online === false && !(await V('Kissen').isVisible()), 'In den Laden verschoben');

  // W1: Liefertag
  await V('Kopfhörer').click(); await B('Speichern').waitFor();
  ok(await V('Wann kommt es?').isVisible(), 'W1: Online-Karte fragt nach dem Liefertag');
  await B('morgen').click(); await shot('7b-liefertag');
  await B('Speichern').click(); await closed();
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
  ok(item('Kopfhörer').delivery_on === tomorrow, 'W1: Liefertag gespeichert ' + item('Kopfhörer').delivery_on + ' ' + tomorrow);
  ok(await V('📦 kommt morgen').isVisible(), 'Nachtest: offener Eintrag zeigt, wann er kommt');

  // Bestellen
  await page.getByRole('checkbox', { name: 'Kopfhörer' }).locator('visible=true').first().click(); await page.waitForTimeout(900);
  ok(await V('Bestellt (1)').isVisible(), 'Abgehakt heisst hier «Bestellt»');
  ok(await V('📦 bestellt von Anna · kommt morgen').isVisible(), 'Steht dabei, wer bestellt hat und wann es kommt');
  ok(await V('Kopfhörer').evaluate((e) => !getComputedStyle(e).textDecorationLine.includes('line-through')), 'Bestelltes ist nicht durchgestrichen');
  await shot('8-bestellt');
  await B('Bestelltes entfernen').click(); await page.waitForTimeout(900);
  ok(!!item('Kopfhörer') && await page.getByText('bleibt bis zum Liefertag').locator('visible=true').first().isVisible(), 'W1: Unterwegs bleibt bis zum Liefertag');
  await page.goto(APP + '/kalender'); await V('Paket kommt').waitFor().catch(() => {});
  ok(await V('Kopfhörer').isVisible() && await V('Paket kommt').isVisible(), 'W1: «Woche» zeigt das Paket');
  await shot('9-woche-paket');
  await page.goto(APP + '/shopping'); await V('Milch').waitFor(); await B('Online').click();
  await V('Kopfhörer').click(); await B('Speichern').waitFor(); await B('Weiss nicht').click(); await B('Speichern').click(); await closed();
  ok(item('Kopfhörer').delivery_on === null, 'W1: Liefertag lässt sich entfernen');
  const before = db.shopping_items.length;
  await B('Bestelltes entfernen').click(); await page.waitForTimeout(900);
  ok(!item('Kopfhörer') && db.shopping_items.length === before - 1, '«Bestelltes entfernen» lässt den Laden in Ruhe');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

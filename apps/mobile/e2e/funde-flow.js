// Funde aus dem Nutzertest vom 2026-12-19: H1 der Reihe nach, M2 Einladung, M7 Person hinzugefügt, M9 Bezahlt von.
// Ablauf: node e2e/serve.js dist & node e2e/funde-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage, makeHandler, SB } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  db.households[0].household_type = 'shared'; // WG
  const anna = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'] });
  const errors = [];
  anna.on('pageerror', (e) => errors.push(e.message));
  const B = (n, o) => anna.getByRole('button', { name: n, ...o }).locator('visible=true').first();
  const V = (t, o) => anna.getByText(t, o).locator('visible=true').first();
  const go = async (r) => { await anna.goto(APP + r); await anna.waitForTimeout(2200); };

  // H1: in einer WG mit zwei Personen ist «Der Reihe nach» vorgewählt
  await go('/task/edit');
  await anna.getByLabel('Was?').fill('Treppenhaus putzen');
  await B('Ich', { exact: true }).click();
  await B('Ben', { exact: true }).click(); await anna.waitForTimeout(300);
  ok(await V(/Der Reihe nach: du → Ben/).isVisible(), 'H1: WG-Standard «Der Reihe nach» mit Reihenfolge');
  await B('Speichern').click(); await anna.waitForTimeout(1500);
  const t = db.tasks.find((x) => x.title === 'Treppenhaus putzen');
  if (process.env.DEBUG) console.log(JSON.stringify(t), (await anna.locator('body').innerText()).slice(0, 600));
  ok(t && t.assignment === 'rotate' && t.rotation_ids.join() === 'm-anna,m-ben' && t.assignee_id === 'm-anna', 'H1: gespeichert als Reihe Anna → Ben, Anna zuerst');
  await go(`/task/${t.id}`);
  ok(await V('Der Reihe nach: Anna → Ben. Jetzt ist Anna dran.').isVisible(), 'H1: Detail zeigt, wer dran ist');
  // umschalten auf gemeinsam
  await go(`/task/edit?id=${t.id}`);
  await anna.getByRole('tab', { name: 'Gemeinsam', exact: true }).locator('visible=true').first().click(); await anna.waitForTimeout(300);
  ok(await V(/Gemeinsam: du, Ben/).isVisible(), 'H1: Umschalten auf «Gemeinsam»');
  await B('Speichern').click(); await anna.waitForTimeout(1500);
  ok(db.tasks.find((x) => x.id === t.id).assignment === 'all', 'H1: gespeichert als gemeinsam');

  // M9: ohne Kasse ist «du» vorgewählt und die Kasse nicht angeboten
  await go('/kasse/expense');
  ok(!(await anna.getByRole('button', { name: /Kasse/ }).locator('visible=true').count()), 'M9: keine Kasse ohne Einzahlung');
  await anna.getByLabel(/Betrag/).first().fill('87,40');
  await anna.getByLabel('Wofür?').fill('Migros');
  await B('Speichern').click(); await anna.waitForTimeout(1500);
  const e = db.household_expenses[0];
  ok(e && e.paid_by === 'm-anna', 'M9: Ausgabe als «von Anna bezahlt» gespeichert');

  // M7: Person ohne Login mit Bestätigung
  await go('/add-person');
  await anna.getByLabel('Vor- oder Spitzname').fill('Max');
  await B('Hinzufügen').click(); await anna.waitForTimeout(1500);
  ok(await V('Max hinzugefügt ✓').isVisible(), 'M7: Bestätigung «Max hinzugefügt»');

  // M2: Einladungslink zeigt vor dem Anmelden, wer zu welchem Haushalt einlädt
  const ctx = await browser.newContext({ locale: 'de-CH', ...devices['iPhone 13'] });
  await ctx.route(SB + '/**', makeHandler(db));
  await ctx.routeWebSocket(/supabase\.co/, () => {});
  const guest = await ctx.newPage();
  await guest.goto(APP + '/join/' + 'a'.repeat(64) + '?h=WG%20Langstrasse&von=Jonas'); await guest.waitForTimeout(2500);
  ok(await guest.getByText('Jonas lädt dich zu «WG Langstrasse» ein').locator('visible=true').first().isVisible(), 'M2: «Jonas lädt dich zu «WG Langstrasse» ein»');

  ok(errors.length === 0, `keine Seitenfehler ${errors.slice(0, 2).join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

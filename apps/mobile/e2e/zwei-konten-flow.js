// Auftrag 15: zwei Konten (Anna, Ben) und ein Kind (Lia) im selben Haushalt. Beide Browser teilen sich die Daten.
// Ablauf: node e2e/serve.js dist & node e2e/zwei-konten-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const anna = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const ben = await loggedInPage(browser, db, db.users[1], { ...devices['Pixel 7'] });
  const errors = [];
  for (const p of [anna, ben]) p.on('pageerror', (e) => errors.push(e.message));
  const V = (p, t, o) => p.getByText(t, o).locator('visible=true').first();
  const go = async (p, r) => { await p.goto(APP + r); await p.waitForTimeout(2200); };

  // Einkauf: Anna schreibt, Ben sieht es
  await go(anna, '/shopping');
  await anna.getByRole('textbox', { name: 'Hinzufügen' }).fill('Kaffee, Butter');
  await anna.keyboard.press('Enter'); await anna.waitForTimeout(1000);
  await go(ben, '/shopping');
  ok(await V(ben, 'Kaffee').isVisible() && await V(ben, 'Butter').isVisible(), 'Ben sieht Annas Einkauf');

  // Ben hakt sein Ämtli ab, Anna sagt Danke
  await go(ben, '/');
  ok(await ben.getByRole('button', { name: /^Das Wichtigste: / }).isVisible(), 'Ben sieht seinen Startbildschirm');
  await go(ben, '/tasks');
  await ben.getByRole('button', { name: /^Priorität 2/ }).click(); await ben.waitForTimeout(400);
  const box = ben.getByRole('checkbox', { name: 'Wäsche waschen und aufhängen erledigt' }).locator('visible=true').first();
  if (await box.count()) { await box.click(); await ben.waitForTimeout(1500); }
  ok(db.completions.some((c) => c.task_id === 't9' && c.member_id === 'm-ben' && c.id !== 'c1'), 'Ben hat «Wäsche» abgehakt');
  // spec 17 V1: Erledigtes mit Danke-Herz steht im Verlauf (Statistik › Verlauf), nicht mehr auf Heute
  await go(anna, '/history');
  const heart = anna.getByRole('button', { name: 'Danke', exact: true }).locator('visible=true').first();
  ok(await heart.count() > 0, 'Anna sieht Erledigtes von Ben mit Danke-Herz');
  if (await heart.count()) { await heart.click(); await anna.waitForTimeout(800); }
  ok(db.thanks.length >= 1, 'Danke gespeichert');

  // spec 17 V4: Person ändern statt «Woche verteilen»: Anna gibt «Staubsaugen» an Ben
  await go(anna, '/task/edit?id=t4');
  await anna.getByRole('button', { name: 'Ich', exact: true }).locator('visible=true').click();
  await anna.getByRole('button', { name: 'Ben', exact: true }).locator('visible=true').click();
  await anna.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await anna.waitForTimeout(1200);
  ok(db.tasks.find((x) => x.id === 't4').assignee_id === 'm-ben', '«Staubsaugen» ist jetzt bei Ben');
  await go(ben, '/tasks');
  await ben.getByRole('button', { name: 'Ich', exact: true }).locator('visible=true').click(); await ben.waitForTimeout(500);
  await ben.getByRole('button', { name: /^Priorität 2/ }).click(); await ben.waitForTimeout(400);
  ok(await V(ben, 'Staubsaugen').isVisible(), 'Ben sieht «Staubsaugen» unter Ich');

  // Kasse: Anna erfasst, Ben sieht die Bilanz
  await go(anna, '/kasse/expense');
  await anna.getByLabel('Betrag in CHF').fill('80');
  await anna.getByLabel('Wofür?').fill('Coop');
  await anna.getByRole('button', { name: 'Anna (du)' }).locator('visible=true').click();
  await anna.getByRole('button', { name: 'Speichern' }).locator('visible=true').click(); await anna.waitForTimeout(1500);
  await go(ben, '/savings');
  ok(await V(ben, 'Coop').isVisible(), 'Ben sieht Annas Ausgabe');
  ok(await V(ben, 'gleicht CHF 40.00 aus').isVisible(), 'Ben: «gleicht CHF 40.00 aus»');

  // Kind: Lia meldet, Ben bestätigt
  await go(anna, '/kids/m-lia');
  await anna.getByRole('button', { name: 'Kinderzimmer aufräumen', exact: true }).locator('visible=true').click(); await anna.waitForTimeout(500);
  await anna.getByRole('button', { name: 'Kinderzimmer aufräumen ist fertig' }).locator('visible=true').click(); await anna.waitForTimeout(1200);
  await go(ben, '/');
  ok(await ben.getByRole('button', { name: /^Kinder: \d+ zu bestätigen/ }).isVisible(), 'Ben sieht auf Start, dass Lia etwas gemeldet hat');
  await go(ben, '/kids/parents');
  // Auftrag 23 (K2): Eltern-Prüfung
  const [, qa, qb] = (await V(ben, /Bitte rechne: \d+ × \d+/).textContent()).match(/(\d+) × (\d+)/);
  await ben.getByLabel('Ergebnis').fill(String(Number(qa) * Number(qb)));
  await ben.getByRole('button', { name: 'Weiter' }).locator('visible=true').click(); await ben.waitForTimeout(1500);
  await ben.getByRole('button', { name: 'Bestätigen', exact: true }).locator('visible=true').click(); await ben.waitForTimeout(1200);
  ok(db.kid_claims[0].confirmed_at, 'Ben bestätigt Lias Ämtli');

  ok(errors.length === 0, `Keine Fehler im Browser${errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''}`);
  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

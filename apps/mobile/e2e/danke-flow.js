// Auftrag 18: Danke sagen (Vorlage, freier Text, Abgehaktes, "Das war nicht ich"), Stern an Kind, Herz vom Kind.
// Ablauf: node e2e/serve.js dist & node e2e/danke-flow.js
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
  const B = (p, n, o) => p.getByRole('button', { name: n, ...o }).locator('visible=true').first();
  const go = async (p, r) => { await p.goto(APP + r); await p.waitForTimeout(2200); };

  // T1/T2: Ben dankt Anna mit Vorlage
  // spec 17 V2: Danke sagen über das Plus-Menü
  await go(ben, '/');
  await B(ben, 'Neu hinzufügen').click(); await ben.waitForTimeout(500);
  await ben.getByRole('menuitem', { name: 'Danke sagen' }).click(); await ben.waitForTimeout(1200);
  ok(new URL(ben.url()).pathname === '/thanks', 'Plus › Danke sagen öffnet «Danke sagen»');
  await ben.getByRole('radio', { name: 'Anna', exact: true }).locator('visible=true').first().click();
  await ben.getByLabel('Wofür?').fill('Wäsche');
  await ben.waitForTimeout(400);
  await ben.getByRole('button', { name: /Wäsche/ }).locator('visible=true').first().click(); await ben.waitForTimeout(1200);
  const t1 = db.thanks.find((t) => t.kind === 'thanks');
  const c1 = t1 && db.completions.find((c) => c.id === t1.completion_id);
  ok(t1 && t1.to_member_id === 'm-anna' && c1 && c1.member_id === 'm-anna', 'Vorlage: Erledigt-Eintrag bei Anna');
  ok(t1 && t1.giver_xp === 5, 'Ben bekommt 5 XP fürs Danken');
  ok(await V(ben, 'Danke an Anna gesendet').isVisible(), 'Bestätigung mit Rückgängig');

  // freier Text
  await ben.getByLabel('Wofür?').fill('Velo gepumpt');
  await ben.getByLabel('Nachricht (optional)').fill('Merci vielmal');
  await ben.getByRole('button', { name: /Velo gepumpt/ }).locator('visible=true').first().click(); await ben.waitForTimeout(1200);
  const t2 = db.thanks.find((t) => t.title === 'Velo gepumpt');
  ok(t2 && t2.note === 'Merci vielmal' && db.completions.find((c) => c.id === t2.completion_id)?.points === 1, 'Freier Text: klein, mit Nachricht');

  // T7 + T5: Anna sieht die Danke-Wand und gibt eins zurück
  await go(anna, '/');
  ok(await V(anna, 'Ben dankt dir: Velo gepumpt').isVisible(), 'Danke-Zeile zeigt Bens Danke');
  ok(await V(anna, '«Merci vielmal»').isVisible(), 'Nachricht sichtbar');
  const before = db.completions.length;
  await anna.getByRole('button', { name: 'Das war nicht ich' }).locator('visible=true').first().click();
  await anna.waitForTimeout(1200);
  ok(db.thanks.find((t) => t.title === 'Velo gepumpt')?.rejected_at && db.completions.length === before - 1, '«Das war nicht ich» nimmt Eintrag zurück');
  await go(ben, '/');
  ok(await V(ben, /war jemand anderes/).isVisible(), 'Ben sieht: war jemand anderes');
  ok(await B(ben, 'Neu zuordnen').isVisible(), 'Ben kann neu zuordnen');

  // T3: für Abgehaktes (Annas «Geschirrspüler» von gestern)
  await go(ben, '/thanks?to=m-anna&completion=c2&title=Geschirrsp%C3%BCler%20ausr%C3%A4umen');
  await B(ben, 'Danke senden').click(); await ben.waitForTimeout(1200);
  const t3 = db.thanks.find((t) => t.kind === 'bonus');
  ok(t3 && t3.recipient_xp === 5 && t3.completion_id === 'c2', 'Abgehaktes: +5 Bonus, kein neuer Eintrag');
  ok(db.completions.filter((c) => c.task_id === 't2').length === 1, 'kein doppelter Eintrag');

  // T6: Stern an Lia
  await go(anna, '/thanks?to=m-lia');
  ok(await V(anna, /Für Kinder gibt es Sterne/).isVisible(), 'Kind gewählt: Sterne statt Danke');
  await anna.getByRole('button', { name: /Zimmer ohne Aufforderung/ }).locator('visible=true').first().click(); await anna.waitForTimeout(1200);
  ok(db.thanks.some((t) => t.kind === 'star' && t.to_member_id === 'm-lia'), 'Stern für Lia gespeichert');

  // T6: Herz von Lia an Ben
  await go(anna, '/kids/m-lia');
  await B(anna, 'Herz an Ben schicken').click(); await anna.waitForTimeout(1200);
  const h = db.thanks.find((t) => t.kind === 'heart');
  ok(h && h.member_id === 'm-lia' && h.to_member_id === 'm-ben' && h.recipient_xp === 5, 'Herz von Lia: Ben +5 XP');
  ok(await V(anna, /für Ben!/).isVisible(), 'Kind sieht Bestätigung');

  ok(errors.length === 0, `keine Seitenfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  console.log(failed ? `\n${failed} Fehler` : '\nAlles OK');
  process.exit(failed ? 1 : 0);
})();

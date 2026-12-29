// Auftrag 17: Löschen, Zuweisung «Beide», Zusammen gemacht, XP und Levels.
// Ablauf: node e2e/serve.js dist & node e2e/xp-flow.js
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

  // Jamal 2026-12-22: Start zeigt unter dem Rad das eigene Level (schlicht), Details in der Statistik.
  // Der einmalige Erinnerungs-Hinweis (spec 36) nimmt sonst den Platz; ohne Platz fällt die Level-Karte gewollt weg.
  for (const p of [anna, ben]) await p.addInitScript(() => localStorage.setItem('reminders:seen', '1'));
  await go(anna, '/');
  ok(await anna.getByRole('button', { name: /^Level \d+, .+: noch \d+ XP bis Level \d+$/ }).isVisible(), 'Start zeigt Levelbalken mit Levelname');

  // Abhaken, dann «Zusammen gemacht»
  await go(anna, '/tasks');
  await anna.getByRole('checkbox', { name: 'Holz heizen erledigt' }).locator('visible=true').first().click();
  await anna.waitForTimeout(1200);
  // Runde 20 E65: auch das Kind (Lia) ist bei einem normalen Ämtli als Mithelferin wählbar
  const tog = B(anna, 'Mit Ben');
  ok((await tog.isVisible()) && (await B(anna, 'Mit Lia').isVisible()), 'Toast bietet «Mit Ben» und «Mit Lia» an');
  if (await tog.isVisible()) { await tog.click(); await anna.waitForTimeout(1000); }
  ok(db.rpcCalls.includes('share_completion'), 'Zusammen gemacht gespeichert');
  const lia = B(anna, 'Mit Lia');
  if (await lia.isVisible()) { await lia.click(); await anna.waitForTimeout(1000); }
  ok(db.completions.some((x) => x.together_of && x.member_id === 'm-lia'), 'E65: Lia bekommt als Mithelferin ihre Gutschrift');
  ok(db.thanks.some((x) => x.to_member_id === 'm-lia' && x.kind === 'star' && x.title === 'Holz heizen'), 'E66: Lia bekommt einen Stern für «Holz heizen»');
  ok(await V(anna, 'Zusammen mit Lia gemacht. Lia bekommt einen Stern ⭐').isVisible(), 'E66: Meldung sagt es');

  // Wischen nach links: Löschen-Knopf, kein Abhaken
  await anna.waitForTimeout(5500);
  const n0 = db.rpcCalls.filter((f) => f === 'complete_task_once').length;
  await B(anna, /^Priorität 2/).click(); await anna.waitForTimeout(400);
  const row = anna.getByRole('button', { name: /^Geschirrspüler ausräumen, / }).locator('visible=true').first();
  await row.scrollIntoViewIfNeeded(); const box = await row.boundingBox();
  await anna.mouse.move(box.x + box.width - 20, box.y + box.height / 2); await anna.mouse.down();
  for (let i = 1; i <= 12; i++) await anna.mouse.move(box.x + box.width - 20 - i * 20, box.y + box.height / 2);
  await anna.mouse.up(); await anna.waitForTimeout(1000);
  ok(db.rpcCalls.filter((f) => f === 'complete_task_once').length === n0, 'Wischen nach links hakt nicht ab');
  const del = B(anna, 'Geschirrspüler ausräumen löschen');
  ok(await del.isVisible(), 'Wischen nach links zeigt «Löschen»');
  if (await del.isVisible()) { await del.click(); await anna.waitForTimeout(800); }
  ok(!!db.tasks.find((t) => t.id === 't2').archived_at, 'Geschirrspüler gelöscht');
  ok(await B(anna, 'Rückgängig').isVisible(), 'Löschen bietet «Rückgängig»');

  // Detail: Nur dieses Mal auslassen
  const before = db.tasks.find((t) => t.id === 't5').due_on;
  await go(anna, '/task/t5');
  await B(anna, 'Nur dieses Mal auslassen').click(); await anna.waitForTimeout(1200);
  ok(db.rpcCalls.includes('skip_task'), '«Nur dieses Mal auslassen» ruft skip_task');
  ok(await V(anna, /diesmal ausgelassen/).isVisible(), 'Meldung «diesmal ausgelassen»');
  ok(db.tasks.find((t) => t.id === 't5').due_on !== before, 'Fälligkeit verschoben');

  // Detail: Löschen ohne Rückfrage, dann Rückgängig
  await go(anna, '/task/t17');
  await B(anna, 'Ämtli löschen').click(); await anna.waitForTimeout(800);
  ok(!!db.tasks.find((t) => t.id === 't17').archived_at, 'Gelöscht ohne Rückfrage');
  await B(anna, 'Rückgängig').click(); await anna.waitForTimeout(800);
  ok(!db.tasks.find((t) => t.id === 't17').archived_at, 'Rückgängig stellt es wieder her');

  // Zuhause: lange drücken, zwei auswählen, löschen
  await go(anna, '/tasks');
  // Auswahl gibt es in «Nach Kategorie» (spec 20 D10)
  await V(anna, 'Nach Kategorie').click(); await anna.waitForTimeout(600);
  await B(anna, /^Heizen \(/).click(); await anna.waitForTimeout(400);
  await anna.getByLabel(/^Asche leeren, /).locator('visible=true').first().click({ delay: 900 });
  await anna.waitForTimeout(500);
  ok(await V(anna, '1 ausgewählt').isVisible(), 'Lange drücken startet die Auswahl');
  await anna.getByRole('checkbox', { name: 'Holz heizen auswählen' }).locator('visible=true').first().click();
  ok(await V(anna, '2 ausgewählt').isVisible(), 'Zweites Ämtli ausgewählt');
  await B(anna, 'Löschen', { exact: true }).click(); await anna.waitForTimeout(1000);
  ok(['t13', 't1'].every((id) => db.tasks.find((t) => t.id === id).archived_at), 'Beide ausgewählten Ämtli gelöscht');

  // Neues Ämtli für «Beide»: erscheint bei Ben
  await go(anna, '/task/edit');
  await anna.getByLabel('Was?').fill('Pflanzen giessen');
  await B(anna, /^👥 (Mehrere|Beide)$/).click();
  ok(await V(anna, /Gemeinsam: du, Ben/).isVisible(), 'Hinweis für gemeinsam');
  await B(anna, 'Speichern', { exact: true }).click(); await anna.waitForTimeout(1500);
  const neu = db.tasks.find((t) => t.title === 'Pflanzen giessen');
  ok(neu && neu.assignment === 'all', 'Ämtli mit Zuweisung «Beide» gespeichert');
  if (neu) Object.assign(neu, { module: 'chores', archived_at: null, done_at: null, stand_in_for: null, swap_offered_by: null, project_id: null, season_months: null }); // DB-Standardwerte
  await go(ben, '/tasks');
  await B(ben, /^Priorität 2/).click(); await ben.waitForTimeout(400);
  ok(await V(ben, 'Pflanzen giessen').isVisible(), 'Ben sieht das «Beide»-Ämtli');

  // Statistik: Level-Karte
  await go(anna, '/stats');
  ok(await V(anna, /XP · noch \d+ XP bis Level/).isVisible(), 'Statistik zeigt die Level-Karte');

  ok(errors.length === 0, `keine Seitenfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  console.log(failed ? `\n${failed} Fehler` : '\nAlles OK');
  process.exit(failed ? 1 : 0);
})();

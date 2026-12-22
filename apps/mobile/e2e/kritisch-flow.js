// Auftrag 23: kritische Fehler aus dem Nutzertest vom 2026-12-19.
// K1 Löschen mit Rückfrage im Web, K2 Kinder-Modus gesperrt, K3 getippter Dank geht nicht verloren.
// Ablauf: node e2e/serve.js dist & node e2e/kritisch-flow.js
const { chromium, devices } = require('playwright');
const { PARENT_ANSWERS, passGate, seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const path = (p) => decodeURIComponent(new URL(p.url()).pathname);

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const anna = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'] });
  const ben = await loggedInPage(browser, db, db.users[1], { ...devices['iPhone 13'] });
  const errors = [];
  for (const p of [anna, ben]) p.on('pageerror', (e) => errors.push(e.message));
  const B = (p, n, o) => p.getByRole('button', { name: n, ...o }).locator('visible=true').first();
  const V = (p, t, o) => p.getByText(t, o).locator('visible=true').first();
  const go = async (p, r) => { await p.goto(APP + r); await p.waitForTimeout(2200); };

  // K3: Anna tippt einen eigenen Dank und drückt «Fertig»
  await go(anna, '/thanks?to=m-ben');
  await anna.getByLabel('Wofür?').fill('Merci fürs Znacht kochen!');
  await anna.waitForTimeout(300);
  ok(await B(anna, 'Danke senden').isVisible(), 'K3: Knopf «Danke senden» direkt unter dem Feld');
  await B(anna, 'Fertig').click(); await anna.waitForTimeout(1800);
  const t = db.thanks.find((x) => x.title === 'Merci fürs Znacht kochen!');
  ok(t && t.to_member_id === 'm-ben', 'K3: «Fertig» sendet den getippten Dank');
  // Enter im Feld sendet ebenfalls
  await go(anna, '/thanks?to=m-ben');
  await anna.getByLabel('Wofür?').fill('Velo geflickt');
  await anna.getByLabel('Wofür?').press('Enter'); await anna.waitForTimeout(1200);
  ok(db.thanks.some((x) => x.title === 'Velo geflickt'), 'K3: Enter im Feld sendet');

  // K2: Kinder-Modus. Lia öffnet ihre Ansicht, dann Zurück-Geste / Browser-Zurück
  await go(anna, '/');
  await go(anna, '/kids');
  await B(anna, 'Ich bin Lia').click(); await anna.waitForTimeout(1500);
  ok(path(anna) === '/kids/m-lia', 'K2: Lias Ansicht offen');
  await anna.goBack(); await anna.waitForTimeout(1800);
  ok(path(anna) === '/kids/m-lia', 'K2: Browser-Zurück bleibt in Lias Ansicht');
  await go(anna, '/settings');
  ok(path(anna) === '/kids/m-lia', 'K2: Link/Neuladen führt zurück zu Lia');
  await go(anna, '/kids/parents');
  ok(path(anna) === '/kids/m-lia', 'K2: «Für Eltern» direkt aufrufen geht nicht');
  // Verlassen nur mit der Eltern-Prüfung: zwei Fremdwörter, nach Fehlern eine Pause
  await B(anna, 'Kinder-Modus verlassen (nur für Eltern)').click(); await anna.waitForTimeout(400);
  const texts = (await anna.getByRole('button').locator('visible=true').allInnerTexts()).map((x) => x.trim());
  const end = texts.indexOf('Abbrechen');
  const bad = texts.slice(end - 4, end).find((x) => !PARENT_ANSWERS.includes(x));
  await B(anna, bad).click(); await anna.waitForTimeout(400);
  ok(await V(anna, /Leider falsch. Neue Frage in \d+ Sekunden/).isVisible() && path(anna) === '/kids/m-lia', 'K2: falsche Antwort lässt nicht raus');
  await B(anna, 'Abbrechen').click(); await B(anna, 'Kinder-Modus verlassen (nur für Eltern)').click(); await anna.waitForTimeout(300);
  ok(await V(anna, /Neue Frage in/).isVisible(), 'K2: Abbrechen umgeht die Pause nicht');
  await anna.getByText('Frage 1 von 2').waitFor({ timeout: 12000 });
  await passGate(anna);
  ok(path(anna) === '/kids', 'K2: richtige Antwort verlässt den Kinder-Modus');
  await go(anna, '/settings');
  ok(path(anna) === '/settings', 'K2: danach ist die App wieder frei');
  // «Bestätigen und Belohnungen» braucht die Eltern-Prüfung (nach Neuladen)
  await go(anna, '/kids/parents');
  ok(await V(anna, 'Nur für Eltern').isVisible() && await V(anna, 'Frage 1 von 2').isVisible(), 'K2: Eltern-Bereich fragt zuerst');

  // K1: Löschen mit Rückfrage im Web
  const dialogs = [];
  anna.on('dialog', async (d) => { dialogs.push(d.message()); if (dialogs.length === 1) await d.dismiss(); else await d.accept(); });
  await go(anna, '/member/m-lia');
  await B(anna, 'Entfernen').click(); await anna.waitForTimeout(1200);
  ok(dialogs.length === 1 && /Entfernen\?/.test(dialogs[0]), 'K1: Rückfrage erscheint im Web');
  ok(db.members.some((m) => m.id === 'm-lia'), 'K1: «Abbrechen» löscht nichts');
  await B(anna, 'Entfernen').click(); await anna.waitForTimeout(1500);
  ok(!db.members.some((m) => m.id === 'm-lia'), 'K1: Bestätigen entfernt das Mitglied');

  // Konto löschen (Ben)
  ben.on('dialog', (d) => d.accept());
  await go(ben, '/delete-account');
  await ben.getByLabel(/Zum Bestätigen/).fill('LÖSCHEN');
  await B(ben, 'Konto löschen').click(); await ben.waitForTimeout(2000);
  ok((db.deletedAccounts || []).includes(db.users[1].id), 'K1: Konto löschen ruft die Löschung auf');

  ok(errors.length === 0, `keine Seitenfehler ${errors.slice(0, 2).join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

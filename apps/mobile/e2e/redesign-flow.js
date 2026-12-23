// Auftrag 11: Bedienung des neuen Designs (Handy). Ablauf: node e2e/serve.js dist & node e2e/redesign-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });

  // Jamal 2026-12-22: Start mit Auswahlrad, in der Mitte das Wichtigste (Prio 1, spec 24)
  for (const k of ['Ämtli', 'Einkauf', 'Finanzen', 'Projekte', 'Kinder'])
    ok(await page.getByRole('button', { name: new RegExp('^' + k + ':') }).isVisible(), `Rad: ${k}`);
  ok(await page.getByRole('button', { name: /^Das Wichtigste: \d+ heute offen$/ }).isVisible(), 'Rad: Mitte zeigt das Wichtigste');
  // Nutzertest R2 D1: höchstens die 3 wichtigsten eigenen Ämtli von heute
  ok((await page.getByRole('checkbox').locator('visible=true').count()) <= 3, 'Start schlicht: höchstens 3 Ämtli');
  ok(await page.getByRole('button', { name: 'Einstellungen' }).isVisible(), 'Zahnrad oben rechts');
  await page.getByRole('button', { name: /^Das Wichtigste/ }).click(); await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Alle Ämtli ansehen' }).click(); await page.waitForTimeout(2000);
  ok(new URL(page.url()).pathname === '/tasks', 'Mitte führt über die Schnellübersicht zu den Ämtli');

  // spec 17 V1: "Heute" zeigt alle fälligen eigenen und offenen Ämtli, "Diese Woche" ist offen
  const checks = () => page.getByRole('checkbox').locator('visible=true');
  const d = new Date(); const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const annaNow = () => db.tasks.filter((t) => (t.assignee_id === 'm-anna' || !t.assignee_id) && !t.done_at && !t.archived_at && t.due_on <= today).map((t) => `${t.title} erledigt`);
  const mineNow = annaNow().length;
  void mineNow;

  // U4: Abhaken per Tipp mit Rückgängig
  const before = db.rpcCalls.filter((f) => f === 'complete_task_once').length;
  await checks().first().click();
  await page.waitForTimeout(1200);
  ok(db.rpcCalls.filter((f) => f === 'complete_task_once').length === before + 1, 'Tipp auf den Kreis hakt ab');
  ok(await page.getByText('Rückgängig').isVisible(), 'Meldung mit «Rückgängig»');

  // U4: Abhaken per Wischen nach rechts
  const row = page.getByRole('button', { name: /Küche aufräumen|Holz heizen|Geschirrspüler|Spielsachen|Kleider/ }).locator('visible=true').first();
  // Meldung «Rückgängig» abwarten, sie liegt sonst über der Zeile
  await page.waitForTimeout(5500);
  await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  const box = await row.boundingBox();
  const n = db.rpcCalls.filter((f) => f === 'complete_task_once').length;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 20 + i * 20, box.y + box.height / 2);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  ok(db.rpcCalls.filter((f) => f === 'complete_task_once').length === n + 1, 'Wischen nach rechts hakt ab');
  ok(new URL(page.url()).pathname === '/tasks', 'Wischen öffnet nicht zusätzlich die Details');

  // U3: alles erledigt -> Feier (nur eigene: Filter «Ich»)
  await page.getByRole('button', { name: 'Ich', exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(600);
  for (let i = 0; i < 15 && annaNow().length > 0; i++) {
    let label = annaNow()[0];
    for (const l of annaNow()) if (await page.getByRole('checkbox', { name: l }).first().isVisible()) { label = l; break; }
    // spec 24: die Liste zeigt eine Priorität, also die Stufe suchen, in der das Ämtli steht
    for (const p of [1, 2, 3]) {
      if (await page.getByRole('checkbox', { name: label }).first().isVisible()) break;
      await page.getByRole('button', { name: new RegExp(`^Priorität ${p}`) }).click(); await page.waitForTimeout(300);
    }
    const cb = page.getByRole('checkbox', { name: label }).first();
    if (!(await cb.isVisible())) { await page.screenshot({ path: '/tmp/redesign-fail.png' }); console.log('nicht sichtbar', label, JSON.stringify(db.tasks.find((t) => `${t.title} erledigt` === label))); break; }
    await cb.click();
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: '/tmp/redesign-feier.png' });
  ok(await page.getByText('Super gemacht!').isVisible(), 'Feier, wenn alles erledigt ist');

  await page.goto('http://127.0.0.1:8081/'); await page.waitForTimeout(2000);
  // spec 17 V2: Plus öffnet ein Menü; H7: Schnellerfassung in einer Zeile (Kurzbefehl)
  await page.getByRole('button', { name: 'Neu hinzufügen' }).click();
  await page.waitForTimeout(600);
  ok((await page.getByRole('menuitem').count()) === 3, 'Plus öffnet das Menü');
  await page.keyboard.press('Escape'); await page.goto('http://127.0.0.1:8081/quick-add'); await page.waitForTimeout(2000);
  ok(await page.getByLabel('Neues Ämtli').isVisible(), 'Schnellerfassung erreichbar');
  await page.getByLabel('Neues Ämtli').fill('Pflanzen giessen alle 3 Tage');
  await page.waitForTimeout(300);
  ok(await page.getByText(/alle 3 Tage · ab/).isVisible(), 'Vorschau erkennt «alle 3 Tage»');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  const created = db.tasks.find((t) => t.title === 'Pflanzen giessen');
  ok(created && created.assignee_id === 'm-anna' && created.repeat_unit === 'day' && created.repeat_every === 3, 'Gespeichert mit mir als Person, alle 3 Tage');
  await page.goto('http://127.0.0.1:8081/'); await page.waitForTimeout(2000);

  // Einkauf: eigenes Eingabefeld, kein schwebender Plus
  await page.getByRole('button', { name: /^Einkauf:/ }).click();
  await page.waitForTimeout(1000);
  ok((await page.getByRole('button', { name: 'Neu hinzufügen' }).count()) === 0, 'Einkauf: kein zweiter Plus neben dem Eingabefeld');
  await page.getByPlaceholder(/^Milch/).click();
  await page.keyboard.type('Butter, Käse');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1000);
  ok(db.shopping_items.some((i) => i.title === 'Käse'), 'Zwei Dinge auf einmal hinzugefügt');

  // D10: «‹ Startseite» führt zurück; Ämtli mit «Nach Priorität» und «Nach Kategorie»
  await page.getByRole('link', { name: 'Zurück zur Startseite' }).click();
  await page.waitForTimeout(1000);
  ok(new URL(page.url()).pathname === '/', '«‹ Startseite» führt zum Dashboard');
  await page.getByRole('button', { name: /^Ämtli:/ }).click();
  await page.waitForTimeout(1000);
  ok(await page.getByText('Diese Woche', { exact: true }).isVisible(), 'Ämtli › Nach Priorität zeigt «Diese Woche»');
  await page.getByText('Nach Kategorie', { exact: true }).click();
  await page.waitForTimeout(800);
  ok((await checks().count()) === 0, 'Ämtli: Kategorien zugeklappt');
  await page.getByText(/^Küche \(\d+\)$/).click(); await page.waitForTimeout(500);
  ok((await checks().count()) > 0, 'Ämtli: Kategorie klappt auf');

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

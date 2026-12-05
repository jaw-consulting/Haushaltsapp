// Auftrag 11: Bedienung des neuen Designs (Handy). Ablauf: node e2e/serve.js dist & node e2e/redesign-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });

  // U1: vier Tabs
  const tabs = await page.getByRole('link').filter({ hasText: /^(Heute|Zuhause|Einkauf|Mehr)$/ }).locator('visible=true').allInnerTexts();
  ok(JSON.stringify(tabs.map((t) => t.trim())) === JSON.stringify(['Heute', 'Zuhause', 'Einkauf', 'Mehr']), `Vier Tabs: ${tabs.join(', ')}`);

  // U3: höchstens 5 unter "Jetzt dran", Rest unter "Diese Woche"
  const checks = () => page.getByRole('checkbox').locator('visible=true');
  const mineNow = db.tasks.filter((t) => t.assignee_id === 'm-anna' && t.due_on <= new Date().toISOString().slice(0, 10)).length;
  const today = new Date().toISOString().slice(0, 10);
  const annaNow = () => db.tasks.filter((t) => t.assignee_id === 'm-anna' && t.due_on <= today).map((t) => `${t.title} erledigt`);
  const labels = await checks().evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const firstBlock = labels.filter((l) => annaNow().includes(l)).length;
  ok(firstBlock === 5, `«Jetzt dran» zeigt 5 von ${mineNow} fälligen Ämtli`);
  ok(await page.getByText('Diese Woche', { exact: true }).isVisible(), '«Diese Woche» eingeklappt vorhanden');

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
  ok(new URL(page.url()).pathname === '/', 'Wischen öffnet nicht zusätzlich die Details');

  // U3: alles erledigt -> Feier
  for (let i = 0; i < 15 && annaNow().length > 0; i++) {
    const label = annaNow()[0];
    const cb = page.getByRole('checkbox', { name: label }).first();
    if (!(await cb.isVisible())) { await page.screenshot({ path: '/tmp/redesign-fail.png' }); console.log('nicht sichtbar', label, JSON.stringify(db.tasks.find((t) => `${t.title} erledigt` === label))); break; }
    await cb.click();
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: '/tmp/redesign-feier.png' });
  ok(await page.getByText('Super gemacht!').isVisible(), 'Feier, wenn alles erledigt ist');

  // U5 + H7: Plus öffnet die Schnellerfassung in einer Zeile
  await page.getByRole('button', { name: 'Neu hinzufügen' }).click();
  await page.waitForTimeout(1200);
  ok(await page.getByLabel('Neues Ämtli').isVisible(), 'Plus öffnet die Schnellerfassung');
  await page.getByLabel('Neues Ämtli').fill('Pflanzen giessen alle 3 Tage');
  await page.waitForTimeout(300);
  ok(await page.getByText(/alle 3 Tage · ab/).isVisible(), 'Vorschau erkennt «alle 3 Tage»');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  const created = db.tasks.find((t) => t.title === 'Pflanzen giessen');
  ok(created && created.assignee_id === 'm-anna' && created.repeat_unit === 'day' && created.repeat_every === 3, 'Gespeichert mit mir als Person, alle 3 Tage');
  await page.goBack(); await page.waitForTimeout(1000);

  // Plus auf Einkauf: Eingabefeld
  await page.getByRole('link', { name: 'Einkauf', exact: true }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Neu hinzufügen' }).click();
  ok(await page.evaluate(() => document.activeElement?.getAttribute('placeholder')?.startsWith('Milch')), 'Plus auf Einkauf setzt den Cursor ins Eingabefeld');
  await page.keyboard.type('Butter, Käse');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1000);
  ok(db.shopping_items.some((i) => i.title === 'Käse'), 'Zwei Dinge auf einmal hinzugefügt');

  // Zuhause: Bereiche eingeklappt, aufklappbar
  await page.getByRole('link', { name: 'Zuhause', exact: true }).click();
  await page.waitForTimeout(1000);
  ok((await checks().count()) === 0, 'Zuhause: Bereiche zuerst eingeklappt');
  await page.getByRole('button', { name: /^Küche,/ }).click();
  await page.waitForTimeout(500);
  ok((await checks().count()) > 0, 'Bereich «Küche» aufklappbar');

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

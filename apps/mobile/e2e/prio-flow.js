// spec 24: Ämtli-Priorität. Radmitte = Schnellübersicht über Prio 1, Ämtli-Liste nach Priorität geordnet, Wahl im Formular.
// Ablauf: node e2e/serve.js dist & node e2e/prio-flow.js   (SHOTS=ordner legt Bilder ab)
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  if (SHOTS) require('fs').mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
  const B = (name, o) => page.getByRole('button', { name, ...o }).locator('visible=true').first();
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();
  const titles = () => page.getByRole('checkbox').locator('visible=true').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2000); };
  const calls = () => db.rpcCalls.filter((f) => f === 'complete_task_once').length;

  // Radmitte: Holz heizen (Prio 1), Bad putzen (Prio 1), Abfall (Vorschlag aus Kategorie)
  ok(await B('Das Wichtigste: 3 heute offen').isVisible(), 'Radmitte zählt nur Prio 1 von heute');
  await shot('1-start');
  await B('Das Wichtigste: 3 heute offen').click(); await page.waitForTimeout(900);
  ok((await titles()).sort().join('|') === 'Abfall rausbringen erledigt|Bad putzen erledigt|Holz heizen erledigt', 'Schnellübersicht: genau die drei wichtigen Ämtli');
  await shot('2-schnelluebersicht');
  await page.getByRole('checkbox', { name: 'Bad putzen erledigt' }).click(); await page.waitForTimeout(1300);
  ok(calls() === 1 && !(await titles()).includes('Bad putzen erledigt'), 'Abhaken direkt in der Übersicht');
  ok(await B('Rückgängig').isVisible(), 'Rückgängig in der Übersicht');
  ok(await V('1 von 3 erledigt').isVisible(), 'Fortschritt zählt mit');
  await page.getByRole('checkbox', { name: 'Holz heizen erledigt' }).click(); await page.waitForTimeout(1300);
  await page.getByRole('checkbox', { name: 'Abfall rausbringen erledigt' }).click(); await page.waitForTimeout(1300);
  ok(await V('Alles Wichtige erledigt 🎉').isVisible() && await V('Als Nächstes').isVisible(), 'Alles erledigt: Feier und die nächsten wichtigen');
  await page.waitForTimeout(5500);
  await shot('3-alles-wichtige-erledigt');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  ok(!(await V('Als Nächstes').isVisible()) && await B('Das Wichtigste: nichts offen').isVisible(), 'Escape schliesst, Radmitte ist leer');
  await B('Das Wichtigste: nichts offen').click(); await page.waitForTimeout(700);
  await B(/^(Alle Ämtli ansehen|Dazu heute .* ansehen)$/).click(); await page.waitForTimeout(1500);
  ok(new URL(page.url()).pathname === '/tasks', '«Alle Ämtli ansehen» führt zur Liste');

  // Liste: ohne wichtige Ämtli startet sie bei Prio 2, jede Stufe zeigt nur ihre Ämtli
  ok((await B(/^Priorität 2, Normal/).getAttribute('aria-pressed')) === 'true', 'Prio 1 leer: Liste beginnt bei Prio 2');
  ok((await titles()).includes('Staubsaugen erledigt') && !(await titles()).includes('Fenster putzen erledigt'), 'Prio 2 zeigt nur Prio 2');
  await B(/^Priorität 3, Kann warten, 1 heute/).click(); await page.waitForTimeout(500);
  ok((await titles()).join() === 'Fenster putzen erledigt', 'Prio 3 zeigt nur Prio 3');
  await page.getByRole('checkbox', { name: 'Fenster putzen erledigt' }).click(); await page.waitForTimeout(1500);
  ok((await B(/^Priorität 3/).getAttribute('aria-pressed')) === 'true' && await V('Hier ist heute nichts offen.').isVisible(), 'Nach dem letzten Haken bleibt die Stufe stehen');
  ok(!(await titles()).length && await B('Später (1)').isVisible(), 'Weiter entfernte Ämtli liegen zugeklappt unter «Später»');
  await B('Später (1)').click(); await page.waitForTimeout(400);
  ok((await titles()).join() === 'Fenster putzen erledigt', '«Später» klappt auf');

  // Nach Kategorie: zugeklappt, öffnet auf Tipp
  await V('Nach Kategorie', { exact: true }).click(); await page.waitForTimeout(500);
  ok((await titles()).length === 0 && await V(/^Küche \(3\)$/).isVisible(), 'Kategorien sind zugeklappt');
  await shot('5-kategorien');
  await B(/^Küche \(3\)/).click(); await page.waitForTimeout(500);
  ok((await titles()).length === 3, 'Kategorie klappt auf');

  // Formular: Vorschlag, eigene Wahl, Speichern
  await go('/task/edit');
  await page.getByRole('textbox', { name: 'Was?' }).fill('Staubsaugen oben'); await page.waitForTimeout(300);
  ok((await B(/^Priorität 2/).getAttribute('aria-pressed')) === 'true', 'Formular schlägt eine Priorität vor');
  await B(/^Priorität 1/).click(); await page.waitForTimeout(300);
  ok(await V(/Muss sein/).isVisible(), 'Erklärung zur gewählten Stufe');
  await shot('6-neues-aemtli');
  await B('Speichern', { exact: true }).click(); await page.waitForTimeout(1500);
  const made = db.tasks.find((t) => t.title === 'Staubsaugen oben');
  ok(made && made.priority === 1, 'Priorität 1 gespeichert');
  await go('/task/edit');
  await page.getByRole('textbox', { name: 'Was?' }).fill('Regal abstauben');
  await B('Speichern', { exact: true }).click(); await page.waitForTimeout(1500);
  ok(db.tasks.find((t) => t.title === 'Regal abstauben').priority === null, 'Ohne Wahl bleibt es beim Vorschlag');
  await go('/task/edit?id=t4'); await B(/^Priorität 3/).click();
  await B('Speichern', { exact: true }).click(); await page.waitForTimeout(1500);
  ok(db.tasks.find((t) => t.id === 't4').priority === 3, 'Priorität lässt sich nachträglich ändern');

  // Bilder der vollen Liste, hell und dunkel
  const views = [['light', {}], ['dark', { colorScheme: 'dark' }]];
  for (const [mode, opt] of views) {
    const db2 = seed();
    const p = await loggedInPage(browser, db2, db2.users[0], { ...devices['iPhone 13'], ...opt });
    p.on('pageerror', (e) => errors.push(e.message));
    if (mode === 'dark') {
      await p.getByRole('button', { name: /^Das Wichtigste/ }).click(); await p.waitForTimeout(900);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/7-schnelluebersicht-dunkel.png` });
    }
    await p.goto(APP + '/tasks'); await p.waitForTimeout(2000);
    ok((await p.getByRole('button', { name: /^Priorität 1/ }).getAttribute('aria-pressed')) === 'true', `Liste beginnt bei Prio 1 (${mode})`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${mode === 'dark' ? '8-liste-dunkel' : '4-liste'}.png` });
  }

  ok(errors.length === 0, `Keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'Alles OK');
  process.exit(failed ? 1 : 0);
})();

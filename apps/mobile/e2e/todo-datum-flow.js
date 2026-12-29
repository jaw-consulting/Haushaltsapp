// spec 29: To-do mit Datum und Erinnerung. Ablauf: node e2e/serve.js dist & node e2e/todo-datum-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Feste Uhr (Mittwoch 10 Uhr), damit «Vorabend 19 Uhr» immer noch kommt
const NOW = new Date('2026-12-23T10:00:00').getTime();

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const HH = db.households[0].id;
  const at = new Date(NOW - 86400000).toISOString();
  const yesterday = iso(new Date(NOW - 86400000));
  db.todos.push({ id: 'tdA', household_id: HH, member_id: 'm-anna', title: 'Steuererklärung', done_at: null, done_by: null, favor_to: null, favor_status: null, created_at: at, due_on: null, remind_at: null });
  db.todos.push({ id: 'tdB', household_id: HH, member_id: 'm-anna', title: 'Velo-Vignette', done_at: null, done_by: null, favor_to: null, favor_status: null, created_at: at, due_on: yesterday, remind_at: null });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  await page.clock.setFixedTime(NOW);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/');
  ok(/Heute fällig: Velo-Vignette/.test(await body()), 'Start: überfälliges To-do als Hinweis');

  await go('/todo');
  let t = await body();
  ok(/Wartet schon/.test(t), 'Liste: überfällig markiert');
  ok(t.indexOf('Velo-Vignette') < t.indexOf('Steuererklärung'), 'Liste: mit Datum zuoberst');

  await page.getByText('Steuererklärung', { exact: true }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Morgen', exact: true }).click();
  await page.waitForTimeout(1500);
  const a = db.todos.find((x) => x.id === 'tdA');
  ok(a.due_on === iso(new Date(NOW + 86400000)), 'Bis wann: Morgen gespeichert');
  await page.getByRole('button', { name: 'Am Vorabend, 19 Uhr' }).click();
  await page.waitForTimeout(1500);
  const exp = new Date(`${a.due_on}T19:00:00`); exp.setDate(exp.getDate() - 1);
  ok(a.remind_at && new Date(a.remind_at).getTime() === exp.getTime(), 'Erinnerung am Vorabend gespeichert');
  await page.getByRole('button', { name: 'Wochenende' }).click();
  await page.waitForTimeout(1500);
  const exp2 = new Date(`${a.due_on}T19:00:00`); exp2.setDate(exp2.getDate() - 1);
  ok(a.due_on !== iso(new Date(NOW + 86400000)) && new Date(a.remind_at).getTime() === exp2.getTime(), 'Datum ändern: Erinnerung wandert mit');
  await page.getByRole('button', { name: 'Morgen', exact: true }).click();
  await page.waitForTimeout(1200);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.getByRole('button', { name: 'Ohne' }).click();
  await page.waitForTimeout(1500);
  ok(a.due_on === null && a.remind_at === null, 'Ohne Datum: Erinnerung weg');
  await page.getByRole('button', { name: 'Schliessen' }).last().click();

  // R15 E58: um 23 Uhr nur Zeiten, die noch kommen
  await page.clock.setFixedTime(new Date('2026-12-23T23:02:00').getTime());
  await go('/todo');
  await page.getByText('Steuererklärung', { exact: true }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Heute', exact: true }).click();
  await page.waitForTimeout(1500);
  const btn = (n) => page.getByRole('button', { name: n }).count();
  ok(!(await btn('Am Tag, 8 Uhr')) && !(await btn('Am Vorabend, 19 Uhr')), 'E58: vergangene Zeiten ausgeblendet');
  await page.getByRole('button', { name: 'In 1 Stunde' }).click();
  await page.waitForTimeout(1500);
  ok(a.remind_at && new Date(a.remind_at).getTime() === new Date('2026-12-24T00:05:00').getTime(), 'E58: «In 1 Stunde» gespeichert (00:05)');
  await page.getByRole('button', { name: 'Schliessen' }).last().click();

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

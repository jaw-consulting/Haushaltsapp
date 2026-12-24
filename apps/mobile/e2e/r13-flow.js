// Nutzertest R13: E47 Hinweis auf dem Start, wenn jemand meinen Gefallen erledigt hat; E48 Danke-Vorschläge ohne Kinder.
// Ablauf: node e2e/serve.js dist & node e2e/r13-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const HH = db.households[0].id;
  const at = new Date(Date.now() - 3600000).toISOString();
  db.todos.push({ id: 'td1', household_id: HH, member_id: 'm-anna', title: 'Paket abholen', done_at: at, done_by: 'm-ben', favor_to: 'm-ben', favor_status: 'accepted', created_at: at });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/');
  ok(/Ben hat deinen Gefallen erledigt: Paket abholen/.test(await body()), 'E47: Hinweis auf dem Start');
  await page.getByText(/hat deinen Gefallen erledigt/).click();
  await page.waitForTimeout(2000);
  ok(page.url().includes('/thanks'), 'E47: Tippen führt zum Danke');
  await go('/');
  ok(!/hat deinen Gefallen erledigt/.test(await body()), 'E47: nach dem Antippen weg');

  db.todos.push({ id: 'td2', household_id: HH, member_id: 'm-anna', title: 'Velo flicken', done_at: at, done_by: 'm-ben', favor_to: 'm-ben', favor_status: 'accepted', created_at: at });
  // E49: jeder Gefallen eigenes Danke, danach «Gedankt ✓»
  for (const title of ['Paket abholen', 'Velo flicken']) {
    await go('/todo');
    await page.getByText(title, { exact: true }).click();
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Danke senden' }).last().click();
    await page.waitForTimeout(3000);
  }
  ok(db.thanks.filter((t) => /^(Einen Gefallen|Noch einen Gefallen)$/.test(t.title)).length === 2, 'E49: zwei Gefallen, zwei Danke');
  await go('/todo');
  ok(((await body()).match(/Gedankt ✓/g) || []).length === 2, 'E49: danach «Gedankt ✓» statt Danke');

  // E48: Haushalt mit Kind Lia zeigt Familien-Vorschläge, ohne Kinder nicht
  await go('/thanks?to=m-ben');
  ok(/Kinder ins Bett gebracht/.test(await body()), 'E48: Familie sieht Kinder-Vorschlag');
  db.members = db.members.filter((m) => m.id !== 'm-lia');
  await go('/thanks?to=m-ben');
  const t = await body();
  ok(!/Kinder ins Bett gebracht|Znüni/.test(t) && /Bad geputzt/.test(t), 'E48: ohne Kinder passende Vorschläge');

  // E53: «Alle der Reihe nach» speichert alles auf einmal, «Fertig» wartet
  db.tasks.filter((t) => t.module === 'chores' || !t.module).slice(0, 6).forEach((t) => Object.assign(t, { assignment: 'open', assignee_id: null, archived_at: null, done_at: null }));
  // R14 E55: Familie bekommt «Abwechselnd unter den Erwachsenen»
  db.households[0].household_type = 'family';
  await go('/assign');
  ok((await page.getByRole('button', { name: 'Abwechselnd unter den Erwachsenen' }).count()) === 1, 'E55: Familie hat einen Knopf fürs Abwechseln');
  db.households[0].household_type = 'shared';
  await go('/assign');
  await page.getByRole('button', { name: 'Alle der Reihe nach' }).click();
  await page.waitForTimeout(2500);
  const left = db.tasks.filter((t) => (t.module === 'chores' || !t.module) && !t.archived_at && !t.done_at && t.assignment === 'open');
  ok(left.length === 0, `E53: kein Ämtli bleibt ohne Person (${left.length})`);
  ok(/Ämtli wechseln jetzt der Reihe nach/.test(await body()) && !(await page.getByRole('button', { name: 'Alle der Reihe nach' }).count()), 'E53: Bestätigung, Knopf weg');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

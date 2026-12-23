// Nutzertest R12: Tägliches, heute erledigt, nicht unter «Später» (E45); gelöstes Rätsel zählt auf dem Start (E46).
// Ablauf: node e2e/serve.js dist & node e2e/r12-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  // Holz heizen (täglich, Prio 1) heute erledigt: fällig morgen. Dazu ein wöchentliches Prio-1-Ämtli für morgen.
  db.tasks.find((t) => t.id === 't1').due_on = day(1);
  const t5 = db.tasks.find((t) => t.id === 't5');
  db.tasks.push({ ...t5, id: 'w1', title: 'Kehrichtsack rausstellen', due_on: day(1), priority: 1 });
  db.kid_rewards.push({ id: 'r1', household_id: 'hh-1', member_id: null, title: 'Glace', emoji: '🍦', stars: 1, archived_at: null });
  db.reward_riddles.push({ reward_id: 'r1', member_id: 'm-lia', household_id: 'hh-1', solved_at: new Date().toISOString() });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const body = () => page.locator('body').innerText();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2500); };

  await go('/tasks');
  const t = await body();
  ok(/Kehrichtsack rausstellen/.test(t), 'E45: Wöchentliches von morgen unter «Diese Woche»');
  ok(!/Später \(/.test(t) || !(await page.getByText('Holz heizen').count()), 'E45: heute erledigtes Tägliches nicht unter «Später»');

  await go('/');
  ok(/1\s*\n\s*Kinder/.test(await body()), 'E46: Start zählt das gelöste Rätsel bei «Kinder»');

  ok(errors.length === 0, `keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

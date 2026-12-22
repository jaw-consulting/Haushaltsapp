// spec 25: Altersspanne, Rätsel vor der Belohnung, Ämtli als Mitmach-Szenen, Kinder-Ämtli per Tipp.
// Ablauf: node e2e/serve.js dist & node e2e/raetsel-flow.js   (SHOTS=<Ordner> speichert Bilder, DARK=1 dunkel)
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const SHOTS = process.env.SHOTS;

/** Löst gerechnete und feste Rätsel für 6–8 wie ein Kind, das alles weiss. */
const KNOWN = ['8', '7', '12', '3', 'Donnerstag', 'Der Kamm', 'Das Handtuch', 'Der Tisch', 'Fledermaus', 'Kalb', 'Schmetterling', 'Grün', 'Im Herbst', 'Wasser und Licht', 'Mia'];
function solve(text, options) {
  let m = text.match(/(\d+) ([+−]) (\d+)/);
  if (m) return String(m[2] === '+' ? +m[1] + +m[3] : m[1] - m[3]);
  m = text.match(/(\d+), (\d+), (\d+), \?/);
  if (m) return String(2 * m[3] - m[2]);
  const q = { Spinne: '8', Woche: '7', Monate: '12', Dreieck: '3' };
  for (const k of Object.keys(q)) if (text.includes(k)) return q[k];
  return options.find((o) => KNOWN.includes(o));
}

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const lia = db.members.find((m) => m.id === 'm-lia');
  lia.age_band = null; lia.avatar = null;
  const t0 = db.tasks.find((t) => t.id === 't12');
  db.kid_rewards.push({ id: 'r1', household_id: 'hh-1', member_id: null, title: 'Glace', emoji: '🍦', stars: 3, archived_at: null });
  db.kid_rewards.push({ id: 'r2', household_id: 'hh-1', member_id: null, title: 'Kino', emoji: '🎬', stars: 20, archived_at: null });
  for (let i = 0; i < 4; i++) db.thanks.push({ id: 'g' + i, household_id: 'hh-1', to_member_id: 'm-lia', member_id: 'm-anna', kind: 'star', created_at: new Date().toISOString() });
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const B = (n, exact = true) => page.getByRole('button', { name: n, exact }).locator('visible=true').first();
  const V = (t) => page.getByText(t).locator('visible=true').first();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(1800); };
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };

  // Eltern: Rätsel offen, darum noch kein «Einlösen»; Kinder-Ämtli mit einem Tipp
  await go('/settings');
  await page.getByText('Alter für die Rätsel, Ämtli, Belohnungen').click(); await page.waitForTimeout(1200);
  const gate = async () => { const [, a, b] = (await V(/Bitte rechne/).innerText()).match(/(\d+) × (\d+)/); await page.getByLabel('Ergebnis').fill(String(a * b)); await B('Weiter').click(); await page.waitForTimeout(1000); };
  await gate();
  ok(await V('🧩 Rätsel offen').isVisible() && !(await page.getByRole('button', { name: 'Einlösen' }).count()), 'Eltern: ohne Rätsel kein Einlösen');
  for (const c of ['Zimmer aufräumen', 'Zähne putzen', 'Kleider versorgen', 'Tisch decken']) { await B(`+ ${c}`).click(); await page.waitForTimeout(350); }
  const added = db.tasks.filter((t) => t.assignee_id === 'm-lia' && t.repeat_unit === 'day');
  ok(added.length === 4 && added.every((t) => t.due_on), 'Eltern: vier Kinder-Ämtli hinzugefügt, täglich ab heute');
  ok(!(await page.getByRole('button', { name: '+ Zähne putzen' }).count()), 'Eltern: hinzugefügte Ämtli verschwinden aus den Vorschlägen');
  await shot('8-eltern');

  // Altersspanne beim ersten Öffnen
  await go('/kids/m-lia');
  ok(await V('Wie alt bist du, Lia?').isVisible(), 'Alter: Frage beim ersten Öffnen');
  await shot('1-alter');
  await B('6–8 Jahre').click(); await page.waitForTimeout(900);
  ok(lia.age_band === '6-8' && await V('Welches Tier kommt zu dir?').isVisible(), 'Alter: Spanne gespeichert, danach Tier wählen');
  await page.getByRole('radio', { name: 'Fuchs' }).click(); await B('Fuchs nehmen').click(); await page.waitForTimeout(2600);
  await shot('2-kinderansicht');
  await page.waitForTimeout(1500);
  await B('Zähne putzen').scrollIntoViewIfNeeded(); await page.waitForTimeout(1500); await shot('3-aemtli-filme');

  // Mitmach-Szene: antippen erledigt Teile, meldet aber nichts
  const play = async (title, name) => {
    await B(title).click(); await page.waitForTimeout(700);
    const parts = await page.getByRole('button', { name: /^Teil \d von \d antippen$/ }).count();
    for (let i = 1; i <= parts; i++) {
      await page.getByRole('button', { name: `Teil ${i} von ${parts} antippen` }).click(); await page.waitForTimeout(250);
      if (i === Math.ceil(parts / 2)) { await page.waitForTimeout(400); await shot(name); }
    }
    await page.waitForTimeout(900);
    const done = await V('So geht’s! Jetzt du in echt.').isVisible();
    await shot(name + '-fertig');
    return done && parts >= 3;
  };
  ok(await play('Zimmer aufräumen', '4-zimmer') && db.kid_claims.length === 0, 'Szene: Zimmer aufgeräumt, Ämtli noch nicht gemeldet');
  await B('Noch nicht fertig').click(); await page.waitForTimeout(500);
  ok(await play('Zähne putzen', '5-zaehne'), 'Szene: Zähne geputzt'); await B('Noch nicht fertig').click(); await page.waitForTimeout(500);
  ok(await play('Kleider versorgen', '5-kleider'), 'Szene: Kleider versorgt'); await B('Noch nicht fertig').click(); await page.waitForTimeout(500);
  ok(await play('Tisch decken', '5-tisch'), 'Szene: Tisch gedeckt');
  await B('Tisch decken ist fertig').click(); await page.waitForTimeout(600);
  ok(db.kid_claims.length === 1, 'Szene: «Fertig» meldet das Ämtli');
  await V(/Super, Lia!/).waitFor({ timeout: 6000 }); await B('Weiter').click(); await page.waitForTimeout(500);

  // Rätsel: falsch ist nicht schlimm, richtig gibt die Belohnung frei
  ok(!(await page.getByRole('button', { name: 'Rätsel lösen für Kino' }).count()), 'Rätsel: ohne genug Sterne kein Rätsel');
  await B('Rätsel lösen für Glace').click(); await page.waitForTimeout(700);
  const options = async () => {
    const skip = /Vorlesen|Später|Nochmals/;
    const names = await page.locator('[role=dialog] [role=button], [aria-modal=true] [role=button]').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label') || e.innerText));
    return [...new Set(names)].filter((n) => !skip.test(n));
  };
  const text = () => page.locator('[aria-modal=true]').innerText();
  await shot('6-raetsel');
  let opts = await options(); let right = solve(await text(), opts);
  const wrong = opts.filter((o) => o !== right);
  await B(wrong[0]).click(); await page.waitForTimeout(300);
  ok(await V('Fast! Probier es nochmals.').isVisible() && db.reward_riddles.length === 0, 'Rätsel: einmal falsch, nochmals probieren');
  await B(wrong[1]).click(); await page.waitForTimeout(300);
  ok(await V('Hier kommt ein neues Rätsel.').isVisible(), 'Rätsel: zweimal falsch bringt ein neues');
  await page.waitForTimeout(1700);
  opts = await options(); right = solve(await text(), opts);
  await page.route('**/rpc/solve_reward_riddle', (r) => r.abort(), { times: 1 });
  await B(right).click(); await page.waitForTimeout(1800);
  ok(await B('Nochmals versuchen').isVisible() && db.reward_riddles.length === 0, 'Rätsel: ohne Netz bleibt es gelöst, nochmals senden');
  await B('Nochmals versuchen').click(); await page.waitForTimeout(1000);
  ok(db.reward_riddles.length === 1 && await V('🍦 Glace').isVisible(), 'Rätsel: richtig gelöst, Feier');
  await shot('7-geloest');
  await B('Weiter').click(); await page.waitForTimeout(700);
  ok(await V('Geschafft! Zeig es deinen Eltern.').isVisible() && !(await page.getByRole('button', { name: 'Rätsel lösen für Glace' }).count()), 'Rätsel: Ticket für die Eltern statt nochmals Rätsel');
  await page.evaluate(() => { for (const e of document.querySelectorAll('*')) if (e.scrollTop) e.scrollTop = 0; });

  // Eltern lösen ein, danach braucht es ein neues Rätsel
  await B('Kinder-Modus verlassen (nur für Eltern)').click(); await gate();
  await page.getByText('Bestätigen und Belohnungen').click(); await page.waitForTimeout(1200);
  await B('Einlösen').click(); await page.waitForTimeout(900);
  ok(db.reward_redemptions.length === 1 && db.reward_riddles.length === 0, 'Eltern: eingelöst, Rätsel verbraucht');
  await B('9–11').click(); await page.waitForTimeout(500);
  ok(lia.age_band === '9-11', 'Eltern: Altersspanne geändert');

  ok(errors.length === 0, `keine Seitenfehler ${errors.slice(0, 2).join(' | ')}`);

  // Alle Szenen auf einen Blick
  if (SHOTS) {
    db.tasks = ['Tisch abräumen', 'Bett machen', 'Schuhe versorgen', 'Hände waschen', 'Schulsack packen', 'Haustier füttern', 'Pflanzen giessen', 'Geschirr abwaschen', 'Abfall rausbringen', 'Boden wischen', 'Oma anrufen', 'Katze füttern'].map((title, i) => ({ ...t0, id: 'z' + i, title, category: 'other' }));
    const wide = await loggedInPage(browser, db, db.users[0], { viewport: { width: 1000, height: 1500 } });
    await wide.goto(APP + '/kids/m-lia'); await wide.waitForTimeout(1200);
    if (await wide.getByRole('button', { name: 'Weiter' }).count()) await wide.getByRole('button', { name: 'Weiter' }).first().click();
    await wide.waitForTimeout(2300); await wide.screenshot({ path: `${SHOTS}/9-alle-szenen-a.png` });
    await wide.waitForTimeout(2600); await wide.screenshot({ path: `${SHOTS}/9-alle-szenen-b.png` });
  }
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

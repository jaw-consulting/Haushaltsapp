// spec 35: Ämtli für mehrere Personen. Anna erstellt für sich und Ben, Ben hakt ab, Anna sieht es und dankt.
// Ablauf: node e2e/serve.js dist & node e2e/gemeinsam-flow.js   (SHOTS=ordner legt Bilder ab)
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
  const phone = devices['iPhone 13'];
  const anna = await loggedInPage(browser, db, db.users[0], phone);
  const ben = await loggedInPage(browser, db, db.users[1], phone);
  const errors = [];
  for (const p of [anna, ben]) p.on('pageerror', (e) => errors.push(e.message));
  const B = (p, name, o) => p.getByRole('button', { name, ...o }).locator('visible=true').first();
  const V = (p, t, o) => p.getByText(t, o).locator('visible=true').first();
  const sees = (l) => l.waitFor({ timeout: 4000 }).then(() => true, () => false);
  const go = async (p, r) => { await p.goto(APP + r); await p.waitForTimeout(1800); };
  const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);

  await go(anna, '/task/edit');
  await anna.getByRole('textbox', { name: 'Was?' }).fill('Abfall raustragen');
  await B(anna, /^Priorität 1/).click();
  await B(anna, 'Ich', { exact: true }).click(); await B(anna, 'Ben', { exact: true }).click();
  ok(await sees(V(anna, 'Zuständig: Ben')), 'Ohne «Mehrere» ist immer eine Person zuständig');
  await B(anna, '👥 Mehrere').click();
  ok(await sees(V(anna, /Gemeinsam: du, Ben\. Wer gerade Zeit hat/)), '«Mehrere» wählt die Erwachsenen vor');
  await B(anna, 'Ben', { exact: true }).click();
  ok(await sees(V(anna, /Tippe mindestens zwei Personen an/)) && (await B(anna, 'Speichern').isDisabled()), 'Eine Person reicht bei «Mehrere» nicht');
  await B(anna, 'Ben', { exact: true }).click(); await anna.waitForTimeout(300);
  await shot(anna, '1-mehrere');
  await B(anna, 'Speichern').click(); await anna.waitForTimeout(1200);
  const t = db.tasks.find((x) => x.title === 'Abfall raustragen');
  ok(t && t.assignment === 'all' && t.rotation_ids.join() === 'm-anna,m-ben' && t.priority === 1, 'Gespeichert für Anna und Ben, Prio 1');
  Object.assign(t, { stand_in_for: null, swap_offered_by: null, project_id: null, season_months: null });

  for (const [p, n] of [[anna, 'Anna'], [ben, 'Ben']]) {
    await go(p, '/tasks'); await B(p, 'Ich', { exact: true }).click(); await B(p, /^Priorität 1/).click();
    ok(await sees(V(p, 'Abfall raustragen')), `${n} sieht es unter «Ich»`);
  }
  await shot(ben, '2-bei-ben');
  await B(ben, 'Lia', { exact: true }).click(); await ben.waitForTimeout(400);
  ok(!(await V(ben, 'Abfall raustragen').isVisible()), 'Bei Lia steht es nicht');
  await B(ben, 'Ich', { exact: true }).click();
  await ben.getByRole('checkbox', { name: 'Abfall raustragen erledigt' }).locator('visible=true').click();
  ok(await sees(V(ben, /^Erledigt von dir, \d\d:\d\d$/)), 'Ben hakt ab: «Erledigt von dir»');
  const gone = await ben.getByRole('checkbox', { name: 'Abfall raustragen erledigt' }).locator('visible=true').first().waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false);
  if (!gone) await shot(ben, 'debug-ben');
  ok(gone, 'Bei Ben nicht mehr offen');

  await go(anna, '/');
  ok(await sees(V(anna, 'Ben hat «Abfall raustragen» erledigt.')), 'Annas Start meldet es');
  await shot(anna, '3-start');
  await go(anna, '/tasks'); await B(anna, 'Ich', { exact: true }).click(); await B(anna, /^Priorität 1/).click();
  ok(await sees(V(anna, /^Erledigt von Ben, \d\d:\d\d$/)), 'Anna sieht «Erledigt von Ben» unter «Ich»');
  ok(!(await anna.getByRole('checkbox', { name: 'Abfall raustragen erledigt' }).locator('visible=true').count()), 'Bei Anna nicht mehr offen');
  await V(anna, 'Heute erledigt').evaluate((e) => e.scrollIntoView({ block: 'center' })); await anna.waitForTimeout(400);
  await shot(anna, '4-erledigt-von');
  await B(anna, 'Danke sagen für Abfall raustragen').click(); await anna.waitForTimeout(1200);
  await shot(anna, '5-danke');
  await anna.getByRole('button', { name: /Danke/ }).locator('visible=true').last().click(); await anna.waitForTimeout(1500);
  const c = db.completions.find((x) => x.task_id === t.id);
  ok(db.thanks.some((x) => x.completion_id === c.id && x.to_member_id === 'm-ben'), 'Danke geht an Ben');
  await go(anna, '/tasks');
  ok(await sees(V(anna, '💚 Gedankt')), 'Danach steht «Gedankt»');
  await go(anna, `/task/${t.id}`);
  ok((await sees(V(anna, 'Anna & Ben'))) && (await sees(V(anna, /^Erledigt von Ben/))), 'Detail zeigt beide Namen und wer es war');

  // Runde 19 E61: Liste steht auf «Wichtig», neues Ämtli «Kann warten» ist nach dem Speichern trotzdem zu sehen
  await go(anna, '/tasks'); await B(anna, 'Ben', { exact: true }).click(); await B(anna, /^Priorität 1/).click();
  await anna.getByRole('button', { name: 'Neu hinzufügen' }).locator('visible=true').first().click(); await anna.waitForTimeout(600);
  await anna.getByRole('menuitem', { name: 'Neues Ämtli' }).click(); await anna.waitForTimeout(1500);
  await anna.getByRole('textbox', { name: 'Was?' }).fill('Fenster putzen');
  await B(anna, /^Priorität 3/).click(); await B(anna, 'Ich', { exact: true }).click();
  await B(anna, 'Speichern').click(); await anna.waitForTimeout(1800);
  ok(/\/tasks$/.test(anna.url()) && (await sees(V(anna, 'Fenster putzen'))), 'E61: neues Ämtli nach dem Speichern gleich sichtbar');
  await shot(anna, '6-nach-speichern');

  // Runde 19 E62: einmalig für mehrere = gemeinsam, kein «Der Reihe nach»
  await go(anna, '/task/edit');
  await anna.getByRole('textbox', { name: 'Was?' }).fill('Grossputz Küche');
  await B(anna, '👥 Mehrere').click(); await anna.getByRole('tab', { name: 'Der Reihe nach' }).locator('visible=true').click();
  ok(await sees(V(anna, /^Der Reihe nach: du → Ben/)), 'Wiederkehrend geht «Der Reihe nach»');
  await B(anna, 'Einmal', { exact: true }).click(); await anna.waitForTimeout(300);
  ok(!(await anna.getByRole('tab', { name: 'Der Reihe nach' }).locator('visible=true').count()) && (await sees(V(anna, /^Gemeinsam: du, Ben/))), 'E62: bei «Einmal» gemeinsam, ohne «Der Reihe nach»');
  await shot(anna, '7-einmal-gemeinsam');
  await B(anna, 'Speichern').click(); await anna.waitForTimeout(1200);
  const gp = db.tasks.find((x) => x.title === 'Grossputz Küche');
  ok(gp && gp.assignment === 'all' && gp.repeat_unit === 'none', 'E62: als gemeinsam gespeichert');

  // Runde 19 W7: beim gemeinsamen Ämtli antippen, wer mitgeholfen hat, auch das Kind
  const base = db.tasks.find((x) => x.id === 't4');
  db.tasks.push({ ...base, id: 'tw7', title: 'Garage aufräumen', priority: 1, assignment: 'all', assignee_id: null, rotation_ids: ['m-anna', 'm-ben', 'm-lia'], repeat_unit: 'month', due_on: base.due_on });
  // W8: der Reihe nach, täglich
  db.tasks.push({ ...base, id: 'tw8', title: 'Abendessen kochen', priority: 1, assignment: 'rotate', assignee_id: 'm-anna', rotation_ids: ['m-anna', 'm-ben'], repeat_unit: 'day', due_on: base.due_on });
  await go(anna, '/tasks'); await B(anna, 'Alle', { exact: true }).click(); await B(anna, /^Priorität 1/).click();
  ok(await sees(V(anna, /Anna, morgen Ben 🔁/)), 'W8: Zeile zeigt «Anna, morgen Ben 🔁»');
  await shot(anna, '8-reihe-nach');
  await anna.getByRole('checkbox', { name: 'Garage aufräumen erledigt' }).locator('visible=true').click();
  ok((await sees(B(anna, 'Mit Lia'))) && (await B(anna, 'Mit Ben').isVisible()), 'W7: Meldung bietet Ben und Lia an');
  await shot(anna, '9-mithelfer');
  await B(anna, 'Mit Lia').click(); await anna.waitForTimeout(800);
  const gc = db.completions.find((x) => x.task_id === 'tw7' && !x.together_of);
  ok(db.completions.some((x) => x.together_of === gc.id && x.member_id === 'm-lia'), 'W7: Lia bekommt die Gutschrift');
  ok((await sees(B(anna, 'Mit Ben'))) && !(await B(anna, 'Mit Lia').isVisible()), 'W7: Ben lässt sich danach noch dazu tippen');
  await B(anna, 'Mit Ben').click(); await anna.waitForTimeout(800);
  ok(db.completions.some((x) => x.together_of === gc.id && x.member_id === 'm-ben'), 'W7: Ben auch');

  // «Person ändern» -> Mehrere, und das Kind ist auch dabei
  await go(anna, '/task/t4');
  await B(anna, 'Person ändern').click(); await B(anna, '👥 Mehrere').click(); await anna.waitForTimeout(1500);
  await B(anna, 'Lia', { exact: true }).click();
  ok(await sees(V(anna, /Gemeinsam: du, Ben, Lia/)), 'Aus dem Detail direkt mehrere wählen');
  await B(anna, 'Speichern').click(); await anna.waitForTimeout(1200);
  ok(db.tasks.find((x) => x.id === 't4').rotation_ids.join() === 'm-anna,m-ben,m-lia', 'Alle drei gespeichert');
  await go(anna, '/kids/m-lia');
  ok(await sees(V(anna, 'Staubsaugen')), 'Lia sieht das gemeinsame Ämtli im Kindermodus');

  ok(errors.length === 0, `keine Seitenfehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  console.log(failed ? `${failed} Fehler` : 'Alles gut');
  process.exit(failed ? 1 : 0);
})();

// spec 30: Familientablet. «Wer bist du?», PIN, Wechsel zwischen zwei Konten und Kind, Abmelden, Pause.
// Ablauf: node e2e/serve.js dist & node e2e/familientablet-flow.js   (SHOTS=<Ordner> speichert Bilder)
const { chromium } = require('playwright');
const { seed, loggedInPage, passGate } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const SHOTS = process.env.SHOTS;

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const todo = (id, title, member_id) => ({ id, household_id: 'hh-1', member_id, title, done_at: null, done_by: null, favor_to: null, favor_status: null, created_at: new Date().toISOString() });
  db.todos.push(todo('p1', 'Geschenk für Ben kaufen', 'm-anna'), todo('p2', 'Bens Geheimnis', 'm-ben'));
  const page = await loggedInPage(browser, db, db.users[0], { viewport: { width: 1280, height: 800 }, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const B = (n) => page.getByRole('button', { name: n, exact: true }).locator('visible=true').first();
  const V = (t) => page.getByText(t).locator('visible=true').first();
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
  const pin = async (p) => { for (const d of p) await B(d).click(); await wait(400); };
  const asks = async () => { await V('Wer bist du?').waitFor({ timeout: 8000 }); return true; };
  page.setDefaultTimeout(8000);
  const at = () => new URL(page.url()).pathname;

  ok(await B('Einstellungen').isVisible() && !(await page.getByText('Wer bist du?').count()), 'Im Browser und auf Handys bleibt alles wie bisher');
  await page.goto(APP + '/settings'); await wait(1500);
  await page.getByRole('switch', { name: 'Familientablet' }).click(); await wait(400);
  await shot('5-einstellungen');
  ok(at() === '/settings', 'Einschalten wirft niemanden hinaus');

  // Neustart: fragt zuerst, zeigt nichts dahinter
  await page.goto(APP + '/todo');
  ok(await asks() && !(await page.getByText('Geschenk für Ben kaufen').count()), 'Nach dem Start fragt die App, auch bei einem direkten Link');
  await wait(800); await shot('1-wer-bist-du');
  await B('Ich bin Anna').click(); await wait(300);
  await V('Wähle eine PIN für dein Profil').waitFor();
  await pin('1234'); await pin('9999');
  ok(await V('Die zwei PINs sind verschieden. Bitte nochmals.').isVisible(), 'Zwei verschiedene PINs werden bemerkt');
  await pin('1234'); await pin('1234'); await wait(1500);
  ok(at() === '/' && await page.getByText(/Hey Anna!/).locator('visible=true').first().isVisible(), 'Anna landet auf ihrer Startseite');
  await shot('3-profil');

  // Ben: einmal Passwort, falsches Konto wird abgelehnt
  await B('Profil wechseln').click(); await asks();
  await B('Ich bin Ben').click(); await wait(300);
  const login = async (mail, pw) => { await page.getByLabel('E-Mail').fill(mail); await page.getByLabel('Passwort').fill(pw); await B('Anmelden').click(); await wait(900); };
  await login('anna@test.ch', 'geheim123');
  ok(await V('Dieses Konto gehört nicht zu Ben.').isVisible(), 'Fremdes Konto öffnet Bens Profil nicht');
  await login('ben@test.ch', 'falschfalsch');
  ok(await V(/E-Mail oder Passwort stimmt nicht/).isVisible(), 'Falsches Passwort wird gemeldet');
  await login('ben@test.ch', 'benpasswort');
  await B('Ohne PIN').click(); await wait(2500);
  ok(await page.getByText(/Hey Ben!/).locator('visible=true').first().isVisible(), 'Ben ist in seinem Profil');
  await page.getByRole('button', { name: /^To-do/ }).first().click(); await wait(1500);
  ok(await V('Bens Geheimnis').isVisible() && !(await page.getByText('Geschenk für Ben kaufen').count()), 'Ben sieht nur seine privaten To-dos');

  // Zurück zu Anna: PIN nötig, falsche PIN hält auf
  await page.goto(APP + '/'); await asks();
  await B('Ich bin Anna').click(); await wait(300);
  await pin('0000');
  ok(await V('Diese PIN stimmt nicht.').isVisible(), 'Falsche PIN öffnet nichts');
  await shot('2-pin');
  await pin('1234'); await wait(2500);
  await page.getByRole('button', { name: /^To-do/ }).first().click(); await wait(1500);
  ok(await V('Geschenk für Ben kaufen').isVisible() && !(await page.getByText('Bens Geheimnis').count()), 'Anna sieht nur ihre privaten To-dos');

  // Kind: direkt in den Kindermodus, ohne Eltern-Prüfung zurück zur Auswahl
  await page.goto(APP + '/'); await asks();
  await B('Ich bin Lia').click(); await wait(2000);
  ok(at() === '/kids/m-lia' && await V('Hallo Lia!').isVisible(), 'Lia landet im Kindermodus');
  await shot('4-kind');
  await page.goBack().catch(() => {}); await wait(1500);
  ok(!(await page.getByText(/Hey Anna!/).locator('visible=true').count()), 'Zurück-Geste führt nicht in Annas Profil');
  if (await page.getByText('Wer bist du?').count() === 0) await B('Profil wechseln').click();
  await asks();
  // Ben hat keine PIN: Eltern-Prüfung hält Kinder draussen
  await B('Ich bin Ben').click(); await wait(300);
  ok(await V('Nur für Eltern').isVisible(), 'Ohne PIN kommt für Erwachsene die Eltern-Prüfung');
  await passGate(page); await wait(2000);
  ok(at() === '/' && await page.getByText(/Hey Ben!/).locator('visible=true').first().isVisible(), 'Danach ist Ben drin, nicht im Kindermodus');

  await page.goto(APP + '/'); await asks();
  // Abmelden betrifft nur Ben
  await B('Ich bin Ben').click(); await wait(300); await passGate(page); await wait(2000);
  await B('Einstellungen').click(); await wait(1200);
  await V('Abmelden').click(); await wait(2500);
  ok(await asks(), 'Nach dem Abmelden bleibt die Auswahl');
  await B('Ich bin Ben').click(); await wait(400);
  ok(await page.getByLabel('Passwort').isVisible(), 'Ben braucht wieder sein Passwort');
  await B('Zurück').click();

  // Abgelaufene, ungültige Anmeldung: Passwort nötig, Anna bleibt angemeldet
  await page.evaluate(() => { const p = JSON.parse(localStorage['family:profiles']); p['u-ben'] = { login: { access: 'x', refresh: 'r-u-ben', expiresAt: 1 }, asked: true }; localStorage['family:profiles'] = JSON.stringify(p); });
  db.revoked = ['u-ben'];
  await B('Ich bin Ben').click(); await wait(300); await passGate(page); await wait(800);
  ok(await V('Bitte melde dich auf diesem Tablet neu an.').isVisible(), 'Ungültige Anmeldung führt zum Passwort');
  await B('Zurück').click(); await B('Ich bin Anna').click(); await wait(300); await pin('1234'); await wait(2000);
  ok(await page.getByText(/Hey Anna!/).locator('visible=true').first().isVisible(), 'Annas Anmeldung bleibt davon unberührt');

  // Pause: nach 10 Minuten ohne Berührung fragt die App wieder
  await page.clock.install();
  await page.goto(APP + '/'); await asks();
  await B('Ich bin Lia').click(); await V('Hallo Lia!').waitFor();
  await page.clock.fastForward(9 * 60_000); await wait(800);
  ok(await V('Hallo Lia!').isVisible(), 'Nach 9 Minuten bleibt das Profil offen');
  await page.clock.fastForward(2 * 60_000);
  ok(await asks(), 'Nach 10 Minuten Pause fragt die App wieder');

  ok(errors.length === 0, `keine Seitenfehler ${errors.slice(0, 2).join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

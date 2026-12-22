// Scrollen gegen Wischen: echte Touch-Gesten (CDP) auf den Ämtli-Zeilen. Schräg gezogen muss scrollen, nur klar waagrecht wischt.
// Ablauf: node e2e/serve.js dist & node e2e/scroll-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['Pixel 7'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  const done = () => db.rpcCalls.filter((f) => f === 'complete_task_once').length;
  const row = (name) => page.getByRole('button', { name: new RegExp(`^${name}, `) }).locator('visible=true').first();
  const button = (name) => page.getByRole('button', { name, exact: true }).locator('visible=true').first();
  /** Position der Zeile: y ändert sich beim Scrollen, x beim Wischen */
  const pos = async (name) => row(name).boundingBox();
  async function touch(points, stepMs = 16) {
    const [first, ...rest] = points;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] });
    for (const p of rest) { await page.waitForTimeout(stepMs); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  const line = (x, y, dx, dy, n = 14) => Array.from({ length: n + 1 }, (_, i) => ({ x: x + (dx * i) / n, y: y + (dy * i) / n }));
  const open = async (path, name = 'Bad putzen', prio = 1) => { await page.goto(APP + path); await page.getByRole('button', { name: new RegExp(`^Priorität ${prio}`) }).click(); await row(name).waitFor(); await page.waitForTimeout(1200); };

  // Winkel gegen die Senkrechte: der Daumen zieht selten gerade. Ab etwa 55° scrollt Chrome nicht mehr
  // selbst, dort übernimmt SwipeRow das Scrollen.
  const name = 'Bad putzen';
  for (const path of ['/tasks']) { // Start hat seit dem Auswahlrad keine Ämtli-Zeilen mehr
    await open(path);
    // Kleiner Bildschirm-Rest unten, damit auch die kurze Startseite scrollen kann
    await page.evaluate(() => { for (const e of document.querySelectorAll('*')) if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.offsetParent && e.clientHeight > 400) { e.dataset.scroller = '1'; e.firstElementChild.style.paddingBottom = '600px'; } });
    const swipeLine = (deg, sign) => (x, y) => { const r = (deg * Math.PI) / 180; const dx = Math.sin(r) * 190 * sign; return line(x - dx / 2, y, dx, -Math.cos(r) * 190); };
    const arc = (sign) => (x, y) => [...line(x, y, 22 * sign, -16, 3), ...line(x + 22 * sign, y - 16, 30 * sign, -170, 12).slice(1)];
    const cases = [0, 30, 45, 50].flatMap((d) => [1, -1].map((s) => [`${d * s}°`, swipeLine(d, s), 90]));
    cases.push(['Fast waagrecht begonnen', (x, y) => [...line(x, y, 16, -3, 3), ...line(x + 16, y - 3, 14, -180, 12).slice(1)], 90], ['Daumenbogen rechts', arc(1), 90], ['Daumenbogen links', arc(-1), 90], ['60°', swipeLine(60, 1), 50], ['-60°', swipeLine(60, -1), 50]);
    for (const [label, points, atLeast] of cases) {
      await page.evaluate(() => document.querySelectorAll('[data-scroller]').forEach((e) => { e.scrollTop = 0; }));
      await page.waitForTimeout(150);
      const a = await pos(name); const n = done();
      await touch(points(a.x + a.width / 2, a.y + a.height / 2));
      await page.waitForTimeout(500);
      const b = await pos(name);
      const calm = Math.abs(b.x - a.x) < 1 && done() === n && new URL(page.url()).pathname === path;
      ok(calm && a.y - b.y > atLeast, `${path} ${label}: scrollt, Zeile bleibt (${Math.round(a.y - b.y)}px, seitlich ${Math.round(b.x - a.x)}px)`);
    }
  }

  // Klar waagrecht: wischen geht weiterhin
  await open('/tasks');
  let a = await pos('Bad putzen');
  await touch(line(a.x + a.width - 20, a.y + a.height / 2, -220, 14));
  await page.waitForTimeout(800);
  ok(await button('Bad putzen löschen').isVisible() && await button('Bad putzen bearbeiten').isVisible(), 'Waagrecht nach links: «Bearbeiten» und «Löschen»');
  // Offene Zeile: antippen schliesst sie wieder, ohne die Details zu öffnen
  a = await pos('Bad putzen');
  await touch([{ x: Math.max(a.x, 0) + 60, y: a.y + a.height / 2 }]);
  await page.waitForTimeout(800);
  ok((await pos('Bad putzen')).x >= 0 && new URL(page.url()).pathname === '/tasks', 'Antippen schliesst die offene Zeile');

  // Kurzes seitliches Zucken: nichts bleibt offen, nichts wird abgehakt
  let n = done(); a = await pos('Bad putzen');
  await touch(line(a.x + 40, a.y + a.height / 2, 60, 0, 8), 30);
  await page.waitForTimeout(900);
  ok(done() === n && Math.abs((await pos('Bad putzen')).x - a.x) < 1, 'Kurz seitlich: nichts passiert');

  // Weit nach rechts: erledigt
  await touch(line(a.x + 20, a.y + a.height / 2, 240, 10));
  await page.waitForTimeout(1500);
  ok(done() === n + 1, 'Waagrecht nach rechts: erledigt');

  // Tippen öffnet weiterhin die Details
  await open('/tasks', 'Staubsaugen', 2);
  await row('Staubsaugen').evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  a = await pos('Staubsaugen');
  await touch([{ x: a.x + a.width / 2, y: a.y + a.height / 2 }]);
  await page.waitForTimeout(1200);
  ok(new URL(page.url()).pathname.startsWith('/task/'), 'Tippen öffnet die Details');

  ok(errors.length === 0, 'Keine Seitenfehler ' + errors.join(' | '));
  await browser.close();
  console.log(failed ? `${failed} Fehler` : 'Alles in Ordnung');
  process.exit(failed ? 1 : 0);
})();

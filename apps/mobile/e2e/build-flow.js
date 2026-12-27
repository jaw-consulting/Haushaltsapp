// Spec 32: KI-Entwurf im Bauplaner. Die KI ist nachgebaut: Sie schreibt wie die echte Funktion verzögert in die Zeichnung.
// Ablauf: node e2e/serve.js dist & node e2e/build-flow.js [Ordner für Bilder]
const { chromium, devices } = require('playwright');
const fs = require('fs');
const { seed, loggedInPage } = require('./mock');
const { shelf } = require('./build-models');

const APP = 'http://127.0.0.1:8081';
const out = process.argv[2] || '/tmp/build';
fs.mkdirSync(out, { recursive: true });
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => { console.log('Seitenfehler', e.message); failed++; });
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();
  const B = (name, o = {}) => page.getByRole('button', { name, ...o }).locator('visible=true').first();
  const F = (label) => page.getByLabel(label, { exact: true }).locator('visible=true').first();
  const tab = (name) => page.getByRole('tab', { name }).locator('visible=true').first();
  const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(1200); };

  const requests = [];
  let answer = null; // (doc, job) => neue shapes; null = Funktion nimmt nicht an
  await page.context().route('**/api/build', (route) => {
    const body = JSON.parse(route.request().postData());
    requests.push({ body, auth: route.request().headers().authorization });
    if (!answer) return route.fulfill({ status: 500, body: '' });
    const reply = answer;
    setTimeout(() => {
      const d = db.drawings.find((x) => x.id === body.drawing);
      if (d?.shapes[0].busy?.id !== body.job) return;
      const [head, ...versions] = d.shapes;
      const r = reply(head.busy.ask);
      d.shapes = r.err ? [{ ...head, busy: null, err: { ask: head.busy.ask, ...r.err } }, ...versions] : [{ t: 'build', at: versions.length, busy: null, err: null }, ...versions, { t: 'version', ask: head.busy.ask, model: r }];
      if (!r.err && !versions.length) d.title = r.title;
      db.build.left--;
    }, 1500);
    return route.fulfill({ status: 202, body: '' });
  });

  await go('/projects'); await V('Bauplaner').waitFor();
  ok(!(await page.getByText('Mit KI entwerfen').count()), 'Ohne Datenbank-Teil bleibt der KI-Entwurf unsichtbar');

  db.build = { active: false, left: 20 };
  await go('/projects');
  await B(/^Mit KI entwerfen/).click(); await V('Beispiel zum Ausprobieren').waitFor(); await page.waitForTimeout(500);
  ok(await V('Teil von Haushalt Ultra').isVisible() && !(await page.getByLabel('Was möchtest du bauen?').count()), 'Ohne Ultra: Beispiel statt Eingabe');
  await shot('1-beispiel');

  db.build = { active: true, left: 20 };
  await go('/project/build');
  ok(await B('In 3D bauen').isDisabled(), 'Leer lässt sich nichts bauen');
  await B('Schuhregal').click();
  await page.waitForTimeout(300);
  ok((await F('Was möchtest du bauen?').inputValue()).includes('80 cm breit'), 'Idee füllt den Wunsch aus');
  await shot('2-beschreiben');
  answer = () => shelf(80, 4);
  await B('In 3D bauen').click();
  await V('Die KI baut dein Objekt …').waitFor(); await shot('3-wartet');
  await V('80 × 30 × 92 cm').waitFor({ timeout: 15000 });
  ok(true, 'Modell erscheint mit richtigen Aussenmassen');
  await page.waitForTimeout(400); await shot('4-modell');
  const project = db.projects.at(-1);
  const drawing = db.drawings.at(-1);
  ok(project.title === 'Ein Schuhregal aus Holz' && drawing.project_id === project.id && drawing.title === 'Schuhregal aus Fichte', 'Projekt und Entwurf sind angelegt');
  ok(requests.length === 1 && requests[0].body.lang === 'de' && /^Bearer /.test(requests[0].auth) && !('ask' in requests[0].body), 'Funktion bekommt nur Verweis, Sprache und Login');
  ok(await V('Noch 19 Entwürfe oder Änderungen diesen Monat.').isVisible(), 'Zähler ist nachgeführt');

  // Drehen, antippen, auseinanderziehen
  const stage = page.getByLabel('3D-Ansicht, ziehen zum Drehen, antippen für Masse').locator('visible=true').first();
  const picture = () => stage.locator('xpath=..').locator('svg').innerHTML();
  const before = await picture();
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + 100, box.y + 150); await page.mouse.down(); await page.mouse.move(box.x + 200, box.y + 170, { steps: 5 }); await page.mouse.up();
  const turned = await picture();
  ok(before !== turned && await V('80 × 30 × 92 cm').isVisible(), 'Ziehen dreht das Modell und wählt nichts aus');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(200);
  ok(await V(/· \d+ × \d+ × \d+ mm$/).isVisible(), 'Tipp auf ein Teil zeigt Material und Masse');
  await shot('5-teil');
  const slider = page.getByRole('slider', { name: 'Auseinander' });
  const s = await slider.boundingBox();
  await page.mouse.click(s.x + s.width - 20, s.y + s.height / 2); await page.waitForTimeout(300);
  ok(Number(await slider.getAttribute('aria-valuenow')) > 90 && (await picture()) !== turned, 'Schieber zieht das Modell auseinander');
  await shot('6-auseinander');
  await slider.focus(); await page.keyboard.press('ArrowLeft');
  ok(Number(await slider.getAttribute('aria-valuenow')) <= 91, 'Schieber geht auch mit der Tastatur');
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');

  // Teileliste, Material, STL
  await tab('Teile').click();
  ok(await V('764 × 296 × 18 mm').isVisible() && await V('4 ×').isVisible(), 'Gleiche Teile sind zusammengefasst');
  await B(/Tablar/).click(); await page.waitForTimeout(200); await shot('7-teile');
  await B('In die Materialliste').click(); await V('4 neu in der Materialliste').waitFor();
  ok(db.materials.filter((m) => m.project_id === project.id).length === 4, 'Zuschnitt und Schrauben stehen in der Materialliste');
  await B('Modell 1:10').click();
  const [file] = await Promise.all([page.waitForEvent('download'), B('STL-Datei speichern').click()]);
  const stl = fs.readFileSync(await file.path(), 'utf8');
  const xs = [...stl.matchAll(/vertex ([\d.-]+)/g)].map((m) => Number(m[1]));
  ok(file.suggestedFilename() === 'Schuhregal-aus-Fichte.stl' && Math.max(...xs) === 80 && Math.min(...xs) === 0, 'STL im Massstab 1:10 ist 80 mm breit');
  const [pdf] = await Promise.all([page.context().waitForEvent('page'), B('Bauanleitung drucken oder als PDF').click()]);
  ok((await pdf.locator('.step').count()) === 3 && (await pdf.locator('table tr').count()) === 4, 'Bauanleitung zum Drucken mit Bild je Schritt');
  await pdf.setViewportSize({ width: 800, height: 1100 }); await pdf.screenshot({ path: `${out}/8-druck.png` }); await pdf.close();

  await tab('Bauen').click(); await V('Schritt 1 von 3').waitFor(); await shot('9-schritt');
  await B('Nächster Schritt').click();
  ok(await V('Schritt 2 von 3').isVisible() && await V('Die Tablare zwischen die Seiten schrauben.').isVisible(), 'Bauanleitung Schritt für Schritt');

  // Ändern, zurück, Fehler, abbrechen
  await tab('Modell').click();
  answer = () => shelf(100, 5);
  await F('Was soll anders sein?').fill('20 cm breiter und ein Tablar mehr');
  await B('Ändern lassen').click(); await V('Die KI baut um …').waitFor();
  await V('100 × 30 × 116 cm').waitFor({ timeout: 15000 });
  ok(drawing.shapes.length === 3 && drawing.title === 'Schuhregal aus Fichte', 'Änderung ist eine neue Version');
  await V('Versionen').scrollIntoViewIfNeeded(); await shot('10-versionen');
  await B(/Zurück zu dieser Version/).click(); await V('80 × 30 × 92 cm').waitFor();
  ok(drawing.shapes[0].at === 0 && drawing.shapes.length === 3, 'Zurück zur ersten Version, die zweite bleibt');

  answer = () => ({ err: { code: 'limit' } });
  await F('Was soll anders sein?').fill('mit Türen'); await B('Ändern lassen').click();
  await V(/für diesen Monat sind aufgebraucht/).waitFor({ timeout: 15000 });
  ok((await F('Was soll anders sein?').inputValue()) === 'mit Türen' && await V('80 × 30 × 92 cm').isVisible(), 'Fehler: Modell und Text bleiben');
  answer = null;
  await B('Ändern lassen').click(); await V('Das hat nicht geklappt. Versuche es nochmals.').waitFor();
  ok(drawing.shapes[0].busy === null, 'Server nicht erreichbar: Auftrag bleibt nicht hängen');
  answer = () => shelf(60, 2);
  await B('Ändern lassen').click(); await B("Abbrechen").click(); await B("Ändern lassen").waitFor();
  await page.waitForTimeout(2000);
  ok(drawing.shapes.length === 3 && !drawing.shapes[0].busy, 'Abgebrochen: spätes Ergebnis zählt nicht');

  // Projektseite
  await go(`/project/${project.id}`);
  ok(await B('KI-Entwurf Schuhregal aus Fichte öffnen').isVisible(), 'Projekt zeigt den Entwurf gross');
  await shot('11-projekt');
  await B('KI-Entwurf Schuhregal aus Fichte öffnen').click(); await V('80 × 30 × 92 cm').waitFor();
  page.on('dialog', (d) => d.accept());
  await B('Entwurf löschen').click(); await page.waitForTimeout(800);
  ok(!db.drawings.some((d) => d.id === drawing.id), 'Entwurf lässt sich löschen');

  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

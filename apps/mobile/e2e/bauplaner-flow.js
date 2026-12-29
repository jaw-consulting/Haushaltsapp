// Spec 23: Bauplaner mit Kategorien (Haus, Garten, Auto), Zeichner mit Massen, 3D, Material und Zuschnitt.
// Ablauf: node e2e/serve.js dist & node e2e/bauplaner-flow.js [Ordner für Bilder]
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

const APP = 'http://127.0.0.1:8081';
const out = process.argv[2] || '/tmp/bauplaner';
require('fs').mkdirSync(out, { recursive: true });
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  page.on('pageerror', () => failed++);
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();
  const B = (name, o = {}) => page.getByRole('button', { name, ...o }).locator('visible=true').first();
  const F = (label) => page.getByLabel(label, { exact: true }).locator('visible=true').first();
  const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

  await page.goto(APP + '/projects'); await V('Bauplaner').waitFor();
  ok(await B(/^Haus,/).isVisible() && await B(/^Garten,/).isVisible() && await B(/^Auto,/).isVisible(), 'Drei Kategorien: Haus, Garten, Auto');
  await shot('1-kategorien');
  await B(/^Auto,/).click(); await V('Camper-Ausbau').waitFor(); await page.waitForTimeout(500);
  ok(!(await page.getByText('Terrasse bauen').locator('visible=true').count()), 'Auto zeigt nur Auto-Vorlagen');
  await shot('2-auto');
  await B(/^Camper-Ausbau/).click(); await V('Welches Fahrzeug?').waitFor(); await page.waitForTimeout(500);
  await F('Zuladung in kg (optional)').fill('600');
  await F('Name').fill('Unser Camper');
  await shot('3-neu');
  await B('Projekt starten').click(); await page.getByLabel('Zeichenfläche').waitFor(); await page.waitForTimeout(800);
  const pr = db.projects.find((p) => p.title === 'Unser Camper');
  const dr = db.drawings.find((d) => d.project_id === pr?.id);
  ok(pr?.category === 'car', 'Projekt in der Kategorie Auto gespeichert');
  ok(dr?.shapes[0].w === 312 && dr.shapes[0].payload === 600 && dr.width === 312, 'Plan mit den Massen des Laderaums gespeichert');
  ok(db.project_phases.filter((p) => p.project_id === pr.id).length === 7, 'Sieben Phasen angelegt');
  const ts = db.tasks.filter((t) => t.project_id === pr.id);
  ok(ts.length >= 10 && ts.every((t) => t.phase_id && t.module === 'renovation'), 'Aufgaben hängen an den Phasen');
  ok(await V('Alles passt.').isVisible(), 'Vorlage passt in den Laderaum');
  await shot('4-zeichnen');

  // Objekt antippen, Mass eingeben, ziehen, rückgängig
  const bed = () => dr.shapes.find((i) => i.k === 'vanbed');
  const area = page.getByLabel('Zeichenfläche');
  const at = async (x, y) => { // cm -> Bildpunkte, gleiche Rechnung wie PlanTop
    const b = await area.boundingBox(); const s = dr.shapes[0]; const vh = page.viewportSize().height;
    const px = Math.min((b.width - 60) / s.w, (Math.max(240, Math.min(460, vh * 0.5)) - 60) / s.d);
    return [b.x + (b.width - s.w * px) / 2 + x * px, b.y + 30 + y * px];
  };
  await page.mouse.click(...await at(250, 90)); await V('Abstand links (cm)').waitFor();
  await F('Breite (cm)').fill('1.4 m'); await F('Tiefe (cm)').click(); await page.waitForTimeout(1200);
  ok(bed().w === 140, 'Eingabe «1.4 m» wird 140 cm');
  ok(await V('Bett ragt 10 cm über den Rand.').isVisible(), 'Warnung, wenn das Bett nicht mehr passt');
  await area.scrollIntoViewIfNeeded(); await shot('5-warnung');
  await page.mouse.move(...await at(250, 90)); await page.mouse.down();
  await page.mouse.move(...await at(230, 95), { steps: 5 }); await page.mouse.move(...await at(241, 90), { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(1200);
  ok(bed().x === 172, `Ziehen rastet an der Wand ein (${bed().x})`);
  await B('Rückgängig').click(); await page.waitForTimeout(1100);
  ok(bed().x === 182 && bed().w === 140, 'Ein Schritt zurück nimmt das Ziehen zurück');
  await B('Rückgängig').click(); await page.waitForTimeout(1100);
  ok(bed().w === 130, 'Noch ein Schritt nimmt das Mass zurück');

  // Neues Objekt und sofort weg: gespeichert wird trotzdem
  await B('Fertig').click(); await B('Kühlbox hinzufügen').click(); await page.waitForTimeout(200);
  await page.getByRole('tab', { name: '3D' }).locator('visible=true').click(); await page.waitForTimeout(700);
  ok(dr.shapes.some((i) => i.k === 'fridge'), 'Kühlbox steht im Plan');
  await shot('6-3d');
  const a3 = await page.getByLabel('3D-Ansicht, ziehen zum Drehen').boundingBox();
  const svg = () => page.locator('svg:visible').evaluateAll((l) => l.map((e) => e.innerHTML.length + e.innerHTML.slice(0, 400)).join());
  const before = await svg();
  await page.mouse.move(a3.x + 100, a3.y + 100); await page.mouse.down(); await page.mouse.move(a3.x + 220, a3.y + 130, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
  ok((await svg()) !== before, '3D-Bild dreht sich beim Ziehen');
  await shot('7-3d-gedreht');

  await page.getByRole('tab', { name: 'Material' }).locator('visible=true').click(); await V('Das brauchst du').waitFor();
  ok(await V('Zuschnitt', { exact: true }).isVisible() && await V('1870 × 1300 mm').isVisible(), 'Zuschnitt für die Liegefläche in mm');
  await shot('8-material');
  await B('In die Materialliste').click(); await page.waitForTimeout(1200);
  const n = db.materials.length;
  ok(n >= 3 && db.materials.every((m) => m.quantity > 0 && m.household_id === 'hh-1' && m.title.length <= 80), `${n} Positionen in der Materialliste`);
  await B('27 mm').click(); await page.waitForTimeout(300); await B('In die Materialliste').click(); await page.waitForTimeout(1000);
  ok(db.materials.filter((m) => m.title.startsWith('Matratze')).length === 1, 'Zweites Mal erzeugt keine Doppel');

  await page.goto(APP + '/project/' + pr.id); await V('Plan öffnen').waitFor(); await page.waitForTimeout(600);
  await shot('9-uebersicht');
  await page.getByRole('tab', { name: 'Aufgaben' }).locator('visible=true').click();
  await B('Gas nur geprüft').click(); await B('Als Aufgabe').click(); await page.waitForTimeout(900);
  ok(db.tasks.some((t) => t.title === 'Gas nur geprüft' && t.project_id === pr.id), 'Hinweis als Aufgabe übernommen');
  await shot('10-wichtig');

  for (const [cat, tpl, name, img] of [['house', 'attic', 'Estrich nutzen', 'haus'], ['garden', 'terrace', 'Terrasse bauen', 'garten'], ['garden', 'gardenplan', 'Garten neu gestalten', 'gartenplan'], ['house', 'siblingsroom', 'Geschwisterzimmer einrichten', 'geschwister']]) {
    await page.goto(`${APP}/project/new?category=${cat}&template=${tpl}`); await B('Projekt starten').waitFor(); await page.waitForTimeout(300);
    await B('Projekt starten').click(); await page.getByLabel('Zeichenfläche').waitFor(); await page.waitForTimeout(500);
    ok(db.projects.some((p) => p.title === name && p.category === cat) && await V('Alles passt.').isVisible(), `${name}: angelegt, alles passt`);
    await shot(`11-${img}-plan`);
    await page.getByRole('tab', { name: '3D' }).locator('visible=true').click(); await page.waitForTimeout(400); await shot(`12-${img}-3d`);
  }

  // Älteres Projekt ohne Plan, Kategorie wechseln, eigene leere Fläche
  db.projects.push({ id: 'alt', household_id: 'hh-1', title: 'Altes Regal', description: null, category: 'house', status: 'idea', owner_id: 'm-anna', starts_on: null, due_on: null, budget: null, currency: 'CHF', archived_at: null, created_at: new Date().toISOString() });
  await page.goto(APP + '/project/alt'); await B('Plan zeichnen').click(); await page.getByLabel('Zeichenfläche').waitFor();
  ok(db.drawings.some((d) => d.project_id === 'alt' && d.shapes[0].cat === 'house'), 'Bestehendes Projekt bekommt einen Plan');
  await page.goto(APP + '/project/edit?id=alt'); await page.getByRole('tab', { name: 'Garten' }).locator('visible=true').click(); await B('Speichern').click(); await page.waitForTimeout(800);
  ok(db.projects.find((p) => p.id === 'alt').category === 'garden', 'Kategorie lässt sich ändern');
  await page.goto(APP + '/projects'); await V('Alle Projekte').waitFor(); await page.waitForTimeout(600); await shot('13-liste');

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

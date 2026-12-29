// Auftrag 12 (spec 13): Erledigt eintragen, Beitrag nach Bereichen, Bauplaner, Kinder-Modus, Schnellerfassung.
// Ablauf: node e2e/serve.js dist & node e2e/haushalt-flow.js
const { chromium, devices } = require('playwright');
const { seed, loggedInPage, passGate } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();

  // H3: Erledigt eintragen (spec 17 V2: über das Plus-Menü)
  await page.getByRole('button', { name: 'Neu hinzufügen' }).locator('visible=true').first().click(); await page.waitForTimeout(500);
  await page.getByRole('menuitem', { name: 'Erledigt eintragen' }).click();
  await page.waitForTimeout(1200);
  ok(await V('Oft gebraucht').isVisible(), 'Erledigt eintragen: Schnellwahl ohne Tippen');
  await page.keyboard.type('wind');
  await page.waitForTimeout(400);
  ok(await V('Windeln und Feuchttücher kaufen').isVisible(), 'Suche «wind» findet Windeln');
  const before = db.completions.length;
  await page.getByRole('button', { name: /^Windeln und Feuchttücher kaufen/ }).locator('visible=true').first().click();
  await page.waitForTimeout(1000);
  ok(db.completions.length === before + 1 && db.tasks.some((t) => t.logged && t.title === 'Windeln und Feuchttücher kaufen'), 'Mit zwei Tipps eingetragen');
  ok(await V('Rückgängig').isVisible(), 'Rückgängig angeboten');
  await page.keyboard.type('Velo geflickt');
  await page.waitForTimeout(300);
  await V('«Velo geflickt» eintragen').click();
  await page.waitForTimeout(800);
  ok(db.tasks.some((t) => t.logged && t.title === 'Velo geflickt' && t.category === 'other'), 'Eigener Eintrag ohne Vorlage');
  await page.getByRole('button', { name: 'Lia' }).locator('visible=true').click();
  await page.getByLabel('Was hast du gemacht?').fill('Zimmer');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Kinderzimmer aufräumen/ }).locator('visible=true').first().click();
  await page.waitForTimeout(800);
  ok(db.completions[0].member_id === 'm-lia', 'Für ein Kind eingetragen');

  // H4: Beitrag nach Bereichen
  await page.goto(APP + '/stats'); await page.waitForTimeout(2500);
  await V('Nach Kategorien ansehen').click(); await page.waitForTimeout(800);
  const txt = await page.locator('body').innerText();
  ok(/Einkauf & Vorrat/.test(txt) && /Anna \d+ %/.test(txt), 'Statistik zeigt Beitrag nach Kategorien in Prozent');
  await page.screenshot({ path: '/tmp/h4.png' });

  // H5: Bauplaner
  const today = new Date(); const d = (o) => { const x = new Date(today); x.setDate(x.getDate() + o); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  db.projects.push({ id: 'pr1', household_id: 'hh-1', title: 'Estrich Outdoor-Ecke', description: null, status: 'in_progress', owner_id: 'm-anna', starts_on: null, due_on: null, budget: 800, currency: 'CHF', archived_at: null, created_at: new Date().toISOString() });
  db.project_phases.push({ id: 'ph1', household_id: 'hh-1', project_id: 'pr1', title: 'Ausmessen', position: 0, starts_on: d(-3), ends_on: d(1), done_at: null });
  db.tasks.push({ ...db.tasks[0], id: 'pt1', module: 'renovation', project_id: 'pr1', phase_id: 'ph1', title: 'Wand ausmessen', repeat_unit: 'none', assignee_id: 'm-anna', due_on: d(1) });
  await page.goto(APP + '/project/pr1'); await page.waitForTimeout(2500);
  ok((await page.getByRole('tab').locator('visible=true').allInnerTexts()).join() === 'Plan,Aufgaben,Kosten', 'Projekt hat drei Reiter');
  ok(await V('Es geht los!').isVisible() && await V('Als Nächstes').isVisible() && await V('Wand ausmessen').isVisible(), 'Plan zeigt die nächste Aufgabe');
  const tab = (n) => page.getByRole('tab', { name: n, exact: true }).locator('visible=true').click();
  const more = (n) => page.getByRole('button', { name: new RegExp('^' + n) }).locator('visible=true').first().click();
  await tab('Aufgaben'); await page.waitForTimeout(600);
  ok(await V('Zeitplan').isVisible() && (await page.getByRole('button', { name: /^Phase Ausmessen/ }).count()) > 0, 'Projekt zeigt Zeitachse mit Phase');
  await page.getByRole('button', { name: 'Phase', exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(1200);
  await V('Material besorgen').click();
  await V('3 Tage').click();
  await V('Speichern').click(); await page.waitForTimeout(1500);
  const ph2 = db.project_phases.find((x) => x.title === 'Material besorgen');
  ok(ph2 && ph2.starts_on === d(2) && ph2.ends_on === d(4) && ph2.position === 1, 'Neue Phase schliesst an die letzte an (3 Tage)');
  await page.screenshot({ path: '/tmp/h5-uebersicht.png' });

  ok(await V('Wand ausmessen').isVisible() && await V('Material besorgen').isVisible(), 'Aufgaben nach Phasen gruppiert');

  // Skizze mit Massen
  await tab('Plan'); await more('Pläne und Entwürfe'); await page.waitForTimeout(600);
  ok(await V('Neue Skizze').isVisible() && (await page.getByRole('tab').locator('visible=true').count()) === 0, 'Pläne sind eine eigene Seite');
  await page.waitForTimeout(600);
  await V('Neue Skizze').click(); await page.waitForTimeout(2000);
  const canvas = page.getByLabel('Zeichenfläche').locator('visible=true').first();
  const box = await canvas.boundingBox();
  const drag = async (x1, y1, x2, y2) => { await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1); await page.mouse.down(); await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500); };
  await drag(0.1, 0.2, 0.5, 0.2); // Wand 4 m
  await V('Rechteck').click();
  await drag(0.6, 0.3, 0.9, 0.6);
  const sk = db.drawings[db.drawings.length - 1];
  ok(sk && sk.shapes.length === 2 && sk.shapes[0].t === 'line' && sk.shapes[0].label === '4.00 m', 'Skizze: Wand mit automatischer Länge (4.00 m)');
  console.log('   ', JSON.stringify(sk.shapes[1]));
  ok(sk.shapes[1].t === 'rect' && /^\d\.\d0 × 2\.10 m$/.test(sk.shapes[1].label), 'Skizze: Rechteck mit Breite × Tiefe');
  await V('Notiz').click();
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.6); await page.waitForTimeout(400);
  await page.getByLabel('Notiz', { exact: true }).locator('visible=true').fill('Schuhe');
  await V('Setzen').click(); await page.waitForTimeout(500);
  ok(sk.shapes.length === 3 && sk.shapes[2].text === 'Schuhe', 'Notiz gesetzt');
  await V('Rückgängig').click(); await page.waitForTimeout(500);
  ok(sk.shapes.length === 2, 'Rückgängig entfernt die letzte Form');
  await page.screenshot({ path: '/tmp/h5-skizze.png' });
  await page.goBack(); await page.waitForTimeout(1500);

  // Material -> Einkaufsliste
  await page.goto(APP + '/project/pr1?section=material'); await page.waitForTimeout(2500);
  for (const [t, q] of [['Dachlatten', '6'], ['Schrauben 4x40', '1,5']]) {
    await V('Material erfassen').click(); await page.waitForTimeout(1200);
    await page.getByLabel('Was?').locator('visible=true').fill(t);
    await page.getByLabel('Menge (optional)').locator('visible=true').fill(q);
    await V(t === 'Dachlatten' ? 'Stk' : 'Pack').click();
    await V('Speichern', { exact: true }).click(); await page.waitForTimeout(1200);
  }
  ok(db.materials.length === 2 && db.materials[1].quantity === 1.5, 'Zwei Materialien erfasst');
  await V('2 in die Einkaufsliste').click(); await page.waitForTimeout(1500);
  ok(db.shopping_items.some((x) => x.title === 'Dachlatten' && x.note === '6 Stk · Estrich Outdoor-Ecke'), 'Material in der Einkaufsliste mit Menge und Projekt');
  await page.screenshot({ path: '/tmp/h5-material.png' });

  // Arbeitszeit
  await tab('Plan'); await more('Arbeitszeit'); await page.waitForTimeout(600);
  await page.getByLabel('Andere Dauer').locator('visible=true').fill('1:30');
  await V('1 h 30 min eintragen').click(); await page.waitForTimeout(1200);
  ok(db.work_logs.length === 1 && db.work_logs[0].minutes === 90, 'Arbeitszeit 1:30 als 90 Minuten erfasst');

  // Feed
  await page.goBack(); await page.waitForTimeout(800);
  await more('Fotos und Neuigkeiten'); await page.waitForTimeout(600);
  await page.getByLabel('Was gibt es Neues?').locator('visible=true').fill('Latten sind gekauft');
  await V('Teilen').click(); await page.waitForTimeout(1200);
  ok(db.project_posts.length === 1 && db.project_posts[0].kind === 'update', 'Beitrag im Projekt-Feed');
  await V('Vorher').click();
  ok(await V('Für Vorher und Nachher braucht es ein Foto.').isVisible(), 'Vorher/Nachher verlangt ein Foto');
  await page.screenshot({ path: '/tmp/h5-feed.png' });
  await page.goBack(); await page.waitForTimeout(800);

  // spec 33: alles abgehakt, Projekt fertig feiern, wieder öffnen, löschen
  for (const t of db.tasks.filter((x) => x.project_id === 'pr1')) t.done_at = new Date().toISOString();
  await page.goto(APP + '/project/pr1'); await V('Alles abgehakt!').waitFor();
  await V('Projekt ist fertig 🎉').click(); await V('Geschafft! 🎉').waitFor();
  ok(db.projects.find((x) => x.id === 'pr1').status === 'done', 'Projekt fertig gemeldet');
  await V('Doch noch nicht fertig').click(); await V('Alles abgehakt!').waitFor();
  ok(db.projects.find((x) => x.id === 'pr1').status === 'in_progress', 'Projekt wieder geöffnet');
  await V('Bearbeiten').click(); await V('Projekt löschen').waitFor();
  page.once('dialog', (x) => x.accept());
  await V('Projekt löschen').click(); await page.waitForTimeout(1200);
  ok(!db.projects.some((x) => x.id === 'pr1') && /\/projects/.test(page.url()), 'Projekt gelöscht, zurück in der Liste');

  // H6: Kinder-Modus
  await page.goto(APP + '/kids'); await page.waitForTimeout(2500);
  ok(await V('Wer bist du?').isVisible(), 'Kinder-Modus: Auswahl «Wer bist du?»');
  await page.getByRole('button', { name: 'Ich bin Lia' }).locator('visible=true').click(); await page.waitForTimeout(2000);
  ok(await V('Hallo Lia!').isVisible() && await V('Kinderzimmer aufräumen').isVisible(), 'Lia sieht ihr Ämtli als Bildkarte');
  await page.getByRole('button', { name: 'Kinderzimmer aufräumen', exact: true }).locator('visible=true').click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Kinderzimmer aufräumen ist fertig' }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok(db.kid_claims.length === 1 && !db.kid_claims[0].confirmed_at, 'Kind meldet fertig, wartet auf Bestätigung');
  await page.waitForTimeout(5000); // Feier schliesst von selbst
  ok(await V(/Stern wartet auf Bestätigung/).isVisible(), 'Kind sieht, dass der Stern auf Bestätigung wartet');
  await page.screenshot({ path: '/tmp/h6-kind.png' });
  // Auftrag 23 (K2): Eltern verlassen den Kinder-Modus über die Eltern-Prüfung
  await page.getByRole('button', { name: 'Kinder-Modus verlassen (nur für Eltern)' }).locator('visible=true').click(); await page.waitForTimeout(400);
  await passGate(page);
  await page.getByRole('button', { name: /Bestätigen und Belohnungen/ }).locator('visible=true').first().click(); await page.waitForTimeout(2500);
  ok(await V('Lia: Kinderzimmer aufräumen').isVisible(), 'Eltern sehen die Meldung');
  await page.getByRole('button', { name: 'Bestätigen', exact: true }).locator('visible=true').click(); await page.waitForTimeout(1500);
  ok(db.kid_claims[0].confirmed_at && db.completions[0].member_id === 'm-lia', 'Bestätigt zählt als erledigt für Lia');
  await page.getByText(/Glace \(10\)/).locator('visible=true').first().click(); await page.waitForTimeout(1200);
  ok(db.kid_rewards.length === 1 && db.kid_rewards[0].stars === 10, 'Belohnungs-Vorschlag mit einem Tipp übernommen');
  await page.getByRole('button', { name: 'Bild für Lia wählen' }).locator('visible=true').click();
  await page.getByRole('button', { name: 'Bild 🦄' }).locator('visible=true').click(); await page.waitForTimeout(800);
  ok(db.members.find((m) => m.id === 'm-lia').avatar === '🦄', 'Bild für Lia gewählt');
  await page.screenshot({ path: '/tmp/h6-eltern.png' });

  await browser.close();
  console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})();

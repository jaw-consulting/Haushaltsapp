// Auftrag 19 (spec 17): Abnahme mit der Testfamilie Anna, Ben, Lia. Prüft die Funde 1–15 aus claude/testprotokoll/protokoll.md
// und legt Screenshots in claude/testprotokoll/nachher/ ab (UILANG=fr|en: Unterordner fr/ bzw. en/, nur Screenshots + Grundprüfungen).
// Ablauf: node e2e/serve.js dist & node e2e/einfach-flow.js
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

const LANG = process.env.UILANG || 'de';
const OUT = `/mnt/project-files/claude/testprotokoll/nachher${LANG === 'de' ? '' : '/' + LANG}`;
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const BANNED = /Punkte|Ressort|Zielanteil|Module\b|Abwechselnd|Woche verteilen|Hausmaus|Ordnungsfuchs|Räume/;

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const ctx = { ...devices['iPhone 13'], locale: LANG === 'de' ? 'de-CH' : LANG === 'fr' ? 'fr-CH' : 'en-GB' };
  const anna = await loggedInPage(browser, db, db.users[0], ctx);
  const errors = [];
  anna.on('pageerror', (e) => errors.push(e.message));
  const V = (t, o) => anna.getByText(t, o).locator('visible=true').first();
  const B = (n, o) => anna.getByRole('button', { name: n, ...o }).locator('visible=true').first();
  const go = async (r) => { await anna.goto(APP + r); await anna.waitForTimeout(2200); };
  const shot = (name) => anna.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  const text = () => anna.evaluate(() => document.body.innerText);
  const seen = [];
  const remember = async (where) => seen.push([where, await text()]);

  if (LANG !== 'de') {
    // Andere Sprachen: Screenshots der wichtigsten Bildschirme, keine deutschen Reste in den Überschriften
    for (const [r, n] of [['/', 'dashboard-heute'], ['/tasks', 'aemtli'], ['/task/edit', 'neues-aemtli'], ['/support', 'hilfe'], ['/shares', 'aufteilung'], ['/settings', 'einstellungen']]) {
      await go(r); await shot(n);
      const t = await text();
      ok(!/\b(Heute|Diese Woche|Wie oft\?|Einstellungen|Mitglieder|Hilfe & Support|Neues Ämtli|Aufteilung)\b/.test(t), `${n}: keine deutschen Überschriften (${LANG})`);
    }
    await go('/support');
    const box = anna.getByRole('textbox').first();
    await box.fill(LANG === 'fr' ? 'lessive' : 'laundry'); await box.press('Enter'); await anna.waitForTimeout(700);
    ok(await V(LANG === 'fr' ? /Nouvelle tâche/ : /New chore/).isVisible(), `Hilfe-Chat findet «${LANG === 'fr' ? 'lessive' : 'laundry'}» in der FAQ (${LANG})`);
    await shot('hilfe-suche');
    ok(errors.length === 0, 'Keine Seitenfehler ' + errors.join(' | '));
    await browser.close();
    process.exit(failed ? 1 : 0);
  }

  // Fund 1, 2, 3, 11, 13: Dashboard «Start» (spec 20 D10) und Ämtli › Anstehend
  await go('/');
  await remember('Start');
  await shot('dashboard-start');
  let t = await text();
  ok(await anna.getByRole('button', { name: /^Das Wichtigste: \d+ heute offen$/ }).isVisible(), 'F1/D10: Start zeigt im Rad, was heute wichtig ist');
  ok(!/Ich hab 10 Minuten|Woche verteilen|Eure Woche|Zuletzt erledigt|Wer übernimmt/.test(t), 'F1/F13: keine Aktionskarten, keine Zusatzblöcke');
  await go('/tasks');
  await shot('aemtli-anstehend');
  ok(await V(/^Heute$/).isVisible() && await V(/^Diese Woche$/).isVisible(), 'F1: Ämtli zeigt «Heute» und «Diese Woche»');
  await B(/^Priorität 2/).click(); await anna.waitForTimeout(400);
  ok(await V('Asche leeren').isVisible(), 'F2: «Diese Woche» ist offen (Asche leeren in 2 Tagen sichtbar)');
  t = await text();
  ok(/Kinderzimmer aufräumen[\s\S]{0,80}Lia/.test(t), 'F11: Ämtli von Lia mit Namen bei «Alle»');
  ok(await V(/^Morgen$/).isVisible() && await V('Wocheneinkauf').isVisible(), 'F2: nach Tag sortiert (Morgen: Wocheneinkauf)');

  await B(/^Priorität 3/).click(); await anna.waitForTimeout(400);
  // spec 20 D5: keine Etiketten «offen» mehr in der Zeile; das offene Ämtli steht trotzdem in der Liste
  ok(/Fenster putzen/.test(await text()), 'F11: offenes Ämtli steht bei «Alle» in der Liste');
  await B(/^Priorität 1/).click(); await anna.waitForTimeout(400);

  // Fund 15: Wisch-Aktionen verborgen, aber als Aktionen vorhanden
  const hiddenDel = await anna.getByRole('button', { name: 'Holz heizen löschen' }).count();
  ok(hiddenDel === 0, 'F15: «Löschen» ist ohne Wischen nicht als Knopf sichtbar/vorgelesen');
  const rowLabel = await anna.getByRole('button', { name: /^Holz heizen, / }).first().getAttribute('aria-label');
  ok(/^Holz heizen, /.test(rowLabel || ''), 'F15: Zeile beginnt mit dem Titel');

  // Fund 14: Plus-Menü (auf Start vier Einträge, spec 26: mit To-do)
  await go('/');
  await anna.getByRole('button', { name: 'Neu hinzufügen' }).locator('visible=true').first().click(); await anna.waitForTimeout(600);
  const items = await anna.getByRole('menuitem').allInnerTexts();
  ok(items.length === 4 && /Neues Ämtli/.test(items[0]) && /Neues To-do/.test(items[1]) && /Erledigt eintragen/.test(items[2]) && /Danke sagen/.test(items[3]), 'F14: Plus-Menü mit vier Einträgen');
  await shot('plus-menue');

  // Fund 4, 5: Neues Ämtli
  await anna.getByRole('menuitem', { name: 'Neues Ämtli' }).click(); await anna.waitForTimeout(1500);
  await remember('Neues Ämtli');
  ok(await V(/^Wie oft\?$/).isVisible(), 'F5: «Wie oft?» sofort sichtbar');
  for (const f of ['Einmal', 'Täglich', 'Wöchentlich', 'Monatlich', 'Eigene']) ok(await B(f, { exact: true }).isVisible(), `F5: Häufigkeit «${f}»`);
  ok(await V(/^Ab wann\?$/).isVisible() && !(await V(/^Aufwand$/).isVisible()), 'F5: «Ab wann?» sichtbar, «Aufwand» unter «Weitere Angaben» (U8)');
  ok(!(await text()).includes('Abwechselnd'), 'F4: kein «Abwechselnd»');
  await anna.getByRole('textbox', { name: 'Was?' }).fill('Pflanzen giessen');
  await B('👥 Mehrere', { exact: true }).click(); // Erwachsene (Anna, Ben) sind vorgewählt
  await B('Ben', { exact: true }).click();
  await B('Lia', { exact: true }).click();
  ok(await V(/Gemeinsam: du, Lia/).isVisible(), 'F4: mehrere Personen = gemeinsam');
  await B('Di', { exact: true }).click(); await B('Fr', { exact: true }).click();
  await shot('neues-aemtli');
  await B('Speichern').click(); await anna.waitForTimeout(1500);
  const neu = db.tasks.find((x) => x.title === 'Pflanzen giessen');
  ok(neu && neu.assignment === 'all' && neu.rotation_ids.join() === 'm-anna,m-lia', 'F4: gespeichert als gemeinsam (Anna, Lia)');
  ok(neu && neu.repeat_unit === 'week' && (neu.repeat_weekdays || []).join() === '2,5', 'F5: wöchentlich Di und Fr');
  ok(neu && neu.category !== 'other' && neu.effort === 's', 'Kategorie vorgeschlagen, Aufwand klein');

  // Fund 6, 13: Ämtli-Tab
  await go('/tasks');
  await remember('Ämtli');
  await shot('aemtli');
  ok(await V(/^Ämtli$/).isVisible(), 'F6: Tab heisst «Ämtli»');
  await anna.getByRole('button', { name: 'Neu hinzufügen' }).locator('visible=true').first().click(); await anna.waitForTimeout(600);
  for (const r of ['Neues Ämtli', 'Aus Vorlagen', 'Ich hab 10 Minuten']) ok(await anna.getByRole('menuitem', { name: r }).isVisible(), `F6/F13/D10: «${r}» im Plus-Menü`);
  await anna.keyboard.press('Escape'); await anna.waitForTimeout(400);
  await V('Nach Kategorie').click(); await anna.waitForTimeout(600);
  ok(await V(/Küche \(\d+\)/).isVisible() && await V(/Putzen \(\d+\)/).isVisible(), 'F6: nach Kategorie gruppiert');
  ok(!/Räume|Bereiche|Woche verteilen/.test(await text()), 'F6: keine Raum-Kacheln, kein «Woche verteilen»');
  await anna.getByRole('button', { name: 'Ben' }).first().click(); await anna.waitForTimeout(500);
  // spec 24: Kategorien sind zugeklappt; bei Ben gibt es kein «Heizen»
  await B(/^Einkauf & Vorrat \(/).click(); await anna.waitForTimeout(400);
  t = await text();
  ok(t.includes('Wocheneinkauf') && !/Heizen \(/.test(t), 'F6: Filter nach Person');
  await anna.getByRole('button', { name: 'Alle' }).first().click(); await anna.waitForTimeout(500);
  // Wischen nach links: Bearbeiten
  await B(/^Putzen \(/).click(); await anna.waitForTimeout(400);
  const row = anna.getByRole('button', { name: /^Bad putzen, / }).locator('visible=true').first();
  await row.scrollIntoViewIfNeeded(); const box = await row.boundingBox();
  await anna.mouse.move(box.x + box.width - 20, box.y + box.height / 2); await anna.mouse.down();
  for (let i = 1; i <= 14; i++) await anna.mouse.move(box.x + box.width - 20 - i * 20, box.y + box.height / 2);
  await anna.mouse.up(); await anna.waitForTimeout(900);
  await shot('aemtli-wischen');
  const edit = B('Bad putzen bearbeiten');
  ok(await edit.isVisible(), 'F6: Wischen zeigt «Bearbeiten»');
  ok(await B('Bad putzen löschen').isVisible(), 'F6: Wischen zeigt «Löschen»');
  if (await edit.isVisible()) {
    await edit.click(); await anna.waitForTimeout(1500);
    ok((await anna.getByRole('textbox', { name: 'Was?' }).inputValue()) === 'Bad putzen', 'F6: Bearbeiten öffnet das Formular');
  }

  // Fund 8, 9: seit D10 Bereiche als Kacheln auf Start, Einstellungen und Hilfe oben rechts
  await go('/');
  await remember('Start');
  await shot('start');
  const rows = ['Ämtli', 'Finanzen', 'Projekte', 'Kinder', 'Einstellungen', 'Hilfe und Support'];
  for (const r of rows) ok(await anna.getByRole('button', { name: new RegExp('^' + r) }).first().isVisible(), `F8: Start › ${r}`);
  for (const r of ['/stats', '/members', '/settings']) { await go(r); await remember(r); await shot(r.slice(1)); }
  ok(/Level \d/.test(seen.find((s) => s[0] === '/stats')[1]), 'F3: Level steht in der Statistik');
  ok(/Erinnerung/.test(seen.find((s) => s[0] === '/settings')[1]) && /Funktionen/.test(seen.find((s) => s[0] === '/settings')[1]), 'F8: Einstellungen mit Erinnerungen und Funktionen');

  // Fund 10: Aufteilung
  await go('/shares');
  await remember('Aufteilung');
  ok(await V('Anna 50 %').isVisible(), 'F10: ein Regler «Anna 50 %»');
  await B('+ 10 %').click(); await anna.waitForTimeout(300);
  ok(await V('Anna 60 %').isVisible() && await V('40 % Ben').isVisible(), 'F10: Schritt 10 %: Anna 60 % / Ben 40 %');
  await shot('aufteilung');
  await B('Zur Bestätigung vorschlagen').click(); await anna.waitForTimeout(1000);
  ok(db.lastWeights && db.lastWeights['m-anna'] === 6 && db.lastWeights['m-ben'] === 4, 'F10: Vorschlag 6:4 an die anderen');

  // Fund 9/3: Begriffe
  for (const [where, txt] of seen) { const m = txt.match(BANNED); ok(!m, `F9/F3: keine alten Begriffe auf «${where}»${m ? ' (gefunden: ' + m[0] + ')' : ''}`); }

  // Fund 12: Hilfe-Chat
  await go('/');
  await B('Hilfe und Support').click(); await anna.waitForTimeout(2000);
  const box2 = anna.getByRole('textbox', { name: 'Nachricht an die Hilfe' });
  await box2.fill('partner einlden'); await box2.press('Enter'); await anna.waitForTimeout(700);
  ok(await V(/Mitglieder > Einladen/).isVisible(), 'F12: Suche trotz Tippfehler findet «Einladen»');
  ok(await B('Einladen', { exact: true }).isVisible(), 'F12: Antwort mit Sprung-Knopf');
  await box2.fill('Wäsche'); await box2.press('Enter'); await anna.waitForTimeout(700);
  ok(await V('Willst du ein Ämtli dafür anlegen?').isVisible(), 'CPO: «Wäsche» bietet an, ein Ämtli anzulegen');
  ok(await B(/^Wäsche/).isVisible(), 'CPO: passende Vorlagen als Knöpfe');
  ok(await V(/Wäsche, Kochen, Abfall|Plus-Knopf > Neues Ämtli/).isVisible(), 'CPO: «Wäsche» findet die FAQ (Frage 74)');
  const vw = anna.viewportSize().width;
  const boxes = await anna.locator('[role=button]').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, e.innerText]; }));
  const outside = boxes.filter(([l, r]) => l < 0 || r > vw + 1);
  ok(outside.length === 0, 'CPO: lange Knöpfe bleiben im Bildschirm' + (outside.length ? ' ' + JSON.stringify(outside) : ''));
  await box2.fill('#feedback Ein Kalender wäre toll'); await box2.press('Enter'); await anna.waitForTimeout(1200);
  ok(await V('Danke, ist beim Team angekommen.').isVisible(), 'F12: #feedback bestätigt');
  const fb = db.feedback[0];
  ok(fb && fb.message === 'Ein Kalender wäre toll' && fb.source === 'chat' && fb.screen === '/' && fb.device && fb.platform === 'web', 'F12: Feedback mit Bildschirm, Gerät, Version gespeichert');
  await shot('hilfe');
  await box2.fill('tutorial'); await box2.press('Enter'); await anna.waitForTimeout(2500);
  ok(await V(/Rundgang 1 von 5/).isVisible(), 'F12: «tutorial» startet den Rundgang');
  await shot('rundgang-1');
  for (let i = 2; i <= 5; i++) { await B('Weiter').click(); await anna.waitForTimeout(400); if (i === 3 || i === 5) await shot('rundgang-' + i); }
  ok(await V(/Rundgang 5 von 5/).isVisible(), 'F12: fünf Schritte');
  await B('Fertig').click(); await anna.waitForTimeout(400);
  ok(!(await V(/Rundgang/).isVisible()), 'F12: Rundgang beendet');
  // CPO: Vorlage aus dem Chat öffnet «Neues Ämtli» vorausgefüllt
  await go('/support');
  const box3 = anna.getByRole('textbox', { name: 'Nachricht an die Hilfe' });
  await box3.fill('Wäsche'); await box3.press('Enter'); await anna.waitForTimeout(700);
  const tpl = await B(/^Wäsche/).innerText();
  await B(/^Wäsche/).click(); await anna.waitForTimeout(1500);
  ok(anna.url().includes('/task/edit') && (await anna.getByRole('textbox').first().inputValue()) === tpl.trim(), `CPO: Vorlage «${tpl.trim()}» öffnet das Formular vorausgefüllt`);
  await shot('hilfe-vorlage');

  // Fund 7 + Tutorial nach der Einrichtung: neuer Haushalt ohne Ämtli
  const db2 = seed();
  db2.tasks = []; db2.completions = [];
  const fresh = await loggedInPage(browser, db2, db2.users[0], ctx);
  fresh.on('pageerror', (e) => errors.push(e.message));
  await fresh.goto(APP + '/setup'); await fresh.waitForTimeout(2500);
  await fresh.screenshot({ path: `${OUT}/einrichtung.png` });
  const btn = await fresh.getByText(/^\d+ Ämtli übernehmen$/).locator('visible=true').first().innerText();
  const n = Number(btn.split(' ')[0]);
  ok(n >= 10 && n <= 14, `F7: Starterpaket vorausgewählt (${n} Ämtli)`);
  ok(await fresh.getByRole('button', { name: 'Noch offen' }).first().isVisible(), 'F7: Zuteilung «Noch offen» angeboten');
  await fresh.getByText(/^\d+ Ämtli übernehmen$/).locator('visible=true').first().click(); await fresh.waitForTimeout(3500);
  ok(db2.tasks.length === n && db2.tasks.every((x) => x.assignment === 'open'), 'F7: Standard-Zuteilung offen');
  ok(await fresh.getByText("Ja, zeig's mir").locator('visible=true').first().isVisible(), 'F12/V12: Chat begrüsst nach der Einrichtung');
  await fresh.screenshot({ path: `${OUT}/willkommen.png` });
  await fresh.getByText("Ja, zeig's mir").locator('visible=true').first().click(); await fresh.waitForTimeout(2000);
  ok(await fresh.getByText(/Rundgang 1 von 5/).locator('visible=true').first().isVisible(), 'V12: Rundgang startet auf dem Dashboard');

  ok(errors.length === 0, 'Keine Seitenfehler ' + errors.join(' | '));
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'Alles OK');
  process.exit(failed ? 1 : 0);
})();

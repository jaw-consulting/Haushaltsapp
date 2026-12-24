// spec 27: Sprachbefehle. Spracherkennung und KI sind nachgebaut, die Ausführung läuft gegen die Supabase-Nachbildung.
// Ablauf: node e2e/serve.js dist & node e2e/voice-flow.js   (SHOTS=ordner legt Bilder ab)
const { chromium, devices } = require('playwright');
const { tok, seed, loggedInPage } = require('./mock');

const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const once = { unit: 'none', every: 1, weekdays: [] };

/** Sagt window.__say in Stücken an; window.__speechError bricht ab. */
function fakeSpeech() {
  class Fake {
    start() {
      window.__langs = [...(window.__langs || []), this.lang];
      if (window.__speechError) return setTimeout(() => { this.onerror({ error: window.__speechError }); this.onend(); }, 50);
      const words = (window.__say || '').split(' ');
      words.forEach((_, i) => setTimeout(() => this.onresult && this.onresult({ results: [[{ transcript: words.slice(0, i + 1).join(' ') }]] }), 60 * (i + 1)));
    }
    stop() { setTimeout(() => this.onend && this.onend(), 30); }
    abort() { this.onresult = null; }
  }
  window.SpeechRecognition = Fake;
  window.webkitSpeechRecognition = Fake;
}

(async () => {
  if (SHOTS) require('fs').mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const db = seed();
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${n}.png` }) : null);
  const B = (name, o) => page.getByRole('button', { name, ...o }).locator('visible=true').first();
  const V = (t, o) => page.getByText(t, o).locator('visible=true').first();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(1800); };
  const seen = async (l) => l.waitFor({ timeout: 6000 }).then(() => true, () => false);
  const task = (title) => db.tasks.find((t) => t.title === title);

  const requests = [];
  let answer = { status: 200, body: { actions: [], say: '', question: '' } };
  await page.context().route('**/api/voice', (route) => {
    const body = JSON.parse(route.request().postData());
    requests.push({ body, auth: route.request().headers().authorization });
    const a = typeof answer === 'function' ? answer(body) : answer;
    return route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body) });
  });
  const ai = (f) => { answer = (b) => ({ status: 200, body: { say: '', question: '', actions: [], ...f(b.context) } }); };
  const key = (ctx, title) => ctx.tasks.find((t) => t.title === title).key;
  await page.addInitScript(fakeSpeech);
  /** Tippt den Knopf (Mikrofon oder «Weiter sprechen») und sagt etwas */
  const say = async (text, button = 'Sprechen') => { await page.evaluate((t) => { window.__say = t; }, text); await B(button, { exact: true }).click(); };

  await go('/');
  ok(!(await B('Sprechen', { exact: true }).isVisible()), 'Ohne Ultra kein Sprachknopf');
  await go('/plus');
  ok(await V('CHF 7.90 pro Monat').isVisible(), 'Plus-Seite zeigt Ultra mit Preis');
  await shot('9-ultra-abo');

  db.ultra = { active: true, left: 500 };
  await go('/');
  ok(await seen(B('Sprechen', { exact: true })), 'Mit Ultra erscheint der Sprachknopf');
  await shot('1-knopf');

  // Mehrere Wünsche in einem Satz, mit Einwilligung beim ersten Mal
  ai((ctx) => ({
    actions: [
      { type: 'create_task', title: 'Kühlschrank putzen', who: ['m2'], in_turn: false, repeat: { unit: 'week', every: 2, weekdays: [6] }, due: ctx.today, priority: 1, category: 'kitchen', effort: 'm' },
      { type: 'add_shopping', items: ['Milch', 'Butter', 'Rüebli'] },
      { type: 'complete_task', task: key(ctx, 'Bad putzen'), who: null },
    ],
  }));
  await say('Ben soll alle zwei Wochen am Samstag den Kühlschrank putzen das ist wichtig und wir brauchen Milch Butter und Rüebli und das Bad habe ich geputzt');
  ok(await seen(V('Ich höre zu')), 'Hört zu');
  ok(await seen(V(/Ben soll alle/)), 'Schreibt live mit');
  await shot('2-hoert-zu');
  ok(await seen(V('Darf die KI mithelfen?')), 'Fragt beim ersten Mal um Erlaubnis');
  ok(requests.length === 0, 'Vor der Erlaubnis geht nichts an die KI');
  await shot('3-erlaubnis');
  await B('Ja, mit KI').click();
  ok(await seen(V('Neues Ämtli')), 'Zeigt, was passiert ist');
  await page.waitForTimeout(400);
  await shot('4-ergebnis');
  const made = task('Kühlschrank putzen');
  ok(made && made.assignee_id === 'm-ben' && made.repeat_every === 2 && made.repeat_weekdays.join() === '6' && made.priority === 1, 'Ämtli richtig angelegt');
  ok(db.shopping_items.filter((i) => i.title === 'Milch').length === 1 && db.shopping_items.some((i) => i.title === 'Rüebli'), 'Einkauf ergänzt, Milch nicht doppelt');
  ok(db.completions[0].task_id === 't5' && db.completions[0].member_id === 'm-anna', 'Bad abgehakt');
  const sent = JSON.stringify(requests[0].body);
  ok(requests[0].auth === 'Bearer ' + tok({ id: 'u-anna' }) && !sent.includes('m-anna') && !sent.includes('test.ch'), 'Schickt Anmeldung, aber keine Ids oder E-Mail an die KI');

  // Korrektur bezieht sich auf das eben Gesagte
  ai((ctx) => ({ actions: [{ type: 'update_task', task: key(ctx, 'Kühlschrank putzen'), title: '', who: ['m1'], in_turn: false, due: null, repeat: null, priority: null }] }));
  await say('nein doch lieber ich', 'Weiter sprechen');
  ok(await seen(V('Geändert')), 'Korrektur per Sprache');
  ok(made.assignee_id === 'm-anna' && requests[1].body.previous.done[0].includes('Kühlschrank putzen'), 'Kennt den Befehl davor');
  await B('Rückgängig').click(); await page.waitForTimeout(600);
  ok(made.assignee_id === 'm-ben' && await V('Zurückgenommen').isVisible(), 'Rückgängig stellt den alten Stand her');

  // Alles rückgängig
  ai(() => ({ actions: [
    { type: 'create_task', title: 'Eins', who: [], in_turn: false, repeat: once, due: null, priority: null, category: 'other', effort: 's' },
    { type: 'add_shopping', items: ['Zucker'] },
  ] }));
  await say('eins und Zucker', 'Weiter sprechen');
  await seen(B('Alles rückgängig')); await B('Alles rückgängig').click(); await page.waitForTimeout(700);
  ok(task('Eins').archived_at && !db.shopping_items.some((i) => i.title === 'Zucker'), 'Alles rückgängig');

  // Löschen fragt nach
  ai((ctx) => ({ actions: [{ type: 'delete_task', task: key(ctx, 'Altpapier und Karton bündeln') }] }));
  await say('lösch das Altpapier', 'Weiter sprechen');
  ok(await seen(V('Soll ich das machen?')) && !task('Altpapier und Karton bündeln').archived_at, 'Vor dem Löschen kommt eine Frage');
  await page.waitForTimeout(300); await shot('5-loeschen');
  await B('Ja, machen').click();
  ok(await seen(V('Gelöscht')) && !!task('Altpapier und Karton bündeln').archived_at, 'Nach dem Ja gelöscht');

  // Rückfrage der KI und Antwort auf eine Frage
  ai(() => ({ question: 'Welches Zimmer meinst du?' }));
  await say('Zimmer ist gemacht', 'Weiter sprechen');
  ok(await seen(V('Welches Zimmer meinst du?')) && await B('Antworten').isVisible(), 'Rückfrage mit «Antworten»');
  await page.waitForTimeout(300); await shot('6-rueckfrage');
  ai((ctx) => ({ actions: [{ type: 'complete_task', task: key(ctx, 'Kinderzimmer aufräumen'), who: null }] }));
  await say('das Kinderzimmer', 'Antworten');
  await seen(B('Weiter sprechen')); 
  ok(db.completions[0].member_id === 'm-lia', 'Ämtli des Kindes zählt für das Kind');

  // Steuern: direkt hin
  ai(() => ({ actions: [{ type: 'open', screen: 'shopping' }] }));
  await say('zeig mir den Einkauf', 'Weiter sprechen'); await page.waitForTimeout(4200);
  ok(new URL(page.url()).pathname === '/shopping' && !(await V('Erledigt', { exact: true }).isVisible()), 'Öffnet den Einkauf');
  ok(await B('Sprechen', { exact: true }).isVisible(), 'Sprachknopf auch im Einkauf');
  await shot('7-einkauf');
  ai(() => ({ actions: [{ type: 'expense', title: 'Coop', amount: 42.5, category: 'groceries' }] }));
  await say('42 Franken 50 im Coop'); await page.waitForTimeout(5000);
  ok(new URL(page.url()).pathname === '/kasse/expense' && (await page.locator('input:visible').evaluateAll((e) => e.map((x) => x.value))).includes('42.50'), 'Ausgabe: Formular ausgefüllt');

  // KI fällt aus: einfache Sätze gehen trotzdem, mit Hinweis
  await go('/tasks');
  answer = { status: 502, body: { error: 'ai' } };
  await say('Fenster im Büro putzen morgen');
  ok(await seen(V(/Die KI antwortet gerade nicht/)) && !!db.tasks.find((t) => /Fenster im Büro/.test(t.title)), 'KI-Ausfall: eingebaute Erkennung übernimmt');
  answer = { status: 429, body: { error: 'limit' } };
  await say('Brot auf die Einkaufsliste', 'Weiter sprechen');
  ok(await seen(V(/für diesen Monat sind aufgebraucht/)), 'Monatsgrenze freundlich gemeldet');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);

  // Mikrofon gesperrt oder nichts gehört: tippen
  await page.evaluate(() => { window.__speechError = 'not-allowed'; });
  await B('Sprechen', { exact: true }).click();
  ok(await seen(V(/Das Mikrofon ist gesperrt/)), 'Mikrofon gesperrt: erklärt und Feld zum Tippen');
  await page.waitForTimeout(400); await shot('8-tippen');
  ai(() => ({ say: 'Heute sind noch drei Ämtli offen.' }));
  await page.getByRole('textbox', { name: 'Dein Befehl' }).fill('Was ist heute noch offen?');
  await B('Los').click();
  ok(await seen(V('Heute sind noch drei Ämtli offen.')) && await V('Antwort', { exact: true }).isVisible(), 'Frage wird beantwortet');

  // Schliessen während die KI denkt: nichts wird ausgeführt
  await page.evaluate(() => { window.__speechError = null; });
  const before = db.tasks.length;
  let release; const wait = new Promise((r) => { release = r; });
  await page.context().unroute('**/api/voice');
  await page.context().route('**/api/voice', async (route) => { await wait; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ actions: [{ type: 'create_task', title: 'Zu spät', who: [], in_turn: false, repeat: once, due: null, priority: null, category: 'other', effort: 's' }], say: '', question: '' }) }).catch(() => {}); });
  await say('zu spät', 'Weiter sprechen');
  await seen(V('Einen Moment')); await page.keyboard.press('Escape'); release(); await page.waitForTimeout(800);
  ok(db.tasks.length === before && !(await V('Einen Moment').isVisible()), 'Abbrechen führt nichts aus');

  // Einstellungen: KI abschaltbar
  await go('/settings');
  const toggle = page.getByRole('switch', { name: /Sprachbefehle mit KI/ });
  ok((await toggle.getAttribute('aria-checked')) === 'true', 'Einstellung zeigt KI an');
  await toggle.click();
  ok((await page.evaluate(() => localStorage.getItem('pref:voice-ai'))) === 'no', 'KI lässt sich abschalten');

  for (const [lang, code, title] of [['fr', 'fr-CH', 'Je t’écoute'], ['en', 'en-GB', 'I’m listening']]) {
    await page.evaluate((l) => localStorage.setItem('pref:lang', l), lang);
    await go('/');
    await page.evaluate(() => { window.__say = ''; });
    await B(lang === 'fr' ? 'Parler' : 'Speak', { exact: true }).click();
    ok(await seen(V(title)) && (await page.evaluate(() => window.__langs.at(-1))) === code, `Sprache ${code}`);
    await page.waitForTimeout(400); await shot(`10-${lang}`);
  }
  ok(errors.length === 0, `Keine Seitenfehler ${errors.join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} Fehler` : 'Alles gut');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

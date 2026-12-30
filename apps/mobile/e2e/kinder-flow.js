// Auftrag 25 (spec 22): Kindermodus mit Tierfreund. Tier wählen, streicheln, Ämtli melden, Sternenregen, Kleider, Ton, Sperre.
// Ablauf: node e2e/serve.js dist & node e2e/kinder-flow.js   (SHOTS=<Ordner> speichert Bilder)
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');
const { seed, loggedInPage } = require('./mock');

let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FEHLER'} ${msg}`); if (!cond) failed++; };
const APP = 'http://127.0.0.1:8081';
const SHOTS = process.env.SHOTS;

// Zählt mit, was wirklich abgespielt und vorgelesen wird
const VOICE = Object.fromEntries([...fs.readFileSync(path.join(__dirname, '../src/lib/voice-files.ts'), 'utf8').matchAll(/^ {2}("(?:[^"\\]|\\.)*"): require\('.*\/(\w+)\.mp3'\)/gm)].map((m) => [m[2], JSON.parse(m[1])]));
const spy = () => {
  window.__sounds = []; window.__spoken = [];
  const fetched = new Map();
  const mark = (x) => { let h = x.byteLength; for (const v of new Uint8Array(x)) h = (h * 31 + v) | 0; return h; };
  // Die Stimme des Geräts darf nie mehr sprechen
  window.__device = 0;
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ lang: 'de-DE', localService: true }], cancel() {}, speak: () => window.__device++ } });
  const f = window.fetch;
  window.fetch = async (u, o) => { const r = await f(u, o); const m = String(u && u.url || u).match(/(?:sounds|voice\/\w+)\/(\w+)\./); if (m) { const b = r.arrayBuffer.bind(r); r.arrayBuffer = async () => { const x = await b(); fetched.set(mark(x), m[1]); return x; }; } return r; };
  const dec = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = async function (b) { const n = fetched.get(mark(b)); const a = await dec.call(this, b); a.__name = n; return a; };
  const st = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { (/^[0-9a-f]{10}$/.test(this.buffer.__name) ? window.__spoken : window.__sounds).push(this.buffer.__name); return st.apply(this, a); };
};

(async () => {
  const browser = await chromium.launch();
  const db = seed();
  const lia = db.members.find((m) => m.id === 'm-lia');
  lia.avatar = null;
  const t0 = db.tasks.find((t) => t.id === 't12');
  db.tasks.push({ ...t0, id: 'k1', title: 'Tisch decken', category: 'other', effort: 'm' }, { ...t0, id: 'k2', title: 'Katze füttern', category: 'pets' });
  db.kid_rewards.push({ id: 'r1', household_id: 'hh-1', member_id: null, title: 'Glace', emoji: '🍦', stars: 10, archived_at: null });
  // T9: Wochenziel 6 Punkte mit Belohnung; diese Woche schon 3 Punkte im Haushalt
  db.team_goals.push({ household_id: 'hh-1', weekly_points: 6, reward: 'Pizza-Abend' });
  db.completions = [{ id: 'w1', household_id: 'hh-1', task_id: 't9', member_id: 'm-ben', points: 3, completed_at: new Date().toISOString() }];
  const page = await loggedInPage(browser, db, db.users[0], { ...devices['iPhone 13'] });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(spy);
  const B = (n, exact = true) => page.getByRole('button', { name: n, exact }).locator('visible=true').first();
  const V = (t) => page.getByText(t).locator('visible=true').first();
  const go = async (r) => { await page.goto(APP + r); await page.waitForTimeout(2000); };
  const sounds = () => page.evaluate(() => window.__sounds);
  const spoken = async () => (await page.evaluate(() => window.__spoken)).map((x) => VOICE[x]);
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };

  // T1: Tier wählen
  await go('/kids');
  ok(await V('🥚').isVisible(), 'T1: ohne Tier zeigt «Wer bist du?» ein Ei');
  await B('Ich bin Lia').click(); await page.waitForTimeout(1200);
  ok(await V('Welches Tier kommt zu dir?').isVisible(), 'T1: beim ersten Mal wählt das Kind sein Tier');
  await page.getByRole('radio', { name: 'Katze' }).click(); await page.waitForTimeout(500);
  ok((await sounds()).includes('cat'), 'T1: Antippen macht das Geräusch des Tiers');
  await shot('1-tier-waehlen');
  await B('Katze nehmen').click(); await page.waitForTimeout(1500);
  ok(lia.avatar === '🐱', 'T1: Wahl gespeichert');

  // T2: streicheln
  await page.evaluate(() => { window.__sounds.length = 0; });
  ok(await V('noch 3 ⭐, dann schlüpft dein Tier').isVisible(), 'T10: am Anfang ein Ei, drei Sterne bis zum Schlüpfen');
  await B('Ei streicheln').click(); await page.waitForTimeout(300);
  ok((await sounds()).join() === 'egg', 'T10: Ei klopft beim Antippen');
  const angle = () => page.getByRole('button', { name: 'Ei streicheln' }).evaluate((el) => Math.max(...[...el.querySelectorAll('div')].map((d) => Math.abs(Number((d.style.transform.match(/rotate\((-?[\d.]+)deg/) || [])[1] || 0)))));
  await page.waitForTimeout(900); await B('Ei streicheln').click();
  let most = 0; for (let i = 0; i < 12; i++) { most = Math.max(most, await angle()); await page.waitForTimeout(30); }
  ok(most > 5, `T10: Ei wackelt (${most.toFixed(1)}°)`);
  await page.waitForTimeout(900); await B('Ei streicheln').click(); await page.waitForTimeout(300);
  ok((await sounds()).join() === 'egg,egg,cat', 'T10: jedes dritte Mal hört man das Tier im Ei');
  await page.waitForTimeout(1000); await shot('2-kinderansicht');

  // T9: Familienziel
  await B('Alle zusammen für: Pizza-Abend, 50 %').click(); await page.waitForTimeout(300);
  ok((await sounds()).includes('pop') && (await spoken()).length === 0, 'T9: Familienziel zeigt 50 % und klingt beim Antippen');
  await shot('9-familienziel');

  // T5/T3: Ämtli antippen liest vor und fragt, erst der grüne Knopf meldet
  await B('Tisch decken').click(); await page.waitForTimeout(600);
  ok((await spoken()).join() === 'Tisch decken', 'T5: sanfte Stimme liest das Ämtli vor');
  ok(db.kid_claims.length === 0, 'T5: Antippen allein meldet nichts');
  await shot('3-schon-fertig');
  await B('Noch nicht fertig').click(); await page.waitForTimeout(500);
  ok(db.kid_claims.length === 0 && await B('Tisch decken').isVisible(), 'T5: «Noch nicht» geht zurück');
  await B('Tisch decken').click(); await page.waitForTimeout(500);
  await B('Tisch decken ist fertig').click(); await page.waitForTimeout(500);
  await shot('4-fuettern');
  ok(db.kid_claims.length === 1 && db.kid_claims[0].stars === 2, 'T3: Ämtli gemeldet, 2 Sterne warten');
  await V(/Super, Lia!/).waitFor({ timeout: 5000 }); await page.waitForTimeout(500);
  await shot('5a-stern-fliegt'); await page.waitForTimeout(1050); await shot('5b-sprung'); await page.waitForTimeout(600);
  await shot('5-belohnung');
  const s1 = await sounds();
  ok(s1.slice(-3).join() === 'fly,catch,jingle' && !s1.includes('munch'), `T3/T10: Ei frisst nicht, Stern fliegt, gefangen, Musik (${s1.slice(-3)})`);
  await V(/Super, Lia!/).waitFor({ state: 'hidden', timeout: 8000 });
  ok(await V(/Sterne warten auf Bestätigung/).isVisible(), 'T3: Feier schliesst von selbst, Sterne warten');

  // T3/T4: Eltern bestätigen, beim nächsten Öffnen regnet es Sterne; 5 Sterne = Halstuch
  db.kid_claims[0].confirmed_at = new Date().toISOString();
  for (let i = 0; i < 3; i++) db.thanks.push({ id: 'g' + i, household_id: 'hh-1', to_member_id: 'm-lia', member_id: 'm-anna', kind: 'star', created_at: new Date().toISOString() });
  await go('/kids/m-lia'); await page.waitForTimeout(900);
  ok(await V('5 neue Sterne! ⭐').isVisible() && await V('Neu für dein Tier: Halstuch!').isVisible(), 'T3/T4: Sternenregen mit neuem Halstuch');
  await V('Dein Tier ist geschlüpft!').waitFor({ timeout: 5000 }); await page.waitForTimeout(300); await shot('6-schluepfen');
  await page.waitForTimeout(4800); await shot('6-sternenregen');
  ok((await spoken()).includes('Dein Tier ist geschlüpft!') && (await sounds()).includes('cat'), 'T10: Tier schlüpft, macht sein Geräusch, Stimme sagt es');
  ok((await sounds()).slice(-1)[0] === 'fanfare' && (await spoken()).includes('Neu für dein Tier: Halstuch!'), 'T4: Stern gefangen, Fest-Musik, Stimme nennt das neue Stück');
  await B('Weiter').click(); await page.waitForTimeout(600);
  ok(await page.getByRole('radio', { name: 'Halstuch', exact: true }).getAttribute('aria-checked') === 'true', 'T4: neues Stück ist angezogen');
  await go('/kids/m-lia'); await page.waitForTimeout(1200);
  ok(!(await page.getByText('5 neue Sterne! ⭐').count()), 'T3: gefeiert wird nur einmal');

  // T7: Ton aus gilt für Geräusche und Vorlesen, auch nach Neuladen
  await B('Ton ausschalten').click();
  await go('/kids/m-lia');
  await B('Katze streicheln').click(); await B('Katze füttern').click(); await page.waitForTimeout(500);
  ok((await sounds()).length === 0 && (await spoken()).length === 0, 'T7: Ton aus bleibt aus');
  await B('Noch nicht fertig').click(); await page.waitForTimeout(400);
  await B('Ton einschalten').click();

  // Mitmach-Szene: jeder Tipp klingt einen Ton höher
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__sounds.length = 0; });
  await B('Katze füttern').click(); await page.waitForTimeout(400);
  await B(/^Teil 1 von/, false).click(); await page.waitForTimeout(250); await B(/^Teil 2 von/, false).click(); await page.waitForTimeout(250);
  await page.waitForTimeout(400);
  const s3 = (await sounds()).join();
  ok(s3 === 'pop,note1,note2', `Szene: Tippen spielt eine Melodie (${s3})`);
  await B('Noch nicht fertig').click(); await page.waitForTimeout(400);
  ok((await page.evaluate(() => window.__device)) === 0, 'T5: die Roboterstimme des Geräts spricht nie');

  // T3: geschlüpft frisst das Tier wieder
  await page.evaluate(() => { window.__sounds.length = 0; });
  await B('Kinderzimmer aufräumen').click(); await page.waitForTimeout(400); await B('Kinderzimmer aufräumen ist fertig').click();
  await V(/Super, Lia!/).waitFor({ timeout: 6000 }); await page.waitForTimeout(2000);
  const s4 = (await sounds()).join();
  ok(s4.endsWith('munch,fly,catch,jingle'), `T3: mampfen, Stern fliegt, gefangen, Musik (${s4})`);
  await B('Weiter').click(); await page.waitForTimeout(500);

  // Fehler vom Server: Nachfrage bleibt offen, nichts wird gefeiert
  await page.route('**/rpc/kid_claim', (r) => r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'P0001', message: 'Aufgabe ist schon erledigt.' }) }));
  await B('Katze füttern').click(); await page.waitForTimeout(400);
  await B('Katze füttern ist fertig').click(); await page.waitForTimeout(700);
  ok(await V('Aufgabe ist schon erledigt.').isVisible() && !(await page.getByText(/Super, Lia/).count()), 'Fehler wird gezeigt, keine falsche Feier');
  await B('Noch nicht fertig').click(); await page.waitForTimeout(400);

  // K2: Zurück-Geste bleibt beim Kind, auch mit offener Nachfrage
  await B('Katze füttern').click(); await page.waitForTimeout(300);
  await page.goBack().catch(() => {}); await page.waitForTimeout(1800);
  ok(decodeURIComponent(new URL(page.url()).pathname) === '/kids/m-lia', 'K2: Zurück-Geste bleibt in Lias Ansicht');

  ok(errors.length === 0, `keine Seitenfehler ${errors.slice(0, 2).join(' | ')}`);
  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();

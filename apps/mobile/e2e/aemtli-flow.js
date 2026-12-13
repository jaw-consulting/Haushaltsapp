// Browser-Durchlauf Ämtli-Auswahl und Zielanteil (Auftrag 10). Supabase wird im Browser nachgebildet.
// Ablauf: npx expo export -p web --output-dir dist, dann: node e2e/serve.js dist & node e2e/aemtli-flow.js
const { chromium } = require('playwright');
const SB = 'https://ajelcfpvdfxxnmgujgwh.supabase.co';
const APP = 'http://127.0.0.1:8081';
const now = () => new Date().toISOString();
const HH = '00000000-0000-4000-8000-0000000000aa';
const A = { id: '00000000-0000-4000-8000-000000000001', email: 'anna@test.ch', password: 'geheim123' };
const B = { id: '00000000-0000-4000-8000-000000000002', email: 'ben@test.ch', password: 'benpasswort' };
const db = {
  households: [{ id: HH, name: 'Familie Test', enabled_modules: ['chores'], household_type: 'family', created_at: now(), plus_until: now(), plus_source: 'trial' }],
  members: [
    { id: 'm-anna', household_id: HH, user_id: A.id, display_name: 'Anna', role: 'admin', share_weight: 1, created_at: '2026-12-01T00:00:00Z' },
    { id: 'm-ben', household_id: HH, user_id: B.id, display_name: 'Ben', role: 'member', share_weight: 1, created_at: '2026-12-02T00:00:00Z' },
  ],
  tasks: [{ title: 'Staubsaugen ganze Wohnung' }],
  inserted: [],
  proposals: [],
};
const users = [A, B];
const session = (u) => ({ access_token: 'tok-' + u.id, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: now() } });

async function handler(route) {
  const req = route.request(); const url = new URL(req.url()); const p = url.pathname; const method = req.method();
  const body = req.postData() ? JSON.parse(req.postData() || '{}') : {};
  const json = (status, data) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(data) });
  if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const me = users.find((u) => (req.headers()['authorization'] || '') === 'Bearer tok-' + u.id);
  const member = me && db.members.find((m) => m.user_id === me.id);
  if (p === '/auth/v1/settings') return json(200, { external: { email: true } });
  if (p === '/auth/v1/token') { const u = users.find((x) => x.email === body.email && x.password === body.password); return u ? json(200, session(u)) : json(400, { msg: 'Invalid login credentials' }); }
  if (p === '/auth/v1/user') return json(200, session(me).user);
  const single = (req.headers()['accept'] || '').includes('pgrst.object');
  const out = (rows) => (single ? (rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116' })) : json(200, rows));
  const f = {}; for (const [k, v] of url.searchParams) { const m = v.match(/^eq\.(.*)$/); if (m && !['select', 'order', 'limit'].includes(k)) f[k] = m[1]; }
  const match = (rows) => rows.filter((r) => Object.entries(f).every(([k, v]) => String(r[k]) === v));
  if (p.startsWith('/rest/v1/rpc/')) {
    const fn = p.split('/').pop();
    if (fn === 'share_review') {
      const ws = db.members.map((m) => m.share_weight); const sum = ws.reduce((a, b) => a + b, 0);
      return json(200, db.members.map((m, i) => ({ member_id: m.id, display_name: m.display_name, points: i === 0 ? 6 : 4, done: i === 0 ? 4 : 3, expected_share: ws[i] / sum, actual_share: i === 0 ? 0.6 : 0.4 })));
    }
    if (fn === 'propose_shares') {
      db.proposals.forEach((x) => x.status === 'open' && (x.status = 'replaced'));
      const prop = { id: 'p' + (db.proposals.length + 1), household_id: HH, proposed_by: member.id, weights: body.p_weights, approved_by: [member.id], status: 'open', created_at: now() };
      db.proposals.push(prop); return json(200, prop.id);
    }
    if (fn === 'respond_share_proposal') {
      const prop = db.proposals.find((x) => x.id === body.p_id);
      if (!body.p_accept) { prop.status = 'rejected'; return json(200, 'rejected'); }
      prop.approved_by.push(member.id); prop.status = 'applied';
      db.members.forEach((m) => { if (prop.weights[m.id]) m.share_weight = prop.weights[m.id]; });
      return json(200, 'applied');
    }
    return json(200, single ? null : []);
  }
  if (p.startsWith('/rest/v1/')) {
    const table = p.split('/').pop();
    if (method === 'POST' && table === 'tasks') { db.inserted.push(...(Array.isArray(body) ? body : [body])); return json(201, []); }
    if (method === 'PATCH' && table === 'households') { Object.assign(db.households[0], body); return json(200, []); }
    if (method !== 'GET') return json(201, []);
    if (table === 'profiles') return out([{ analytics_consent_at: now() }]);
    if (table === 'members') return out(match(db.members));
    if (table === 'households') return out(match(db.households));
    if (table === 'tasks' && url.searchParams.get('select') === 'title') return out(db.tasks);
    if (table === 'share_proposals') return out(match(db.proposals));
    return out([]);
  }
  return json(404, {});
}

const check = (ok, label) => { console.log((ok ? 'OK   ' : 'FAIL ') + label); if (!ok) process.exitCode = 1; };
const V = (page, t, o) => page.getByText(t, o).locator('visible=true').first();
async function login(browser, u) {
  const ctx = await browser.newContext({ locale: 'de-CH', viewport: { width: 420, height: 900 } });
  await ctx.route(SB + '/**', handler);
  await ctx.routeWebSocket(/supabase\.co/, () => {});
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(APP + '/');
  await page.getByPlaceholder('du@beispiel.ch').locator('visible=true').fill(u.email);
  await page.locator('input[type=password] >> visible=true').fill(u.password);
  await V(page, 'Anmelden', { exact: true }).click();
  await page.waitForTimeout(2500);
  return page;
}

(async () => {
  const browser = await chromium.launch();
  const a = await login(browser, A);
  // Ämtli-Auswahl
  await a.goto(APP + '/setup'); await V(a, 'Was gehört zu euch? (antippen)').waitFor({ timeout: 10000 });
  let t = await a.locator('body').innerText();
  for (const label of ['Küche', 'Putzen', 'Aufräumen', 'Wäsche']) check(t.includes(label), `Kategorie «${label}» sichtbar`);
  check(!t.includes('Heizen'), 'Heizen ohne Holzheizung ausgeblendet');
  check(!t.includes('Wohnzimmer aufräumen'), 'Kategorien sind eingeklappt (kurze Liste)');
  check(!t.includes('Auto & Velo'), 'Ohne Auto keine Auto-Ämtli');
  check(t.includes('Ämtli, die ihr schon habt, sind ausgeblendet'), 'Vorhandene Ämtli ausgeblendet');
  await a.screenshot({ path: '/tmp/haushaltsapp-e2e-10-auswahl.png' });
  await V(a, '🔥 Holzheizung / Cheminée').click();
  await V(a, '🚗 Auto').click();
  await V(a, 'Kleinkind (3–6)').click();
  await a.waitForTimeout(400);
  t = await a.locator('body').innerText();
  check(t.includes('Heizen') && t.includes('Auto & Velo') && t.includes('Kinder'), 'Antworten blenden Heizen, Auto & Velo und Kinder ein');
  await V(a, '🔥  Heizen').click(); await a.waitForTimeout(300);
  t = await a.locator('body').innerText();
  check(t.includes('Holz heizen / Ofen einfeuern') && t.includes('Täglich · Okt. bis April'), 'Holz heizen täglich in der Heizsaison');
  await V(a, '🧸  Aufräumen').click(); await a.waitForTimeout(300);
  t = await a.locator('body').innerText();
  check(t.includes('Spielsachen im Haus einsammeln') && t.includes('Herumliegende Kleider wegräumen') && t.includes('Kinderzimmer aufräumen'), 'Aufräumen aufklappen zeigt Kinderzimmer, Kleider, Spielsachen');
  await a.screenshot({ path: '/tmp/haushaltsapp-e2e-11-auswahl-offen.png', fullPage: true });
  // spec 17 V6: später geöffnet ist nichts vorausgewählt; ganze Kategorien antippen, Zuteilung standardmässig offen
  await a.getByRole('checkbox', { name: 'Alle in Heizen' }).locator('visible=true').first().click();
  await a.getByRole('checkbox', { name: 'Alle in Auto & Velo' }).locator('visible=true').first().click();
  await a.getByText(/^\d+ Ämtli übernehmen$/).locator('visible=true').first().click(); await a.waitForTimeout(1500);
  check(db.inserted.length > 10 && db.inserted.every((r) => r.assignment === 'open'), `Auswahl übernimmt ${db.inserted.length} Ämtli, noch offen`);
  check(!db.inserted.some((r) => r.title === 'Staubsaugen ganze Wohnung'), 'Schon vorhandenes Ämtli nicht doppelt');
  check(db.inserted.some((r) => r.title === 'Reifendruck prüfen' && r.category === 'vehicle'), 'Auto-Ämtli übernommen');
  check(db.households[0].profile && db.households[0].profile.car === true && db.households[0].profile.wood === true, 'Antworten im Haushaltsprofil gespeichert');
  check(db.inserted.some((r) => r.title === 'Holz heizen / Ofen einfeuern' && r.repeat_unit === 'day' && r.category === 'heating' && (r.season_months || []).includes(1)), '«Holz heizen» täglich mit Heizsaison gespeichert');
  // Statistik
  await a.goto(APP + '/stats'); await a.waitForTimeout(2500);
  t = await a.locator('body').innerText();
  check(t.includes('Wer macht wie viel?') && t.includes('60 %') && t.includes('Ziel 50 %'), 'Statistik in Prozent mit Aufteilung');
  await a.screenshot({ path: '/tmp/haushaltsapp-e2e-12-statistik.png', fullPage: true });
  // Zielanteil vorschlagen
  await a.goto(APP + '/shares'); await V(a, 'Gilt jetzt').waitFor({ timeout: 10000 });
  // spec 17 V9: ein Regler in 10-%-Schritten
  await a.getByRole('button', { name: '+ 10 %' }).locator('visible=true').click();
  await a.getByRole('button', { name: '+ 10 %' }).locator('visible=true').click(); await a.waitForTimeout(300);
  t = await a.locator('body').innerText();
  check(t.includes('Anna 70 %') && t.includes('30 % Ben'), 'Regler: Anna 70 %, Ben 30 %');
  await a.screenshot({ path: '/tmp/haushaltsapp-e2e-13-aufteilung.png', fullPage: true });
  await V(a, 'Zur Bestätigung vorschlagen').click(); await a.waitForTimeout(1500);
  check(db.proposals.length === 1 && db.members[0].share_weight === 1, 'Vorschlag gespeichert, gilt noch nicht');
  // Ben sieht den Vorschlag auf «Heute» und stimmt zu
  const b = await login(browser, B);
  await V(b, 'Neue Aufteilung vorgeschlagen: ansehen').waitFor({ timeout: 10000 });
  await V(b, 'Neue Aufteilung vorgeschlagen: ansehen').click();
  await b.waitForURL(/shares/); await V(b, 'Gilt jetzt').waitFor({ timeout: 10000 });
  t = await b.locator('body').innerText();
  check(t.includes('Anna schlägt vor: Anna 70 %, Ben 30 %'), 'Ben sieht den Vorschlag');
  await b.screenshot({ path: '/tmp/haushaltsapp-e2e-14-vorschlag.png' });
  await b.getByRole('button', { name: 'Zustimmen' }).locator('visible=true').click(); await b.waitForTimeout(1500);
  check(db.members[0].share_weight === 7 && db.members[1].share_weight === 3, 'Nach Zustimmung gilt die neue Aufteilung');
  await browser.close();
})();

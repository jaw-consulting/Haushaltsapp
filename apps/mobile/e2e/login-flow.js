// Browser-Durchlauf Login/Einladen mit zwei Konten. Supabase wird im Browser nachgebildet (kein Netz nötig).
// Ablauf: npx expo export -p web --output-dir dist, dann: node e2e/serve.js dist & node e2e/login-flow.js
const { chromium } = require('playwright');
const SB = 'https://ajelcfpvdfxxnmgujgwh.supabase.co';
const APP = 'http://127.0.0.1:8081';
const db = { users: [], households: [], members: [], invitations: [], mails: [], calls: [] };
let n = 0; const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const now = () => new Date().toISOString();
function session(u) { return { access_token: 'tok-' + u.id, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now()/1000)+3600, refresh_token: 'r-' + u.id, user: pub(u) }; }
function pub(u) { return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: now(), app_metadata: { provider: 'email' }, user_metadata: {}, created_at: now() }; }
function who(req) { const h = req.headers()['authorization'] || ''; const t = h.replace('Bearer ', ''); return db.users.find((u) => 'tok-' + u.id === t); }
function parseFilters(url) { const f = {}; for (const [k, v] of url.searchParams) { if (['select','order','limit','offset'].includes(k)) continue; const m = v.match(/^eq\.(.*)$/); if (m) f[k] = m[1]; } return f; }

async function handler(route) {
  const req = route.request(); const url = new URL(req.url()); const p = url.pathname; const method = req.method();
  const body = req.postData() ? JSON.parse(req.postData() || '{}') : {};
  const json = (status, data, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(data) });
  if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  db.calls.push(`${method} ${p}${url.search}`);
  const me = who(req);
  if (p === '/auth/v1/settings') return json(200, { external: { email: true, google: false, apple: false } });
  if (p === '/auth/v1/signup') {
    if (db.users.find((u) => u.email === body.email)) return json(422, { code: 'user_already_exists', msg: 'User already registered' });
    if ((body.password || '').length < 8) return json(422, { code: 'weak_password', msg: 'Password should be at least 8 characters.' });
    const u = { id: id(), email: body.email, password: body.password }; db.users.push(u);
    db.signupRedirect = url.searchParams.get('redirect_to');
    return json(200, session(u));
  }
  if (p === '/auth/v1/token') {
    const u = db.users.find((x) => x.email === body.email && x.password === body.password);
    if (!u) return json(400, { code: 'invalid_credentials', error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' });
    return json(200, session(u));
  }
  if (p === '/auth/v1/recover') { db.mails.push({ to: body.email, redirect: url.searchParams.get('redirect_to') }); return json(200, {}); }
  if (p === '/auth/v1/user') { if (!me) return json(401, { msg: 'no' }); if (method === 'PUT') { if (body.password) me.password = body.password; } return json(200, pub(me)); }
  if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  const single = (req.headers()['accept'] || '').includes('pgrst.object');
  const out = (rows) => single ? (rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116', message: 'no rows' })) : json(200, rows);
  if (p.startsWith('/rest/v1/rpc/')) {
    const fn = p.split('/').pop();
    if (fn === 'create_household') { const h = { id: id(), name: body.p_name, enabled_modules: ['chores'], household_type: null, created_at: now(), plus_until: now(), plus_source: 'trial' }; db.households.push(h); db.members.push({ id: id(), household_id: h.id, user_id: me.id, display_name: body.p_display_name, role: 'admin', share_weight: 1, created_at: now() }); return json(200, h.id); }
    if (fn === 'create_invitation') { const t = 'ab'.repeat(32); const inv = { token: t, household_id: body.p_household_id, expires_at: new Date(Date.now()+7*864e5).toISOString() }; db.invitations.push(inv); return json(200, [{ token: t, expires_at: inv.expires_at }]); }
    if (fn === 'get_invitation') { const inv = db.invitations.find((i) => i.token === body.p_token); if (!inv) return json(200, []); const h = db.households.find((x) => x.id === inv.household_id); return json(200, [{ household_name: h.name, expires_at: inv.expires_at, is_valid: true, already_member: !!db.members.find((m) => m.user_id === me.id && m.household_id === h.id), for_member_name: null }]); }
    if (fn === 'accept_invitation') { const inv = db.invitations.find((i) => i.token === body.p_token); db.members.push({ id: id(), household_id: inv.household_id, user_id: me.id, display_name: body.p_display_name, role: 'member', share_weight: 1, created_at: now() }); return json(200, inv.household_id); }
    return json(200, single ? {} : []);
  }
  if (p.startsWith('/rest/v1/')) {
    const table = p.split('/').pop(); const f = parseFilters(url);
    if (method !== 'GET') { if (table === 'profiles' && me) me.consent_at = now(); return json(201, []); }
    if (table === 'profiles') return out([{ analytics_consent_at: me && me.consent_at || null }]);
    if (table === 'members') return out(db.members.filter((m) => Object.entries(f).every(([k, v]) => String(m[k]) === v)));
    if (table === 'households') return out(db.households.filter((m) => Object.entries(f).every(([k, v]) => String(m[k]) === v)));
    return out([]);
  }
  return json(404, {});
}

async function newUser(browser) {
  const ctx = await browser.newContext({ locale: 'de-CH', viewport: { width: 420, height: 860 } });
  await ctx.route(SB + '/**', handler);
  await ctx.routeWebSocket(/supabase\.co/, (ws) => {});
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 300)); });
  await page.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  return page;
}
const check = (ok, label) => { console.log((ok ? 'OK   ' : 'FAIL ') + label); if (!ok) process.exitCode = 1; };
const text = (page) => page.locator('body').innerText();
const V = (page, t, o) => page.getByText(t, o).locator('visible=true').first();
const consent = async (page) => { const b = page.locator('text=Nein, danke >> visible=true'); await b.waitFor({ timeout: 10000 });   await b.click(); await page.waitForTimeout(1500);  };
const shot = (page, name) => page.screenshot({ path: `/tmp/haushaltsapp-e2e-${name}.png` });

(async () => {
  const browser = await chromium.launch();
  const A = await newUser(browser);
  await A.goto(APP + '/'); await V(A, 'Willkommen').waitFor();
  let t = await text(A);
  check(!/Code/i.test(t), 'Anmeldeseite ohne "Code"');
  check(t.includes('Passwort') && t.includes('Passwort vergessen?') && t.includes('Neu hier? Konto erstellen'), 'Anmeldeseite: E-Mail, Passwort, vergessen, registrieren');
  check(!t.includes('Mit Google') && !t.includes('Mit Apple'), 'Apple/Google versteckt, solange nicht eingeschaltet');
  await shot(A, '1-anmelden');
  // Registrieren
  await V(A, 'Neu hier? Konto erstellen').click();
  await A.getByPlaceholder('du@beispiel.ch').fill('anna@test.ch');
  await A.getByPlaceholder('mindestens 8 Zeichen').fill('geheim123');
  await V(A, 'Konto erstellen', { exact: true }).click();
  await V(A, 'Neuen Haushalt erstellen').waitFor({ timeout: 10000 });
  check(!A.url().includes('consent'), 'U1: keine Statistik-Frage direkt nach dem Registrieren');
  check(true, 'Registrieren A -> Willkommen-Seite');
  // Abmelden, falsch anmelden, richtig anmelden
  await V(A, 'Abmelden').click(); await V(A, 'Willkommen').waitFor();
  await A.getByPlaceholder('du@beispiel.ch').fill('anna@test.ch');
  await A.locator('input[type=password]').fill('falsch999');
  await V(A, 'Anmelden', { exact: true }).click();
  await V(A, 'E-Mail oder Passwort stimmt nicht.').waitFor({ timeout: 5000 }); check(true, 'Falsches Passwort -> verständliche Meldung');
  await A.locator('input[type=password]').fill('geheim123');
  await V(A, 'Anmelden', { exact: true }).click();
  await V(A, 'Neuen Haushalt erstellen').waitFor({ timeout: 10000 }); check(true, 'Abmelden und wieder Anmelden');
  // Passwort vergessen (in eigenem Kontext ohne Session)
  const F = await newUser(browser);
  await F.goto(APP + '/'); await V(F, 'Passwort vergessen?').click();
  await F.getByPlaceholder('du@beispiel.ch').fill('anna@test.ch');
  await V(F, 'Link senden').click();
  await V(F, /Link geschickt/).waitFor({ timeout: 5000 });
  check(db.mails[0] && db.mails[0].redirect === APP + '/reset-password', 'Passwort vergessen: Mail mit Rücksprung auf /reset-password (' + (db.mails[0]||{}).redirect + ')');
  await shot(F, '2-passwort-vergessen');
  // Haushalt erstellen
  await V(A, 'Neuen Haushalt erstellen').click();
  await A.getByPlaceholder('z. B. Familie Weber').locator('visible=true').fill('Familie Test');
  await A.getByPlaceholder('z. B. Sandra').locator('visible=true').fill('Anna');
  await A.getByRole('button', { name: 'Haushalt erstellen' }).locator('visible=true').click();
  await A.waitForFunction(() => location.pathname.includes('setup'), null, { timeout: 10000 }); check(true, 'Haushalt erstellt -> Ämtli-Vorlagen');
  // Einladen
  await A.goto(APP + '/invite');
  await V(A, 'Per E-Mail einladen').waitFor({ timeout: 10000 });
  t = await text(A);
  check(!/QR/i.test(t) && (await A.locator('svg rect').count()) < 50, 'Einladen: kein QR-Code');
  const link = 'https://haushaltsapp-jaw.netlify.app/join/' + 'ab'.repeat(32);
  check(t.includes(link), 'Einladen: Link zeigt auf die Web-Adresse');
  await A.getByPlaceholder('name@beispiel.ch').locator('visible=true').fill('ben@test.ch');
  const opened = []; A.on('request', (r) => r.url().startsWith('mailto:') && opened.push(r.url()));
  await V(A, 'E-Mail schreiben').click(); await A.waitForTimeout(800);
  check(opened.length === 1 && opened[0].startsWith('mailto:ben%40test.ch?subject=') && decodeURIComponent(opened[0]).includes(link), 'Per E-Mail einladen öffnet Mail an ben@test.ch mit Link');
  await shot(A, '4-einladen');
  // B öffnet den Link (ohne Konto), registriert sich, tritt bei
  const B = await newUser(browser);
  await B.goto(APP + '/join/' + 'ab'.repeat(32));
  await V(B, 'Du wurdest eingeladen').waitFor({ timeout: 10000 });
  await shot(B, '5-einladung-offen');
  check(await B.getByPlaceholder('mindestens 8 Zeichen').locator('visible=true').count() === 1, 'U6: Einladung zeigt direkt «Konto erstellen»');
  await B.getByPlaceholder('du@beispiel.ch').locator('visible=true').fill('ben@test.ch');
  await B.getByPlaceholder('mindestens 8 Zeichen').locator('visible=true').fill('benpasswort');
  await V(B, 'Konto erstellen', { exact: true }).click();
  check(db.signupRedirect === APP + '/join/' + 'ab'.repeat(32), 'Bestätigungslink führt zurück zur Einladung');
  await B.waitForTimeout(1000);
  await V(B, 'Familie Test').waitFor({ timeout: 10000 }); check(true, 'B sieht nach Registrieren die Einladung zu "Familie Test"');
  await B.getByPlaceholder('z. B. Sara').locator('visible=true').fill('Ben');
  await shot(B, '6-beitreten');
  await B.getByRole('button', { name: 'Beitreten' }).locator('visible=true').click();
  await B.waitForTimeout(2000);
  check(!B.url().includes('join') && !B.url().includes('consent') && !B.url().includes('welcome'), 'B ist nach Beitreten im Haushalt (' + B.url() + ')');
  await shot(B, '7-b-im-haushalt');
  check(db.members.filter((m) => m.household_id === db.households[0].id).length === 2, 'Haushalt hat 2 Mitglieder (Anna, Ben)');
  // A sieht Ben
  await A.goto(APP + '/members'); await A.waitForTimeout(2500);
  t = await text(A); check(t.includes('Ben'), 'A sieht Ben in der Mitgliederliste'); await shot(A, '8-a-sieht-ben');
  // U1: am nächsten Tag kommt die Statistik-Frage einmal
  await A.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('consent-first-seen:')).forEach((k) => localStorage.setItem(k, String(Date.now() - 86400000))));
  await A.goto(APP + '/'); await consent(A);
  check(!A.url().includes('consent'), 'U1: Statistik-Frage am zweiten Tag, danach weiter in der App');
  await A.goto(APP + '/'); await A.waitForTimeout(2000);
  check(!A.url().includes('consent'), 'U1: Frage kommt nur einmal');
  // Abmelden B + wieder anmelden: keine erneute Statistik-Frage
  await B.evaluate(() => localStorage.clear()); await B.goto(APP + '/');
  await V(B, 'Willkommen').waitFor({ timeout: 10000 });
  await B.getByPlaceholder('du@beispiel.ch').locator('visible=true').fill('ben@test.ch');
  await B.locator('input[type=password] >> visible=true').fill('benpasswort');
  await V(B, 'Anmelden', { exact: true }).click(); await B.waitForTimeout(2500);
  check(!B.url().includes('consent') && !B.url().includes('welcome'), 'B wieder angemeldet, direkt im Haushalt (' + B.url() + ')');
  // Passwort neu setzen (Rücksprung aus Mail: angemeldet auf /reset-password)
  await B.goto(APP + '/reset-password'); await V(B, 'Neues Passwort', { exact: true }).waitFor({ timeout: 10000 });
  await B.locator('input[type=password] >> visible=true').fill('neuespasswort');
  await V(B, 'Speichern').click(); await B.waitForTimeout(1500);
  check(db.users.find((u) => u.email === 'ben@test.ch').password === 'neuespasswort', 'Neues Passwort gespeichert');
  await browser.close();

})();

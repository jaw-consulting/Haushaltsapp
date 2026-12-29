// Auftrag 15: Qualitätsrunde. Besucht alle Bildschirme auf Handy hoch/quer und Tablet, hell und dunkel,
// optional mit grosser Schrift (BIG=1), und meldet Überlappungen, Fehler in der Konsole, Kontrast und fehlende Beschriftungen (axe-core).
// Ablauf: node e2e/serve.js dist & node e2e/audit.js [Ordner] ; Filter: ONLY=handy,DARK=1,BIG=1,EMPTY=1,ROUTES=heute,zuhause
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { seed, loggedInPage } = require('./mock');
const { bench, saved } = require('./build-models');

const APP = 'http://127.0.0.1:8081';
const outDir = process.argv[2] || '/tmp/audit';
fs.mkdirSync(outDir, { recursive: true });
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const SIZES = {
  handy: { ...devices['iPhone 13'] },
  handy_quer: { ...devices['iPhone 13 landscape'] },
  tablet: { ...devices['iPad (gen 7)'] },
};
const ALL_ROUTES = [
  ['heute', '/'], ['aemtli-liste', '/tasks'], ['einkauf', '/shopping'], ['todo', '/todo'], ['finanzen', '/savings'],
  ['finanzen', '/savings'], ['sparziele', '/savings?tab=goals'], ['projekte', '/projects'],
  ['statistik', '/stats'], ['mitglieder', '/members'], ['hilfe', '/support'], ['schnell-runde', '/quick-round'], ['team', '/team'], ['woche', '/week'],
  ['ausgabe', '/kasse/expense'], ['einzahlung', '/kasse/plan'], ['monat', '/kasse/month'], ['dauer', '/kasse/recurring'],
  ['aemtli-neu', '/task/edit'], ['danke', '/thanks'], ['danke-kind', '/thanks?to=m-lia'], ['aemtli', '/task/t1'], ['vorlagen', '/setup'], ['erledigt-eintragen', '/log-done'], ['schnell-erfassen', '/quick-add'],
  ['kinder', '/kids'], ['kind', '/kids/m-lia'], ['eltern', '/kids/parents'],
  ['einstellungen', '/settings'], ['funktionen', '/modules'], ['plus', '/plus'], ['abwesenheit', '/absence'],
  ['aufteilung', '/shares'], ['verlauf', '/history'], ['export', '/export'], ['feedback', '/feedback'], ['kurzbefehle', '/shortcuts'],
  ['einladen', '/invite'], ['person', '/add-person'], ['handwerker', '/contacts'], ['projekt-neu', '/project/edit'],
  ['projekt', '/project/pr-camper'], ['projekt-aufgaben', '/project/pr-camper?section=tasks'], ['projekt-kosten', '/project/pr-camper?section=costs'], ['projekt-plaene', '/project/pr-camper?section=plans'], ['projekt-fotos', '/project/pr-camper?section=feed'], ['projekt-zeit', '/project/pr-camper?section=time'], ['projekt-handwerker', '/project/pr-camper?section=helpers'], ['plan', '/project/plan?id=dr-camper'], ['kategorie-haus', '/project/area?category=house'], ['kategorie-garten', '/project/area?category=garden'], ['kategorie-auto', '/project/area?category=car'], ['ki-neu', '/project/build'], ['ki-entwurf', '/project/build?id=dr-bank'], ['ki-projekt', '/project/pr-bank'], ['vorlage-camper', '/project/new?category=car&template=camper'],
];
const want = process.env.ROUTES ? process.env.ROUTES.split(',') : null;
const ROUTES = want ? ALL_ROUTES.filter(([n]) => want.includes(n)) : ALL_ROUTES;

async function overlaps(page) {
  return page.evaluate(() => {
    const vis = (e) => {
      const r = e.getBoundingClientRect(); let l = r.left, t = r.top, rt = r.right, b = r.bottom;
      for (let p = e.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflow !== 'visible' || s.overflowX !== 'visible' || s.overflowY !== 'visible') {
          const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); rt = Math.min(rt, q.right); b = Math.min(b, q.bottom);
        }
      }
      return { left: l, top: t, right: rt, bottom: b, width: rt - l, height: b - t };
    };
    const els = [...document.querySelectorAll('[role=button],[role=checkbox],[role=switch],[role=tab],a,input,button,textarea')]
      .filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return !e.closest('[aria-hidden=true]') && r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight; });
    const res = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const a = els[i], b = els[j];
      if (a.contains(b) || b.contains(a)) continue;
      // Der schwebende Plus (spec 20 D10) liegt beim Scrollen über Inhalt; e2e/screens.js prüft ihn am Seitenende
      if (a.getAttribute('aria-label') === 'Neu hinzufügen' || b.getAttribute('aria-label') === 'Neu hinzufügen') continue;
      const r1 = vis(a), r2 = vis(b);
      if (r1.width <= 0 || r1.height <= 0 || r2.width <= 0 || r2.height <= 0) continue;
      const w = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left), h = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
      if (w > 4 && h > 4) {
        const cx = Math.max(r1.left, r2.left) + w / 2, cy = Math.max(r1.top, r2.top) + h / 2;
        const top = document.elementFromPoint(cx, cy);
        if (top && !(a.contains(top) && b.contains(top))) res.push(`${(a.innerText || a.getAttribute('aria-label') || a.tagName).slice(0, 30)} ⟂ ${(b.innerText || b.getAttribute('aria-label') || b.tagName).slice(0, 30)}`);
      }
    }
    // Text, der über seinen Knopf hinausragt (abgeschnitten)
    const clipped = els.filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'hidden' && !/scroll/.test(getComputedStyle(e).overflowX))
      .map((e) => (e.innerText || '').slice(0, 30)).filter(Boolean);
    return { overlaps: [...new Set(res)], clipped: [...new Set(clipped)] };
  });
}

// Grosse Schrift (Bedienungshilfen) nachstellen: alle Schriftgrössen um 30 % vergrössern
async function bigText(page) {
  await page.evaluate(() => {
    for (const e of document.querySelectorAll('div, span, input, textarea')) {
      const fs = parseFloat(getComputedStyle(e).fontSize);
      if (e.style && fs) { e.style.fontSize = `${fs * 1.3}px`; const lh = parseFloat(getComputedStyle(e).lineHeight); if (lh) e.style.lineHeight = `${lh * 1.3}px`; }
    }
  });
  await page.waitForTimeout(300);
}

async function axe(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'], resultTypes: ['violations'] });
    return r.violations.map((v) => ({ id: v.id, n: v.nodes.length, ex: v.nodes.slice(0, 3).map((x) => `${(x.target || []).join(' ')} ${x.failureSummary ? x.failureSummary.split('\n')[1] || '' : ''}`.slice(0, 160)) }));
  });
}

(async () => {
  const browser = await chromium.launch();
  const only = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(SIZES);
  const report = { overlaps: [], errors: [], axe: {}, clipped: [] };
  for (const sizeName of only) {
    const db = seed();
    // Ein Projekt mit Plan für die Bauplaner-Bildschirme
    db.build = { active: true, left: 17 };
    db.projects.push({ id: 'pr-bank', household_id: 'hh-1', title: 'Gartenbank', description: null, status: 'planned', category: 'garden', owner_id: 'm-anna', starts_on: null, due_on: null, budget: null, currency: 'CHF', archived_at: null, created_at: new Date().toISOString() });
    db.drawings.push({ id: 'dr-bank', household_id: 'hh-1', project_id: 'pr-bank', title: 'Gartenbank mit schräger Lehne', width: 1000, height: 700, shapes: saved(['Eine Gartenbank, 120 cm breit', bench(120)], ['Mach sie 20 cm breiter', bench(140)]), attachment_id: null, updated_at: new Date().toISOString() });
    db.projects.push({ id: 'pr-camper', household_id: 'hh-1', title: 'Unser Camper', description: null, status: 'in_progress', category: 'car', owner_id: 'm-anna', starts_on: null, due_on: null, budget: 5000, currency: 'CHF', archived_at: null, created_at: new Date().toISOString() });
    db.drawings.push({ id: 'dr-camper', household_id: 'hh-1', project_id: 'pr-camper', title: 'Plan', width: 312, height: 187, shapes: [
      { t: 'space', cat: 'car', w: 312, d: 187, h: 193, arch: { x: 153, l: 80, w: 23, h: 28 }, payload: 600, board: 15 },
      { t: 'item', id: 'a', k: 'vanbed', x: 182, y: 0, w: 130, d: 187, h: 75, z: 0, r: 0 },
      { t: 'item', id: 'b', k: 'vankitchen', x: 50, y: 0, w: 100, d: 45, h: 90, z: 0, r: 0 },
    ], created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    // spec 33: Aufgaben, Phasen, Kosten und Beitrag für die Projekt-Reiter
    const camper = { household_id: 'hh-1', project_id: 'pr-camper' };
    const now = new Date().toISOString();
    db.project_phases.push({ ...camper, id: 'phc1', title: 'Planen', position: 0, starts_on: null, ends_on: null, done_at: null }, { ...camper, id: 'phc2', title: 'Bauen', position: 1, starts_on: null, ends_on: null, done_at: null });
    [['Ausmessen', 'phc1', now], ['Plan zeichnen', 'phc1', now], ['Bettrahmen bauen', 'phc2', null], ['Küche einbauen', 'phc2', null]].forEach(([title, phase_id, done_at], i) =>
      db.tasks.push({ ...db.tasks[0], ...camper, id: 'tc' + i, module: 'renovation', phase_id, title, repeat_unit: 'none', assignee_id: 'm-anna', due_on: null, done_at }));
    db.materials.push({ ...camper, id: 'mc1', title: 'Sperrholz 15 mm', quantity: 3, unit: 'Stk', price: 180, phase_id: 'phc2', shopping_item_id: null, bought_at: null, created_at: now });
    db.expenses.push({ ...camper, id: 'ec1', kind: 'invoice', title: 'Matratze', amount: 420, spent_on: now.slice(0, 10), contact_id: null, paid: true });
    db.project_posts.push({ ...camper, id: 'pc1', kind: 'update', body: 'Der Boden ist drin!', attachment_id: null, created_by: 'm-anna', created_at: now });
    if (process.env.EMPTY) {
      // Neuer Haushalt ohne Inhalte: leere Zustände prüfen
      for (const k of ['tasks', 'completions', 'shopping_items', 'projects', 'kid_claims']) db[k] = [];
    }
    const page = await loggedInPage(browser, db, db.users[0], { ...SIZES[sizeName], colorScheme: process.env.DARK ? 'dark' : 'light', ...(process.env.UILANG ? { locale: process.env.UILANG } : {}) });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/expo-notifications|favicon|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); });
    for (const [name, route] of ROUTES) {
      errs.length = 0;
      await page.goto(APP + route); await page.waitForTimeout(1800);
      if (process.env.BIG) await bigText(page);
      const tag = `${sizeName}${process.env.DARK ? '-dunkel' : ''}${process.env.BIG ? '-gross' : ''}${process.env.EMPTY ? '-leer' : ''}${process.env.UILANG ? '-' + process.env.UILANG.slice(0, 2) : ''}-${name}`;
      await page.screenshot({ path: path.join(outDir, `${tag}.png`) });
      const r = await overlaps(page);
      if (r.overlaps.length) report.overlaps.push(`${tag}: ${r.overlaps.slice(0, 5).join(' | ')}`);
      if (r.clipped.length) report.clipped.push(`${tag}: ${r.clipped.slice(0, 5).join(' | ')}`);
      if (errs.length) report.errors.push(`${tag}: ${[...new Set(errs)].slice(0, 3).join(' | ')}`);
      if (sizeName === only[0] && !process.env.NOAXE) {
        for (const v of await axe(page)) {
          const k = v.id; report.axe[k] = report.axe[k] || []; report.axe[k].push(`${name} (${v.n}): ${v.ex.join(' ;; ')}`);
        }
      }
    }
    await page.context().close();
  }
  await browser.close();
  console.log(`\n== Überlappungen (${report.overlaps.length})\n${report.overlaps.join('\n')}`);
  console.log(`\n== Fehler in der Konsole (${report.errors.length})\n${report.errors.join('\n')}`);
  console.log(`\n== Abgeschnitten (${report.clipped.length})\n${report.clipped.join('\n')}`);
  console.log(`\n== Barrierefreiheit (axe, ${Object.keys(report.axe).length} Regeln)`);
  for (const [k, v] of Object.entries(report.axe)) console.log(`-- ${k} auf ${v.length} Bildschirmen\n   ${v.slice(0, 6).join('\n   ')}`);
  fs.writeFileSync(path.join(outDir, 'bericht.json'), JSON.stringify(report, null, 2));
})();

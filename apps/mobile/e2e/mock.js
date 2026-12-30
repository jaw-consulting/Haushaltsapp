// Kleine Supabase-Nachbildung für Browser-Tests: Auth, PostgREST-Filter (eq, is, lte, gte, in, not.is), ein paar RPCs.
const SB = 'https://ajelcfpvdfxxnmgujgwh.supabase.co';
const now = () => new Date().toISOString();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return iso(d); };

// Form eines JWT, weil setSession das Token liest
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tok = (u) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, exp: 4102444800 })}.${Buffer.from('sig').toString('base64url')}`;

function seed() {
  const HH = 'hh-1';
  const A = { id: 'u-anna', email: 'anna@test.ch', password: 'geheim123' };
  const B = { id: 'u-ben', email: 'ben@test.ch', password: 'benpasswort' };
  const members = [
    { id: 'm-anna', household_id: HH, user_id: A.id, display_name: 'Anna', role: 'admin', share_weight: 1, is_adult: false, created_at: '2026-12-01T00:00:00Z' },
    { id: 'm-ben', household_id: HH, user_id: B.id, display_name: 'Ben', role: 'member', share_weight: 1, is_adult: false, created_at: '2026-12-02T00:00:00Z' },
    { id: 'm-lia', household_id: HH, user_id: null, display_name: 'Lia', role: 'member', share_weight: 0, is_adult: false, avatar: '🦊', age_band: '6-8', created_at: '2026-12-03T00:00:00Z' },
  ];
  const t = (id, title, category, assignee, due, unit = 'week', every = 1, effort = 's') => ({
    id, household_id: HH, module: 'chores', project_id: null, title, category, effort, assignment: assignee ? 'person' : 'open',
    assignee_id: assignee, area_id: null, rotation_ids: [], repeat_unit: unit, repeat_every: every, repeat_weekdays: [], season_months: null, due_on: due,
    stand_in_for: null, swap_offered_by: null, done_at: null, archived_at: null, created_by: 'm-anna', created_at: now(),
  });
  const tasks = [
    { ...t('t1', 'Holz heizen', 'heating', 'm-anna', day(0), 'day'), priority: 1 },
    t('t2', 'Geschirrspüler ausräumen', 'kitchen', 'm-anna', day(0), 'day'),
    t('t3', 'Küche aufräumen und abwischen', 'kitchen', 'm-anna', day(-1), 'day'),
    t('t4', 'Staubsaugen', 'cleaning', 'm-anna', day(0), 'week', 1, 'm'),
    { ...t('t5', 'Bad putzen', 'cleaning', 'm-anna', day(-2), 'week', 1, 'l'), priority: 1 },
    t('t6', 'Spielsachen im Haus wegräumen', 'tidying', 'm-anna', day(0), 'day'),
    t('t7', 'Herumliegende Kleider versorgen', 'tidying', 'm-anna', day(0), 'day'),
    t('t8', 'Abfall rausbringen', 'waste', 'm-anna', day(0)),
    t('t9', 'Wäsche waschen und aufhängen', 'laundry', 'm-ben', day(0), 'week', 1, 'm'),
    t('t10', 'Wocheneinkauf', 'shopping', 'm-ben', day(1), 'week', 1, 'm'),
    t('t11', 'Fenster putzen', 'cleaning', null, day(0), 'month', 3, 'l'),
    t('t12', 'Kinderzimmer aufräumen', 'tidying', 'm-lia', day(0)),
    t('t13', 'Asche leeren', 'heating', 'm-anna', day(2)),
    t('t14', 'Bettwäsche wechseln', 'laundry', 'm-anna', day(3), 'week', 2, 'm'),
    t('t15', 'Kühlschrank ausmisten', 'kitchen', 'm-ben', day(4), 'week', 2),
    t('t16', 'Altpapier und Karton bündeln', 'waste', 'm-anna', day(5), 'week', 2),
    t('t17', 'Rechnungen bezahlen', 'planning', 'm-anna', day(6), 'month'),
    t('t18', 'Böden feucht aufnehmen', 'cleaning', 'm-ben', day(2), 'week', 2, 'm'),
  ];
  return {
    users: [A, B],
    households: [{ id: HH, name: 'Familie Weber', enabled_modules: ['chores', 'renovation', 'savings'], household_type: 'family', profile: { home: 'house', tenure: 'owner', kids: ['toddler'], car: true, garden: true, wood: true, dishwasher: true }, created_at: now(), plus_until: day(20), plus_source: 'trial' }],
    members, tasks,
    completions: [
      { id: 'c1', household_id: HH, task_id: 't9', member_id: 'm-ben', recorded_by: 'm-ben', points: 2, completed_at: new Date(Date.now() - 3600e3).toISOString() },
      { id: 'c2', household_id: HH, task_id: 't2', member_id: 'm-anna', recorded_by: 'm-anna', points: 1, completed_at: new Date(Date.now() - 86400e3).toISOString() },
    ],
    thanks: [],
    todos: [],
    events: [],
    meals: [],
    shopping_items: ['Milch', 'Brot', 'Eier', 'Äpfel', 'WC-Papier'].map((title, i) => ({ id: 's' + i, household_id: HH, list_id: null, title, note: null, photo_path: null, online: false, link: null, claimed_by: null, store: null, checked_at: null, checked_by: null, created_at: now() })),
    shopping_lists: [], share_proposals: [], areas: [], projects: [], project_phases: [], drawings: [], materials: [], work_logs: [], project_posts: [], attachments: [], expenses: [], contacts: [], project_contacts: [], kid_claims: [], kid_rewards: [], reward_redemptions: [], reward_riddles: [], savings_goals: [], profiles: [],
    team_goals: [], cash_plans: [], cash_deposits: [], household_expenses: [], expense_shares: [], recurring_expenses: [], settlements: [], money_requests: [], absences: [],
    vehicles: [], vehicle_costs: [], vehicle_trips: [],
    support_faq: require('./faq.json'),
    feedback: [],
    rpcCalls: [],
  };
}

// PostgREST or=(spalte.eq.wert,spalte.cs.{wert}), so wie ihn die Kinderansicht braucht
const orTest = (expr) => {
  const parts = expr.replace(/^\(|\)$/g, '').split(',').map((x) => x.match(/^(\w+)\.(eq|cs)\.\{?([^}]*)\}?$/));
  if (parts.some((x) => !x)) return () => true; // andere Formen (z. B. ilike, and) wie bisher nicht filtern
  return (r) => parts.some(([, k, op, v]) => (op === 'cs' ? (r[k] || []).includes(v) : String(r[k]) === v));
};

function filterRows(rows, url) {
  let out = rows.slice();
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
    if (k === 'or') { out = out.filter(orTest(v)); continue; }
    const m = v.match(/^(not\.)?(eq|is|lte|gte|lt|gt|in|neq)\.(.*)$/);
    if (!m) continue;
    const [, not, op, raw] = m;
    const test = (r) => {
      const val = r[k];
      switch (op) {
        case 'eq': return String(val) === raw;
        case 'neq': return String(val) !== raw;
        case 'is': return raw === 'null' ? val == null : String(val) === raw;
        case 'lte': return val != null && String(val) <= raw;
        case 'gte': return val != null && String(val) >= raw;
        case 'lt': return val != null && String(val) < raw;
        case 'gt': return val != null && String(val) > raw;
        case 'in': return raw.replace(/^\(|\)$/g, '').split(',').filter(Boolean).includes(String(val));
      }
      return true;
    };
    out = out.filter((r) => (not ? !test(r) : test(r)));
  }
  const order = url.searchParams.get('order');
  if (order) {
    const [col, dir] = order.split(',')[0].split('.');
    out.sort((a, b) => (String(a[col] ?? '￿') < String(b[col] ?? '￿') ? -1 : 1) * (dir === 'desc' ? -1 : 1));
  }
  const limit = url.searchParams.get('limit');
  if (limit) out = out.slice(0, Number(limit));
  return out;
}

function makeHandler(db) {
  return async function handler(route) {
    const req = route.request(); const url = new URL(req.url()); const p = url.pathname; const method = req.method();
    let body = {}; try { body = req.postData() ? JSON.parse(req.postData()) : {}; } catch { body = {}; }
    const json = (status, data) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(data) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const me = db.users.find((u) => (req.headers()['authorization'] || '') === 'Bearer ' + tok(u));
    const member = me && db.members.find((m) => m.user_id === me.id);
    const session = (u) => ({ access_token: tok(u), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: now() } });
    if (p === '/auth/v1/settings') return json(200, { external: { email: true } });
    if (p === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') { const u = db.users.find((x) => 'r-' + x.id === body.refresh_token); return u && !(db.revoked || []).includes(u.id) ? json(200, session(u)) : json(400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }); }
    if (p === '/auth/v1/token') { const u = db.users.find((x) => x.email === body.email && x.password === body.password); return u ? json(200, session(u)) : json(400, { msg: 'Invalid login credentials' }); }
    if (p === '/auth/v1/user') return me ? json(200, session(me).user) : json(401, {});
    // Auftrag 23: Konto löschen (Edge Function)
    if (p === '/functions/v1/delete-account') { db.deletedAccounts = [...(db.deletedAccounts || []), me && me.id]; return json(200, { ok: true }); }
    if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    const single = (req.headers()['accept'] || '').includes('pgrst.object');
    const out = (rows) => (single ? (rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116' })) : json(200, rows));
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.split('/').pop();
      db.rpcCalls.push(fn);
      if (fn === 'complete_task_once' || fn === 'complete_task') {
        const task = db.tasks.find((x) => x.id === body.p_task_id);
        const c = { id: 'c' + (db.completions.length + 10), household_id: task.household_id, task_id: task.id, member_id: body.p_member_id ?? member.id, recorded_by: member.id, points: { s: 1, m: 2, l: 3 }[task.effort], completed_at: now() };
        db.completions.unshift(c);
        if (task.repeat_unit === 'none') task.done_at = now();
        else { const d = new Date(task.due_on > day(0) ? task.due_on : day(0)); d.setDate(d.getDate() + (task.repeat_unit === 'day' ? task.repeat_every : task.repeat_unit === 'week' ? 7 * task.repeat_every : task.repeat_unit === 'year' ? 365 * task.repeat_every : 30 * task.repeat_every)); task.due_on = iso(d); }
        return json(200, c.id);
      }
      if (fn === 'share_completion') {
        const c = db.completions.find((x) => x.id === body.p_completion_id);
        const p2 = { ...c, id: c.id + '-z-' + body.p_partner_id, member_id: body.p_partner_id, together_of: c.id };
        db.completions.unshift(p2);
        return json(200, p2.id);
      }
      if (fn === 'undo_completion') {
        const c = db.completions.find((x) => x.id === body.p_completion_id);
        db.completions = db.completions.filter((x) => x.id !== c.id && x.together_of !== c.id);
        return json(200, null);
      }
      if (fn === 'skip_task') {
        const task = db.tasks.find((x) => x.id === body.p_task_id);
        const prev = task.due_on;
        const d = new Date(prev > day(0) ? prev : day(0)); d.setDate(d.getDate() + (task.repeat_unit === 'day' ? task.repeat_every : task.repeat_unit === 'week' ? 7 * task.repeat_every : task.repeat_unit === 'year' ? 365 * task.repeat_every : 30 * task.repeat_every));
        task.due_on = iso(d);
        return json(200, prev);
      }
      if (fn === 'contribution_by_category') {
        const agg = {};
        for (const c of db.completions) {
          const t = db.tasks.find((x) => x.id === c.task_id); if (!t) continue;
          const k = t.category + '|' + c.member_id; agg[k] = agg[k] || { category: t.category, member_id: c.member_id, points: 0, done: 0 };
          agg[k].points += c.points; agg[k].done += 1;
        }
        return json(200, Object.values(agg));
      }
      if (fn === 'log_done') {
        const t = { id: 'log' + Date.now(), household_id: body.p_household_id, module: 'chores', project_id: null, title: body.p_title, category: body.p_category, effort: body.p_effort, assignment: 'person', assignee_id: body.p_member_id ?? member.id, area_id: null, rotation_ids: [], repeat_unit: 'none', repeat_every: 1, season_months: null, due_on: day(0), stand_in_for: null, swap_offered_by: null, done_at: now(), archived_at: null, logged: true, created_by: member.id, created_at: now() };
        db.tasks.push(t);
        const c = { id: 'c' + (db.completions.length + 100), household_id: t.household_id, task_id: t.id, member_id: t.assignee_id, recorded_by: member.id, points: { s: 1, m: 2, l: 3 }[t.effort], completed_at: now() };
        db.completions.unshift(c);
        return json(200, c.id);
      }
      if (fn === 'share_review' || fn === 'weekly_review') {
        return json(200, db.members.filter((m) => m.user_id).map((m, i) => ({ member_id: m.id, display_name: m.display_name, points: i ? 5 : 7, done: i ? 4 : 6, expected_share: 0.5, actual_share: i ? 0.42 : 0.58 })));
      }
      // Auftrag 18: Danke (vereinfachte Nachbildung der Datenbank-Regeln)
      if (fn === 'send_thanks' || fn === 'gift_star' || fn === 'kid_heart') {
        const today = day(0);
        const from = fn === 'kid_heart' ? body.p_kid_id : member.id;
        const to = fn === 'gift_star' ? body.p_kid_id : body.p_to_member_id;
        const mine = db.thanks.filter((t) => t.member_id === from && !t.rejected_at && (t.created_at || '').slice(0, 10) === today);
        const th = { id: 'th' + Date.now() + Math.floor(Math.random() * 1000), household_id: db.households[0].id, completion_id: null, member_id: from, to_member_id: to, kind: 'thanks', title: body.p_title ?? null, note: body.p_note ?? null, recipient_xp: 0, giver_xp: 0, rejected_at: null, sent_at: null, created_at: now() };
        if (fn === 'gift_star') {
          if (db.thanks.filter((t) => t.to_member_id === to && t.kind === 'star' && t.created_at.slice(0, 10) === today).length >= 3) return json(400, { code: 'P0001', message: 'Heute schon 3 Sterne geschenkt. Morgen gibt es wieder welche.' });
          Object.assign(th, { kind: 'star', title: body.p_reason });
        } else if (fn === 'kid_heart') {
          Object.assign(th, { kind: 'heart', title: 'Herz', recipient_xp: mine.filter((t) => t.kind === 'heart').length < 3 ? 5 : 0 });
        } else {
          if (to === member.id) return json(400, { code: 'P0001', message: 'Sich selbst danken geht nicht.' });
          th.giver_xp = mine.filter((t) => t.giver_xp > 0).length < 3 ? 5 : 0;
          if (body.p_completion_id) {
            const c = db.completions.find((x) => x.id === body.p_completion_id);
            if (db.thanks.some((t) => t.completion_id === c.id && t.member_id === from && !t.rejected_at)) return json(400, { code: 'P0001', message: 'Dafür hast du schon gedankt.' });
            Object.assign(th, { kind: 'bonus', completion_id: c.id, recipient_xp: 5, title: (db.tasks.find((t) => t.id === c.task_id) || {}).title });
          } else {
            if (mine.some((t) => t.to_member_id === to && (t.title || '').toLowerCase() === String(body.p_title).toLowerCase())) return json(400, { code: 'P0001', message: 'Dafür hast du heute schon gedankt.' });
            const t = { id: 'log' + Date.now(), household_id: th.household_id, module: 'chores', project_id: null, title: body.p_title, category: body.p_category || 'other', effort: body.p_effort || 's', assignment: 'person', assignee_id: to, area_id: null, rotation_ids: [], repeat_unit: 'none', repeat_every: 1, season_months: null, due_on: today, stand_in_for: null, swap_offered_by: null, done_at: now(), archived_at: null, logged: true, created_by: member.id, created_at: now() };
            db.tasks.push(t);
            const c = { id: 'c' + (db.completions.length + 500), household_id: t.household_id, task_id: t.id, member_id: to, recorded_by: member.id, points: { s: 1, m: 2, l: 3 }[t.effort], completed_at: now() };
            db.completions.unshift(c);
            th.completion_id = c.id;
          }
        }
        db.thanks.unshift(th);
        return json(200, th.id);
      }
      if (fn === 'reject_thanks' || fn === 'undo_thanks') {
        const th = db.thanks.find((t) => t.id === body.p_thanks_id);
        if (th.kind === 'thanks' && th.completion_id) {
          const c = db.completions.find((x) => x.id === th.completion_id);
          if (c) { db.completions = db.completions.filter((x) => x.id !== c.id); db.tasks = db.tasks.filter((t) => !(t.id === c.task_id && t.logged)); }
        }
        if (fn === 'undo_thanks') db.thanks = db.thanks.filter((t) => t.id !== th.id);
        else Object.assign(th, { rejected_at: now(), completion_id: null, recipient_xp: 0, giver_xp: 0 });
        return json(200, null);
      }
      // spec 26: private To-dos und Gefallen (Regeln wie in der Datenbank)
      if (['ask_favor', 'withdraw_favor', 'answer_favor', 'set_todo_done'].includes(fn)) {
        const t = db.todos.find((x) => x.id === body.p_todo_id);
        const own = t && t.member_id === member.id;
        const helper = t && t.favor_to === member.id;
        const gone = () => json(400, { code: 'P0002', message: 'To-do nicht gefunden.' });
        if (fn === 'ask_favor') { if (!own || ['asked', 'accepted'].includes(t.favor_status)) return gone(); Object.assign(t, { favor_to: body.p_to_member_id, favor_status: 'asked' }); }
        if (fn === 'withdraw_favor') { if (!own) return gone(); Object.assign(t, { favor_to: null, favor_status: null }); }
        if (fn === 'answer_favor') { if (!helper || t.favor_status === 'declined') return json(400, { code: 'P0002', message: 'Diese Anfrage gibt es nicht mehr.' }); t.favor_status = body.p_accept ? 'accepted' : 'declined'; }
        if (fn === 'set_todo_done') { if (!own && !(helper && t.favor_status === 'accepted')) return gone(); Object.assign(t, body.p_done ? { done_at: now(), done_by: member.id } : { done_at: null, done_by: null }); }
        return json(200, null);
      }
      if (fn === 'kid_claim') {
        const task = db.tasks.find((x) => x.id === body.p_task_id);
        const open = db.kid_claims.find((c) => c.task_id === task.id && !c.confirmed_at && !c.rejected_at);
        if (open) return json(200, open.id);
        const c = { id: 'kc' + Date.now(), household_id: task.household_id, task_id: task.id, member_id: body.p_member_id, stars: { s: 1, m: 2, l: 3 }[task.effort], claimed_at: now(), confirmed_at: null, rejected_at: null };
        db.kid_claims.push(c); return json(200, c.id);
      }
      if (fn === 'confirm_kid_claim') {
        const c = db.kid_claims.find((x) => x.id === body.p_claim_id);
        if (body.p_ok === false) c.rejected_at = now();
        else { c.confirmed_at = now(); const task = db.tasks.find((x) => x.id === c.task_id); db.completions.unshift({ id: 'ck' + Date.now(), household_id: task.household_id, task_id: task.id, member_id: c.member_id, recorded_by: member.id, points: c.stars, completed_at: now() }); const d = new Date(); d.setDate(d.getDate() + 7); task.due_on = iso(d); }
        return json(200, null);
      }
      if (fn === 'kid_stars') {
        return json(200, db.members.filter((m) => !m.user_id).map((m) => ({ member_id: m.id,
          earned: db.kid_claims.filter((c) => c.member_id === m.id && c.confirmed_at).reduce((a, c) => a + c.stars, 0) + db.thanks.filter((t) => t.to_member_id === m.id && t.kind === 'star').length,
          spent: db.reward_redemptions.filter((r) => r.member_id === m.id).reduce((a, r) => a + r.stars, 0),
          pending: db.kid_claims.filter((c) => c.member_id === m.id && !c.confirmed_at && !c.rejected_at).reduce((a, c) => a + c.stars, 0) })));
      }
      if (fn === 'redeem_reward') {
        const r = db.kid_rewards.find((x) => x.id === body.p_reward_id);
        db.reward_redemptions.push({ id: 'rr' + Date.now(), household_id: r.household_id, reward_id: r.id, member_id: body.p_member_id, title: r.title, stars: r.stars, redeemed_at: now() });
        db.reward_riddles = db.reward_riddles.filter((x) => !(x.reward_id === r.id && x.member_id === body.p_member_id));
        return json(200, 'rr');
      }
      if (fn === 'solve_reward_riddle') { db.reward_riddles.push({ household_id: db.households[0].id, reward_id: body.p_reward_id, member_id: body.p_member_id }); return json(200, null); }
      if (fn === 'set_kid_age') { db.members.find((m) => m.id === body.p_member_id).age_band = body.p_band; return json(200, null); }
      if (fn === 'set_member_avatar') { db.members.find((m) => m.id === body.p_member_id).avatar = body.p_avatar; return json(200, null); }
      if (fn === 'project_summary') {
        return json(200, db.projects.map((p) => {
          const t = db.tasks.filter((x) => x.project_id === p.id && !x.archived_at);
          const sum = (f) => db.expenses.filter((e) => e.project_id === p.id && f(e)).reduce((a, e) => a + Number(e.amount), 0);
          return { project_id: p.id, offered: sum((e) => e.kind === 'offer'), spent: sum((e) => e.kind !== 'offer'), open_tasks: t.filter((x) => !x.done_at).length, done_tasks: t.filter((x) => x.done_at).length, next_due: null };
        }));
      }
      if (fn === 'materials_to_shopping') {
        let n = 0;
        for (const m of (db.materials || []).filter((x) => body.p_ids.includes(x.id) && !x.shopping_item_id && !x.bought_at)) {
          const proj = db.projects.find((x) => x.id === m.project_id);
          const item = { id: 'sm' + Date.now() + n, household_id: m.household_id, list_id: null, title: m.title, note: [m.quantity != null ? `${Number(m.quantity)}${m.unit ? ' ' + m.unit : ''}` : null, proj && proj.title].filter(Boolean).join(' · '), checked_at: null, checked_by: null, created_at: now() };
          db.shopping_items.push(item); m.shopping_item_id = item.id; n++;
        }
        return json(200, n);
      }
      if (fn === 'save_household_expense') {
        const adults = db.members.filter((m) => m.user_id).map((m) => m.id);
        const split = body.p_split && body.p_split.length ? body.p_split : adults.map((id) => ({ member_id: id, value: 1 }));
        const c = Math.round(body.p_amount * 100); const n = split.length;
        const sh = split.map((x) => (body.p_split_mode === 'percent' ? Math.floor((c * x.value) / 100) : body.p_split_mode === 'amount' ? Math.round(x.value * 100) : Math.floor(c / n)));
        sh[0] += c - sh.reduce((a, b) => a + b, 0);
        const id = body.p_id || 'he' + Date.now();
        db.household_expenses = db.household_expenses.filter((e) => e.id !== id);
        db.expense_shares = db.expense_shares.filter((e) => e.expense_id !== id);
        db.household_expenses.push({ id, household_id: body.p_household_id, title: body.p_title, category: body.p_category, amount: body.p_amount, spent_on: body.p_spent_on || day(0), paid_by: body.p_paid_by, split_mode: body.p_split_mode, shop: body.p_shop, receipt_path: body.p_receipt_path, recurring_id: null, project_expense_id: body.p_project_expense_id, created_at: now() });
        split.forEach((x, i) => db.expense_shares.push({ expense_id: id, household_id: body.p_household_id, member_id: x.member_id, amount: sh[i] / 100 }));
        return json(200, id);
      }
      if (fn === 'cash_balances') {
        const inR = (d) => (!body.p_from || d >= body.p_from) && (!body.p_to || d <= body.p_to);
        const exp = db.household_expenses.filter((e) => inR(e.spent_on));
        return json(200, db.members.filter((m) => m.user_id).map((m) => {
          const sum = (arr) => Math.round(arr.reduce((a, x) => a + Number(x.amount) * 100, 0)) / 100;
          const deposited = sum(db.cash_deposits.filter((d) => d.member_id === m.id && inR(d.month)));
          const paid = sum(exp.filter((e) => e.paid_by === m.id));
          const share = sum(db.expense_shares.filter((s) => s.member_id === m.id && exp.some((e) => e.id === s.expense_id)));
          const so = sum(db.settlements.filter((s) => s.from_member === m.id && inR(s.month || s.settled_on)));
          const si = sum(db.settlements.filter((s) => s.to_member === m.id && inR(s.month || s.settled_on)));
          return { member_id: m.id, deposited, paid, share, settled_out: so, settled_in: si, net: Math.round((deposited + paid - share + so - si) * 100) / 100 };
        }));
      }
      // spec 37: Geld fordern (Regeln wie in der Datenbank)
      if (['request_money', 'mark_money_sent', 'confirm_money_received', 'decline_money_request', 'withdraw_money_request'].includes(fn)) {
        const month = body.p_month || day(0).slice(0, 7) + '-01';
        const live = (r) => ['open', 'sent'].includes(r.status);
        const gone = () => json(400, { code: 'P0002', message: 'Diese Forderung ist nicht mehr offen.' });
        const dropExpense = (r) => { db.household_expenses = db.household_expenses.filter((e) => e.id !== r.expense_id); db.expense_shares = db.expense_shares.filter((e) => e.expense_id !== r.expense_id); };
        const make = (o) => db.money_requests.push({ id: 'mr' + Date.now(), household_id: body.p_household_id, received: 0, note: null, status: 'open', month, expense_id: null, created_at: now(), ...o });
        if (fn === 'request_money') {
          let expense_id = null;
          if (body.p_new) {
            expense_id = 'he' + Date.now();
            db.household_expenses.push({ id: expense_id, household_id: body.p_household_id, title: body.p_note, category: 'other', amount: body.p_amount, spent_on: day(0), paid_by: member.id, split_mode: 'equal', shop: null, receipt_path: null, recurring_id: null, project_expense_id: null, created_at: now() });
            db.expense_shares.push({ expense_id, household_id: body.p_household_id, member_id: body.p_debtor, amount: body.p_amount });
          }
          make({ creditor_id: member.id, debtor_id: body.p_debtor, amount: body.p_amount, note: body.p_note ?? null, expense_id });
        }
        if (fn === 'mark_money_sent') {
          const r = db.money_requests.find((x) => x.id === body.p_request_id);
          if (r) { if (r.debtor_id !== member.id || r.status !== 'open') return gone(); r.status = 'sent'; }
          else make({ creditor_id: body.p_creditor, debtor_id: member.id, amount: body.p_amount, status: 'sent' });
        }
        if (fn === 'confirm_money_received') {
          const mine = db.money_requests.filter((r) => live(r) && r.creditor_id === member.id && r.debtor_id === body.p_debtor);
          const first = mine.find((r) => r.id === body.p_request_id);
          if (body.p_request_id && !first) return gone();
          db.settlements.push({ id: 'st' + Date.now(), household_id: body.p_household_id, from_member: body.p_debtor, to_member: member.id, amount: body.p_amount, month: body.p_month || first?.month || month, settled_on: day(0), created_by: member.id });
          let left = body.p_amount;
          for (const r of [first, ...mine.filter((x) => x !== first)].filter(Boolean)) { const take = Math.min(left, r.amount - r.received); if (take <= 0) continue; left -= take; r.received += take; r.status = r.received >= r.amount ? 'paid' : 'open'; }
        }
        if (fn === 'decline_money_request') { const r = db.money_requests.find((x) => x.id === body.p_id); if (r?.debtor_id !== member.id || r.status !== 'open' || r.received) return gone(); dropExpense(r); Object.assign(r, { status: 'declined', expense_id: null }); }
        if (fn === 'withdraw_money_request') { const r = db.money_requests.find((x) => x.id === body.p_id); if (r?.creditor_id !== member.id) return gone(); if (!r.received) dropExpense(r); db.money_requests = db.money_requests.filter((x) => x !== r); }
        return json(200, null);
      }
      if (fn === 'run_recurring') return json(200, []);
      if (fn === 'save_vehicle_cost') {
        const v = db.vehicles.find((x) => x.id === body.p_vehicle_id);
        const id = body.p_id || 'vc' + Date.now();
        const old = db.vehicle_costs.find((x) => x.id === id);
        const row = { id, household_id: v.household_id, vehicle_id: v.id, kind: body.p_kind, amount: body.p_amount, spent_on: body.p_spent_on || day(0), odometer: body.p_odometer ?? null, kwh: body.p_kwh ?? null, liters: body.p_liters ?? null, charge_place: body.p_charge_place ?? null, business: !!body.p_business, note: body.p_note ?? null, receipt_path: body.p_receipt_path ?? old?.receipt_path ?? null, paid_by: body.p_paid_by ?? null, household_expense_id: old?.household_expense_id ?? null, created_at: now() };
        if (v.share_to_kasse) {
          const eid = row.household_expense_id || 'he-auto' + Date.now();
          db.household_expenses = db.household_expenses.filter((e) => e.id !== eid);
          db.household_expenses.push({ id: eid, household_id: v.household_id, title: body.p_kasse_title, category: 'mobility', amount: body.p_amount, spent_on: row.spent_on, paid_by: row.paid_by, split_mode: 'equal', shop: null, receipt_path: null, recurring_id: null, project_expense_id: null, created_at: now() });
          row.household_expense_id = eid;
        }
        db.vehicle_costs = db.vehicle_costs.filter((x) => x.id !== id).concat([row]);
        return json(200, id);
      }
      if (fn === 'plan_task') {
        const task = db.tasks.find((x) => x.id === body.p_task_id);
        if (body.p_later) { const d = new Date(task.due_on > day(0) ? task.due_on : day(0)); d.setDate(d.getDate() + 7); task.due_on = iso(d); }
        else if (task.assignment === 'open') task.assignee_id = body.p_member_id;
        else { const nat = task.stand_in_for || task.assignee_id; task.stand_in_for = nat === body.p_member_id ? null : nat; task.assignee_id = body.p_member_id; }
        db.planned = (db.planned || []).concat([{ id: task.id, member: body.p_member_id, later: !!body.p_later }]);
        return json(200, null);
      }
      if (fn === 'propose_shares') {
        db.share_proposals = [{ id: 'sp' + Date.now(), household_id: body.p_household_id, proposed_by: member.id, weights: body.p_weights, approved_by: [member.id], status: 'open', created_at: now() }];
        db.lastWeights = body.p_weights;
        return json(200, db.share_proposals[0].id);
      }
      // spec 27: Ultra (db.ultra nicht gesetzt = Datenbank kennt Ultra noch nicht)
      if (fn === 'ultra_state') return db.ultra ? json(200, db.ultra) : json(404, { code: 'PGRST202', message: 'Could not find the function' });
      // spec 32: KI-Entwurf (db.build nicht gesetzt = Datenbank kennt ihn noch nicht)
      if (fn === 'build_state') return db.build ? json(200, db.build) : json(404, { code: 'PGRST202', message: 'Could not find the function' });
      if (fn === 'survey_due' || fn === 'balance_alert') return json(200, false);
      return json(200, single ? null : []);
    }
    if (p.startsWith('/rest/v1/')) {
      const table = p.split('/').pop();
      let rows = db[table] ?? [];
      // RLS für To-dos: eigene, dazu offene oder zugesagte Bitten an mich
      if (table === 'todos' && method === 'GET') rows = rows.filter((t) => t.member_id === member?.id || (t.favor_to === member?.id && ['asked', 'accepted'].includes(t.favor_status)));
      // RLS: Forderungen sehen nur die zwei Beteiligten
      if (table === 'money_requests' && method === 'GET') rows = rows.filter((r) => [r.creditor_id, r.debtor_id].includes(member?.id));
      if (method === 'POST' && url.searchParams.get('on_conflict')) { const keys = url.searchParams.get('on_conflict').split(','); const items = Array.isArray(body) ? body : [body]; for (const it of items) { const ex = rows.find((r) => keys.every((k) => r[k] === it[k])); if (ex) Object.assign(ex, it); else rows.push({ ...it }); } db[table] = rows; return json(201, items); }
      if (method === 'POST' && table === 'profiles') { db.profiles = [{ ...(rows[0] ?? {}), ...(Array.isArray(body) ? body[0] : body) }]; return json(201, db.profiles); }
      if (method === 'POST') { const items = Array.isArray(body) ? body : [body]; const made = items.map((it, i) => ({ id: table + Date.now() + i, created_at: now(), updated_at: now(), checked_at: null, ...(table === 'tasks' ? { module: 'chores', done_at: null, archived_at: null } : {}), ...(table === 'shopping_items' ? { online: false, list_id: null, store: null, claimed_by: null, note: null, photo_path: null, link: null } : {}), ...(table === 'todos' ? { done_at: null, done_by: null, favor_to: null, favor_status: null } : {}), ...(table === 'members' ? { user_id: null, is_adult: false, share_weight: it.is_adult ? 1 : 0 } : {}), ...it })); rows.push(...made); db[table] = rows; return single ? json(201, made[0]) : json(201, made); }
      if (method === 'PATCH') { filterRows(rows, url).forEach((r) => Object.assign(r, body)); return json(200, []); }
      if (method === 'DELETE') { const del = new Set(filterRows(rows, url)); db[table] = rows.filter((r) => !del.has(r)); return json(200, []); }
      if (table === 'profiles') return out([{ analytics_consent_at: now(), reminder_time: '07:30:00', daily_push: true, weekly_push: true, analytics_consent: false, lang: 'de', reminder_tone: 'cheeky', midday_push: true, midday_time: '12:15:00', evening_push: true, evening_time: '17:30:00', shopping_push: true, ...(rows[0] ?? {}) }]);
      return out(filterRows(rows, url));
    }
    return json(404, {});
  };
}

async function loggedInPage(browser, db, user, contextOptions) {
  const ctx = await browser.newContext({ locale: 'de-CH', ...contextOptions });
  await ctx.route(SB + '/**', makeHandler(db));
  await ctx.routeWebSocket(/supabase\.co/, () => {});
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto('http://127.0.0.1:8081/');
  await page.getByPlaceholder('du@beispiel.ch').locator('visible=true').fill(user.email);
  await page.locator('input[type=password] >> visible=true').fill(user.password);
  await page.getByText(/^(Anmelden|Se connecter|Sign in)$/).locator('visible=true').first().click();
  await page.waitForTimeout(2500);
  return page;
}

/** Richtige Antworten der Eltern-Prüfung (src/lib/parent-quiz.ts). */
const PARENT_ANSWERS = ['Veraltet', 'Ein Kredit fürs Haus', 'Alles wird teurer', 'Zwiespältig', 'Dinge aufschieben', 'Mehrfach vorhanden', 'Entgegenkommend', 'Was man selbst bezahlt', 'Schulden abzahlen', 'Verschwiegenheit', 'Vorbeugung', 'Eine Beleidigung', 'Eine Einigung', 'Der Ertrag einer Geldanlage'];
async function passGate(page) {
  for (let i = 1; i <= 2; i++) {
    await page.getByText(`Frage ${i} von 2`).locator('visible=true').first().waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: new RegExp(`^(${PARENT_ANSWERS.join('|')})$`) }).locator('visible=true').first().click();
  }
  await page.waitForTimeout(1200);
}

module.exports = { tok, PARENT_ANSWERS, passGate, seed, makeHandler, loggedInPage, SB };

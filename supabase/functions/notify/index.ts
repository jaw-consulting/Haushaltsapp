// Edge Function "notify": verschickt Erinnerungen (Morgen, Mittag, Abend), Anstupsen, Danke und Wochenrückblick.
// Aufruf alle 15 Minuten über pg_cron (siehe Migration ..._web_push.sql) mit Header
// "Authorization: Bearer <CRON_SECRET>". Läuft mit der Service-Rolle und umgeht RLS bewusst.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

import { favorMessage, isDue, localParts, milestoneMessage, nudgeMessage, thanksMessage, timeToMinutes, todoReminderMessage, weeklyMessage, type PushMessage } from './messages.ts';
import { goesToDebtor, moneyMessage, monthlyMessage, previousMonth, type MoneyEvent } from './money.ts';
import { isImportant, reminderFor, type ReminderAbsence, type ReminderItem, type ReminderLang, type ReminderMember, type ReminderTask, type Slot, type Tone } from './reminders.ts';

const MONTHLY_AT = 9 * 60; // am 1. des Monats, 9:00 lokal
const WEEKLY_AT = 19 * 60; // Sonntag 19:00 lokal

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

type Outgoing = { to: string; title: string; body: string; data?: Record<string, string>; sound: 'default' };

async function tokensFor(userIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (userIds.length === 0) return map;
  const { data } = await supabase.from('push_tokens').select('token, user_id').in('user_id', userIds);
  for (const r of data ?? []) map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.token]);
  return map;
}

function toOutgoing(tokens: string[], m: PushMessage): Outgoing[] {
  return tokens.map((to) => ({ to, title: m.title, body: m.body, data: m.data, sound: 'default' }));
}

// Web-Push (installierte Web-App): Token ist die Subscription als JSON.
// Schlüssel und CRON_SECRET kommen aus Env-Secrets oder, falls nicht gesetzt, aus dem Vault (RPC notify_config, nur Service-Rolle).
type Config = { vapid_public: string | null; vapid_private: string | null; cron_secret: string | null };
let config: Config | null = null;
async function loadConfig(): Promise<Config> {
  if (config) return config;
  let { data } = await supabase.rpc('notify_config');
  if (!(data as Partial<Config> | null)?.vapid_public && !Deno.env.get('VAPID_PUBLIC_KEY')) {
    // erster Lauf: Schlüssel hier erzeugen und im Vault ablegen (verlassen den Server nie)
    const k = webpush.generateVAPIDKeys();
    await supabase.rpc('set_vapid_keys', { p_public: k.publicKey, p_private: k.privateKey });
    ({ data } = await supabase.rpc('notify_config'));
  }
  const c = (data ?? {}) as Partial<Config>;
  config = {
    vapid_public: Deno.env.get('VAPID_PUBLIC_KEY') ?? c.vapid_public ?? null,
    vapid_private: Deno.env.get('VAPID_PRIVATE_KEY') ?? c.vapid_private ?? null,
    cron_secret: Deno.env.get('CRON_SECRET') ?? c.cron_secret ?? null,
  };
  if (config.vapid_public && config.vapid_private) {
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'https://haushaltsapp-jaw.netlify.app', config.vapid_public, config.vapid_private);
  }
  return config;
}

async function sendWeb(messages: Outgoing[]): Promise<number> {
  const { vapid_public, vapid_private } = await loadConfig();
  if (!vapid_public || !vapid_private || messages.length === 0) return 0;
  let sent = 0;
  const dead: string[] = [];
  await Promise.all(
    messages.map(async (m) => {
      try {
        await webpush.sendNotification(JSON.parse(m.to), JSON.stringify({ title: m.title, body: m.body, data: m.data }), { TTL: 6 * 3600 });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) dead.push(m.to); // Subscription abgelaufen oder abgemeldet
        else console.error('web push', status, (e as Error).message);
      }
    }),
  );
  if (dead.length) await supabase.from('push_tokens').delete().in('token', dead);
  return sent;
}

async function send(all: Outgoing[]): Promise<number> {
  const web = all.filter((m) => m.to.startsWith('{'));
  const messages = all.filter((m) => !m.to.startsWith('{'));
  let sent = await sendWeb(web);
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(chunk),
    });
    const json = await res.json().catch(() => ({ data: [] }));
    const tickets: { status: string; details?: { error?: string } }[] = json.data ?? [];
    const dead = chunk.filter((_, j) => tickets[j]?.details?.error === 'DeviceNotRegistered').map((m) => m.to);
    if (dead.length) await supabase.from('push_tokens').delete().in('token', dead);
    sent += tickets.filter((t) => t.status === 'ok').length;
  }
  return sent;
}

async function nudges(): Promise<Outgoing[]> {
  const { data } = await supabase
    .from('nudges')
    .select('id, task_id, to_member:members!nudges_to_member_id_fkey(user_id), task:tasks(title)')
    .is('sent_at', null)
    .limit(500);
  const rows = (data ?? []) as unknown as { id: string; task_id: string; to_member: { user_id: string | null } | null; task: { title: string } | null }[];
  const tokens = await tokensFor(rows.map((r) => r.to_member?.user_id).filter((x): x is string => !!x));
  const out = rows.flatMap((r) =>
    r.to_member?.user_id && r.task ? toOutgoing(tokens.get(r.to_member.user_id) ?? [], nudgeMessage(r.task.title, r.task_id)) : [],
  );
  if (rows.length) await supabase.from('nudges').update({ sent_at: new Date().toISOString() }).in('id', rows.map((r) => r.id));
  return out;
}

async function thanks(): Promise<Outgoing[]> {
  const { data } = await supabase
    .from('thanks')
    .select('id, kind, title, note, from:members!thanks_member_id_fkey(display_name), to:members!thanks_to_member_id_fkey(user_id)')
    .is('sent_at', null)
    .is('rejected_at', null)
    .in('kind', ['thanks', 'bonus', 'heart'])
    .gte('created_at', new Date(Date.now() - 86400e3).toISOString())
    .limit(500);
  const rows = (data ?? []) as unknown as {
    id: string;
    kind: string;
    title: string | null;
    note: string | null;
    from: { display_name: string } | null;
    to: { user_id: string | null } | null;
  }[];
  const tokens = await tokensFor(rows.map((r) => r.to?.user_id).filter((x): x is string => !!x));
  const out = rows.flatMap((r) =>
    r.to?.user_id ? toOutgoing(tokens.get(r.to.user_id) ?? [], thanksMessage(r.from?.display_name ?? 'Jemand', r.kind, r.title, r.note)) : [],
  );
  if (rows.length) await supabase.from('thanks').update({ sent_at: new Date().toISOString() }).in('id', rows.map((r) => r.id));
  return out;
}

// spec 26: Gefallen. Die Anfrage geht an die gefragte Person, jede Antwort zurück an die Person, die gefragt hat.
async function favors(): Promise<Outgoing[]> {
  type Person = { display_name: string; user_id: string | null } | null;
  const { data } = await supabase
    .from('todos')
    .select('id, title, favor_notify, owner:members!todos_member_id_fkey(display_name, user_id), helper:members!todos_favor_to_fkey(display_name, user_id)')
    .not('favor_notify', 'is', null)
    .limit(500);
  const rows = (data ?? []) as unknown as {
    id: string;
    title: string;
    favor_notify: 'asked' | 'accepted' | 'declined' | 'done';
    owner: Person;
    helper: Person;
  }[];
  const tokens = await tokensFor(rows.flatMap((r) => [r.owner?.user_id, r.helper?.user_id]).filter((x): x is string => !!x));
  const out: Outgoing[] = [];
  for (const r of rows) {
    const [to, other] = r.favor_notify === 'asked' ? [r.helper, r.owner] : [r.owner, r.helper];
    if (to?.user_id && other) out.push(...toOutgoing(tokens.get(to.user_id) ?? [], favorMessage(r.favor_notify, other.display_name, r.title)));
    // nur diese Mitteilung abhaken: kam inzwischen eine neue Antwort dazu, geht sie beim nächsten Lauf raus
    await supabase.from('todos').update({ favor_notify: null }).eq('id', r.id).eq('favor_notify', r.favor_notify);
  }
  return out;
}

// spec 29: To-do-Erinnerungen. An die Person, der das To-do gehört; hat jemand den Gefallen zugesagt, auch an diese.
async function reminders(now: Date): Promise<Outgoing[]> {
  type Person = { display_name: string; user_id: string | null } | null;
  const { data, error } = await supabase
    .from('todos')
    .select('id, title, favor_status, owner:members!todos_member_id_fkey(display_name, user_id), helper:members!todos_favor_to_fkey(display_name, user_id)')
    .is('reminded_at', null)
    .is('done_at', null)
    .lte('remind_at', now.toISOString())
    // verpasste Erinnerungen von früher nicht nachträglich verschicken
    .gte('remind_at', new Date(now.getTime() - 86_400_000).toISOString())
    .limit(500);
  if (error) return [];
  const rows = (data ?? []) as unknown as { id: string; title: string; favor_status: string | null; owner: Person; helper: Person }[];
  const tokens = await tokensFor(rows.flatMap((r) => [r.owner?.user_id, r.helper?.user_id]).filter((x): x is string => !!x));
  const out: Outgoing[] = [];
  for (const r of rows) {
    if (r.owner?.user_id) out.push(...toOutgoing(tokens.get(r.owner.user_id) ?? [], todoReminderMessage(r.title, null)));
    if (r.favor_status === 'accepted' && r.helper?.user_id && r.owner) {
      out.push(...toOutgoing(tokens.get(r.helper.user_id) ?? [], todoReminderMessage(r.title, r.owner.display_name)));
    }
  }
  if (rows.length) await supabase.from('todos').update({ reminded_at: now.toISOString() }).in('id', rows.map((r) => r.id));
  return out;
}

async function milestones(): Promise<Outgoing[]> {
  const { data } = await supabase
    .from('savings_milestones')
    .select('goal_id, percent, household_id, goal:savings_goals(title)')
    .is('sent_at', null)
    .limit(200);
  const rows = (data ?? []) as unknown as { goal_id: string; percent: number; household_id: string; goal: { title: string } | null }[];
  if (rows.length === 0) return [];
  // pro Ziel nur die höchste neue Stufe feiern
  const best = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!best.has(r.goal_id) || best.get(r.goal_id)!.percent < r.percent) best.set(r.goal_id, r);
  const { data: members } = await supabase
    .from('members')
    .select('household_id, user_id')
    .in('household_id', [...new Set(rows.map((r) => r.household_id))])
    .not('user_id', 'is', null);
  const tokens = await tokensFor((members ?? []).map((m) => m.user_id as string));
  const out: Outgoing[] = [];
  for (const r of best.values()) {
    const msg = milestoneMessage(r.percent, r.goal?.title ?? 'Sparziel', r.goal_id);
    for (const m of (members ?? []).filter((x) => x.household_id === r.household_id)) out.push(...toOutgoing(tokens.get(m.user_id as string) ?? [], msg));
  }
  for (const r of rows) {
    await supabase.from('savings_milestones').update({ sent_at: new Date().toISOString() }).eq('goal_id', r.goal_id).eq('percent', r.percent);
  }
  return out;
}

// spec 36: Erinnerungen am Morgen, Mittag und Abend. Regeln und Texte in reminders.ts.
type ReminderProfile = {
  user_id: string;
  timezone: string;
  lang: ReminderLang;
  reminder_tone: Tone;
  shopping_push: boolean;
  daily_push: boolean;
  midday_push: boolean;
  evening_push: boolean;
  reminder_time: string;
  midday_time: string;
  evening_time: string;
  last_daily_on: string | null;
  last_midday_on: string | null;
  last_evening_on: string | null;
};
const SLOTS: { slot: Slot; on: 'daily_push' | 'midday_push' | 'evening_push'; at: 'reminder_time' | 'midday_time' | 'evening_time'; last: 'last_daily_on' | 'last_midday_on' | 'last_evening_on' }[] = [
  { slot: 'morning', on: 'daily_push', at: 'reminder_time', last: 'last_daily_on' },
  { slot: 'midday', on: 'midday_push', at: 'midday_time', last: 'last_midday_on' },
  { slot: 'evening', on: 'evening_push', at: 'evening_time', last: 'last_evening_on' },
];

async function motivate(now: Date): Promise<Outgoing[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, timezone, lang, reminder_tone, shopping_push, daily_push, midday_push, evening_push, reminder_time, midday_time, evening_time, last_daily_on, last_midday_on, last_evening_on');
  if (error) console.error('motivate', error.message);
  const due = ((data ?? []) as ReminderProfile[]).flatMap((p) => {
    const l = localParts(now, p.timezone);
    // Kommen nach einem Ausfall mehrere zusammen, zählt nur die späteste
    const slots = SLOTS.filter((s) => p[s.on] && isDue(l.minutes, timeToMinutes(p[s.at]), p[s.last], l.date));
    const send = slots.sort((a, b) => timeToMinutes(p[a.at]) - timeToMinutes(p[b.at])).at(-1);
    return send ? [{ p, today: l.date, send, slots }] : [];
  });
  if (due.length === 0) return [];
  const tokens = await tokensFor(due.map((d) => d.p.user_id));
  const out: Outgoing[] = [];
  for (const { p, today, send, slots } of due) {
    const mine = tokens.get(p.user_id) ?? [];
    // Ohne angemeldetes Gerät erinnert die App selbst (lib/local-reminders.ts)
    if (mine.length) {
      const { data: me } = await supabase.from('members').select('id, household_id, display_name, share_weight, age_band').eq('user_id', p.user_id);
      const households = (me ?? []).map((m) => m.household_id);
      const ids = (me ?? []).map((m) => m.id);
      if (ids.length) {
        const [members, tasks, items, absences, done] = await Promise.all([
          supabase.from('members').select('id, household_id, display_name, share_weight, age_band').in('household_id', households),
          supabase
            .from('tasks')
            .select('id, title, household_id, due_on, priority, category, repeat_unit, repeat_every, assignment, assignee_id, rotation_ids, created_by')
            .in('household_id', households)
            .is('archived_at', null)
            .is('done_at', null)
            .lte('due_on', today),
          p.shopping_push
            ? supabase.from('shopping_items').select('title, household_id, online, claimed_by, created_at').in('household_id', households).is('checked_at', null).order('created_at')
            : Promise.resolve({ data: [] }),
          supabase.from('absences').select('member_id, starts_on, ends_on').in('member_id', ids).lte('starts_on', today).gte('ends_on', today),
          supabase
            .from('completions')
            .select('completed_at, task:tasks(priority, category, repeat_unit, repeat_every)')
            .in('member_id', ids)
            .gte('completed_at', new Date(now.getTime() - 86_400_000).toISOString()),
        ]);
        const doneRows = (done.data ?? []) as unknown as { completed_at: string; task: ReminderTask | null }[];
        const msg = reminderFor(send.slot, today, {
          me: me as ReminderMember[],
          members: (members.data ?? []) as ReminderMember[],
          tasks: (tasks.data ?? []) as ReminderTask[],
          items: (items.data ?? []) as ReminderItem[],
          absences: (absences.data ?? []) as ReminderAbsence[],
          importantDone: doneRows.filter((d) => d.task && isImportant(d.task) && localParts(new Date(d.completed_at), p.timezone).date === today).length,
          lang: p.lang,
          tone: p.reminder_tone,
        });
        if (msg) out.push(...toOutgoing(mine, msg));
      }
    }
    await supabase.from('profiles').update(Object.fromEntries(slots.map((s) => [s.last, today]))).eq('user_id', p.user_id);
  }
  return out;
}

async function weekly(now: Date): Promise<Outgoing[]> {
  const { data: profiles } = await supabase.from('profiles').select('user_id, timezone, last_weekly_on').eq('weekly_push', true);
  const due = (profiles ?? []).filter((p) => {
    const l = localParts(now, p.timezone);
    return l.weekday === 0 && isDue(l.minutes, WEEKLY_AT, p.last_weekly_on, l.date);
  });
  if (due.length === 0) return [];
  const tokens = await tokensFor(due.map((p) => p.user_id));
  const out: Outgoing[] = [];
  const cache = new Map<string, PushMessage | null>();
  for (const p of due) {
    const today = localParts(now, p.timezone).date;
    const monday = new Date(`${today}T12:00:00Z`);
    monday.setUTCDate(monday.getUTCDate() - 6);
    const weekStart = monday.toISOString().slice(0, 10);
    const { data: hh } = await supabase.from('members').select('household_id').eq('user_id', p.user_id);
    for (const { household_id } of hh ?? []) {
      if (!cache.has(household_id)) {
        const [{ data: rows }, { data: alert }] = await Promise.all([
          supabase.rpc('weekly_review_for', { p_household_id: household_id, p_week_start: weekStart }),
          supabase.rpc('balance_alert_for', { p_household_id: household_id, p_last_week_start: weekStart }),
        ]);
        cache.set(household_id, weeklyMessage(rows ?? [], !!alert));
      }
      const msg = cache.get(household_id);
      if (msg) out.push(...toOutgoing(tokens.get(p.user_id) ?? [], msg));
    }
    await supabase.from('profiles').update({ last_weekly_on: today }).eq('user_id', p.user_id);
  }
  return out;
}

// spec 37: Geld fordern. Jede Mitteilung geht an die Person, die jetzt etwas wissen oder tun muss.
async function money(): Promise<Outgoing[]> {
  type Person = { display_name: string; user_id: string | null } | null;
  const { data, error } = await supabase
    .from('money_requests')
    .select('id, amount, received, note, notify, creditor:members!money_requests_creditor_id_fkey(display_name, user_id), debtor:members!money_requests_debtor_id_fkey(display_name, user_id)')
    .not('notify', 'is', null)
    .limit(500);
  if (error) return []; // Datenbank kennt die Tabelle noch nicht
  const rows = (data ?? []) as unknown as { id: string; amount: number; received: number; note: string | null; notify: MoneyEvent; creditor: Person; debtor: Person }[];
  const tokens = await tokensFor(rows.flatMap((r) => [r.creditor?.user_id, r.debtor?.user_id]).filter((x): x is string => !!x));
  const out: Outgoing[] = [];
  for (const r of rows) {
    const [to, other] = goesToDebtor(r.notify) ? [r.debtor, r.creditor] : [r.creditor, r.debtor];
    if (to?.user_id && other) out.push(...toOutgoing(tokens.get(to.user_id) ?? [], moneyMessage(r.notify, other.display_name, Number(r.amount), Number(r.received), r.note)));
    await supabase.from('money_requests').update({ notify: null }).eq('id', r.id).eq('notify', r.notify);
  }
  return out;
}

// spec 37: Monatsbilanz am 1. für den vergangenen Monat, nur wenn etwas erfasst wurde. Schalter wie der Wochenrückblick.
async function monthly(now: Date): Promise<Outgoing[]> {
  // Kein Ort der Welt hat gerade den 1.? Dann gar nicht erst fragen.
  if (now.getUTCDate() > 2 && new Date(now.getTime() + 14 * 3600e3).getUTCDate() !== 1) return [];
  const { data: profiles, error } = await supabase.from('profiles').select('user_id, timezone, last_monthly_on').eq('weekly_push', true);
  if (error) return [];
  const due = (profiles ?? []).filter((p) => {
    const l = localParts(now, p.timezone);
    return l.date.endsWith('-01') && isDue(l.minutes, MONTHLY_AT, p.last_monthly_on, l.date);
  });
  if (due.length === 0) return [];
  const tokens = await tokensFor(due.map((p) => p.user_id));
  const out: Outgoing[] = [];
  const cache = new Map<string, { member_id: string; net: number }[] | null>();
  for (const p of due) {
    const today = localParts(now, p.timezone).date;
    const { from, to } = previousMonth(today);
    const { data: mine } = await supabase.from('members').select('id, household_id, household:households(enabled_modules)').eq('user_id', p.user_id);
    for (const m of (mine ?? []) as unknown as { id: string; household_id: string; household: { enabled_modules: string[] } | null }[]) {
      if (!m.household?.enabled_modules.includes('savings')) continue;
      if (!cache.has(m.household_id)) {
        const { data: any } = await supabase.from('household_expenses').select('id').eq('household_id', m.household_id).gte('spent_on', from).lte('spent_on', to).limit(1);
        const { data: nets } = any?.length ? await supabase.rpc('cash_balances', { p_household_id: m.household_id, p_to: to }) : { data: null };
        cache.set(m.household_id, nets ?? null);
      }
      const nets = cache.get(m.household_id);
      if (nets) out.push(...toOutgoing(tokens.get(p.user_id) ?? [], monthlyMessage(from, nets, m.id)));
    }
    await supabase.from('profiles').update({ last_monthly_on: today }).eq('user_id', p.user_id);
  }
  return out;
}

Deno.serve(async (req) => {
  const secret = (await loadConfig()).cron_secret;
  if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`) {
    return new Response('Nicht erlaubt', { status: 401 });
  }
  const now = new Date();
  const messages = [...(await nudges()), ...(await thanks()), ...(await favors()), ...(await reminders(now)), ...(await milestones()), ...(await motivate(now)), ...(await weekly(now)), ...(await money()), ...(await monthly(now))];
  const sent = await send(messages);
  return Response.json({ queued: messages.length, sent });
});

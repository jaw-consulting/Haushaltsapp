// Reine Logik für den Push-Versand (ohne Netzwerk), damit sie mit Vitest testbar ist.
// Ton: neutral, kommt von der App, nie im Namen einer Person (Kernnutzen 3).

export type PushMessage = { title: string; body: string; data?: Record<string, string> };

/** Lokales Datum und Minute des Tages in einer Zeitzone. */
export function localParts(now: Date, timeZone: string): { date: string; minutes: number; weekday: number } {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute), weekday };
}

/**
 * Ist es Zeit für die Push? Der Versand läuft alle 15 Minuten; fällig ist sie, sobald die eingestellte
 * Zeit erreicht ist und heute noch keine kam. Verpasste Läufe holen sie bis 3 Stunden später nach.
 */
export function isDue(nowLocalMinutes: number, targetMinutes: number, lastSentOn: string | null, today: string): boolean {
  if (lastSentOn === today) return false;
  return nowLocalMinutes >= targetMinutes && nowLocalMinutes < targetMinutes + 180;
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function list(titles: string[], max = 3): string {
  const shown = titles.slice(0, max).map((t) => `«${t}»`);
  const rest = titles.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} und ${rest} weitere`;
  if (shown.length <= 1) return shown.join('');
  return `${shown.slice(0, -1).join(', ')} und ${shown[shown.length - 1]}`;
}

/** A3: Morgen-Push mit den Ämtli des Tages, plus einmalige Wiedererinnerung an Überfälliges. */
export function dailyMessage(today: string[], overdueOnce: string[]): PushMessage | null {
  if (today.length === 0 && overdueOnce.length === 0) return null;
  const parts: string[] = [];
  if (today.length) parts.push(`Heute: ${list(today)}.`);
  if (overdueOnce.length) parts.push(`Noch offen: ${list(overdueOnce, 2)}.`);
  const n = today.length + overdueOnce.length;
  return { title: n === 1 ? '1 Ämtli für heute' : `${n} Ämtli für heute`, body: parts.join(' '), data: { url: '/' } };
}

/** spec 35: Betrifft das Ämtli eine dieser Mitgliedschaften? Gemeinsame ohne Liste gelten für alle Erwachsenen. */
export function remindsAnyOf(
  t: { household_id: string; assignment: string; assignee_id: string | null; rotation_ids: string[] | null },
  me: { id: string; household_id: string; share_weight: number }[],
): boolean {
  return me.some((m) =>
    m.household_id !== t.household_id
      ? false
      : t.assignment === 'all'
        ? t.rotation_ids?.length
          ? t.rotation_ids.includes(m.id)
          : m.share_weight > 0
        : t.assignee_id === m.id,
  );
}

/** F6/A3: Anstupsen, neutral von der App formuliert. */
export function nudgeMessage(taskTitle: string, taskId: string): PushMessage {
  return {
    title: 'Kleine Erinnerung',
    body: `«${taskTitle}» steht noch an.`,
    data: { url: `/task/${taskId}` },
  };
}

/** spec 16 T2: "Papi dankt dir für: Bett gemacht" (Herz vom Kind: eigener Text). */
export function thanksMessage(from: string, kind: string, title: string | null, note: string | null): PushMessage {
  if (kind === 'heart') return { title: '❤️ Ein Herz für dich', body: `${from} schickt dir ein Herz.`, data: { url: '/' } };
  return {
    title: '💚 Danke!',
    body: `${from} dankt dir für: ${title ?? ''}${note ? ` – «${note}»` : ''}`,
    data: { url: '/' },
  };
}

/** spec 26: Gefallen in der privaten To-do-Liste. `name` ist die andere Person (wer bittet bzw. wer geantwortet hat). */
export function favorMessage(event: 'asked' | 'accepted' | 'declined' | 'done', name: string, title: string): PushMessage {
  const data = { url: '/todo' };
  if (event === 'asked') return { title: `🙏 ${name} bittet dich um einen Gefallen`, body: `«${title}»`, data };
  if (event === 'accepted') return { title: `👍 ${name} übernimmt das für dich`, body: `«${title}»`, data };
  if (event === 'declined') return { title: `${name} kann gerade nicht`, body: `«${title}» steht wieder auf deiner Liste.`, data };
  return { title: `✅ ${name} hat es erledigt`, body: `«${title}»`, data };
}

/** spec 29: Erinnerung an ein eigenes To-do (oder an einen zugesagten Gefallen). */
export function todoReminderMessage(title: string, forName: string | null): PushMessage {
  return { title: forName ? `⏰ Gefallen für ${forName}` : '⏰ Erinnerung', body: `«${title}»`, data: { url: '/todo' } };
}

export type WeekRow = { display_name: string; done: number; actual_share: number | null; expected_share: number | null };

/** A4: Sonntagabend "Eure Woche". Alphabetisch, ohne Rangliste. */
export function weeklyMessage(rows: WeekRow[], alert: boolean): PushMessage | null {
  const total = rows.reduce((s, r) => s + Number(r.done), 0);
  if (total === 0) return null;
  const adults = rows
    .filter((r) => r.expected_share !== null && r.actual_share !== null)
    .sort((a, b) => a.display_name.localeCompare(b.display_name, 'de'));
  // S7: Single-Haushalt ohne Fairness-Teil
  if (adults.length <= 1) {
    return { title: 'Deine Woche', body: `${total} Ämtli erledigt. Gut gemacht!`, data: { url: '/history' } };
  }
  const shares = adults.map((r) => `${r.display_name} ${Math.round(Number(r.actual_share) * 100)} %`).join(', ');
  let body = `${total} Ämtli erledigt.`;
  body += ` Beitrag: ${shares}.`;
  if (alert) body += ' Seit drei Wochen ist es ungleich verteilt. Vielleicht ein, zwei Ämtli neu verteilen?';
  else body += ' Danke allen!';
  return { title: 'Eure Woche', body, data: { url: '/week' } };
}

/** A7: kleine Feier für alle bei 25, 50, 75 und 100 %. */
export function milestoneMessage(percent: number, goalTitle: string, goalId: string): PushMessage {
  return {
    title: percent >= 100 ? 'Sparziel erreicht! 🎉' : `${percent} % geschafft! 🎉`,
    body: percent >= 100 ? `Ihr habt «${goalTitle}» erreicht. Bravo!` : `Ihr habt ${percent} % von «${goalTitle}» zusammen.`,
    data: { url: `/savings/${goalId}` },
  };
}

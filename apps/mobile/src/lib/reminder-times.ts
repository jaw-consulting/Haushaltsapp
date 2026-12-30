import type { Slot, Tone } from './reminders';

/** spec 36: Einstellungen der Erinnerungen (Tabelle profiles, pro Person). */
export type ReminderSettings = {
  reminder_tone: Tone;
  daily_push: boolean;
  reminder_time: string;
  midday_push: boolean;
  midday_time: string;
  evening_push: boolean;
  evening_time: string;
  shopping_push: boolean;
  weekly_push: boolean;
};
/** Runde 23 E69: Standard «Lieb» und höchstens zwei am Tag (Morgen und Abend), Mittag nur auf Wunsch */
export const REMINDER_DEFAULT: ReminderSettings = {
  reminder_tone: 'kind',
  daily_push: true,
  reminder_time: '07:30:00',
  midday_push: false,
  midday_time: '12:15:00',
  evening_push: true,
  evening_time: '17:30:00',
  shopping_push: true,
  weekly_push: true,
};
export const SLOT_FIELDS: Record<Slot, { on: 'daily_push' | 'midday_push' | 'evening_push'; at: 'reminder_time' | 'midday_time' | 'evening_time' }> = {
  morning: { on: 'daily_push', at: 'reminder_time' },
  midday: { on: 'midday_push', at: 'midday_time' },
  evening: { on: 'evening_push', at: 'evening_time' },
};

/** Früheste und späteste Zeit je Abschnitt, in Minuten. Nie nachts. */
const RANGE: Record<Slot, [number, number]> = { morning: [5 * 60, 10 * 60 + 30], midday: [11 * 60, 15 * 60], evening: [15 * 60 + 30, 21 * 60] };
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** Zeit verschieben, bleibt im Abschnitt. */
export function shiftTime(slot: Slot, time: string, by: number): string {
  const [min, max] = RANGE[slot];
  const t = Math.min(max, Math.max(min, minutesOf(time) + by));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}:00`;
}

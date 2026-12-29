import { requireOptionalNativeModule } from 'expo';

import { tr } from '../i18n';
import type { ShoppingItem } from './supabase';
import { groupTodos, todoCount, type Todo } from './todos';

/**
 * spec 33: Widgets auf dem Android-Startbildschirm. Der native Teil liegt in modules/home-widgets.
 * In ein Widget selbst kann man bei Android nicht tippen: Plus öffnet darum /eintragen mit offener Tastatur.
 */
export type WidgetKind = 'shopping' | 'todo' | 'quick';
/** message ersetzt die Liste, stand = wann der Inhalt geladen wurde. Gelesen in WidgetStore.kt. */
export type WidgetContent = { items: string[]; total: number; message?: string; stand?: string };

type HomeWidgetsNative = {
  setContent: (kind: string, json: string) => void;
  canPin: () => boolean;
  pin: (kind: string) => boolean;
};
// Fehlt im Browser, auf iOS und in APKs vor 1.2.0
const native = requireOptionalNativeModule<HomeWidgetsNative>('HomeWidgets');

export const hasHomeWidgets = () => native !== null;
export const canPinWidget = () => native?.canPin() ?? false;
export const pinWidget = (kind: WidgetKind) => native?.pin(kind) ?? false;

export function setWidget(kind: 'shopping' | 'todo', content: WidgetContent): void {
  native?.setContent(kind, JSON.stringify(content));
}

/** So viele Zeilen zeigt ein Widget höchstens (MAX_ROWS in Widgets.kt). */
const MAX = 12;
const titles = (rows: { title: string }[]) => rows.slice(0, MAX).map((r) => r.title.replace(/\s+/g, ' ').slice(0, 80));

export function standLabel(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(now.getDate())}.${two(now.getMonth() + 1)}., ${two(now.getHours())}:${two(now.getMinutes())}`;
}

/** Nur die Hauptliste (ohne «Online»): dorthin trägt das Plus auch ein. */
export function shoppingWidget(rows: Pick<ShoppingItem, 'title' | 'list_id' | 'online' | 'checked_at'>[], now: Date): WidgetContent {
  const open = rows.filter((r) => !r.checked_at && !r.list_id && !r.online);
  return { items: titles(open), total: open.length, stand: standLabel(now) };
}

/** To-dos sind privat: auf einem gemeinsamen Gerät stehen sie nie auf dem Startbildschirm. */
export function todoWidget(rows: Todo[], meId: string, shared: boolean, now: Date): WidgetContent {
  if (shared) return { items: [], total: 0, message: tr('Auf dem Familientablet bleiben To-dos privat.') };
  const { requests, open } = groupTodos(rows, meId, now);
  // Was jemand für mich übernommen hat, liegt nicht mehr bei mir
  const mine = [...requests, ...open].filter((t) => todoCount([t], meId) > 0);
  return { items: titles(mine), total: mine.length, stand: standLabel(now) };
}

export const signedOutWidget = (): WidgetContent => ({ items: [], total: 0, message: tr('Melde dich in der App an, dann steht hier deine Liste.') });

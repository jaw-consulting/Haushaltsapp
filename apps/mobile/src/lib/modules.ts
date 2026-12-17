import { tr } from '../i18n';
export type ModuleKey = 'chores' | 'renovation' | 'savings' | 'car';

export const MODULES: { key: ModuleKey; label: string; description: string; required: boolean }[] = [
  { key: 'chores', label: tr('Ämtli & Hauswirtschaft'), description: tr('Immer dabei'), required: true },
  { key: 'renovation', label: tr('Bau & Umbau'), description: tr('Projekte, Aufgaben und Etappen rund ums Zuhause'), required: false },
  { key: 'savings', label: tr('Finanzen'), description: tr('Haushaltskasse, Fixkosten, Ausgaben teilen und Sparziele'), required: false },
  { key: 'car', label: tr('Auto'), description: tr('Autokosten, Budget, Laden zuhause/auswärts, Belege für Steuern'), required: false },
];

/** Ergänzt Ämtli, entfernt Unbekanntes und Duplikate, sortiert stabil wie die Datenbank. */
export function normalizeModules(input: readonly string[]): ModuleKey[] {
  const known = new Set<ModuleKey>(MODULES.map((m) => m.key));
  const set = new Set<ModuleKey>(['chores']);
  for (const m of input) if (known.has(m as ModuleKey)) set.add(m as ModuleKey);
  return [...set].sort();
}

export function toggleModule(current: readonly ModuleKey[], key: ModuleKey): ModuleKey[] {
  if (key === 'chores') return normalizeModules(current);
  return current.includes(key) ? normalizeModules(current.filter((m) => m !== key)) : normalizeModules([...current, key]);
}

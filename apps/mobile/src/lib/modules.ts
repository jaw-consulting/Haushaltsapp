export type ModuleKey = 'chores' | 'renovation' | 'savings';

export const MODULES: { key: ModuleKey; label: string; description: string; required: boolean }[] = [
  { key: 'chores', label: 'Ämtli & Hauswirtschaft', description: 'Immer dabei', required: true },
  { key: 'renovation', label: 'Bau & Umbau', description: 'Projekte, Aufgaben und Etappen rund ums Zuhause', required: false },
  { key: 'savings', label: 'Finanzen', description: 'Haushaltskasse, Ausgaben teilen und Sparziele', required: false },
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
  return current.includes(key)
    ? normalizeModules(current.filter((m) => m !== key))
    : normalizeModules([...current, key]);
}

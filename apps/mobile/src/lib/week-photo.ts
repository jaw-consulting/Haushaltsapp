/**
 * Foto der Woche (Wunsch der Testkunden Runde 23), ohne Datenbank-Änderung: liegt im privaten Bucket unter
 * <haushalt>/woche/<montag>-<zufall>.jpg. Pro Woche gilt das neuste; beim Ersetzen werden die alten gelöscht.
 */
export const weekPhotoDir = (householdId: string) => `${householdId}/woche`;

/** Neustes Foto dieser Woche aus der Ordnerliste (Namen wie «2026-12-28-abc.jpg»). */
export function pickWeekPhoto(names: string[], week: string): string | null {
  const mine = names.filter((n) => n.startsWith(`${week}-`)).sort();
  return mine.length ? mine[mine.length - 1] : null;
}

export function namesOfWeek(names: string[], week: string): string[] {
  return names.filter((n) => n.startsWith(`${week}-`));
}

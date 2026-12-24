import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

/** Welche Version läuft: Nummer der installierten App und Datum des geladenen Stands. */
export function appStand(): { version: string; date: Date } | null {
  const version = Constants.expoConfig?.version;
  return version && Updates.createdAt ? { version, date: Updates.createdAt } : null;
}

/** Liegt ein geladener neuer Stand bereit? */
export function updateReady(): boolean {
  return Updates.isEnabled && Updates.latestContext.isUpdatePending;
}

/** Holt einen neuen Stand im Hintergrund. Ohne Netz passiert nichts, der nächste Versuch kommt später. */
export async function fetchUpdate(): Promise<void> {
  if (!Updates.isEnabled || updateReady()) return;
  try {
    const found = await Updates.checkForUpdateAsync();
    if (found.isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // offline oder Server nicht erreichbar
  }
}

/** Startet die App mit dem neuen Stand neu. */
export async function applyUpdate(): Promise<void> {
  try {
    await Updates.reloadAsync();
  } catch {
    // Beim nächsten Öffnen übernimmt ihn die App ohnehin
  }
}

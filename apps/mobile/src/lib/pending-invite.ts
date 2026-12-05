import { authStorage } from './storage';

const KEY = 'haushaltsapp.pending-invite';
const MAX_AGE_MS = 14 * 86_400_000;

/**
 * Merkt sich eine geöffnete Einladung, solange die Person noch kein Konto hat. Nach Registrieren,
 * Bestätigungsmail oder Apple/Google landet sie so wieder in der Einladung statt auf "Los geht's".
 */
export function rememberInvite(token: string) {
  authStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
}

export function pendingInvite(): string | null {
  try {
    const raw = authStorage.getItem(KEY);
    if (!raw) return null;
    const { token, at } = JSON.parse(raw) as { token: string; at: number };
    if (Date.now() - at > MAX_AGE_MS) {
      forgetInvite();
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function forgetInvite() {
  authStorage.removeItem(KEY);
}

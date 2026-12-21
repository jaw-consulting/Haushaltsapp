const TOKEN_RE = /^[0-9a-f]{64}$/;

export function invitePath(token: string): string {
  return `join/${token}`;
}

/** Nutzertest M2: Name des Haushalts und der einladenden Person im Link, damit man vor dem Anmelden weiss, wohin. */
export function inviteSharePath(token: string, household: string, from?: string | null): string {
  const q = new URLSearchParams({ h: household.slice(0, 60) });
  if (from) q.set('von', from.slice(0, 40));
  return `${invitePath(token)}?${q.toString()}`;
}

/**
 * Liest ein Einladungs-Token aus einem eingefügten Text: ganzer Link (haushaltsapp://join/…,
 * https://…/join/…) oder das Token allein. Gibt null zurück, wenn nichts Gültiges gefunden wird.
 */
export function parseInviteToken(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (TOKEN_RE.test(text)) return text;
  const match = text.match(/join\/([0-9a-f]{64})(?:[/?#]|$)/);
  return match ? match[1] : null;
}

export function daysLeft(expiresAt: string | Date, now: Date = new Date()): number {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

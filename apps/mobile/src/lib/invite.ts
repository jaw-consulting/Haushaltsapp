const TOKEN_RE = /^[0-9a-f]{64}$/;

export function invitePath(token: string): string {
  return `join/${token}`;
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

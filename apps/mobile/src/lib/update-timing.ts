/** So oft fragt eine offene App nach einem neuen Stand. */
export const CHECK_MS = 60 * 60_000;
/** So lange steht «Wer bist du?» unberührt da, bevor neu gestartet wird (niemand tippt gerade eine PIN). */
export const QUIET_MS = 60_000;
/** So lange war die App im Hintergrund, bevor sie beim Zurückkommen neu startet (halbe Eingaben bleiben sonst erhalten). */
export const AWAY_RELOAD_MS = 30 * 60_000;

export const checkDue = (last: number, now: number) => now - last >= CHECK_MS;

/** Darf jetzt neu gestartet werden, ohne jemanden zu stören? 0 heisst: trifft gerade nicht zu. */
export function mayReload(now: number, s: { askingSince: number; awaySince: number }): boolean {
  return (s.askingSince > 0 && now - s.askingSince >= QUIET_MS) || (s.awaySince > 0 && now - s.awaySince >= AWAY_RELOAD_MS);
}

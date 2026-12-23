/**
 * Setzt Teilergebnisse der Browser-Spracherkennung zusammen. Chrome auf Android liefert den Satz oft mehrmals,
 * jedes Mal etwas länger; einfaches Aneinanderhängen ergäbe «Bad Bad putzen Bad putzen am Montag». Reine Logik, testbar.
 */
export function joinSpeech(parts: string[]): string {
  let out = '';
  let last = '';
  for (const raw of parts) {
    const p = raw.replace(/\s+/g, ' ').trim();
    if (!p) continue;
    const low = p.toLowerCase();
    if (last && low.startsWith(last.toLowerCase())) out = out.slice(0, out.length - last.length) + p;
    else if (last && last.toLowerCase().startsWith(low)) continue;
    else out = out ? `${out} ${p}` : p;
    last = p;
  }
  return out;
}

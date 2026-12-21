/** Auftrag 25 (spec 22, T7): ein Schalter für alle Geräusche und das Vorlesen im Kindermodus, pro Gerät gemerkt. */
const KEY = 'kid-sound';
const store = () => (globalThis as { localStorage?: Storage }).localStorage;

let on = ((): boolean => {
  try {
    return store()?.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
})();

export const soundOn = (): boolean => on;
export function setSoundOn(value: boolean): void {
  on = value;
  try {
    store()?.setItem(KEY, value ? 'on' : 'off');
  } catch {
    // gilt dann nur bis zum Schliessen
  }
}

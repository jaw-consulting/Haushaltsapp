import { useSyncExternalStore } from 'react';

import { tr } from '@/i18n';

/** spec 17 V12: fünf Schritte des Rundgangs. `target` sagt, welches Element hervorgehoben wird. */
export type TutorialTarget = 'dashboard' | 'row' | 'plus' | 'thanks' | 'help';
export const TUTORIAL_STEPS: { target: TutorialTarget; title: string; text: string }[] = [
  {
    target: 'dashboard',
    title: tr('Dein Tag auf einen Blick'),
    text: tr('«Als Nächstes» zeigt deine nächsten Ämtli. Darunter führt jede Kachel in einen Bereich: Ämtli, Einkauf, Finanzen und mehr.'),
  },
  { target: 'row', title: tr('Abhaken'), text: tr('Tippe auf den Kreis oder wische nach rechts. Schon zählt es, und du bekommst XP.') },
  { target: 'plus', title: tr('Neues Ämtli'), text: tr('Über den Plus-Knopf › Neues Ämtli: Name, wer, wie oft. Mehr braucht es nicht.') },
  {
    target: 'thanks',
    title: tr('Danke sagen'),
    text: tr('Auch über den Plus-Knopf: Danke sagen. Ein Danke für etwas, das jemand für euch gemacht hat, gibt beiden XP.'),
  },
  {
    target: 'help',
    title: tr('Hilfe'),
    text: tr('Fragen? Tippe oben auf das Fragezeichen. Das Zahnrad daneben öffnet die Einstellungen. Mit «tutorial» startest du diesen Rundgang jederzeit neu.'),
  },
];

let step: number | null = null;
const listeners = new Set<() => void>();
function set(n: number | null) {
  step = n;
  listeners.forEach((l) => l());
}

export const startTutorial = () => set(0);
export const nextTutorialStep = () => set(step === null || step + 1 >= TUTORIAL_STEPS.length ? null : step + 1);
export const endTutorial = () => set(null);

export function useTutorialStep(): number | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => step,
    () => step,
  );
}

/** true, wenn gerade dieses Element hervorgehoben werden soll. */
export function useTutorialTarget(target: TutorialTarget): boolean {
  const s = useTutorialStep();
  return s !== null && TUTORIAL_STEPS[s].target === target;
}

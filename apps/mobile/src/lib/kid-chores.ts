/** spec 25: Ämtli, die Kinder selbst können. Eltern fügen sie mit einem Tipp hinzu, täglich ab heute. */
import { tr } from '../i18n';
import type { Category, Effort } from './tasks';

export type KidChore = { title: string; category: Category; effort: Effort };
export const KID_CHORES: KidChore[] = [
  { title: tr('Zimmer aufräumen'), category: 'tidying', effort: 'm' },
  { title: tr('Zähne putzen'), category: 'children', effort: 's' },
  { title: tr('Kleider versorgen'), category: 'tidying', effort: 's' },
  { title: tr('Tisch decken'), category: 'kitchen', effort: 's' },
  { title: tr('Tisch abräumen'), category: 'kitchen', effort: 's' },
  { title: tr('Bett machen'), category: 'tidying', effort: 's' },
  { title: tr('Schuhe versorgen'), category: 'tidying', effort: 's' },
  { title: tr('Hände waschen'), category: 'children', effort: 's' },
  { title: tr('Schulsack packen'), category: 'children', effort: 's' },
  { title: tr('Haustier füttern'), category: 'pets', effort: 's' },
  { title: tr('Pflanzen giessen'), category: 'garden', effort: 's' },
];

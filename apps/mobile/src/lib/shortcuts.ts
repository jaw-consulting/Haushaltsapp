import { tr } from '../i18n';
/** H8: Kurzbefehle. Dieselben Ziele für App-Symbol (lange drücken), Siri-Kurzbefehle und Google Assistant (Link öffnen). */
export type Shortcut = {
  id: string;
  title: string;
  subtitle: string;
  href: '/quick-add' | '/log-done' | '/shopping' | '/kids';
  icon: string;
};

export const SHORTCUTS: Shortcut[] = [
  { id: 'quick-add', title: tr('Ämtli erfassen'), subtitle: tr('In einem Satz'), href: '/quick-add', icon: 'symbol:plus.circle' },
  {
    id: 'log-done',
    title: tr('Erledigt eintragen'),
    subtitle: tr('Zählt auch ungeplant'),
    href: '/log-done',
    icon: 'symbol:checkmark.circle',
  },
  { id: 'shopping', title: tr('Einkaufsliste'), subtitle: tr('Was fehlt?'), href: '/shopping', icon: 'symbol:cart' },
  { id: 'kids', title: tr('Kinder-Modus'), subtitle: tr('Ämtli mit Sternen'), href: '/kids', icon: 'symbol:star' },
];

export const APP_SCHEME = 'haushaltsapp';

/** Link, den Siri-Kurzbefehle ("URL öffnen") oder Google Assistant ("Link öffnen") aufrufen. */
export function shortcutUrl(s: Pick<Shortcut, 'href'>): string {
  return `${APP_SCHEME}://${s.href}`;
}

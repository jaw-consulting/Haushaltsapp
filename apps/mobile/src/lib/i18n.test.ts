import { describe, expect, it } from 'vitest';

import { __setLangForTest, tr } from '../i18n';
import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import { LIBRARY as RAW } from './library-data';

describe('Sprachen (Auftrag 16)', () => {
  it('übersetzt mit Platzhaltern und fällt auf Deutsch zurück', () => {
    __setLangForTest('fr');
    expect(tr('Noch {0} Ämtli für dich', 3)).toBe('Encore 3 tâches pour toi');
    expect(tr('Gibt es nicht')).toBe('Gibt es nicht');
    __setLangForTest('en');
    expect(tr('Noch {0} Ämtli für dich', 3)).toBe('3 chores left for you');
    __setLangForTest('de');
    expect(tr('Noch {0} Ämtli für dich', 3)).toBe('Noch 3 Ämtli für dich');
  });
  it('Westschweizer Begriffe', () => {
    expect(fr['Gebührensäcke/Marken kaufen']).toContain('sacs taxés');
    expect(fr['MFK (Motorfahrzeugkontrolle) vorbereiten']).toContain('expertise');
    expect(fr['Serafe']).toBe('Serafe');
    expect(en['Ämtli']).toBe('Chores');
  });
  it('alle Vorlagen sind übersetzt', () => {
    const missing = RAW.filter((t) => !fr[t.title] || !en[t.title]).map((t) => t.title);
    expect(missing).toEqual([]);
  });
});

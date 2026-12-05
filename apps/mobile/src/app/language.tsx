import { useState } from 'react';

import { ListGroup, ListRow, Screen } from '@/components/ui';
import { LANGS, getLangPref, setLang, tr, type Lang } from '@/i18n';

/** Sprache wählen. "Wie das Gerät" folgt der Systemsprache (Deutsch, Französisch, sonst Englisch). */
export default function Language() {
  const [pref, setPref] = useState<Lang | 'auto'>(getLangPref());
  const choose = (p: Lang | 'auto') => {
    setPref(p);
    void setLang(p);
  };
  const options: { key: Lang | 'auto'; label: string }[] = [{ key: 'auto', label: tr('Wie das Gerät') }, ...LANGS];
  return (
    <Screen>
      <ListGroup>
        {options.map((o) => (
          <ListRow key={o.key} icon={pref === o.key ? 'check' : 'chat'} title={o.label} onPress={() => choose(o.key)} />
        ))}
      </ListGroup>
    </Screen>
  );
}

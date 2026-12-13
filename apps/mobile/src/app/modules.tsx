import { useState } from 'react';
import { tr } from '@/i18n';

import { Card, ErrorText, Hint, Screen, ToggleRow } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { MODULES, toggleModule } from '@/lib/modules';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Modules() {
  const { household, refresh } = useHousehold();
  const [error, setError] = useState<string | null>(null);
  if (!household) return null;

  async function toggle(key: (typeof MODULES)[number]['key']) {
    setError(null);
    const next = toggleModule(household!.enabled_modules, key);
    const { error } = await supabase.from('households').update({ enabled_modules: next }).eq('id', household!.id);
    if (error) setError(friendlyError(error));
    await refresh();
  }

  return (
    <Screen>
      <Card>
        {MODULES.map((m) => (
          <ToggleRow
            key={m.key}
            label={m.label}
            description={m.description}
            value={household.enabled_modules.includes(m.key)}
            disabled={m.required}
            onChange={() => toggle(m.key)}
          />
        ))}
      </Card>
      <Hint>{tr('Ausgeschaltete Funktionen werden für alle im Haushalt ausgeblendet.')}</Hint>
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

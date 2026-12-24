import { router } from 'expo-router';
import { tr } from '@/i18n';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint } from '@/components/ui';
import { plusState } from '@/lib/plus';
import { useHousehold } from '@/providers/household';

export function usePlus() {
  const { household } = useHousehold();
  const state = plusState(household?.plus_until, household?.plus_source, undefined, household?.ultra_until);
  /** Führt aus, wenn Plus aktiv ist, sonst zeigt es die Plus-Seite. */
  const withPlus = (action: () => void) => () => (state.active ? action() : router.push('/plus'));
  return { ...state, withPlus };
}

/** Hinweis in Plus-Bereichen, wenn die Testphase vorbei ist: alles bleibt lesbar. */
export function PlusNotice() {
  const { active } = usePlus();
  if (active) return null;
  return (
    <Card>
      <ThemedText type="smallBold">{tr('Nur lesen')}</ThemedText>
      <Hint>{tr('Die Gratis-Testphase von Haushalt Plus ist vorbei. Alles bleibt sichtbar, für Neues braucht ihr Plus.')}</Hint>
      <Button title={tr('Haushalt Plus ansehen')} variant="secondary" onPress={() => router.push('/plus')} />
    </Card>
  );
}

import { useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { supabase, type Area } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** F4 Ressorts: Zuständigkeitsbereiche mit fester Person. Neue Ämtli im Ressort gehen automatisch dorthin. */
export default function Areas() {
  const { household, members } = useHousehold();
  const areas = useLive<Area>('areas', 'id, household_id, name, member_id', (q) => q.order('name'));
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!household || !name.trim()) return;
    const { error } = await supabase.from('areas').insert({ household_id: household.id, name: name.trim() });
    if (error) return setError(friendlyError(error));
    setName('');
    areas.reload();
  }

  async function setMember(area: Area, memberId: string) {
    await supabase.from('areas').update({ member_id: memberId }).eq('id', area.id);
    areas.reload();
  }

  async function remove(area: Area) {
    await supabase.from('areas').delete().eq('id', area.id);
    areas.reload();
  }

  return (
    <Screen>
      <Hint>{tr('Ein Ressort ist ein Bereich, für den eine Person zuständig ist, zum Beispiel «Wäsche: Anna». Wechselt die Person, wechseln alle Ämtli im Ressort mit.')}</Hint>
      {areas.rows.map((a) => (
        <Card key={a.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText type="smallBold">{a.name}</ThemedText>
            <Button title={tr('Löschen')} variant="danger" onPress={() => remove(a)} />
          </View>
          <Chips scroll options={members.map((m) => ({ key: m.id, label: m.display_name }))} value={a.member_id} onChange={(k) => setMember(a, k)} />
        </Card>
      ))}
      <SectionTitle>{tr('Neues Ressort')}</SectionTitle>
      <Field label={tr('Name')} value={name} onChangeText={setName} placeholder={tr('z. B. Wäsche, Garten, Finanzen')} maxLength={40} onSubmitEditing={add} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Hinzufügen')} onPress={add} disabled={!name.trim()} />
    </Screen>
  );
}

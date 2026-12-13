import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CheckCircle, SectionTitle } from '@/components/controls';
import { memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { supabase, type ShoppingItem } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Shopping() {
  const { household, members, me } = useHousehold();
  const [text, setText] = useState('');
  const list = useLive<ShoppingItem>('shopping_items', 'id, household_id, title, note, checked_at, checked_by, created_at', (q) =>
    q.order('created_at', { ascending: true }));

  const open = list.rows.filter((i) => !i.checked_at);
  const done = list.rows.filter((i) => i.checked_at);

  async function add() {
    const titles = text
      .split(/[,\n]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 30);
    if (!household || titles.length === 0) return;
    setText('');
    await supabase.from('shopping_items').insert(titles.map((title) => ({ household_id: household.id, title, created_by: me?.id })));
    list.reload();
  }

  async function toggle(item: ShoppingItem) {
    await supabase
      .from('shopping_items')
      .update(item.checked_at ? { checked_at: null, checked_by: null } : { checked_at: new Date().toISOString(), checked_by: me?.id })
      .eq('id', item.id);
    list.reload();
  }

  async function clearDone() {
    await supabase.from('shopping_items').delete().in('id', done.map((i) => i.id));
    list.reload();
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Einkauf' }} />
      <Screen>
        <Field
          label="Hinzufügen"
          value={text}
          onChangeText={setText}
          placeholder="Milch, Brot, Äpfel"
          returnKeyType="done"
          onSubmitEditing={add}
          blurOnSubmit={false}
        />
        <Hint>Mehrere Dinge mit Komma trennen. Die Liste ist bei allen sofort aktuell.</Hint>
        <SectionTitle>{`Noch zu kaufen (${open.length})`}</SectionTitle>
        {open.map((i) => (
          <Item key={i.id} item={i} onToggle={toggle} />
        ))}
        {done.length > 0 ? (
          <>
            <SectionTitle>Im Korb</SectionTitle>
            {done.map((i) => (
              <Item key={i.id} item={i} onToggle={toggle} by={memberName(members, i.checked_by)} />
            ))}
            <Button title="Gekauftes entfernen" variant="secondary" onPress={clearDone} />
          </>
        ) : null}
      </Screen>
    </View>
  );
}

function Item({ item, onToggle, by }: { item: ShoppingItem; onToggle: (i: ShoppingItem) => void; by?: string | null }) {
  return (
    <Pressable onPress={() => onToggle(item)} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one }}>
      <CheckCircle checked={!!item.checked_at} onPress={() => onToggle(item)} label={item.title} />
      <View style={{ flex: 1 }}>
        <ThemedText style={item.checked_at ? { textDecorationLine: 'line-through', opacity: 0.5 } : undefined}>{item.title}</ThemedText>
        {by ? <Hint>{by}</Hint> : null}
      </View>
    </Pressable>
  );
}

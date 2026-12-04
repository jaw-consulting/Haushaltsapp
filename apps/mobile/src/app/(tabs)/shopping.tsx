import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { CheckCircle, Chips, SectionTitle } from '@/components/controls';
import { usePlus } from '@/components/plus-bits';
import { memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { supabase, type ShoppingItem, type ShoppingList } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Shopping() {
  const { household, members, me } = useHousehold();
  const [text, setText] = useState('');
  const [newList, setNewList] = useState<string | null>(null);
  const [current, setCurrent] = useState<string>('main');
  const [error, setError] = useState<string | null>(null);
  const plus = usePlus();
  const lists = useLive<ShoppingList>('shopping_lists', 'id, household_id, name, created_at', (q) => q.order('created_at'));
  const list = useLive<ShoppingItem>('shopping_items', 'id, household_id, list_id, title, note, checked_at, checked_by, created_at', (q) =>
    q.order('created_at', { ascending: true }));

  // Hauptliste (gratis) plus weitere Listen (Plus, P3)
  const listId = current === 'main' || !lists.rows.some((l) => l.id === current) ? null : current;
  const items = list.rows.filter((i) => (i.list_id ?? null) === listId);
  const open = items.filter((i) => !i.checked_at);
  const done = items.filter((i) => i.checked_at);
  const extraList = lists.rows.find((l) => l.id === listId);

  async function createList() {
    if (!household || !newList?.trim()) return;
    setError(null);
    const { data, error } = await supabase.from('shopping_lists').insert({ household_id: household.id, name: newList.trim() }).select('id').single();
    if (error) return setError(friendlyError(error));
    setNewList(null);
    lists.reload();
    setCurrent((data as { id: string }).id);
  }

  function removeList(l: ShoppingList) {
    Alert.alert('Liste löschen?', `«${l.name}» mit allen Einträgen wird gelöscht.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          await supabase.from('shopping_lists').delete().eq('id', l.id);
          setCurrent('main');
          lists.reload();
        },
      },
    ]);
  }

  async function add() {
    const titles = text
      .split(/[,\n]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 30);
    if (!household || titles.length === 0) return;
    if (listId && !plus.active) return setError('Für weitere Listen braucht ihr Haushalt Plus. Die Hauptliste bleibt gratis.');
    setText('');
    setError(null);
    const { error } = await supabase
      .from('shopping_items')
      .insert(titles.map((title) => ({ household_id: household.id, list_id: listId, title, created_by: me?.id })));
    if (error) setError(friendlyError(error));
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
        {lists.rows.length > 0 ? (
          <Chips
            scroll
            options={[{ key: 'main', label: 'Einkauf' }, ...lists.rows.map((l) => ({ key: l.id, label: l.name }))]}
            value={listId ?? 'main'}
            onChange={setCurrent}
          />
        ) : null}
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
        <ErrorText>{error}</ErrorText>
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

        <SectionTitle>Listen</SectionTitle>
        {newList === null ? (
          <Button title="Weitere Liste (z. B. Baumarkt)" variant="secondary" onPress={plus.withPlus(() => setNewList(''))} />
        ) : (
          <>
            <Field label="Name der Liste" value={newList} onChangeText={setNewList} placeholder="z. B. Baumarkt" maxLength={40} autoFocus onSubmitEditing={createList} />
            <Button title="Liste anlegen" onPress={createList} disabled={!newList.trim()} />
          </>
        )}
        {extraList ? <Button title={`«${extraList.name}» löschen`} variant="danger" onPress={() => removeList(extraList)} /> : null}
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

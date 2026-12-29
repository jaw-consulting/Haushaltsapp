import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { tr } from '@/i18n';
import { confirmDestructive } from '@/lib/confirm';

import { CheckCircle, Chips, SectionTitle } from '@/components/controls';
import { Icon } from '@/components/icons';
import { usePlus } from '@/components/plus-bits';
import { ShoppingSheet, type PhotoChange } from '@/components/shopping-sheet';
import { memberName, tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Columns, EmptyState, ErrorText, Field, Hint, ListGroup, ListRow, TabScreen, useElevation } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useSignedUrls } from '@/hooks/use-signed-urls';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { isNetworkError } from '@/lib/outbox';
import { setPlusHandler } from '@/lib/plus-button';
import { supabase, type ShoppingItem, type ShoppingList } from '@/lib/supabase';
import { splitItems, splitNew, type ItemEdit } from '@/lib/shopping';
import { removeReceipt, uploadReceipt } from '@/lib/upload';
import { useHousehold } from '@/providers/household';

export default function Shopping() {
  const theme = useTheme();
  const elevation = useElevation();
  const { household, members, me } = useHousehold();
  const [text, setText] = useState('');
  const [newList, setNewList] = useState<string | null>(null);
  const [current, setCurrent] = useState<string>('main');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Nutzertest R9 E35: Abhaken im Laden ohne Netz. Sofort durchstreichen, merken und nachschicken.
  const [local, setLocal] = useState<Record<string, string | null>>({});
  const [offline, setOffline] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const plus = usePlus();
  // K6: nach dem Einkauf den Betrag in die Haushaltskasse
  const [askAmount, setAskAmount] = useState(false);
  // spec 34: angetippter Eintrag zum Bearbeiten
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const kasse = !!household?.enabled_modules.includes('savings') && !!me?.user_id;
  const lists = useLive<ShoppingList>('shopping_lists', 'id, household_id, name, created_at', (q) => q.order('created_at'));
  const list = useLive<ShoppingItem>('shopping_items', 'id, household_id, list_id, title, note, photo_path, checked_at, checked_by, created_at', (q) =>
    q.order('created_at', { ascending: true }),
  );

  // Plus-Knopf: hier direkt ins Eingabefeld
  useFocusEffect(
    useCallback(() => {
      setPlusHandler('/shopping', () => input.current?.focus());
      return () => setPlusHandler('/shopping', null);
    }, []),
  );

  // Hauptliste (gratis) plus weitere Listen (Plus, P3)
  const listId = current === 'main' || !lists.rows.some((l) => l.id === current) ? null : current;
  const items = list.rows.filter((i) => (i.list_id ?? null) === listId).map((i) => (i.id in local ? { ...i, checked_at: local[i.id] } : i));
  const open = items.filter((i) => !i.checked_at);
  const done = items.filter((i) => i.checked_at);
  const photos = useSignedUrls(items.flatMap((i) => (i.photo_path ? [i.photo_path] : [])));
  const extraList = lists.rows.find((l) => l.id === listId);

  async function createList() {
    if (!household || !newList?.trim()) return;
    setError(null);
    const { data, error } = await supabase
      .from('shopping_lists')
      .insert({ household_id: household.id, name: newList.trim() })
      .select('id')
      .single();
    if (error) return setError(friendlyError(error));
    setNewList(null);
    lists.reload();
    setCurrent((data as { id: string }).id);
  }

  function removeList(l: ShoppingList) {
    confirmDestructive(tr('Liste löschen?'), tr('«{0}» mit allen Einträgen wird gelöscht.', l.name), tr('Löschen'), async () => {
          await supabase.from('shopping_lists').delete().eq('id', l.id);
          setCurrent('main');
          lists.reload();
        },);
  }

  async function add() {
    const titles = splitItems(text);
    if (!household || titles.length === 0) return;
    if (listId && !plus.active) return setError(tr('Für weitere Listen braucht ihr Haushalt Plus. Die Hauptliste bleibt gratis.'));
    setText('');
    setError(null);
    const { add: fresh, dup } = splitNew(titles, open);
    setNote(dup.length ? tr('Steht schon drauf: {0}', dup.join(', ')) : null);
    if (fresh.length === 0) return;
    const { error } = await supabase
      .from('shopping_items')
      .insert(fresh.map((title) => ({ household_id: household.id, list_id: listId, title, created_by: me?.id })));
    if (error) setError(friendlyError(error));
    list.reload();
  }

  async function send(id: string, checkedAt: string | null) {
    const { error } = await supabase
      .from('shopping_items')
      .update(checkedAt ? { checked_at: checkedAt, checked_by: me?.id } : { checked_at: null, checked_by: null })
      .eq('id', id);
    return error;
  }

  async function toggle(item: ShoppingItem) {
    if (!item.checked_at) tick();
    if (!item.checked_at && kasse && open.length === 1 && open[0].id === item.id) setAskAmount(true);
    const next = item.checked_at ? null : new Date().toISOString();
    setLocal((l) => ({ ...l, [item.id]: next }));
    const error = await send(item.id, next);
    if (error && isNetworkError(error)) return setOffline(true);
    if (error) setError(friendlyError(error));
    await list.reload();
    setLocal(({ [item.id]: _, ...rest }) => rest);
  }

  // Wieder Netz: Gemerktes nachschicken
  useEffect(() => {
    if (!offline || typeof window === 'undefined' || !window.addEventListener) return;
    const retry = async () => {
      for (const [id, at] of Object.entries(local)) {
        const error = await send(id, at);
        if (error && isNetworkError(error)) return;
      }
      setOffline(false);
      await list.reload();
      setLocal({});
    };
    window.addEventListener('online', retry);
    const t = setInterval(retry, 15_000);
    return () => {
      window.removeEventListener('online', retry);
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline, local]);

  async function saveEdit(item: ShoppingItem, edit: ItemEdit, photo: PhotoChange) {
    let path = item.photo_path;
    if (photo !== undefined) {
      path = null;
      if (photo) {
        const up = await uploadReceipt(item.household_id, photo, 'einkauf').catch((error) => ({ error, path: null }));
        if (up.error) return friendlyError(up.error);
        path = up.path;
      }
    }
    const { error } = await supabase
      .from('shopping_items')
      .update(photo === undefined ? edit : { ...edit, photo_path: path })
      .eq('id', item.id);
    if (error) {
      if (photo && path) await removeReceipt(path);
      return friendlyError(error);
    }
    if (photo !== undefined && item.photo_path) await removeReceipt(item.photo_path);
    await list.reload();
    return null;
  }

  async function removeItem(item: ShoppingItem) {
    const { error } = await supabase.from('shopping_items').delete().eq('id', item.id);
    if (error) return friendlyError(error);
    if (item.photo_path) await removeReceipt(item.photo_path);
    await list.reload();
    return null;
  }

  async function clearDone() {
    if (kasse && open.length === 0) setAskAmount(true);
    const { error } = await supabase
      .from('shopping_items')
      .delete()
      .in(
        'id',
        done.map((i) => i.id),
      );
    if (error) return setError(friendlyError(error));
    await Promise.all(done.map((i) => (i.photo_path ? removeReceipt(i.photo_path) : null)));
    list.reload();
  }

  const addBox = (
    <View style={{ gap: Spacing.two }}>
      <View style={[styles.addRow, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={setText}
          placeholder={tr('Milch, Brot, Äpfel …')}
          placeholderTextColor={theme.textSecondary}
          returnKeyType="done"
          onSubmitEditing={add}
          submitBehavior="submit"
          accessibilityLabel={tr('Hinzufügen')}
          style={[styles.addInput, { color: theme.text }]}
        />
        <Pressable
          onPress={add}
          disabled={!text.trim()}
          accessibilityRole="button"
          accessibilityLabel={tr('Auf die Liste')}
          style={[styles.addButton, { backgroundColor: theme.accent, opacity: text.trim() ? 1 : 0.4 }]}>
          <Icon name="plus" size={24} color={theme.onAccent} strokeWidth={2.6} />
        </Pressable>
      </View>
      {note ? <Hint>{note}</Hint> : <Hint>{tr('Mehrere Dinge mit Komma trennen. Alle sehen die Liste sofort.')}</Hint>}
      <ErrorText>{error}</ErrorText>
      {offline ? <Hint>{tr('Kein Netz. Abgehakt bleibt abgehakt und wird nachgeschickt, sobald du wieder Netz hast.')}</Hint> : null}
    </View>
  );

  const amountCard = askAmount ? (
    <Card>
      <ThemedText style={{ fontWeight: 700 }}>{tr('Einkauf erledigt. Betrag erfassen?')}</ThemedText>
      <Hint>{tr('Dann ist er gleich in der Haushaltskasse und richtig aufgeteilt.')}</Hint>
      <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
        <Button
          title={tr('Betrag erfassen')}
          onPress={() => {
            setAskAmount(false);
            router.push({ pathname: '/kasse/expense', params: { category: 'groceries', title: tr('Einkauf') } });
          }}
        />
        <Button title={tr('Nein danke')} variant="ghost" onPress={() => setAskAmount(false)} />
      </View>
    </Card>
  ) : null;

  const openList = (
    <View style={{ gap: Spacing.two }}>
      {amountCard}
      <SectionTitle>{tr('Noch zu kaufen ({0})', open.length)}</SectionTitle>
      {open.length === 0 && !list.loading ? (
        <EmptyState tint="shopping" icon="cart" title={tr('Alles eingekauft')} />
      ) : (
        <ListGroup>
          {open.map((i) => (
            <Item key={i.id} item={i} onToggle={toggle} onEdit={setEditing} photo={photos[i.photo_path ?? '']} />
          ))}
        </ListGroup>
      )}
    </View>
  );

  const basket =
    done.length > 0 ? (
      <View style={{ gap: Spacing.two }}>
        <SectionTitle>{tr('Im Korb ({0})', done.length)}</SectionTitle>
        <ListGroup>
          {done.map((i) => (
            <Item key={i.id} item={i} onToggle={toggle} onEdit={setEditing} photo={photos[i.photo_path ?? '']} by={memberName(members, i.checked_by)} />
          ))}
        </ListGroup>
        <Button title={tr('Gekauftes entfernen')} variant="secondary" icon="trash" onPress={clearDone} />
      </View>
    ) : null;

  const listTools = (
    <View style={{ gap: Spacing.two }}>
      {newList === null ? (
        <ListGroup title={tr('Listen')}>
          <ListRow icon="list" title={tr('Weitere Liste')} hint={tr('z. B. Baumarkt oder Apotheke')} onPress={plus.withPlus(() => setNewList(''))} />
          {extraList ? (
            <ListRow icon="trash" tone="danger" title={tr('«{0}» löschen', extraList.name)} onPress={() => removeList(extraList)} />
          ) : null}
        </ListGroup>
      ) : (
        <Card>
          <Field
            label={tr('Name der Liste')}
            value={newList}
            onChangeText={setNewList}
            placeholder={tr('z. B. Baumarkt')}
            maxLength={40}
            autoFocus
            onSubmitEditing={createList}
          />
          <Button title={tr('Liste anlegen')} onPress={createList} disabled={!newList.trim()} />
          <Button title={tr('Abbrechen')} variant="ghost" onPress={() => setNewList(null)} />
        </Card>
      )}
    </View>
  );

  return (
    <TabScreen
      title={tr('Einkauf')}
      subtitle={open.length ? tr('{0} {1} auf der Liste', open.length, open.length === 1 ? tr('Sache') : tr('Sachen')) : undefined}>
      {lists.rows.length > 0 ? (
        <Chips
          scroll
          options={[{ key: 'main', label: tr('Einkauf') }, ...lists.rows.map((l) => ({ key: l.id, label: l.name }))]}
          value={listId ?? 'main'}
          onChange={setCurrent}
        />
      ) : null}
      <Columns>
        <View style={{ gap: Spacing.three }}>
          {addBox}
          {openList}
        </View>
        <View style={{ gap: Spacing.three }}>
          {basket}
          {listTools}
        </View>
      </Columns>
      {editing ? (
        <ShoppingSheet
          key={editing.id}
          item={editing}
          photoUrl={photos[editing.photo_path ?? '']}
          onClose={() => setEditing(null)}
          onSave={(edit, photo) => saveEdit(editing, edit, photo)}
          onDelete={() => removeItem(editing)}
        />
      ) : null}
    </TabScreen>
  );
}

/** Kreis hakt ab, der Text öffnet die Karte zum Bearbeiten (wie bei To-dos). */
function Item({
  item,
  onToggle,
  onEdit,
  photo,
  by,
}: {
  item: ShoppingItem;
  onToggle: (i: ShoppingItem) => void;
  onEdit: (i: ShoppingItem) => void;
  photo?: string;
  by?: string | null;
}) {
  const theme = useTheme();
  return (
    <View style={styles.item}>
      <CheckCircle checked={!!item.checked_at} onPress={() => onToggle(item)} label={item.title} />
      <Pressable
        onPress={() => onEdit(item)}
        style={styles.itemText}
        accessibilityRole="button"
        accessibilityLabel={tr('{0} bearbeiten', item.title)}>
        <View style={{ flex: 1 }}>
          <ThemedText style={item.checked_at ? { textDecorationLine: 'line-through', opacity: 0.5 } : { fontWeight: 600 }}>
            {item.title}
          </ThemedText>
          {item.note ? <Hint>{item.note}</Hint> : null}
          {by ? <Hint>{by}</Hint> : null}
        </View>
        {photo ? <Image source={{ uri: photo }} style={styles.thumb} resizeMode="cover" accessibilityLabel={tr('Foto von {0}', item.title)} /> : null}
        <Icon name="edit" size={18} color={theme.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: Spacing.three,
    paddingRight: 6,
    minHeight: 60,
  },
  addInput: { flex: 1, minWidth: 0, width: '100%', fontSize: 17, paddingVertical: 12, minHeight: TouchTarget },
  addButton: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.one, minHeight: 56 },
  thumb: { width: 44, height: 44, borderRadius: 10 },
  itemText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52, paddingVertical: Spacing.one, paddingRight: Spacing.three, paddingLeft: Spacing.one },
});

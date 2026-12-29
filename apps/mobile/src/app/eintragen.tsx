import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Segment } from '@/components/controls';
import { Icon } from '@/components/icons';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Hint, ListGroup, Screen, useElevation } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { refreshHomeWidgets } from '@/hooks/use-home-widgets';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { splitItems, splitNew } from '@/lib/shopping';
import { supabase } from '@/lib/supabase';
import { splitTodos } from '@/lib/todos';
import { useHousehold } from '@/providers/household';

type What = 'einkauf' | 'todo';
type Added = { id: string; title: string; what: What };

/** spec 33: Ziel der Widgets. Tastatur offen, eintippen, fertig; danach zurück auf den Startbildschirm. */
export default function QuickEntry() {
  const theme = useTheme();
  const elevation = useElevation();
  const { was } = useLocalSearchParams<{ was?: string }>();
  const { household, me } = useHousehold();
  const asked: What = was === 'todo' ? 'todo' : 'einkauf';
  const [what, setWhat] = useState<What>(asked);
  const [seen, setSeen] = useState(asked);
  const [text, setText] = useState('');
  const [added, setAdded] = useState<Added[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Anderes Widget angetippt, während der Bildschirm noch offen war
  if (seen !== asked) {
    setSeen(asked);
    setWhat(asked);
  }

  // autoFocus allein öffnet die Tastatur bei Android nicht, solange der Bildschirm noch aufgeht
  useEffect(() => {
    const focus = () => setTimeout(() => input.current?.focus(), 250);
    const first = focus();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && focus());
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [what]);

  async function insertShopping(titles: string[]) {
    const open = await supabase.from('shopping_items').select('title').eq('household_id', household!.id).is('checked_at', null).is('list_id', null).eq('online', false);
    if (open.error) throw open.error;
    const { add, dup } = splitNew(titles, open.data as { title: string }[]);
    setNote(dup.length ? tr('Steht schon drauf: {0}', dup.join(', ')) : null);
    if (add.length === 0) return [];
    const { data, error } = await supabase
      .from('shopping_items')
      .insert(add.map((title) => ({ household_id: household!.id, list_id: null, title, created_by: me!.id })))
      .select('id, title');
    if (error) throw error;
    return data as { id: string; title: string }[];
  }

  async function insertTodos(titles: string[]) {
    setNote(null);
    const { data, error } = await supabase
      .from('todos')
      .insert(titles.map((title) => ({ household_id: household!.id, member_id: me!.id, title })))
      .select('id, title');
    if (error) throw error;
    return data as { id: string; title: string }[];
  }

  /** Gibt zurück, ob nichts verloren ging. Bei einem Fehler bleibt der Text im Feld. */
  async function save(): Promise<boolean> {
    const titles = what === 'einkauf' ? splitItems(text) : splitTodos(text);
    if (titles.length === 0) return true;
    if (!household || !me || busy) return false;
    setBusy(true);
    setError(null);
    try {
      const rows = await (what === 'einkauf' ? insertShopping(titles) : insertTodos(titles));
      setText('');
      if (rows.length) tick();
      setAdded((a) => [...rows.map((r) => ({ ...r, what })).reverse(), ...a]);
      refreshHomeWidgets();
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function undo(a: Added) {
    const { error } = await supabase.from(a.what === 'einkauf' ? 'shopping_items' : 'todos').delete().eq('id', a.id);
    if (error) return setError(friendlyError(error));
    setAdded((list) => list.filter((x) => x.id !== a.id));
    refreshHomeWidgets();
  }

  async function finish() {
    if (!(await save())) return;
    await refreshHomeWidgets();
    if (router.canGoBack()) router.back();
    else router.replace('/');
    // Vom Widget gekommen: zurück auf den Startbildschirm des Handys
    if (Platform.OS === 'android') BackHandler.exitApp();
  }

  const shopping = what === 'einkauf';
  return (
    <Screen>
      <Segment<What>
        options={[
          { key: 'einkauf', label: tr('Einkauf') },
          { key: 'todo', label: tr('To-do') },
        ]}
        value={what}
        onChange={(w) => {
          setWhat(w);
          setNote(null);
          setError(null);
        }}
      />
      <View style={[styles.box, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={setText}
          onSubmitEditing={save}
          submitBehavior="submit"
          autoFocus
          returnKeyType="done"
          placeholder={shopping ? tr('Milch, Brot, Äpfel …') : tr('Was geht dir durch den Kopf?')}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel={shopping ? tr('Auf die Einkaufsliste') : tr('Neues To-do')}
          style={[styles.input, { color: theme.text }]}
        />
        <Pressable
          onPress={save}
          disabled={!text.trim() || busy}
          accessibilityRole="button"
          accessibilityLabel={tr('Auf die Liste')}
          style={[styles.add, { backgroundColor: theme.accentFill, opacity: text.trim() && !busy ? 1 : 0.4 }]}>
          <Icon name="plus" size={24} color={theme.onAccent} strokeWidth={2.6} />
        </Pressable>
      </View>
      <ErrorText>{error}</ErrorText>
      <Hint>{note ?? (shopping ? household?.household_type === 'single' ? tr('Mehrere Dinge mit Komma trennen.') : tr('Mehrere Dinge mit Komma trennen. Alle sehen die Liste sofort.') : tr('Privat, nur du siehst diese Liste'))}</Hint>
      {added.length > 0 ? (
        <ListGroup title={tr('Eben eingetragen')}>
          {added.map((a) => (
            <View key={a.id} style={styles.item}>
              <Icon name={a.what === 'einkauf' ? 'cart' : 'todo'} size={20} color={theme.accent} />
              <ThemedText style={{ flex: 1, fontWeight: 600 }}>{a.title}</ThemedText>
              <Pressable onPress={() => undo(a)} accessibilityRole="button" accessibilityLabel={tr('{0} wieder entfernen', a.title)} style={styles.undo}>
                <Icon name="close" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>
          ))}
        </ListGroup>
      ) : null}
      <Button title={tr('Fertig')} variant={added.length > 0 || text.trim() ? 'primary' : 'secondary'} onPress={finish} loading={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, paddingLeft: Spacing.three, paddingRight: 6, minHeight: 60 },
  input: { flex: 1, minWidth: 0, width: '100%', fontSize: 18, lineHeight: 26, paddingVertical: 12, minHeight: TouchTarget },
  add: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingLeft: Spacing.three, minHeight: 52 },
  undo: { width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center' },
});

import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Chips, SectionTitle, Toast } from '@/components/controls';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Hint, ListGroup, ListRow, Screen, useElevation } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { LIBRARY, searchLibrary, type LibraryTemplate } from '@/lib/library';
import { supabase } from '@/lib/supabase';
import { CATEGORY_META, EFFORTS, type Category, type Effort } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** Häufige ungeplante Dinge als Schnellwahl, bevor man tippt. */
const QUICK = [
  'Kleiner Einkauf (Brot, Milch)',
  'Windeln und Feuchttücher kaufen',
  'Geschenk besorgen (Geburtstag, Kita-Fest)',
  'Wäsche waschen',
  'Kochen Mittagessen',
  'Glühbirnen ersetzen',
];

/**
 * H3: Ungeplantes mit zwei Tipps festhalten: tippen, Vorschlag antippen, fertig.
 * Zählt mit Aufwand im Beitrag, alle sehen es sofort. Rückgängig 5 Sekunden lang.
 */
export default function LogDone() {
  const theme = useTheme();
  const elevation = useElevation();
  const { household, members, me } = useHousehold();
  const [q, setQ] = useState('');
  const [who, setWho] = useState<string | null>(me?.id ?? null);
  const [toast, setToast] = useState<{ message: string; completionId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  const results = searchLibrary(q, 6);
  const quick = LIBRARY.filter((t) => QUICK.includes(t.title));
  const exact = results.some((r) => r.title.toLowerCase() === q.trim().toLowerCase());

  async function log(title: string, category: Category, effort: Effort) {
    if (!household || busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('log_done', {
      p_household_id: household.id,
      p_title: title,
      p_category: category,
      p_effort: effort,
      p_member_id: who ?? null,
    });
    setBusy(false);
    if (error) return setToast({ message: friendlyError(error) });
    tick();
    setQ('');
    // gleich das Nächste eintragen können
    input.current?.focus();
    const name = who && who !== me?.id ? ` für ${members.find((m) => m.id === who)?.display_name}` : '';
    setToast({ message: `«${title}»${name} eingetragen`, completionId: data as string });
  }

  async function undo() {
    if (!toast?.completionId) return;
    const { error } = await supabase.rpc('undo_completion', { p_completion_id: toast.completionId });
    setToast(error ? { message: friendlyError(error) } : null);
  }
  const hide = useCallback(() => setToast(null), []);

  const row = (t: LibraryTemplate) => (
    <ListRow
      key={t.id}
      emoji={CATEGORY_META[t.category].icon}
      title={t.title}
      hint={`Aufwand ${EFFORTS.find((e) => e.key === t.effort)?.label.toLowerCase()}`}
      onPress={() => log(t.title, t.category, t.effort)}
      right={<ThemedText style={{ color: theme.accent, fontWeight: 700 }}>Eintragen</ThemedText>}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Hint>Etwas erledigt, das nicht geplant war? Kurz eintragen, dann zählt es mit und alle sehen es.</Hint>
        <View style={[styles.search, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
          <TextInput
            ref={input}
            value={q}
            onChangeText={setQ}
            autoFocus
            placeholder="Was hast du gemacht? z. B. Windeln"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Was hast du gemacht?"
            maxLength={80}
            style={[styles.input, { color: theme.text }]}
          />
        </View>

        {members.length > 1 ? (
          <>
            <SectionTitle>Wer?</SectionTitle>
            <Chips scroll options={members.map((m) => ({ key: m.id, label: m.id === me?.id ? 'Ich' : m.display_name }))} value={who} onChange={setWho} />
          </>
        ) : null}

        {q.trim() ? (
          <ListGroup title="Vorschläge">
            {results.map(row)}
            {!exact ? (
              <ListRow
                icon="plus"
                title={`«${q.trim()}» eintragen`}
                hint="Eigener Eintrag, Aufwand mittel"
                onPress={() => log(q.trim(), 'other', 'm')}
              />
            ) : null}
          </ListGroup>
        ) : (
          <ListGroup title="Oft gebraucht">{quick.map(row)}</ListGroup>
        )}

        <Button title="Fertig" variant="secondary" onPress={() => router.back()} />
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.completionId ? 'Rückgängig' : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}

const styles = StyleSheet.create({
  search: { borderRadius: 18, borderWidth: 1, paddingHorizontal: Spacing.three, minHeight: 56, justifyContent: 'center' },
  input: { fontSize: 17, paddingVertical: 12, minWidth: 0 },
});

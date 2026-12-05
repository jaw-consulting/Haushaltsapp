import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { tr } from '@/i18n';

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
  tr('Kleiner Einkauf (Brot, Milch)'),
  tr('Windeln und Feuchttücher kaufen'),
  tr('Geschenk besorgen (Geburtstag, Kita-Fest)'),
  tr('Wäsche waschen'),
  tr('Kochen Mittagessen'),
  tr('Glühbirnen ersetzen'),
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
    const name = who && who !== me?.id ? tr(' für {0}', members.find((m) => m.id === who)?.display_name) : '';
    setToast({ message: tr('«{0}»{1} eingetragen', title, name), completionId: data as string });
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
      hint={tr('Aufwand {0}', EFFORTS.find((e) => e.key === t.effort)?.label.toLowerCase())}
      onPress={() => log(t.title, t.category, t.effort)}
      right={<ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('Eintragen')}</ThemedText>}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Hint>{tr('Etwas erledigt, das nicht geplant war? Kurz eintragen, dann zählt es mit und alle sehen es.')}</Hint>
        <View style={[styles.search, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
          <TextInput
            ref={input}
            value={q}
            onChangeText={setQ}
            autoFocus
            placeholder={tr('Was hast du gemacht? z. B. Windeln')}
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel={tr('Was hast du gemacht?')}
            maxLength={80}
            style={[styles.input, { color: theme.text }]}
          />
        </View>

        {members.length > 1 ? (
          <>
            <SectionTitle>{tr('Wer?')}</SectionTitle>
            <Chips scroll options={members.map((m) => ({ key: m.id, label: m.id === me?.id ? tr('Ich') : m.display_name }))} value={who} onChange={setWho} />
          </>
        ) : null}

        {q.trim() ? (
          <ListGroup title={tr('Vorschläge')}>
            {results.map(row)}
            {!exact ? (
              <ListRow
                icon="plus"
                title={tr('«{0}» eintragen', q.trim())}
                hint={tr('Eigener Eintrag, Aufwand mittel')}
                onPress={() => log(q.trim(), 'other', 'm')}
              />
            ) : null}
          </ListGroup>
        ) : (
          <ListGroup title={tr('Oft gebraucht')}>{quick.map(row)}</ListGroup>
        )}

        <Button title={tr('Fertig')} variant="secondary" onPress={() => router.back()} />
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.completionId ? tr('Rückgängig') : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}

const styles = StyleSheet.create({
  search: { borderRadius: 18, borderWidth: 1, paddingHorizontal: Spacing.three, minHeight: 56, justifyContent: 'center' },
  input: { fontSize: 17, paddingVertical: 12, minWidth: 0 },
});

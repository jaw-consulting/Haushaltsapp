import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { tr } from '@/i18n';

import { Toast } from '@/components/controls';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint, Screen, useElevation } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { formatDayShort } from '@/lib/format';
import { searchLibrary } from '@/lib/library';
import { parseQuick, repeatText } from '@/lib/quick-add';
import { supabase } from '@/lib/supabase';
import { CATEGORY_META, categoryLabel, isoDate, type Category, type Effort } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

const EXAMPLES = [tr('Reifen wechseln jeden Oktober'), tr('Bad putzen alle 2 Wochen für Ben'), tr('Abfall rausbringen montags'), tr('Velo flicken morgen')];

/** H7: Schnellerfassung in einer Zeile. Versteht Häufigkeit, Termin und Person ("für Ben"). */
export default function QuickAdd() {
  const theme = useTheme();
  const elevation = useElevation();
  const { household, members, me } = useHousehold();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const today = isoDate(new Date());

  const names = members.map((m) => m.display_name);
  const parsed = parseQuick(text, today, names);
  const person = members.find((m) => m.display_name === parsed.assignee) ?? me;
  // Kategorie und Aufwand aus der Bibliothek übernehmen, wenn der Titel passt
  const match = parsed.title ? searchLibrary(parsed.title, 1)[0] : undefined;
  const category: Category = match?.category ?? 'other';
  const effort: Effort = match?.effort ?? 'm';

  async function save() {
    if (!household || !parsed.title || busy) return;
    setBusy(true);
    const { error } = await supabase.from('tasks').insert({
      household_id: household.id,
      title: parsed.title.slice(0, 80),
      category,
      effort,
      assignment: person ? 'person' : 'open',
      assignee_id: person?.id ?? null,
      rotation_ids: [],
      repeat_unit: parsed.repeat_unit,
      repeat_every: parsed.repeat_every,
      due_on: parsed.due_on,
    });
    setBusy(false);
    if (error) return setToast(friendlyError(error));
    tick();
    setToast(tr('«{0}» erfasst', parsed.title));
    setText('');
    input.current?.focus();
  }
  const hide = useCallback(() => setToast(null), []);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={[styles.box, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            onSubmitEditing={save}
            submitBehavior="submit"
            autoFocus
            returnKeyType="done"
            placeholder={tr('z. B. Reifen wechseln jeden Oktober')}
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel={tr('Neues Ämtli')}
            maxLength={120}
            style={[styles.input, { color: theme.text }]}
          />
        </View>

        {parsed.title ? (
          <Card>
            <View style={styles.preview}>
              <ThemedText style={{ fontSize: 28 }}>{CATEGORY_META[category].icon}</ThemedText>
              <View style={{ flex: 1 }}>
                <ThemedText type="smallBold">{parsed.title}</ThemedText>
                <Hint>
                  {[
                    repeatText(parsed.repeat_unit, parsed.repeat_every),
                    `${parsed.repeat_unit === 'none' ? 'am' : 'ab'} ${formatDayShort(parsed.due_on)}`,
                    person ? (person.id === me?.id ? 'ich' : person.display_name) : 'noch offen',
                    categoryLabel(category),
                  ].join(' · ')}
                </Hint>
              </View>
            </View>
            {parsed.found.length > 0 ? <Hint>{tr('Erkannt: {0}', parsed.found.join(', '))}</Hint> : null}
            <Button title={tr('Erfassen')} icon="plus" onPress={save} loading={busy} />
          </Card>
        ) : (
          <Card>
            <ThemedText type="smallBold">{tr('Schreib einfach, wie du es sagen würdest')}</ThemedText>
            {EXAMPLES.map((e) => (
              <Hint key={e}>{`«${e}»`}</Hint>
            ))}
          </Card>
        )}
        <Button title={tr('Mit allen Optionen erfassen')} variant="ghost" onPress={() => router.replace('/task/edit')} />
      </Screen>
      <Toast message={toast} onHide={hide} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 16, borderWidth: 1, paddingHorizontal: Spacing.three },
  input: { minHeight: 56, fontSize: 18 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});

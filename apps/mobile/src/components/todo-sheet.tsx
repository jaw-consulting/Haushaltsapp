import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Avatar, usePersonFigure } from '@/components/avatar';
import { useHousehold } from '@/providers/household';
import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Hint, ListRow } from '@/components/ui';
import { PageInset, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDayShort } from '@/lib/format';
import { tr } from '@/i18n';
import type { Member } from '@/lib/supabase';
import { Chips } from '@/components/controls';
import {
  choiceOfDue,
  choiceOfRemind,
  dueFromChoice,
  favorHint,
  hasFavor,
  movedRemind,
  remindChoices,
  remindText,
  remindFromChoice,
  TODO_MAX,
  type DueChoice,
  type RemindChoice,
  type Todo,
} from '@/lib/todos';

/** Karte zu einem To-do (spec 26): Text ändern, jemanden um einen Gefallen bitten, löschen. */
export function TodoSheet({
  todo,
  meId,
  helpers,
  nameOf,
  colorOf,
  onClose,
  onRename,
  onPlan,
  onAsk,
  onWithdraw,
  onDecline,
  onDelete,
}: {
  todo: Todo;
  meId?: string;
  /** Personen, die man fragen kann */
  helpers: Member[];
  nameOf: (id: string | null) => string;
  colorOf: (id: string) => string;
  onClose: () => void;
  onRename: (title: string) => void;
  /** spec 29: Datum und Erinnerung setzen (null = ohne) */
  onPlan: (dueOn: string | null, remindAt: string | null) => void;
  onAsk: (memberId: string) => void;
  onWithdraw: () => void;
  onDecline: () => void;
  onDelete: () => void;
}) {
  const { members } = useHousehold();
  const figureOf = usePersonFigure(members);
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [title, setTitle] = useState(todo.title);
  const mine = todo.member_id === meId;
  const waiting = hasFavor(todo);
  const editable = mine && !todo.done_at && !waiting;
  const changed = title.trim() !== todo.title && !!title.trim();
  const status = favorHint(todo, nameOf, meId);
  const save = () => (changed ? onRename(title.trim()) : onClose());
  const due = todo.due_on ?? null;
  const remind: RemindChoice = choiceOfRemind(due, todo.remind_at) ?? 'morning';
  const pickDue = (c: DueChoice) => {
    const next = dueFromChoice(c);
    // Erinnerung bleibt dabei, wandert mit dem Datum mit (R15 E58: nie in die Vergangenheit)
    onPlan(next, next && todo.remind_at ? movedRemind(next, remind) : null);
  };
  const remindLabels: Record<RemindChoice, string> = {
    none: tr('Nein'),
    evening: tr('Am Vorabend, 19 Uhr'),
    morning: tr('Am Tag, 8 Uhr'),
    soon: tr('In 1 Stunde'),
  };
  const remindNow = todo.remind_at ? choiceOfRemind(due, todo.remind_at) : 'none';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} />
        <View accessibilityViewIsModal style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ScrollView style={{ maxHeight: height * 0.8 }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View style={styles.head}>
              <ThemedText type="section" accessibilityRole="header" style={{ flex: 1 }}>
                {mine ? tr('To-do') : tr('Gefallen für {0}', nameOf(todo.member_id))}
              </ThemedText>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} style={styles.close}>
                <Icon name="close" size={22} color={theme.textSecondary} />
              </Pressable>
            </View>

            {editable ? (
              <Field label={tr('Was?')} value={title} onChangeText={setTitle} maxLength={TODO_MAX} returnKeyType="done" onSubmitEditing={save} />
            ) : (
              <ThemedText style={{ fontWeight: 600 }}>{todo.title}</ThemedText>
            )}
            {changed && editable ? <Button title={tr('Speichern')} onPress={save} /> : null}
            {mine && status ? <Hint>{status}</Hint> : null}

            {editable && !changed ? (
              <View style={{ gap: Spacing.two }}>
                <ThemedText style={{ fontWeight: 700, marginTop: Spacing.one }}>{tr('Bis wann?')}</ThemedText>
                <Chips<DueChoice>
                  options={[
                    { key: 'none', label: tr('Ohne') },
                    { key: 'today', label: tr('Heute') },
                    { key: 'tomorrow', label: tr('Morgen') },
                    { key: 'weekend', label: tr('Wochenende') },
                    { key: 'nextweek', label: tr('Nächste Woche') },
                  ]}
                  value={choiceOfDue(due)}
                  onChange={pickDue}
                />
                {due && !choiceOfDue(due) ? <Hint>{formatDayShort(due)}</Hint> : null}
                {due ? (
                  <>
                    <ThemedText style={{ fontWeight: 700 }}>{tr('Erinnern?')}</ThemedText>
                    <Chips<RemindChoice>
                      options={remindChoices(due).map((key) => ({ key, label: remindLabels[key] }))}
                      value={remindNow}
                      onChange={(c) => onPlan(due, remindFromChoice(due, c))}
                    />
                    {todo.remind_at && !remindNow ? <Hint>{remindText(todo.remind_at)}</Hint> : null}
                  </>
                ) : null}
              </View>
            ) : null}

            {editable && !changed && helpers.length > 0 ? (
              <View style={{ gap: Spacing.one }}>
                <ThemedText style={{ fontWeight: 700, marginTop: Spacing.two }}>{tr('Um Gefallen bitten')}</ThemedText>
                <Hint>{tr('Kommst du nicht dazu? Antippen schickt die Bitte. Nur diese Person sieht das To-do.')}</Hint>
                <View style={{ marginHorizontal: -Spacing.three }}>
                  {helpers.map((m) => (
                    <ListRow
                      key={m.id}
                      leading={<Avatar name={m.display_name} color={colorOf(m.id)} emoji={figureOf(m.id)} size={40} />}
                      title={m.display_name}
                      onPress={() => onAsk(m.id)}
                      right={<Icon name="plane" size={20} color={theme.accent} />}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {mine && waiting && !todo.done_at ? <Button title={tr('Bitte zurückziehen')} variant="secondary" onPress={onWithdraw} /> : null}
            {!mine && !todo.done_at ? <Button title={tr('Geht doch nicht')} variant="secondary" onPress={onDecline} /> : null}
            {mine ? <Button title={tr('Löschen')} variant="danger" icon="trash" onPress={onDelete} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: PageInset },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)' },
  card: { width: '100%', maxWidth: 440, borderRadius: Radius.card, overflow: 'hidden' },
  content: { padding: Spacing.three, gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center' },
  close: { width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center', marginRight: -Spacing.two },
});

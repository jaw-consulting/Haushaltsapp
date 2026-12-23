import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Hint, ListRow } from '@/components/ui';
import { PageInset, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import type { Member } from '@/lib/supabase';
import { favorHint, hasFavor, TODO_MAX, type Todo } from '@/lib/todos';

/** Karte zu einem To-do (spec 26): Text ändern, jemanden um einen Gefallen bitten, löschen. */
export function TodoSheet({
  todo,
  meId,
  helpers,
  nameOf,
  colorOf,
  onClose,
  onRename,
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
  onAsk: (memberId: string) => void;
  onWithdraw: () => void;
  onDecline: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [title, setTitle] = useState(todo.title);
  const mine = todo.member_id === meId;
  const waiting = hasFavor(todo);
  const editable = mine && !todo.done_at && !waiting;
  const changed = title.trim() !== todo.title && !!title.trim();
  const status = favorHint(todo, nameOf, meId);
  const save = () => (changed ? onRename(title.trim()) : onClose());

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

            {editable && !changed && helpers.length > 0 ? (
              <View style={{ gap: Spacing.one }}>
                <ThemedText style={{ fontWeight: 700, marginTop: Spacing.two }}>{tr('Um Gefallen bitten')}</ThemedText>
                <Hint>{tr('Kommst du nicht dazu? Antippen schickt die Bitte. Nur diese Person sieht das To-do.')}</Hint>
                <View style={{ marginHorizontal: -Spacing.three }}>
                  {helpers.map((m) => (
                    <ListRow
                      key={m.id}
                      leading={<Avatar name={m.display_name} color={colorOf(m.id)} size={40} />}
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

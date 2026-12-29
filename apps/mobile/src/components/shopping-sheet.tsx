import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field } from '@/components/ui';
import { PageInset, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { itemEdit, ITEM_NOTE_MAX, ITEM_TITLE_MAX, type ItemEdit } from '@/lib/shopping';
import { tr } from '@/i18n';
import type { ShoppingItem } from '@/lib/supabase';

/** Karte zu einem Eintrag der Einkaufsliste (spec 34): umbenennen, Notiz, löschen. */
export function ShoppingSheet({
  item,
  onClose,
  onSave,
  onDelete,
}: {
  item: ShoppingItem;
  onClose: () => void;
  /** Gibt eine Fehlermeldung zurück, dann bleibt die Karte mit dem Getippten offen. */
  onSave: (edit: ItemEdit) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const edit = itemEdit(item, title, note);

  async function run(action: () => Promise<string | null>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const message = await action();
    setBusy(false);
    if (message) setError(message);
    else onClose();
  }
  const save = () => {
    if (edit) run(() => onSave(edit));
    else if (title.trim()) onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} />
        <View accessibilityViewIsModal style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ScrollView style={{ maxHeight: height * 0.8 }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View style={styles.head}>
              <ThemedText type="section" accessibilityRole="header" style={{ flex: 1 }}>
                {tr('Infos zum Produkt')}
              </ThemedText>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} style={styles.close}>
                <Icon name="close" size={22} color={theme.textSecondary} />
              </Pressable>
            </View>
            <Field label={tr('Was?')} value={title} onChangeText={setTitle} maxLength={ITEM_TITLE_MAX} returnKeyType="done" onSubmitEditing={save} />
            <Field
              label={tr('Notiz')}
              value={note}
              onChangeText={setNote}
              maxLength={ITEM_NOTE_MAX}
              placeholder={tr('z. B. Menge, Marke oder Laden')}
              multiline
              style={styles.note}
            />
            <ErrorText>{error}</ErrorText>
            <Button title={tr('Speichern')} onPress={save} disabled={!edit || busy} />
            <Button title={tr('Löschen')} variant="danger" icon="trash" onPress={() => run(onDelete)} disabled={busy} />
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
  note: { minHeight: 84, paddingTop: 12, textAlignVertical: 'top' },
});

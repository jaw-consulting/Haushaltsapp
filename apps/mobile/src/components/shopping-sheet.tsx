import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Chips } from '@/components/controls';
import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint } from '@/components/ui';
import { PageInset, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { itemEdit, ITEM_LINK_MAX, ITEM_NOTE_MAX, ITEM_TITLE_MAX, shopLink, type ItemEdit } from '@/lib/shopping';
import { pickImage, takePhoto, type PickedFile } from '@/lib/upload';
import { tr } from '@/i18n';
import type { ShoppingItem } from '@/lib/supabase';

/** undefined = Foto unverändert, null = entfernen, sonst das neue Bild */
export type PhotoChange = PickedFile | null | undefined;

/** Karte zu einem Eintrag der Einkaufsliste (spec 34): ansehen, umbenennen, Notiz, Foto, Laden oder online, löschen. */
export function ShoppingSheet({
  item,
  photoUrl,
  onClose,
  onSave,
  onDelete,
}: {
  item: ShoppingItem;
  /** Adresse des gespeicherten Fotos */
  photoUrl?: string;
  onClose: () => void;
  /** Gibt eine Fehlermeldung zurück, dann bleibt die Karte mit dem Getippten offen. */
  onSave: (edit: ItemEdit, photo: PhotoChange) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PhotoChange>(undefined);
  const [online, setOnline] = useState(item.online);
  const [linkText, setLinkText] = useState(item.link ?? '');
  const link = shopLink(linkText);
  const edit = link === undefined ? null : itemEdit(item, { title, note, online, link }, photo !== undefined);
  const hasPhoto = photo === undefined ? !!item.photo_path : !!photo;
  const shown = photo ? photo.uri : photoUrl;

  async function choose(source: () => Promise<PickedFile | null>) {
    const f = await source();
    if (f) setPhoto(f);
  }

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
    if (edit) run(() => onSave(edit, photo));
    else if (title.trim() && link !== undefined) onClose();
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
            {hasPhoto ? (
              <View style={{ gap: Spacing.one }}>
                {shown ? (
                  <Image
                    source={{ uri: shown }}
                    style={[styles.photo, { backgroundColor: theme.background }]}
                    resizeMode="contain"
                    accessibilityLabel={tr('Foto von {0}', item.title)}
                  />
                ) : null}
                {/* Ein nie gespeichertes Bild einfach verwerfen */}
                <Button title={tr('Foto entfernen')} variant="ghost" onPress={() => setPhoto(item.photo_path ? null : undefined)} />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                <View style={{ flex: 1 }}>
                  <Button title={tr('Fotografieren')} variant="secondary" onPress={() => choose(takePhoto)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button title={tr('Bild wählen')} variant="secondary" onPress={() => choose(pickImage)} />
                </View>
              </View>
            )}
            {/* Eigene Listen (Baumarkt …) bleiben, wie sie sind */}
            {item.list_id ? null : (
              <Chips<'shop' | 'online'>
                options={[
                  { key: 'shop', label: tr('Im Laden') },
                  { key: 'online', label: tr('Online') },
                ]}
                value={online ? 'online' : 'shop'}
                onChange={(k) => setOnline(k === 'online')}
              />
            )}
            {online || item.link ? (
              <>
                <Field
                  label={tr('Link zum Shop')}
                  value={linkText}
                  onChangeText={setLinkText}
                  maxLength={ITEM_LINK_MAX}
                  placeholder="digitec.ch/…"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                />
                {link === undefined ? <Hint>{tr('Das ist noch kein ganzer Link. Am besten im Shop kopieren und hier einfügen.')}</Hint> : null}
                {link ? <Button title={tr('Im Shop öffnen')} variant="secondary" onPress={() => Linking.openURL(link)} /> : null}
              </>
            ) : null}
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
  photo: { width: '100%', height: 220, borderRadius: Radius.card },
  note: { minHeight: 84, paddingTop: 12, textAlignVertical: 'top' },
});

import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { tr } from '@/i18n';

import { Avatar, usePersonColor } from '@/components/avatar';
import { SectionTitle, Toast } from '@/components/controls';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Hint, ListGroup, ListRow, Screen, useElevation } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { searchLibrary, type LibraryTemplate } from '@/lib/library';
import { supabase } from '@/lib/supabase';
import { CATEGORY_META, type Category, type Effort } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

/** Schnellwahl, bevor man tippt: kleine Dinge, die sonst niemand sieht. */
const QUICK = [tr('Bett gemacht'), tr('Znüni vorbereitet'), tr('Geschirr abgewaschen'), tr('Kinder ins Bett gebracht'), tr('Einkauf erledigt')];
const STAR_QUICK = [tr('Zimmer ohne Aufforderung aufgeräumt'), tr('Beim Kochen geholfen'), tr('Lieb mit Geschwistern gespielt')];

/**
 * spec 16, T1-T6: Danke sagen in zwei bis drei Tipps (Person, Sache, senden).
 * Kind gewählt: Stern schenken mit Grund. Mit ?completion=…: Danke für schon Abgehaktes (Bonus).
 */
export default function ThanksScreen() {
  const params = useLocalSearchParams<{ to?: string; completion?: string; title?: string }>();
  const theme = useTheme();
  const elevation = useElevation();
  const { household, members, me } = useHousehold();
  const others = members.filter((m) => m.id !== me?.id);
  const colorOf = usePersonColor(members);
  const [to, setTo] = useState<string | null>(params.to ?? (others.length === 1 ? others[0].id : null));
  const [q, setQ] = useState(params.title ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; id?: string; star?: boolean } | null>(null);
  const hide = useCallback(() => setToast(null), []);

  const person = members.find((m) => m.id === to);
  const kid = !!person && !person.user_id;
  const bonus = !!params.completion;

  async function send(title: string, category: Category = 'other', effort: Effort = 's'): Promise<boolean> {
    if (!household || !person || busy) return false;
    setBusy(true);
    const { data, error } = kid
      ? await supabase.rpc('gift_star', { p_kid_id: person.id, p_reason: title })
      : await supabase.rpc('send_thanks', {
          p_household_id: household.id,
          p_to_member_id: person.id,
          p_title: bonus ? null : title,
          p_category: category,
          p_effort: effort,
          p_note: note.trim() && note.trim() !== title ? note.trim() : null,
          p_completion_id: params.completion ?? null,
        });
    setBusy(false);
    if (error) {
      setToast({ message: friendlyError(error) });
      return false;
    }
    tick();
    setQ('');
    setNote('');
    setToast({
      message: kid ? tr('Stern für {0} verschenkt', person.display_name) : tr('Danke an {0} gesendet', person.display_name),
      id: kid ? undefined : (data as string),
    });
    if (bonus) setTimeout(() => goBack(), 1800);
    return true;
  }

  /** K3: Getippter Text wird gesendet, nicht nur als Vorschlag angezeigt. */
  function typed(): { title: string; category?: Category; effort?: Effort } | null {
    const text = q.trim() || (!kid ? note.trim() : '');
    if (!text) return null;
    const match = kid ? undefined : searchLibrary(text, 5).find((r) => r.title.toLowerCase() === text.toLowerCase());
    return match ? { title: match.title, category: match.category, effort: match.effort } : { title: text };
  }
  function sendTyped() {
    const t = typed();
    return t ? send(t.title, t.category, t.effort) : Promise.resolve(false);
  }
  async function done() {
    // Steht noch etwas im Feld, wird es zuerst gesendet, sonst ginge der Dank verloren
    if (!bonus && person && typed()) {
      const ok = await sendTyped();
      if (!ok) return;
      setTimeout(() => goBack(), 900);
      return;
    }
    goBack();
  }

  async function undo() {
    if (!toast?.id) return;
    const { error } = await supabase.rpc('undo_thanks', { p_thanks_id: toast.id });
    setToast(error ? { message: friendlyError(error) } : null);
  }

  const results = q.trim() ? searchLibrary(q, 5) : [];
  const exact = results.some((r) => r.title.toLowerCase() === q.trim().toLowerCase());
  const row = (t: LibraryTemplate) => (
    <ListRow
      key={t.id}
      emoji={CATEGORY_META[t.category].icon}
      title={t.title}
      onPress={() => send(t.title, t.category, t.effort)}
      right={<ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('Danke')}</ThemedText>}
    />
  );
  const freeRow = (title: string, key = title) => (
    <ListRow
      key={key}
      emoji={kid ? '⭐' : '💚'}
      title={title}
      onPress={() => send(title)}
      right={<ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{kid ? tr('Stern') : tr('Danke')}</ThemedText>}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {others.length > 1 && !bonus ? (
          <>
            <SectionTitle>{tr('Wem?')}</SectionTitle>
            {/* Personen gross als Avatare statt kleiner Chips: ein Tipp, klar wer gemeint ist */}
            <View style={styles.people}>
              {others.map((m) => {
                const on = m.id === to;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setTo(m.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    accessibilityLabel={m.user_id ? m.display_name : tr('{0}, Kind', m.display_name)}
                    style={({ pressed }) => [styles.person, { opacity: pressed ? 0.7 : 1 }]}
                  >
                    <View style={{ opacity: on || !to ? 1 : 0.45 }}>
                      <Avatar name={m.display_name} color={colorOf(m.id)} size={60} ring={on ? theme.accent : undefined} />
                    </View>
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {m.user_id ? m.display_name : `${m.display_name} ⭐`}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {bonus ? (
          <>
            <Hint>{tr('{0} hat «{1}» erledigt. Ein Danke gibt 5 XP extra.', person?.display_name ?? '', params.title ?? '')}</Hint>
            <Field label={tr('Nachricht (optional)')} value={note} onChangeText={setNote} maxLength={140} placeholder={tr('z. B. Merci!')} />
            <Button title={tr('Danke senden')} onPress={() => send(params.title ?? '')} disabled={busy || !person} />
          </>
        ) : !person ? null : (
          <>
            {kid ? <Hint>{tr('Für Kinder gibt es Sterne statt Danke. Höchstens 3 pro Tag.')}</Hint> : null}
            <View style={[styles.search, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={kid ? tr('Wofür? z. B. Zimmer aufgeräumt') : tr('Wofür? z. B. Bett gemacht')}
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel={tr('Wofür?')}
                maxLength={80}
                returnKeyType="send"
                onSubmitEditing={() => void sendTyped()}
                style={[styles.input, { color: theme.text }]}
              />
            </View>
            {!kid ? (
              <Field label={tr('Nachricht (optional)')} value={note} onChangeText={setNote} maxLength={140} placeholder={tr('z. B. Merci!')} />
            ) : null}
            {q.trim() ? (
              <Button title={kid ? tr('Stern schenken') : tr('Danke senden')} onPress={() => void sendTyped()} disabled={busy} />
            ) : null}
            {q.trim() ? (
              <ListGroup title={tr('Vorschläge')}>
                {kid ? null : results.map(row)}
                {kid || !exact ? freeRow(q.trim(), 'free') : null}
              </ListGroup>
            ) : (
              <ListGroup title={tr('Oft gedankt')}>{(kid ? STAR_QUICK : QUICK).map((t) => freeRow(t))}</ListGroup>
            )}
          </>
        )}
        {person ? <Button title={tr('Fertig')} variant="secondary" onPress={() => void done()} disabled={busy} /> : null}
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.id ? tr('Rückgängig') : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}

const styles = StyleSheet.create({
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.four, paddingVertical: Spacing.two },
  person: { alignItems: 'center', gap: 6, minWidth: 72 },
  search: { borderRadius: 18, borderWidth: 1, paddingHorizontal: Spacing.three, minHeight: 56, justifyContent: 'center' },
  input: { fontSize: 17, paddingVertical: 12, minWidth: 0 },
});

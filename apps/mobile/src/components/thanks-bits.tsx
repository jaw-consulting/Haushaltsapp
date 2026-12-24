import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Hint, ListGroup } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { THANKS_COLUMNS, thanksEmoji, thanksLine, type ThanksRow } from '@/lib/thanks';
import { useHousehold } from '@/providers/household';

export function useThanks() {
  return useLive<ThanksRow>('thanks', THANKS_COLUMNS, (q) => q.order('created_at', { ascending: false }).limit(40));
}

/**
 * spec 17 V1: schmale Danke-Zeile auf dem Dashboard, nur wenn es in den letzten 24 Stunden ein Danke gab.
 * Zeigt das neuste (an mich zuerst) mit "Das war nicht ich", oder ein zurückgegebenes eigenes zum Neu-Zuordnen.
 */
export function ThanksLine({ thanks, onChanged }: { thanks: ReturnType<typeof useThanks>; onChanged?: () => void }) {
  const theme = useTheme();
  const { members, me } = useHousehold();
  const [dayAgo] = useState(() => new Date(Date.now() - 86400e3).toISOString());
  const [hidden, setHidden] = useState<string | null>(null);
  const returned = thanks.rows.find((t) => t.rejected_at && t.member_id === me?.id && t.rejected_at > dayAgo);
  // D18: den eigenen Dank kennt man schon, er gehört nicht auf den eigenen Start
  const fresh = thanks.rows.filter((t) => !t.rejected_at && t.created_at > dayAgo && t.id !== hidden && t.member_id !== me?.id);
  const t = fresh.find((x) => x.to_member_id === me?.id) ?? fresh[0];

  async function reject(id: string) {
    setHidden(id);
    await supabase.rpc('reject_thanks', { p_thanks_id: id });
    thanks.reload();
    onChanged?.();
  }

  if (returned) {
    return (
      <View style={[styles.line, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <ThemedText>↩️</ThemedText>
        <ThemedText style={{ flex: 1 }} numberOfLines={2}>
          {tr('{0}: «{1}» war jemand anderes', members.find((m) => m.id === returned.to_member_id)?.display_name ?? '', returned.title ?? '')}
        </ThemedText>
        <Pressable onPress={() => router.push({ pathname: '/thanks', params: { title: returned.title ?? '' } })} accessibilityRole="button" hitSlop={8}>
          <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('Neu zuordnen')}</ThemedText>
        </Pressable>
      </View>
    );
  }
  if (!t) return null;
  const forMe = t.to_member_id === me?.id && (t.kind === 'thanks' || t.kind === 'bonus');
  return (
    <View style={[styles.line, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
      <ThemedText>{thanksEmoji(t.kind)}</ThemedText>
      <ThemedText style={{ flex: 1 }} numberOfLines={3}>
        {thanksLine(t, members, me?.id) + (t.note ? ` «${t.note}»` : '')}
      </ThemedText>
      {forMe ? (
        <Pressable onPress={() => reject(t.id)} accessibilityRole="button" accessibilityLabel={tr('Das war nicht ich')} hitSlop={8}>
          <ThemedText style={{ color: theme.textSecondary, fontSize: 14 }}>{tr('Nicht ich')}</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** T7: Danke-Wand auf "Heute". T5: "Das war nicht ich" für Empfangenes, neu zuordnen für Zurückgegebenes. */
export function ThanksWall({ thanks, onChanged }: { thanks: ReturnType<typeof useThanks>; onChanged?: () => void }) {
  const theme = useTheme();
  const { members, me } = useHousehold();
  const [error, setError] = useState<string | null>(null);
  const [dayAgo] = useState(() => new Date(Date.now() - 86400e3).toISOString());
  const shown = thanks.rows.filter((t) => !t.rejected_at).slice(0, 4);
  // eigene Danke, die zurückgegeben wurden: einmal zeigen, damit man es richtig zuordnen kann
  const returned = thanks.rows.filter((t) => t.rejected_at && t.member_id === me?.id && t.rejected_at > dayAgo).slice(0, 2);

  async function reject(t: ThanksRow) {
    const { error } = await supabase.rpc('reject_thanks', { p_thanks_id: t.id });
    setError(error ? friendlyError(error) : null);
    if (error) return;
    thanks.reload();
    onChanged?.();
  }

  return (
    <View>
      <SectionTitle
        right={
          <Pressable onPress={() => router.push('/thanks')} accessibilityRole="button" accessibilityLabel={tr('Jemandem danken')} hitSlop={8}>
            <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('💚 Danke sagen')}</ThemedText>
          </Pressable>
        }>
        {tr('Danke-Wand')}
      </SectionTitle>
      {error ? <Hint>{error}</Hint> : null}
      <ListGroup>
        {shown.length === 0 && returned.length === 0 ? (
          <View style={styles.row}>
            <Hint>{tr('Noch kein Danke. Wer hat heute etwas Kleines gemacht, das niemand sieht?')}</Hint>
          </View>
        ) : null}
        {returned.map((t) => (
          <View key={t.id} style={styles.row}>
            <ThemedText style={{ fontSize: 20 }}>↩️</ThemedText>
            <View style={{ flex: 1 }}>
              <ThemedText numberOfLines={2}>
                {tr('{0}: «{1}» war jemand anderes', members.find((m) => m.id === t.to_member_id)?.display_name ?? '', t.title ?? '')}
              </ThemedText>
            </View>
            <Pressable
              onPress={() => router.push({ pathname: '/thanks', params: { title: t.title ?? '' } })}
              accessibilityRole="button"
              hitSlop={8}>
              <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('Neu zuordnen')}</ThemedText>
            </Pressable>
          </View>
        ))}
        {shown.map((t) => {
          const forMe = t.to_member_id === me?.id && (t.kind === 'thanks' || t.kind === 'bonus') && t.created_at > dayAgo;
          return (
            <View key={t.id} style={styles.row}>
              <ThemedText style={{ fontSize: 20 }}>{thanksEmoji(t.kind)}</ThemedText>
              <View style={{ flex: 1 }}>
                <ThemedText numberOfLines={2}>{thanksLine(t, members, me?.id)}</ThemedText>
                {t.note ? <Hint>{`«${t.note}»`}</Hint> : null}
              </View>
              {forMe ? (
                <Pressable onPress={() => reject(t)} accessibilityRole="button" accessibilityLabel={tr('Das war nicht ich')} hitSlop={8}>
                  <ThemedText style={{ color: theme.textSecondary, fontSize: 14 }}>{tr('Nicht ich')}</ThemedText>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </ListGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});

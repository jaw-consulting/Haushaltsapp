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
                  <ThemedText style={{ color: theme.textSecondary, fontSize: 14 }}>{tr('Das war nicht ich')}</ThemedText>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});

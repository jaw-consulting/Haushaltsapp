import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Hint, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { ADULT_FIGURES } from '@/lib/figures';
import { PETS } from '@/lib/pets';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** Richtung A (Testkunden 29.12.): auch Erwachsene haben eine Figur statt nur einer Initiale. Ohne neue Spalte: members.avatar. */
const CHOICES = [...new Set<string>([...ADULT_FIGURES, ...PETS.map((p) => p.emoji), '🐙', '🦄', '🐝'])];

export default function Figure() {
  const theme = useTheme();
  const { members, me, refresh } = useHousehold();
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  const [error, setError] = useState<string | null>(null);
  const current = figureOf(me?.id);

  async function pick(emoji: string) {
    if (!me) return;
    setError(null);
    const { error: e } = await supabase.rpc('set_member_avatar', { p_member_id: me.id, p_avatar: emoji });
    if (e) return setError(friendlyError(e));
    await refresh();
    if (router.canGoBack()) router.back();
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: Spacing.two }}>
        {me ? <Avatar name={me.display_name} color={colorOf(me.id)} emoji={current} size={96} /> : null}
        <Hint>{tr('So sehen dich die anderen in der App.')}</Hint>
      </View>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={tr('Deine Figur')}>
        {CHOICES.map((e) => {
          const on = e === current;
          return (
            <Pressable
              key={e}
              onPress={() => pick(e)}
              accessibilityRole="radio"
              accessibilityLabel={e}
              aria-checked={on}
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: on ? theme.accentSoft : theme.backgroundElement, borderColor: on ? theme.accent : theme.border, transform: [{ scale: pressed ? 0.94 : 1 }] },
              ]}>
              <ThemedText style={styles.emoji}>{e}</ThemedText>
            </Pressable>
          );
        })}
      </View>
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center' },
  tile: { width: 72, height: 72, borderRadius: Radius.card, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 38, lineHeight: 46 },
});

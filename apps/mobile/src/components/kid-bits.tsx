import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { ThemedText } from '@/components/themed-text';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { avatarOf, CLAIM_COLUMNS, KID_COLUMNS, REWARD_COLUMNS, type Kid, type KidClaim, type KidReward, type KidStars, type SolvedRiddle } from '@/lib/kids';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** Kinder (Personen ohne Login), Meldungen der letzten 30 Tage, Belohnungen und Sterne. */
export function useKids() {
  const { household } = useHousehold();
  const [since] = useState(() => new Date(Date.now() - 30 * 86_400_000).toISOString());
  const members = useLive<Kid>('members', KID_COLUMNS, (q) => q.is('user_id', null).order('created_at'));
  // Nutzertest R9 E30: Erwachsene ohne Handy sind keine Kinder
  const kids = useMemo(() => members.rows.filter((k) => !k.is_adult), [members.rows]);
  const claims = useLive<KidClaim>('kid_claims', CLAIM_COLUMNS, (q) =>
    q.gte('claimed_at', since).order('claimed_at', { ascending: false }),
  );
  const rewards = useLive<KidReward>('kid_rewards', REWARD_COLUMNS, (q) => q.is('archived_at', null).order('stars'));
  const redemptions = useLive<{ id: string }>('reward_redemptions', 'id', (q) => q.order('redeemed_at', { ascending: false }).limit(50));
  const riddles = useLive<SolvedRiddle>('reward_riddles', 'reward_id, member_id');
  const [stars, setStars] = useState<KidStars[]>([]);
  const key = `${claims.rows.map((c) => c.id + (c.confirmed_at ?? '') + (c.rejected_at ?? '')).join()}|${redemptions.rows.length}`;
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!household) return;
    let alive = true;
    supabase.rpc('kid_stars', { p_household_id: household.id }).then(({ data }) => alive && setStars((data as KidStars[]) ?? []));
    return () => {
      alive = false;
    };
  }, [household, key, tick]);

  return {
    kids,
    kidsLoading: members.loading,
    claims: claims.rows,
    rewards: rewards.rows,
    stars,
    solved: riddles.rows,
    reload: () => {
      members.reload();
      claims.reload();
      rewards.reload();
      redemptions.reload();
      riddles.reload();
      setTick((t) => t + 1);
    },
  };
}

export function KidAvatar({ kid, size = 64 }: { kid: Pick<Kid, 'avatar' | 'display_name'>; size?: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.accentSoft }]}>
      <ThemedText style={{ fontSize: size * 0.55, lineHeight: size * 0.75 }}>{avatarOf(kid)}</ThemedText>
    </View>
  );
}

export function StarCount({ value, size = 22 }: { value: number; size?: number }) {
  return (
    <ThemedText style={{ fontSize: size, lineHeight: size * 1.3, fontWeight: 800 }} accessibilityLabel={tr('{0} Sterne', value)}>
      {`⭐ ${value}`}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
});

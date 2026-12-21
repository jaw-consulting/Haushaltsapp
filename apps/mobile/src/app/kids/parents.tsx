import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { KidAvatar, StarCount, useKids } from '@/components/kid-bits';
import { ParentGate } from '@/components/parent-gate';
import { parentOk } from '@/lib/kid-lock';
import { Chips, SectionTitle, Toast } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { AVATARS, balance, openClaims, REWARD_IDEAS, rewardsFor } from '@/lib/kids';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** H6 für Eltern: Meldungen bestätigen, Belohnungen festlegen und einlösen, Bild des Kindes wählen. */
export default function KidsParents() {
  // K2: Kinder dürfen ihre eigenen Sterne nicht bestätigen
  const [unlocked, setUnlocked] = useState(() => parentOk());
  if (!unlocked)
    return (
      <Screen>
        <ParentGate onPass={() => setUnlocked(true)} />
      </Screen>
    );
  return <KidsParentsInner />;
}

function KidsParentsInner() {
  const theme = useTheme();
  const { household } = useHousehold();
  const { kids, claims, rewards, stars, reload } = useKids();
  const titles = useLive<{ id: string; title: string }>(
    'tasks',
    'id, title',
    (q) =>
      q.in(
        'id',
        claims.map((c) => c.task_id),
      ),
    [claims.map((c) => c.task_id).join()],
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('🎁');
  const [cost, setCost] = useState('10');
  const [forKid, setForKid] = useState<string>('all');
  const [avatarFor, setAvatarFor] = useState<string | null>(null);
  if (!household) return null;
  const waiting = openClaims(claims);
  const kidName = (id: string) => kids.find((k) => k.id === id)?.display_name ?? tr('Kind');
  const taskTitle = (id: string) => titles.rows.find((t) => t.id === id)?.title ?? tr('Ämtli');

  async function decide(id: string, ok: boolean) {
    const { error: e } = await supabase.rpc('confirm_kid_claim', { p_claim_id: id, p_ok: ok });
    setMessage(e ? friendlyError(e) : ok ? tr('Bestätigt, Sterne gutgeschrieben') : tr('Nicht gezählt'));
    reload();
  }

  async function addReward(r?: { title: string; emoji: string; stars: number }) {
    setError(null);
    const n = r ? r.stars : Number(cost);
    if (!Number.isInteger(n) || n < 1 || n > 500) return setError(tr('Bitte 1 bis 500 Sterne angeben.'));
    const { error: e } = await supabase.from('kid_rewards').insert({
      household_id: household!.id,
      member_id: forKid === 'all' ? null : forKid,
      title: (r?.title ?? title).trim(),
      emoji: r?.emoji ?? emoji,
      stars: n,
    });
    if (e) return setError(friendlyError(e));
    setTitle('');
    reload();
  }

  async function redeem(rewardId: string, kidId: string) {
    const { error: e } = await supabase.rpc('redeem_reward', { p_reward_id: rewardId, p_member_id: kidId });
    setMessage(e ? friendlyError(e) : tr('Eingelöst. Viel Spass!'));
    reload();
  }

  async function archive(id: string) {
    await supabase.from('kid_rewards').update({ archived_at: new Date().toISOString() }).eq('id', id);
    reload();
  }

  async function setAvatar(kidId: string, a: string) {
    const { error: e } = await supabase.rpc('set_member_avatar', { p_member_id: kidId, p_avatar: a });
    if (e) setMessage(friendlyError(e));
    setAvatarFor(null);
    reload();
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: tr('Für Eltern') }} />
      <Screen>
        <SectionTitle>{tr('Zu bestätigen ({0})', waiting.length)}</SectionTitle>
        {waiting.length === 0 ? (
          <Hint>{tr('Wenn ein Kind ein Ämtli als fertig meldet, bestätigst du es hier. Erst dann gibt es Sterne.')}</Hint>
        ) : null}
        {waiting.map((c) => (
          <Card key={c.id}>
            <ThemedText type="smallBold">{`${kidName(c.member_id)}: ${taskTitle(c.task_id)}`}</ThemedText>
            <Hint>{tr('{0} · gemeldet {1}', '⭐'.repeat(c.stars), formatDateTime(c.claimed_at))}</Hint>
            <View style={{ flexDirection: 'row', gap: Spacing.two }}>
              <Button title={tr('Bestätigen')} icon="check" onPress={() => decide(c.id, true)} />
              <Button title={tr('Noch nicht')} variant="secondary" onPress={() => decide(c.id, false)} />
            </View>
          </Card>
        ))}

        <SectionTitle>{tr('Sterne und Belohnungen')}</SectionTitle>
        {kids.map((k) => {
          const { have } = balance(stars, k.id);
          const goals = rewardsFor(rewards, k.id, have);
          return (
            <Card key={k.id}>
              <View style={styles.kidHead}>
                <Pressable
                  onPress={() => setAvatarFor(avatarFor === k.id ? null : k.id)}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Bild für {0} wählen', k.display_name)}>
                  <KidAvatar kid={k} size={52} />
                </Pressable>
                <ThemedText type="smallBold" style={{ flex: 1 }}>
                  {k.display_name}
                </ThemedText>
                <StarCount value={have} />
              </View>
              {avatarFor === k.id ? (
                <View style={styles.avatars}>
                  {AVATARS.map((a) => (
                    <Pressable
                      key={a}
                      onPress={() => setAvatar(k.id, a)}
                      accessibilityRole="button"
                      accessibilityLabel={tr('Bild {0}', a)}
                      style={[styles.avatarPick, { backgroundColor: theme.backgroundSelected }]}>
                      <ThemedText style={{ fontSize: 26, lineHeight: 34 }}>{a}</ThemedText>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {goals.map(({ reward, ready }) => (
                <View key={reward.id} style={styles.rewardRow}>
                  <ThemedText style={{ flex: 1 }}>{`${reward.emoji ?? '🎁'} ${reward.title} · ${reward.stars} ⭐`}</ThemedText>
                  {ready ? <Button title={tr('Einlösen')} variant="secondary" onPress={() => redeem(reward.id, k.id)} /> : null}
                </View>
              ))}
            </Card>
          );
        })}

        <SectionTitle>{tr('Neue Belohnung')}</SectionTitle>
        {rewards.length === 0 ? (
          <Chips
            options={REWARD_IDEAS.map((r) => ({ key: r.title, label: `${r.emoji} ${r.title} (${r.stars})` }))}
            value={null}
            onChange={(t) => addReward(REWARD_IDEAS.find((r) => r.title === t))}
          />
        ) : null}
        <Field label={tr('Belohnung')} value={title} onChangeText={setTitle} placeholder={tr('z. B. Glace essen gehen')} maxLength={60} />
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}>
            <Field label={tr('Sterne')} value={cost} onChangeText={setCost} keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={tr('Bild')} value={emoji} onChangeText={setEmoji} maxLength={4} />
          </View>
        </View>
        {kids.length > 1 ? (
          <Chips
            options={[{ key: 'all', label: tr('Für alle Kinder') }, ...kids.map((k) => ({ key: k.id, label: k.display_name }))]}
            value={forKid}
            onChange={setForKid}
          />
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button title={tr('Belohnung hinzufügen')} onPress={() => addReward()} disabled={!title.trim()} />

        {rewards.length > 0 ? (
          <>
            <SectionTitle>{tr('Alle Belohnungen')}</SectionTitle>
            {rewards.map((r) => (
              <View key={r.id} style={styles.rewardRow}>
                <ThemedText
                  style={{
                    flex: 1,
                  }}>{`${r.emoji ?? '🎁'} ${r.title} · ${r.stars} ⭐${r.member_id ? ` · ${kidName(r.member_id)}` : ''}`}</ThemedText>
                <Button title={tr('Entfernen')} variant="ghost" onPress={() => archive(r.id)} />
              </View>
            ))}
          </>
        ) : null}
        <View style={{ height: 60 }} />
      </Screen>
      <Toast message={message} onHide={() => setMessage(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  kidHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  avatars: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  avatarPick: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  rewardRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
});

import { XP_PER_POINT } from '@/lib/xp';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { useTeam, type TeamGoal } from '@/components/team-bits';
import { Button, ErrorText, Field, Hint, Loading, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { REWARD_IDEAS } from '@/lib/team';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

/** E-B: gemeinsames Wochenziel und Belohnung festlegen. */
export default function TeamScreen() {
  const team = useTeam();
  if (team.loading) return <Loading />;
  return <TeamForm goal={team.goal} suggested={team.target} />;
}

function TeamForm({ goal, suggested }: { goal: TeamGoal | null; suggested: number }) {
  const { household } = useHousehold();
  const [points, setPoints] = useState(String((goal?.weekly_points ?? suggested) * XP_PER_POINT));
  const [reward, setReward] = useState(goal?.reward ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(points);
  // spec 17 V8: das Ziel zählt in XP (gespeichert intern als Aufwand-Einheiten, 1 = 10 XP)
  const valid = Number.isInteger(n) && n >= 10 && n <= 10000;

  async function save() {
    if (!household || !valid) return;
    setBusy(true);
    const { error } = await supabase
      .from('team_goals')
      .upsert({ household_id: household.id, weekly_points: Math.max(1, Math.round(n / XP_PER_POINT)), reward: reward.trim() || null }, { onConflict: 'household_id' });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Gemeinsames Ziel') }} />
      <Hint>
        {tr('Ihr spielt als Team, nicht gegeneinander. Erreicht ihr das Wochenziel, gibt es die Belohnung für alle. Klein 10, mittel 20, gross 30 XP.')}
      </Hint>
      <Field label={tr('XP pro Woche')} value={points} onChangeText={(v) => setPoints(v.replace(/[^\d]/g, ''))} keyboardType="number-pad" />
      <Hint>{tr('Vorschlag aus euren letzten Wochen: {0} XP.', suggested * XP_PER_POINT)}</Hint>
      <SectionTitle>{tr('Belohnung')}</SectionTitle>
      <Chips options={REWARD_IDEAS.map((r) => ({ key: r, label: r }))} value={reward} onChange={setReward} />
      <Field label={tr('Oder eigene Idee')} value={reward} onChangeText={setReward} maxLength={80} placeholder={tr('z. B. Pizza-Abend')} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!valid} />
    </Screen>
  );
}

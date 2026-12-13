import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { useTeam, type TeamGoal } from '@/components/team-bits';
import { Button, ErrorText, Field, Hint, Loading, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { REWARD_IDEAS } from '@/lib/team';
import { useHousehold } from '@/providers/household';

/** E-B: gemeinsames Wochenziel und Belohnung festlegen. */
export default function TeamScreen() {
  const team = useTeam();
  if (team.loading) return <Loading />;
  return <TeamForm goal={team.goal} suggested={team.target} />;
}

function TeamForm({ goal, suggested }: { goal: TeamGoal | null; suggested: number }) {
  const { household } = useHousehold();
  const [points, setPoints] = useState(String(goal?.weekly_points ?? suggested));
  const [reward, setReward] = useState(goal?.reward ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(points);
  const valid = Number.isInteger(n) && n >= 1 && n <= 1000;

  async function save() {
    if (!household || !valid) return;
    setBusy(true);
    const { error } = await supabase
      .from('team_goals')
      .upsert({ household_id: household.id, weekly_points: n, reward: reward.trim() || null }, { onConflict: 'household_id' });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Gemeinsames Ziel') }} />
      <Hint>
        {tr('Ihr spielt als Team, nicht gegeneinander. Erreicht ihr das Wochenziel, gibt es die Belohnung für alle. Klein 1, mittel 2, gross 3 Punkte.')}
      </Hint>
      <Field label={tr('Punkte pro Woche')} value={points} onChangeText={(v) => setPoints(v.replace(/[^\d]/g, ''))} keyboardType="number-pad" />
      <Hint>{tr('Vorschlag aus euren letzten Wochen: {0} Punkte.', suggested)}</Hint>
      <SectionTitle>{tr('Belohnung')}</SectionTitle>
      <Chips options={REWARD_IDEAS.map((r) => ({ key: r, label: r }))} value={reward} onChange={setReward} />
      <Field label={tr('Oder eigene Idee')} value={reward} onChangeText={setReward} maxLength={80} placeholder={tr('z. B. Pizza-Abend')} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={!valid} />
    </Screen>
  );
}

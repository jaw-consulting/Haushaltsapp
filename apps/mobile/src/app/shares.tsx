import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { ProposalCard, useOpenProposal } from '@/components/share-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { sharePercents, weightFromDaysHome } from '@/lib/templates';
import { useHousehold } from '@/providers/household';

const DAYS = ['0', '1', '2', '3', '4', '5', '6', '7'].map((d) => ({ key: d, label: d }));
const WEIGHTS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map((w) => ({ key: w, label: w }));

/**
 * F5: Zielanteil pro erwachsener Person. Wer öfter zuhause ist, übernimmt mehr.
 * Änderungen sind ein Vorschlag, der erst gilt, wenn alle anderen Erwachsenen zustimmen.
 */
export default function Shares() {
  const { household, members, me, refresh } = useHousehold();
  const adults = useMemo(() => members.filter((m) => m.user_id), [members]);
  const { proposal, reload } = useOpenProposal();
  // Entwurf: nur geänderte Werte, sonst gilt der aktuelle Anteil
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [days, setDays] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const weights = useMemo(() => Object.fromEntries(adults.map((m) => [m.id, edits[m.id] ?? Math.max(1, m.share_weight)])), [adults, edits]);

  const current = sharePercents(adults.map((m) => m.share_weight));
  const draft = sharePercents(adults.map((m) => weights[m.id] ?? 1));
  const changed = adults.some((m) => (weights[m.id] ?? 1) !== m.share_weight);

  function suggest() {
    setEdits(Object.fromEntries(adults.map((m) => [m.id, weightFromDaysHome(days[m.id] ?? 0)])));
  }

  async function propose() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('propose_shares', { p_household_id: household.id, p_weights: weights });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await Promise.all([refresh(), reload()]);
    setEdits({});
    setSent(adults.length > 1 ? tr('Vorschlag gesendet. Er gilt, sobald die anderen zustimmen.') : tr('Gespeichert.'));
  }

  if (!household || !me) return null;

  return (
    <Screen>
      <Hint>{tr('Wer öfter zuhause ist, übernimmt mehr. Der Zielanteil bestimmt, was in der Statistik als fair gilt. Abwesenheiten rechnet die App selbst heraus.')}</Hint>

      {proposal ? <ProposalCard proposal={proposal} onDone={reload} /> : null}

      <Card>
        <ThemedText type="smallBold">{tr('Gilt jetzt')}</ThemedText>
        {adults.map((m, i) => (
          <View key={m.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <ThemedText>{m.display_name}</ThemedText>
            <ThemedText>{`${current[i]} %`}</ThemedText>
          </View>
        ))}
      </Card>

      {adults.length < 2 ? (
        <Hint>{tr('Sobald eine zweite erwachsene Person dabei ist, könnt ihr hier den Anteil festlegen.')}</Hint>
      ) : (
        <>
          <SectionTitle>{tr('Hilfe: Tage pro Woche tagsüber zuhause')}</SectionTitle>
          {adults.map((m) => (
            <View key={m.id} style={{ gap: Spacing.one }}>
              <ThemedText>{m.display_name}</ThemedText>
              <Chips scroll options={DAYS} value={String(days[m.id] ?? '')} onChange={(k) => setDays((d) => ({ ...d, [m.id]: Number(k) }))} />
            </View>
          ))}
          <Button title={tr('Vorschlag berechnen')} variant="secondary" onPress={suggest} disabled={adults.some((m) => days[m.id] === undefined)} />

          <SectionTitle>{tr('Neuer Zielanteil')}</SectionTitle>
          <Hint>{tr('Teile pro Person: 2 und 1 heisst zwei Drittel und ein Drittel.')}</Hint>
          {adults.map((m, i) => (
            <View key={m.id} style={{ gap: Spacing.one }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText>{m.display_name}</ThemedText>
                <ThemedText type="smallBold">{`${draft[i]} %`}</ThemedText>
              </View>
              <Chips scroll options={WEIGHTS} value={String(weights[m.id] ?? 1)} onChange={(k) => setEdits((w) => ({ ...w, [m.id]: Number(k) }))} />
            </View>
          ))}
          <ErrorText>{error}</ErrorText>
          {sent ? <Hint>{sent}</Hint> : null}
          <Button title={tr('Zur Bestätigung vorschlagen')} onPress={propose} loading={busy} disabled={!changed} />
        </>
      )}
    </Screen>
  );
}

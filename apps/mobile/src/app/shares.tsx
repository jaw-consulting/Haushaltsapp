import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ProposalCard, useOpenProposal } from '@/components/share-bits';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { sharePercents } from '@/lib/templates';
import { useHousehold } from '@/providers/household';

/** Gewicht 1–10 in Zehntel-Prozent: bei zwei Personen ergibt 6 und 4 genau 60 % / 40 %. */
const clamp = (n: number) => Math.min(9, Math.max(1, n));

/**
 * spec 17 V9: Aufteilung. Bei zwei Erwachsenen ein einziger Regler in 10-%-Schritten,
 * bei mehr Personen je Person ein Wert. Gilt erst, wenn die anderen Erwachsenen zustimmen.
 */
export default function Shares() {
  const theme = useTheme();
  const { household, members, me, refresh } = useHousehold();
  const adults = useMemo(() => members.filter((m) => m.user_id), [members]);
  const { proposal, reload } = useOpenProposal();
  const current = sharePercents(adults.map((m) => m.share_weight));
  // Entwurf in Zehnteln: zwei Personen -> Anteil der ersten (1–9), sonst Gewicht je Person
  const [first, setFirst] = useState<number | null>(null);
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const two = adults.length === 2;
  const firstTenth = first ?? clamp(Math.round((current[0] ?? 50) / 10));
  const weights: Record<string, number> = two
    ? { [adults[0].id]: firstTenth, [adults[1].id]: 10 - firstTenth }
    : Object.fromEntries(adults.map((m) => [m.id, edits[m.id] ?? Math.max(1, m.share_weight)]));
  const draft = sharePercents(adults.map((m) => weights[m.id] ?? 1));
  const changed = adults.some((m, i) => draft[i] !== current[i]);

  async function propose() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('propose_shares', { p_household_id: household.id, p_weights: weights });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await Promise.all([refresh(), reload()]);
    setFirst(null);
    setEdits({});
    setSent(tr('Vorschlag gesendet. Er gilt, sobald die anderen zustimmen.'));
  }

  if (!household || !me) return null;

  return (
    <Screen>
      <Hint>
        {tr(
          'Wer öfter zuhause ist, übernimmt mehr. Die Aufteilung bestimmt, was in der Statistik als fair gilt. Abwesenheiten rechnet die App selbst heraus.',
        )}
      </Hint>

      {proposal ? <ProposalCard proposal={proposal} onDone={reload} /> : null}

      <Card>
        <ThemedText type="smallBold">{tr('Gilt jetzt')}</ThemedText>
        <ThemedText>{adults.map((m, i) => `${m.display_name} ${current[i]} %`).join(' · ')}</ThemedText>
      </Card>

      {adults.length < 2 ? (
        <Hint>{tr('Sobald eine zweite erwachsene Person dabei ist, könnt ihr hier die Aufteilung festlegen.')}</Hint>
      ) : two ? (
        <Card>
          <ThemedText type="smallBold">{tr('Neue Aufteilung')}</ThemedText>
          <View
            accessible
            accessibilityRole="adjustable"
            aria-valuemin={10}
            aria-valuemax={90}
            aria-valuenow={firstTenth * 10}
            accessibilityLabel={tr('Aufteilung')}
            accessibilityValue={{
              text: `${adults[0].display_name} ${firstTenth * 10} %, ${adults[1].display_name} ${100 - firstTenth * 10} %`,
            }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => setFirst(clamp(firstTenth + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))}
            style={{ gap: Spacing.two }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ThemedText style={{ fontWeight: 800, fontSize: 20 }}>{`${adults[0].display_name} ${firstTenth * 10} %`}</ThemedText>
              <ThemedText style={{ fontWeight: 800, fontSize: 20 }}>{`${100 - firstTenth * 10} % ${adults[1].display_name}`}</ThemedText>
            </View>
            <View
              style={{ flexDirection: 'row', height: 36, borderRadius: 18, overflow: 'hidden', backgroundColor: theme.backgroundSelected }}>
              {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => (
                <Pressable
                  key={n}
                  onPress={() => setFirst(n)}
                  focusable={false}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                  aria-hidden
                  style={{
                    flex: 1,
                    backgroundColor: n <= firstTenth ? theme.accentFill : 'transparent',
                    borderRightWidth: n < 9 ? 1 : 0,
                    borderRightColor: theme.background,
                  }}
                />
              ))}
              <View style={{ flex: 1 }} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two }}>
            <Button title={tr('− 10 %')} variant="secondary" onPress={() => setFirst(clamp(firstTenth - 1))} />
            <Button title={tr('+ 10 %')} variant="secondary" onPress={() => setFirst(clamp(firstTenth + 1))} />
          </View>
        </Card>
      ) : (
        <Card>
          <ThemedText type="smallBold">{tr('Neue Aufteilung')}</ThemedText>
          {adults.map((m, i) => (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
              <ThemedText style={{ flex: 1 }}>{m.display_name}</ThemedText>
              <Button
                title="−"
                variant="secondary"
                onPress={() => setEdits((w) => ({ ...w, [m.id]: Math.max(1, (weights[m.id] ?? 1) - 1) }))}
              />
              <ThemedText type="smallBold" style={{ minWidth: 56, textAlign: 'center' }}>{`${draft[i]} %`}</ThemedText>
              <Button
                title="+"
                variant="secondary"
                onPress={() => setEdits((w) => ({ ...w, [m.id]: Math.min(10, (weights[m.id] ?? 1) + 1) }))}
              />
            </View>
          ))}
        </Card>
      )}
      {adults.length >= 2 ? (
        <>
          <ErrorText>{error}</ErrorText>
          {sent ? <Hint>{sent}</Hint> : null}
          <Button title={tr('Zur Bestätigung vorschlagen')} onPress={propose} loading={busy} disabled={!changed} />
        </>
      ) : null}
    </Screen>
  );
}

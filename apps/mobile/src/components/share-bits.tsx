import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Chips } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Accent, Button, Card, ErrorText, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { isoDate, weekStart } from '@/lib/tasks';
import { sharePercents } from '@/lib/templates';
import { useHousehold } from '@/providers/household';

export type ShareProposal = {
  id: string;
  proposed_by: string | null;
  weights: Record<string, number>;
  approved_by: string[];
  status: 'open' | 'applied' | 'rejected' | 'replaced';
  created_at: string;
};

type ReviewRow = { member_id: string; display_name: string; points: number; done: number; expected_share: number | null; actual_share: number | null };

/** Offener Vorschlag für den Zielanteil (für alle sichtbar, live). */
export function useOpenProposal() {
  const { rows, reload } = useLive<ShareProposal>('share_proposals', 'id, proposed_by, weights, approved_by, status, created_at', (q) => q.eq('status', 'open'));
  return { proposal: rows[0] ?? null, reload };
}

/** Karte: neuer Zielanteil vorgeschlagen, zustimmen oder ablehnen. */
export function ProposalCard({ proposal, onDone }: { proposal: ShareProposal; onDone?: () => void }) {
  const { members, me, refresh } = useHousehold();
  const [busy, setBusy] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ids = Object.keys(proposal.weights);
  const pct = sharePercents(ids.map((id) => proposal.weights[id]));
  const name = (id: string | null) => members.find((m) => m.id === id)?.display_name ?? 'Jemand';
  const mine = !!me && proposal.approved_by.includes(me.id);
  const waiting = ids.filter((id) => !proposal.approved_by.includes(id)).map(name);

  async function respond(accept: boolean) {
    setBusy(accept);
    setError(null);
    const { error } = await supabase.rpc('respond_share_proposal', { p_id: proposal.id, p_accept: accept });
    setBusy(null);
    if (error) return setError(friendlyError(error));
    await refresh();
    onDone?.();
  }

  return (
    <Card>
      <ThemedText type="smallBold">Neuer Zielanteil vorgeschlagen</ThemedText>
      <Hint>{`${name(proposal.proposed_by)} schlägt vor: ${ids.map((id, i) => `${name(id)} ${pct[i]} %`).join(', ')}.`}</Hint>
      {mine ? (
        <Hint>{`Gilt, sobald ${waiting.join(' und ')} zustimmt.`}</Hint>
      ) : (
        <>
          <Hint>Er gilt erst, wenn alle Erwachsenen zustimmen.</Hint>
          <ErrorText>{error}</ErrorText>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <View style={{ flex: 1 }}>
              <Button title="Zustimmen" onPress={() => respond(true)} loading={busy === true} disabled={busy !== null} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Ablehnen" variant="secondary" onPress={() => respond(false)} loading={busy === false} disabled={busy !== null} />
            </View>
          </View>
        </>
      )}
    </Card>
  );
}

function monthStart(today: string) {
  return `${today.slice(0, 8)}01`;
}

/** Anteil pro Person in Prozent (Woche oder Monat) neben dem Zielanteil. */
export function ShareStats({ compact = false }: { compact?: boolean }) {
  const { household } = useHousehold();
  const theme = useTheme();
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const today = isoDate(new Date());

  useEffect(() => {
    if (!household) return;
    let alive = true;
    const from = period === 'week' ? weekStart(today) : monthStart(today);
    supabase.rpc('share_review', { p_household_id: household.id, p_from: from, p_to: today }).then(({ data }) => {
      if (alive) setRows(((data as ReviewRow[]) ?? []).filter((r) => r.expected_share !== null));
    });
    return () => {
      alive = false;
    };
  }, [household, period, today]);

  const total = rows.reduce((s, r) => s + Number(r.points), 0);

  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <ThemedText type="smallBold">Wer macht wie viel?</ThemedText>
        <Chips
          options={[
            { key: 'week', label: 'Woche' },
            { key: 'month', label: 'Monat' },
          ]}
          value={period}
          onChange={setPeriod}
        />
      </View>
      {total === 0 ? <Hint>{period === 'week' ? 'Diese Woche wurde noch nichts erledigt.' : 'Diesen Monat wurde noch nichts erledigt.'}</Hint> : null}
      {total > 0 &&
        rows.map((r) => {
          const actual = Math.round(Number(r.actual_share ?? 0) * 100);
          const target = Math.round(Number(r.expected_share ?? 0) * 100);
          return (
            <View key={r.member_id} style={{ gap: Spacing.one, paddingVertical: Spacing.one }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText>{r.display_name}</ThemedText>
                <ThemedText type="smallBold">{`${actual} %`}</ThemedText>
              </View>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: theme.backgroundSelected }}>
                <View style={{ width: `${actual}%`, height: 10, borderRadius: 5, backgroundColor: Accent }} />
                <View
                  accessibilityLabel={`Ziel ${target} Prozent`}
                  style={{ position: 'absolute', left: `${target}%`, top: -3, width: 2, height: 16, backgroundColor: theme.text }}
                />
              </View>
              <Hint>{`${r.done} erledigt · Ziel ${target} %`}</Hint>
            </View>
          );
        })}
      {compact ? (
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}>
            <Button title="Zielanteil" variant="secondary" onPress={() => router.push('/shares')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Wochenverlauf" variant="secondary" onPress={() => router.push('/week')} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

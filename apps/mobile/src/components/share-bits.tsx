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
import { CATEGORIES, CATEGORY_META, isoDate, weekStart, type Category } from '@/lib/tasks';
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
                  accessibilityRole="image"
                  accessibilityLabel={`Ziel ${target} Prozent`}
                  style={{ position: 'absolute', left: `${target}%`, top: -3, width: 2, height: 16, backgroundColor: theme.text }}
                />
              </View>
              <Hint>{`${r.done} erledigt · Ziel ${target} %`}</Hint>
            </View>
          );
        })}
      {total > 0 ? <CategoryBreakdown from={period === 'week' ? weekStart(today) : monthStart(today)} to={today} /> : null}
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

const MEMBER_COLORS = ['#14916F', '#E08A00', '#5B6CF0', '#D2423B', '#8E5BD6', '#2F9BC1'];
type CategoryRow = { category: Category; member_id: string | null; points: number; done: number };

/** H4: Wer trägt in welchem Bereich wie viel bei (z. B. Küche: Anna 70 %, Ben 30 %). Eingeklappt. */
export function CategoryBreakdown({ from, to }: { from: string; to: string }) {
  const { household, members } = useHousehold();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<CategoryRow[]>([]);

  useEffect(() => {
    if (!household || !open) return;
    let alive = true;
    supabase.rpc('contribution_by_category', { p_household_id: household.id, p_from: from, p_to: to }).then(({ data }) => {
      if (alive) setRows(((data as CategoryRow[]) ?? []).map((r) => ({ ...r, points: Number(r.points), done: Number(r.done) })));
    });
    return () => {
      alive = false;
    };
  }, [household, open, from, to]);

  const color = (id: string | null) => MEMBER_COLORS[Math.max(0, members.findIndex((m) => m.id === id)) % MEMBER_COLORS.length];
  const groups = CATEGORIES.map((c) => {
    const items = rows.filter((r) => r.category === c.key && r.points > 0);
    const sum = items.reduce((a, r) => a + r.points, 0);
    return { ...c, items: items.sort((a, b) => b.points - a.points), sum };
  })
    .filter((g) => g.sum > 0)
    .sort((a, b) => b.sum - a.sum);

  return (
    <View style={{ gap: Spacing.two }}>
      <Button title={open ? 'Bereiche ausblenden' : 'Nach Bereichen ansehen'} variant="ghost" onPress={() => setOpen((o) => !o)} />
      {open && groups.length === 0 ? <Hint>Noch keine Einträge in diesem Zeitraum.</Hint> : null}
      {open
        ? groups.map((g) => (
            <View key={g.key} style={{ gap: 4 }} accessibilityLabel={`${g.label}: ${g.items.map((r) => `${members.find((m) => m.id === r.member_id)?.display_name ?? 'Ehemalig'} ${Math.round((r.points * 100) / g.sum)} Prozent`).join(', ')}`}>
              <ThemedText type="smallBold">{`${CATEGORY_META[g.key].icon}  ${g.label}`}</ThemedText>
              <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: theme.backgroundSelected }}>
                {g.items.map((r) => (
                  <View key={String(r.member_id)} style={{ flex: r.points, backgroundColor: color(r.member_id) }} />
                ))}
              </View>
              <Hint>
                {g.items
                  .map((r) => `${members.find((m) => m.id === r.member_id)?.display_name ?? 'Ehemalig'} ${Math.round((r.points * 100) / g.sum)} %`)
                  .join(' · ')}
              </Hint>
            </View>
          ))
        : null}
    </View>
  );
}

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { Segment } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { CATEGORIES, CATEGORY_META, daysBetween, isoDate, weekStart, type Category } from '@/lib/tasks';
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
  const name = (id: string | null) => members.find((m) => m.id === id)?.display_name ?? tr('Jemand');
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
      <ThemedText type="smallBold">{tr('Neue Aufteilung vorgeschlagen')}</ThemedText>
      <Hint>{tr('{0} schlägt vor: {1}.', name(proposal.proposed_by), ids.map((id, i) => `${name(id)} ${pct[i]} %`).join(', '))}</Hint>
      {mine ? (
        <Hint>{tr('Gilt, sobald {0} zustimmt.', waiting.join(' und '))}</Hint>
      ) : (
        <>
          <Hint>{tr('Er gilt erst, wenn alle Erwachsenen zustimmen.')}</Hint>
          <ErrorText>{error}</ErrorText>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <View style={{ flex: 1 }}>
              <Button title={tr('Zustimmen')} onPress={() => respond(true)} loading={busy === true} disabled={busy !== null} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={tr('Ablehnen')} variant="secondary" onPress={() => respond(false)} loading={busy === false} disabled={busy !== null} />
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
  const { household, members, me } = useHousehold();
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [rows, setRows] = useState<ReviewRow[]>([]);
  // Nutzertest R2 E21: das Ziel sinkt bei Abwesenheit; ohne Grund versteht das niemand
  const [away, setAway] = useState<Record<string, number>>({});
  const today = isoDate(new Date());

  useEffect(() => {
    if (!household) return;
    let alive = true;
    const from = period === 'week' ? weekStart(today) : monthStart(today);
    supabase.rpc('share_review', { p_household_id: household.id, p_from: from, p_to: today }).then(({ data }) => {
      if (alive) setRows(((data as ReviewRow[]) ?? []).filter((r) => r.expected_share !== null));
    });
    supabase
      .from('absences')
      .select('member_id, starts_on, ends_on')
      .gte('ends_on', from)
      .lte('starts_on', today)
      .then(({ data }) => {
        const days: Record<string, number> = {};
        for (const a of (data as { member_id: string; starts_on: string; ends_on: string }[] | null) ?? []) {
          const s = a.starts_on > from ? a.starts_on : from;
          const e = a.ends_on < today ? a.ends_on : today;
          if (e >= s) days[a.member_id] = (days[a.member_id] ?? 0) + daysBetween(s, e) + 1;
        }
        if (alive) setAway(days);
      });
    return () => {
      alive = false;
    };
  }, [household, period, today]);

  const total = rows.reduce((s, r) => s + Number(r.points), 0);

  return (
    <Card>
      <ThemedText type="section">{tr('Wer macht wie viel?')}</ThemedText>
      <Segment
        options={[
          { key: 'week', label: tr('Woche') },
          { key: 'month', label: tr('Monat') },
        ]}
        value={period}
        onChange={setPeriod}
      />
      {total === 0 ? <Hint>{period === 'week' ? tr('Diese Woche wurde noch nichts erledigt.') : tr('Diesen Monat wurde noch nichts erledigt.')}</Hint> : null}
      {total > 0 ? (
        // spec 20 (D2): ein Balken, aufgeteilt in Personenfarben
        <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 3, marginTop: Spacing.one }} accessible={false}>
          {rows
            .filter((r) => Number(r.actual_share ?? 0) > 0)
            .map((r) => (
              <View key={r.member_id} style={{ flex: Number(r.actual_share ?? 0), backgroundColor: colorOf(r.member_id) }} />
            ))}
        </View>
      ) : null}
      {total > 0 &&
        rows.map((r) => {
          const actual = Math.round(Number(r.actual_share ?? 0) * 100);
          const target = Math.round(Number(r.expected_share ?? 0) * 100);
          return (
            <View key={r.member_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 2 }}>
              <Avatar name={r.display_name} color={colorOf(r.member_id)} emoji={figureOf(r.member_id)} size={36} />
              <View style={{ flex: 1 }}>
                <ThemedText style={{ fontWeight: 700 }}>{r.member_id === me?.id ? tr('{0} (du)', r.display_name) : r.display_name}</ThemedText>
                <Hint>
                  {away[r.member_id]
                    ? away[r.member_id] === 1
                      ? tr('{0} erledigt · Ziel {1} % (bis heute 1 Tag weg)', r.done, target)
                      : tr('{0} erledigt · Ziel {1} % (bis heute {2} Tage weg)', r.done, target, away[r.member_id])
                    : tr('{0} erledigt · Ziel {1} %', r.done, target)}
                </Hint>
              </View>
              <ThemedText style={{ fontSize: 20, fontWeight: 800, fontVariant: ['tabular-nums'] }}>{`${actual} %`}</ThemedText>
            </View>
          );
        })}
      {total > 0 ? <CategoryBreakdown from={period === 'week' ? weekStart(today) : monthStart(today)} to={today} /> : null}
      {compact ? (
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <View style={{ flex: 1 }}>
            <Button title={tr('Aufteilung')} variant="secondary" onPress={() => router.push('/shares')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title={tr('Wochenverlauf')} variant="secondary" onPress={() => router.push('/week')} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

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

  const color = usePersonColor(members);
  const groups = CATEGORIES.map((c) => {
    const items = rows.filter((r) => r.category === c.key && r.points > 0);
    const sum = items.reduce((a, r) => a + r.points, 0);
    return { ...c, items: items.sort((a, b) => b.points - a.points), sum };
  })
    .filter((g) => g.sum > 0)
    .sort((a, b) => b.sum - a.sum);

  return (
    <View style={{ gap: Spacing.two }}>
      <Button title={open ? tr('Kategorien ausblenden') : tr('Nach Kategorien ansehen')} variant="ghost" onPress={() => setOpen((o) => !o)} />
      {open && groups.length === 0 ? <Hint>{tr('Noch keine Einträge in diesem Zeitraum.')}</Hint> : null}
      {open
        ? groups.map((g) => (
            <View key={g.key} style={{ gap: 4 }} accessibilityLabel={`${g.label}: ${g.items.map((r) => tr('{0} {1} Prozent', members.find((m) => m.id === r.member_id)?.display_name ?? tr('Ehemalig'), Math.round((r.points * 100) / g.sum))).join(', ')}`}>
              <ThemedText type="smallBold">{`${CATEGORY_META[g.key].icon}  ${g.label}`}</ThemedText>
              <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: theme.backgroundSelected }}>
                {g.items.map((r) => (
                  <View key={String(r.member_id)} style={{ flex: r.points, backgroundColor: color(r.member_id) }} />
                ))}
              </View>
              <Hint>
                {g.items
                  .map((r) => `${members.find((m) => m.id === r.member_id)?.display_name ?? tr('Ehemalig')} ${Math.round((r.points * 100) / g.sum)} %`)
                  .join(' · ')}
              </Hint>
            </View>
          ))
        : null}
    </View>
  );
}

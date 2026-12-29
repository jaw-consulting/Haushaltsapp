import { useState } from 'react';
import { tr } from '@/i18n';

import { SectionTitle } from '@/components/controls';
import { Button, Card, ErrorText, Hint, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { buildSections, fileNameFor, toCsv, toHtml, type ExportData, type Section } from '@/lib/export';
import { sharePdf, shareText } from '@/lib/share-file';
import { supabase } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

const TABLES = [
  'members', 'tasks', 'completions', 'shopping_items', 'comments', 'absences',
  'projects', 'project_phases', 'materials', 'work_logs', 'project_posts', 'drawings', 'kid_claims', 'kid_rewards', 'reward_redemptions', 'expenses', 'contacts', 'savings_goals', 'savings_deposits', 'cash_plans', 'cash_deposits', 'household_expenses', 'expense_shares', 'recurring_expenses', 'settlements', 'money_requests', 'todos',
] as const;

async function loadAll(householdId: string, name: string): Promise<ExportData> {
  const results = await Promise.all(
    TABLES.map(async (t) => {
      const all: Record<string, unknown>[] = [];
      // in Seiten laden, damit auch grosse Verläufe ganz drin sind
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(t).select('*').eq('household_id', householdId).range(from, from + 999);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return [t, all] as const;
    }),
  );
  return { household: { name }, ...Object.fromEntries(results) } as ExportData;
}

/** D7: Export aller Haushaltsdaten, für alle Mitglieder gleich (keine geheime Admin-Ansicht). */
export default function Export() {
  const { household } = useHousehold();
  const [sections, setSections] = useState<Section[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!household) return null;
  const day = isoDate(new Date());

  async function ensure(): Promise<Section[]> {
    if (sections) return sections;
    const next = buildSections(await loadAll(household!.id, household!.name));
    setSections(next);
    return next;
  }

  async function run(key: string, job: (s: Section[]) => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await job(await ensure());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  const csvKeys = sections?.map((s) => ({ key: s.key, title: s.title, count: s.rows.length })) ?? [
    { key: 'aemtli', title: tr('Ämtli'), count: -1 },
    { key: 'verlauf', title: tr('Verlauf'), count: -1 },
  ];

  return (
    <Screen>
      <Hint>{tr('Hier kannst du jederzeit alle Daten eures Haushalts mitnehmen. Alle Mitglieder sehen und exportieren dieselben Daten. Private To-dos sind nur in deinem eigenen Export.')}</Hint>
      <Card>
        <Button
          title={tr('Alles als PDF')}
          loading={busy === 'pdf'}
          disabled={!!busy}
          onPress={() => run('pdf', (s) => sharePdf(fileNameFor(household.name, 'export', 'pdf', day), toHtml(household.name, s)))}
        />
        <Hint>{tr('Ein übersichtlicher Bericht zum Ablegen oder Ausdrucken.')}</Hint>
      </Card>
      <SectionTitle>{tr('Tabellen (CSV für Excel)')}</SectionTitle>
      {!sections ? (
        <Button title={tr('Bereiche laden')} variant="secondary" loading={busy === 'load'} disabled={!!busy} onPress={() => run('load', async () => {})} />
      ) : (
        csvKeys.map((k) => (
          <Button
            key={k.key}
            title={`${k.title} (${k.count})`}
            variant="secondary"
            loading={busy === k.key}
            disabled={!!busy}
            onPress={() =>
              run(k.key, async (s) => {
                const sec = s.find((x) => x.key === k.key)!;
                await shareText(fileNameFor(household.name, sec.key, 'csv', day), toCsv(sec), 'text/csv');
              })
            }
          />
        ))
      )}
      <ErrorText>{error}</ErrorText>
      <Hint>{tr('Belege und Fotos sind nicht im Export enthalten. Du findest sie im jeweiligen Projekt.')}</Hint>
    </Screen>
  );
}

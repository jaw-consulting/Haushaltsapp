import { useState } from 'react';

import { ListGroup, ListRow } from '@/components/ui';
import { useWeek } from '@/hooks/use-week';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { sharePdf } from '@/lib/share-file';
import { isoDate } from '@/lib/tasks';
import { weekPlan, weekPlanHtml } from '@/lib/week-plan';
import { useHousehold } from '@/providers/household';

/** Nutzertest R13 Idee 3: Wochenplan als Seite zum Ausdrucken (Kühlschrank), für alle ohne Handy. */
export function WeekPlanRow() {
  const { household, members } = useHousehold();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // ab heute: vergangene Tage nützen am Kühlschrank nichts
  const [start] = useState(() => isoDate(new Date()));
  const { tasks, absences, events } = useWeek(start);
  if (!household || tasks.rows.length === 0) return null;

  const print = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const days = weekPlan(tasks.rows, members, absences.rows, start, isoDate(new Date()), events.rows);
      await sharePdf(`${tr('Wochenplan')} ${household.name}.pdf`, weekPlanHtml(household.name, days));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ListGroup>
      <ListRow icon="download" tint="planning" title={tr('Wochenplan drucken')} hint={error ?? tr('Für den Kühlschrank, mit Kästchen zum Abhaken')} onPress={print} />
    </ListGroup>
  );
}

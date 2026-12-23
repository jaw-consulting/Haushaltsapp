import { useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Chips, SectionTitle } from '@/components/controls';
import { memberName } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { supabase, type Absence } from '@/lib/supabase';
import { addDays, daysBetween, isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { formatDayShort } from '@/lib/format';

/** A5: Ferien oder krank. Ämtli gehen in dieser Zeit an die anderen und zählen nicht gegen die Person. */
export default function AbsenceScreen() {
  const { household, members, me } = useHousehold();
  const today = isoDate(new Date());
  const list = useLive<Absence>('absences', 'id, member_id, starts_on, ends_on, reason', (q) => q.gte('ends_on', today).order('starts_on'));
  const [who, setWho] = useState<string>(me?.id ?? '');
  const [reason, setReason] = useState<'vacation' | 'sick' | 'other'>('vacation');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDays(today, 6));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectable = members.filter((m) => m.id === me?.id || !m.user_id);

  async function save() {
    if (!household) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('set_absence', {
      p_household_id: household.id,
      p_starts: start,
      p_ends: end,
      p_reason: reason,
      p_member_id: who === me?.id ? null : who,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    list.reload();
  }

  async function end_(a: Absence) {
    const { error } = await supabase.rpc('end_absence', { p_absence_id: a.id });
    if (error) setError(friendlyError(error));
    list.reload();
  }

  const fmt = (iso: string) => formatDayShort(iso);
  const reasonLabel = { vacation: tr('Ferien'), sick: tr('Krank'), other: tr('Unterwegs') } as const;

  return (
    <Screen>
      {list.rows.length > 0 ? <SectionTitle>{tr('Eingetragen')}</SectionTitle> : null}
      {list.rows.map((a) => (
        <Card key={a.id}>
          <ThemedText>{`${memberName(members, a.member_id)}: ${reasonLabel[(a.reason ?? 'other') as keyof typeof reasonLabel]}`}</ThemedText>
          <Hint>{tr('{0} bis {1}', fmt(a.starts_on), fmt(a.ends_on))}</Hint>
          {a.member_id === me?.id || !members.find((m) => m.id === a.member_id)?.user_id ? (
            <Button title={a.starts_on > today ? tr('Löschen') : tr('Bin früher zurück')} variant="secondary" onPress={() => end_(a)} />
          ) : null}
        </Card>
      ))}

      <SectionTitle>{tr('Neue Abwesenheit')}</SectionTitle>
      {selectable.length > 1 ? <Chips options={selectable.map((m) => ({ key: m.id, label: m.id === me?.id ? tr('Ich') : m.display_name }))} value={who} onChange={setWho} /> : null}
      <Chips
        options={[
          { key: 'vacation', label: tr('Ferien') },
          { key: 'sick', label: tr('Krank') },
          { key: 'other', label: tr('Unterwegs') },
        ]}
        value={reason}
        onChange={setReason}
      />
      <DateStepper label={tr('Von')} value={start} onChange={(d) => { setStart(d); if (d > end) setEnd(d); }} min={today} />
      <DateStepper label={tr('Bis')} value={end} onChange={setEnd} min={start} />
      <Hint>{daysBetween(start, end) === 0 ? tr('1 Tag. Deine Ämtli gehen in dieser Zeit an die anderen.') : tr('{0} Tage. Deine Ämtli gehen in dieser Zeit an die anderen.', daysBetween(start, end) + 1)}</Hint>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Eintragen')} onPress={save} loading={busy} />
    </Screen>
  );
}

function DateStepper({ label, value, onChange, min }: { label: string; value: string; onChange: (d: string) => void; min: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      <ThemedText style={{ width: 40 }}>{label}</ThemedText>
      <Button title="−" variant="secondary" disabled={value <= min} onPress={() => onChange(addDays(value, -1))} />
      <ThemedText style={{ flex: 1, textAlign: 'center' }}>
        {formatDayShort(value)}
      </ThemedText>
      <Button title="+" variant="secondary" onPress={() => onChange(addDays(value, 1))} />
      <Button title="+7" variant="secondary" onPress={() => onChange(addDays(value, 7))} />
    </View>
  );
}

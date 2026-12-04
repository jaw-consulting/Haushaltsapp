import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { CheckCircle, Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { isoDate, repeatLabel } from '@/lib/tasks';
import { buildTaskRows, HOUSEHOLD_TYPES, templatesFor, type AssignChoice, type HouseholdType } from '@/lib/templates';
import { useHousehold } from '@/providers/household';

/** A1: Vorgeschlagene Ämtli abwählen und je Ämtli Person oder "abwechselnd" wählen. */
export default function Setup() {
  const { household, members, me, refresh } = useHousehold();
  const [type, setType] = useState<HouseholdType>(household?.household_type ?? 'couple');
  const list = useMemo(() => templatesFor(type), [type]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const adults = members.filter((m) => m.share_weight > 0);
  const defaultAssign = adults.length > 1 ? 'rotate' : (me?.id ?? 'open');
  const isOn = (id: string, pre: boolean) => selected[id] ?? pre;
  const assignOf = (id: string) => assign[id] ?? defaultAssign;
  const count = list.filter((x) => isOn(x.template.id, x.selected)).length;

  const assignOptions = [
    ...(adults.length > 1 ? [{ key: 'rotate', label: 'Abwechselnd' }] : []),
    ...members.map((m) => ({ key: m.id, label: m.display_name })),
    { key: 'open', label: 'Später' },
  ];

  async function save() {
    if (!household) return;
    setBusy(true);
    setError(null);
    await supabase.from('households').update({ household_type: type }).eq('id', household.id);
    const picks = list
      .filter((x) => isOn(x.template.id, x.selected))
      .map(({ template }) => {
        const a = assignOf(template.id);
        const choice: AssignChoice = a === 'rotate' ? { kind: 'rotate' } : a === 'open' ? { kind: 'open' } : { kind: 'person', memberId: a };
        return { template, assign: choice };
      });
    const rows = buildTaskRows(household.id, picks, adults.map((m) => m.id), isoDate(new Date()));
    const { error } = rows.length ? await supabase.from('tasks').insert(rows) : { error: null };
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await refresh();
    router.replace('/');
  }

  return (
    <Screen>
      <Hint>Wir schlagen typische Ämtli vor. Wähle ab, was nicht passt. Alles lässt sich später ändern.</Hint>
      <Chips options={HOUSEHOLD_TYPES} value={type} onChange={setType} />
      {adults.length < 2 ? (
        <Hint>Tipp: Lade zuerst die anderen ein, dann kannst du «Abwechselnd» wählen. Oder weise die Ämtli später zu.</Hint>
      ) : null}
      <SectionTitle>{`${count} Ämtli ausgewählt`}</SectionTitle>
      {list.map(({ template: t, selected: pre }) => {
        const on = isOn(t.id, pre);
        return (
          <View key={t.id} style={{ gap: Spacing.one, paddingVertical: Spacing.one }}>
            <Pressable onPress={() => setSelected((s) => ({ ...s, [t.id]: !on }))} style={{ flexDirection: 'row', gap: Spacing.three, alignItems: 'center' }}>
              <CheckCircle checked={on} onPress={() => setSelected((s) => ({ ...s, [t.id]: !on }))} label={t.title} />
              <View style={{ flex: 1 }}>
                <ThemedText>{t.title}</ThemedText>
                <Hint>{repeatLabel(t.repeat_unit, t.repeat_every)}</Hint>
              </View>
            </Pressable>
            {on ? <Chips scroll options={assignOptions} value={assignOf(t.id)} onChange={(k) => setAssign((a) => ({ ...a, [t.id]: k }))} /> : null}
          </View>
        );
      })}
      <ErrorText>{error}</ErrorText>
      <Button title={count ? `${count} Ämtli übernehmen` : 'Ohne Vorlagen starten'} onPress={save} loading={busy} />
    </Screen>
  );
}

import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { CheckCircle, Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen, ToggleRow } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { isoDate, repeatLabel, type Category } from '@/lib/tasks';
import {
  buildTaskRows,
  EXTRAS,
  groupByCategory,
  HOUSEHOLD_TYPES,
  templatesFor,
  type AssignChoice,
  type Extra,
  type HouseholdType,
} from '@/lib/templates';
import { useHousehold } from '@/providers/household';

const CATEGORY_ICON: Partial<Record<Category, string>> = {
  kitchen: '🍳',
  cleaning: '🧽',
  tidying: '🧸',
  laundry: '👕',
  shopping: '🛒',
  waste: '♻️',
  heating: '🔥',
  garden: '🌿',
  plants: '🪴',
  pets: '🐾',
  planning: '📋',
};

/**
 * A1/F2: Vorlagen nach Kategorien, einklappbar. Drei Fragen blenden Heizen, Garten und Haustiere ein.
 * Zuweisung für alle auf einmal (abwechselnd, eine Person oder später), auf Wunsch einzeln.
 */
export default function Setup() {
  const { household, members, refresh } = useHousehold();
  const [type, setType] = useState<HouseholdType>(household?.household_type ?? 'couple');
  const [extras, setExtras] = useState<Extra[]>([]);
  const [existing, setExisting] = useState<Set<string>>(new Set());
  const list = useMemo(() => templatesFor(type, extras).filter((x) => !existing.has(x.template.title)), [type, extras, existing]);
  const groups = useMemo(() => groupByCategory(list), [list]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const adults = members.filter((m) => m.share_weight > 0);
  const [allAssign, setAllAssign] = useState<string>(adults.length > 1 ? 'rotate' : 'open');
  const [single, setSingle] = useState(false);
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'save' | 'later' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Später aus der Ämtli-Liste geöffnet: schon vorhandene Ämtli nicht nochmals vorschlagen
  useEffect(() => {
    if (!household) return;
    supabase
      .from('tasks')
      .select('title')
      .eq('household_id', household.id)
      .is('archived_at', null)
      .then(({ data }) => setExisting(new Set((data ?? []).map((t: { title: string }) => t.title))));
  }, [household]);

  const isOn = (id: string, pre: boolean) => selected[id] ?? pre;
  const assignOf = (id: string) => (single ? (assign[id] ?? allAssign) : allAssign);
  const count = list.filter((x) => isOn(x.template.id, x.selected)).length;

  const assignOptions = [
    ...(adults.length > 1 ? [{ key: 'rotate', label: 'Abwechselnd' }] : []),
    ...members.map((m) => ({ key: m.id, label: m.display_name })),
    { key: 'open', label: 'Später zuweisen' },
  ];

  function toggleExtra(key: Extra, on: boolean) {
    setExtras((cur) => (on ? [...cur, key] : cur.filter((k) => k !== key)));
    const category = EXTRAS.find((e) => e.key === key)?.category;
    if (on && category) setOpen((o) => ({ ...o, [category]: true }));
  }

  async function save(later: boolean) {
    if (!household) return;
    setBusy(later ? 'later' : 'save');
    setError(null);
    await supabase.from('households').update({ household_type: type }).eq('id', household.id);
    const picks = list
      .filter((x) => isOn(x.template.id, x.selected))
      .map(({ template }) => {
        const a = later ? 'open' : assignOf(template.id);
        const choice: AssignChoice = a === 'rotate' ? { kind: 'rotate' } : a === 'open' ? { kind: 'open' } : { kind: 'person', memberId: a };
        return { template, assign: choice };
      });
    const rows = buildTaskRows(household.id, picks, adults.map((m) => m.id), isoDate(new Date()));
    const { error } = rows.length ? await supabase.from('tasks').insert(rows) : { error: null };
    setBusy(null);
    if (error) return setError(friendlyError(error));
    await refresh();
    router.replace('/');
  }

  return (
    <Screen>
      <Hint>Wähle aus, was bei euch anfällt. Alles lässt sich später ändern.</Hint>
      <Chips options={HOUSEHOLD_TYPES} value={type} onChange={setType} />

      <Card>
        {EXTRAS.map((e) => (
          <ToggleRow key={e.key} label={e.question} value={extras.includes(e.key)} onChange={(v) => toggleExtra(e.key, v)} />
        ))}
      </Card>

      {existing.size > 0 ? <Hint>Ämtli, die ihr schon habt, sind ausgeblendet.</Hint> : null}

      {groups.map((g) => {
        const on = g.items.filter((x) => isOn(x.template.id, x.selected)).length;
        const expanded = open[g.category] ?? false;
        const all = on === g.items.length;
        return (
          <Card key={g.category}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
              <CheckCircle
                checked={all}
                label={`Alle in ${g.label}`}
                onPress={() => setSelected((s) => ({ ...s, ...Object.fromEntries(g.items.map((x) => [x.template.id, !all])) }))}
              />
              <Pressable
                onPress={() => setOpen((o) => ({ ...o, [g.category]: !expanded }))}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <ThemedText type="smallBold">{`${CATEGORY_ICON[g.category] ?? '•'}  ${g.label}`}</ThemedText>
                <Hint>{`${on} von ${g.items.length}  ${expanded ? '▾' : '▸'}`}</Hint>
              </Pressable>
            </View>
            {expanded
              ? g.items.map(({ template: t, selected: pre }) => {
                  const checked = isOn(t.id, pre);
                  return (
                    <View key={t.id} style={{ gap: Spacing.one, paddingLeft: Spacing.two }}>
                      <Pressable
                        onPress={() => setSelected((s) => ({ ...s, [t.id]: !checked }))}
                        style={{ flexDirection: 'row', gap: Spacing.three, alignItems: 'center', paddingVertical: Spacing.one }}>
                        <CheckCircle checked={checked} onPress={() => setSelected((s) => ({ ...s, [t.id]: !checked }))} label={t.title} />
                        <View style={{ flex: 1 }}>
                          <ThemedText>{t.title}</ThemedText>
                          <Hint>{repeatLabel(t.repeat_unit, t.repeat_every)}</Hint>
                        </View>
                      </Pressable>
                      {checked && single ? (
                        <Chips scroll options={assignOptions} value={assignOf(t.id)} onChange={(k) => setAssign((a) => ({ ...a, [t.id]: k }))} />
                      ) : null}
                    </View>
                  );
                })
              : null}
          </Card>
        );
      })}

      <SectionTitle>Wer macht es?</SectionTitle>
      {adults.length < 2 ? <Hint>Lade zuerst die anderen ein, dann kannst du «Abwechselnd» wählen.</Hint> : null}
      <Chips options={assignOptions} value={allAssign} onChange={setAllAssign} />
      <ToggleRow label="Einzeln zuweisen" description="Pro Ämtli eine andere Person wählen" value={single} onChange={setSingle} />

      <ErrorText>{error}</ErrorText>
      <Button title={count ? `${count} Ämtli übernehmen` : 'Ohne Vorlagen weiter'} onPress={() => save(false)} loading={busy === 'save'} disabled={busy !== null} />
      {count && allAssign !== 'open' ? (
        <Button title="Alle später zuweisen" variant="secondary" onPress={() => save(true)} loading={busy === 'later'} disabled={busy !== null} />
      ) : null}
    </Screen>
  );
}

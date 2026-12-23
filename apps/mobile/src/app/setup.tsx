import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { tr } from '@/i18n';

import { CheckCircle, Chips, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen, ToggleRow } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { CATEGORY_META, isoDate, repeatLabel } from '@/lib/tasks';
import {
  DEFAULT_PROFILE,
  groupLibrary,
  KID_AGES,
  setupTemplates,
  starterIds,
  YES_NO,
  type HouseholdProfile,
  type LibraryTemplate,
} from '@/lib/library';
import { buildTaskRows, HOUSEHOLD_TYPES, type AssignChoice, type HouseholdType } from '@/lib/templates';
import { useHousehold } from '@/providers/household';

const MONTHS = [
  tr('Jan.'),
  tr('Feb.'),
  tr('März'),
  tr('April'),
  tr('Mai'),
  tr('Juni'),
  tr('Juli'),
  tr('Aug.'),
  tr('Sept.'),
  tr('Okt.'),
  tr('Nov.'),
  tr('Dez.'),
];
function seasonLabel(t: LibraryTemplate) {
  if (!t.season?.length) return '';
  if (t.season.length <= 2) return tr(' · im {0}', t.season.map((m) => MONTHS[m - 1]).join(' und '));
  return tr(' · {0} bis {1}', MONTHS[t.season[0] - 1], MONTHS[t.season[t.season.length - 1] - 1]);
}

/**
 * A1/F2, H1/H2: Einrichtungsfragen auf einem Bildschirm, darunter die passenden Vorlagen aus der Bibliothek
 * nach Kategorien, einklappbar.
 * spec 17 V6: nur ein Starterpaket vorausgewählt, Zuweisung standardmässig "offen", auf Wunsch einzeln.
 */
export default function Setup() {
  const { household, members, refresh } = useHousehold();
  const [type, setType] = useState<HouseholdType>(household?.household_type ?? 'couple');
  const [profile, setProfile] = useState<HouseholdProfile>({ ...DEFAULT_PROFILE, ...(household?.profile ?? {}) });
  const [existing, setExisting] = useState<Set<string>>(new Set());
  // spec 17 V6: nur das Starterpaket vorausgewählt; später aus der Ämtli-Liste geöffnet: nichts vorausgewählt
  const list = useMemo(() => {
    const all = setupTemplates(profile).filter((t) => !existing.has(t.title));
    const starter = existing.size > 0 ? new Set<string>() : starterIds(all, type);
    return all.map((template) => ({ template, selected: starter.has(template.id), category: template.category }));
  }, [profile, existing, type]);
  const groups = useMemo(() => groupLibrary(list), [list]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const adults = members.filter((m) => m.share_weight > 0);
  const [allAssign, setAllAssign] = useState<string>('open');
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
  // Nur eine Person im Haushalt: «Wer macht es?» ist keine Frage. Allein lebend: alles gehört mir;
  // sonst offen lassen, damit es nach dem Beitritt der anderen verteilt werden kann.
  const solo = members.length <= 1;
  const baseAssign = solo ? (type === 'single' && members[0] ? members[0].id : 'open') : allAssign;
  const assignOf = (id: string) => (single && !solo ? (assign[id] ?? baseAssign) : baseAssign);
  const count = list.filter((x) => isOn(x.template.id, x.selected)).length;

  const assignOptions = [
    { key: 'open', label: tr('Noch offen') },
    ...members.map((m) => ({ key: m.id, label: m.display_name })),
    ...(adults.length > 1
      ? [{ key: 'all', label: type === 'shared' ? tr('Alle der Reihe nach') : adults.length === 2 ? tr('Beide') : tr('Alle') }]
      : []),
  ];

  const set = (patch: Partial<HouseholdProfile>) => setProfile((p) => ({ ...p, ...patch }));
  function toggleKid(k: 'baby' | 'toddler' | 'school') {
    const kids = profile.kids ?? [];
    const next = kids.includes(k) ? kids.filter((x) => x !== k) : [...kids, k];
    set({ kids: next });
    if (next.length > 0 && type !== 'family') setType('family');
  }
  const yesNo = YES_NO.filter((q) => !!profile[q.key]).map((q) => q.key);

  async function save(later: boolean) {
    if (!household) return;
    setBusy(later ? 'later' : 'save');
    setError(null);
    await supabase.from('households').update({ household_type: type, profile }).eq('id', household.id);
    const picks = list
      .filter((x) => isOn(x.template.id, x.selected))
      .map(({ template }) => {
        const a = later ? 'open' : assignOf(template.id);
        const choice: AssignChoice = a === 'all' ? { kind: 'all' } : a === 'open' ? { kind: 'open' } : { kind: 'person', memberId: a };
        return { template, assign: choice };
      });
    const rows = buildTaskRows(
      household.id,
      picks,
      adults.map((m) => m.id),
      isoDate(new Date()),
      { rotate: type === 'shared' },
    );
    const { error } = rows.length ? await supabase.from('tasks').insert(rows) : { error: null };
    setBusy(null);
    if (error) return setError(friendlyError(error));
    await refresh();
    router.replace('/');
    // spec 17 V12: nach der ersten Einrichtung begrüsst der Hilfe-Chat und bietet den Rundgang an
    if (existing.size === 0) setTimeout(() => router.push({ pathname: '/support', params: { intro: '1' } }), 300);
  }

  return (
    <Screen>
      <Hint>{type === 'single' ? tr('Wähle aus, was bei dir anfällt. Alles lässt sich später ändern.') : tr('Wähle aus, was bei euch anfällt. Alles lässt sich später ändern.')}</Hint>
      {/* Nutzertest M4: Haushaltstyp wurde beim Erstellen schon gefragt */}
      {household?.household_type ? null : <Chips options={HOUSEHOLD_TYPES} value={type} onChange={setType} />}

      <Card>
        <ThemedText type="smallBold">{type === 'single' ? tr('Wie wohnst du?') : tr('Wie wohnt ihr?')}</ThemedText>
        <Chips
          options={[
            { key: 'apartment', label: tr('🏢 Wohnung') },
            { key: 'house', label: tr('🏡 Haus') },
          ]}
          value={profile.home ?? 'apartment'}
          onChange={(k) => set({ home: k as 'house' | 'apartment' })}
        />
        <Chips
          options={[
            { key: 'renter', label: tr('Miete') },
            { key: 'owner', label: tr('Eigentum') },
          ]}
          value={profile.tenure ?? 'renter'}
          onChange={(k) => set({ tenure: k as 'owner' | 'renter' })}
        />
        {type === 'single' || type === 'shared' ? null : (
          <>
            <ThemedText type="smallBold">{tr('Kinder im Haushalt?')}</ThemedText>
            <Chips options={KID_AGES} value={profile.kids ?? []} onChange={toggleKid} />
          </>
        )}
        <ThemedText type="smallBold">{type === 'single' ? tr('Was gehört zu dir? (antippen)') : tr('Was gehört zu euch? (antippen)')}</ThemedText>
        <Chips
          options={YES_NO.map((q) => ({ key: q.key, label: `${q.icon} ${q.label}` }))}
          value={yesNo}
          onChange={(k) => set({ [k]: !profile[k as keyof HouseholdProfile] } as Partial<HouseholdProfile>)}
        />
      </Card>

      {existing.size > 0 ? <Hint>{type === 'single' ? tr('Ämtli, die du schon hast, sind ausgeblendet.') : tr('Ämtli, die ihr schon habt, sind ausgeblendet.')}</Hint> : null}

      {groups.map((g) => {
        const on = g.items.filter((x) => isOn(x.template.id, x.selected)).length;
        const expanded = open[g.category] ?? false;
        const all = on === g.items.length;
        return (
          <Card key={g.category}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
              <CheckCircle
                checked={all}
                label={tr('Alle in {0}', g.label)}
                onPress={() => setSelected((s) => ({ ...s, ...Object.fromEntries(g.items.map((x) => [x.template.id, !all])) }))}
              />
              <Pressable
                onPress={() => setOpen((o) => ({ ...o, [g.category]: !expanded }))}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <ThemedText type="smallBold">{`${CATEGORY_META[g.category].icon}  ${g.label}`}</ThemedText>
                <Hint>{`${tr('{0} von {1}', on, g.items.length)}  ${expanded ? '▾' : '▸'}`}</Hint>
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
                          <Hint>{repeatLabel(t.repeat_unit, t.repeat_every) + seasonLabel(t)}</Hint>
                        </View>
                      </Pressable>
                      {checked && single && !solo ? (
                        <Chips
                          scroll
                          options={assignOptions}
                          value={assignOf(t.id)}
                          onChange={(k) => setAssign((a) => ({ ...a, [t.id]: k }))}
                        />
                      ) : null}
                    </View>
                  );
                })
              : null}
          </Card>
        );
      })}

      {solo ? null : (
        <>
          <SectionTitle>{tr('Wer macht es?')}</SectionTitle>
          <Hint>{tr('«Noch offen» heisst: wer Zeit hat, nimmt es. Zuteilen könnt ihr jederzeit im Ämtli.')}</Hint>
          <Chips options={assignOptions} value={allAssign} onChange={setAllAssign} />
          <ToggleRow
            label={tr('Einzeln zuweisen')}
            description={tr('Pro Ämtli eine andere Person wählen')}
            value={single}
            onChange={setSingle}
          />
        </>
      )}

      <ErrorText>{error}</ErrorText>
      <Button
        title={count ? tr('{0} Ämtli übernehmen', count) : tr('Ohne Vorlagen weiter')}
        onPress={() => save(false)}
        loading={busy === 'save'}
        disabled={busy !== null}
      />
      {count && !solo && allAssign !== 'open' ? (
        <Button
          title={tr('Alle später zuweisen')}
          variant="secondary"
          onPress={() => save(true)}
          loading={busy === 'later'}
          disabled={busy !== null}
        />
      ) : null}
    </Screen>
  );
}

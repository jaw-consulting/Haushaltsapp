import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { CategoryTile } from '@/components/avatar';
import { Chips } from '@/components/controls';
import { Icon, type IconName } from '@/components/icons';
import { KindPicture } from '@/components/plan-view';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Field, Hint, ToggleRow } from '@/components/ui';
import { Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryOf, kindsFor, parseLength, vanSpace, VEHICLES, type ProjectCategory, type Side, type Space } from '@/lib/planner';
import { CHECKS, type Check } from '@/lib/project-templates';

const CATEGORY_ICON: Record<ProjectCategory, IconName> = { house: 'home', garden: 'catGarden', car: 'catCar' };
export function ProjectCategoryTile({ category, size = 44 }: { category: string | null | undefined; size?: number }) {
  const c = categoryOf(category);
  return <CategoryTile category={c.area} icon={CATEGORY_ICON[c.key]} size={size} />;
}

/** Runder Symbol-Knopf (44er Tippfläche). */
export function RoundButton({ icon, label, onPress, disabled, flip }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; flip?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.round, { backgroundColor: pressed ? theme.accentSoft : theme.backgroundElement, borderColor: theme.border, opacity: disabled ? 0.4 : 1 }]}>
      <View style={flip ? { transform: [{ scaleX: -1 }] } : null}>
        <Icon name={icon} size={20} color={theme.accent} />
      </View>
    </Pressable>
  );
}

/** Mass-Eingabe mit − und +. Versteht "240", "2.4 m" und "600 mm"; gültige Werte gelten sofort. */
export function LengthField({
  label,
  value,
  onChange,
  step = 5,
  min = 1,
  max = 10000,
}: {
  label: string;
  value: number;
  onChange: (cm: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  const [text, setText] = useState<string | null>(null);
  const set = (v: number) => {
    setText(null);
    onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  };
  const parsed = text === null ? value : parseLength(text);
  const ok = parsed !== null && parsed >= min && parsed <= max;
  return (
    <View style={styles.length}>
      <RoundButton icon="minus" label={tr('{0} kleiner', label)} onPress={() => set(value - step)} disabled={value <= min} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Field
          label={tr('{0} (cm)', label)}
          value={text ?? String(value)}
          onChangeText={(t) => {
            setText(t);
            const v = parseLength(t);
            if (v !== null && v >= min && v <= max) onChange(v);
          }}
          onBlur={() => setText(null)}
          inputMode="decimal"
          selectTextOnFocus
          maxLength={9}
          style={{ textAlign: 'center', paddingHorizontal: 4, ...(ok ? {} : { borderStyle: 'dashed' as const }) }}
        />
      </View>
      <RoundButton icon="plus" label={tr('{0} grösser', label)} onPress={() => set(value + step)} disabled={value >= max} />
    </View>
  );
}

const SIDES: { key: Side; label: string }[] = [
  { key: 'back', label: tr('Hinten') },
  { key: 'left', label: tr('Links') },
  { key: 'right', label: tr('Rechts') },
  { key: 'front', label: tr('Vorne') },
];

/** Masse von Raum, Garten oder Laderaum, mit Fahrzeugwahl, Radkästen, Zuladung und Dachschräge. */
export function SpaceEditor({ space: s, onChange }: { space: Space; onChange: (s: Space) => void }) {
  const car = s.cat === 'car';
  const step = s.cat === 'garden' ? 50 : car ? 1 : 10;
  const vehicle = VEHICLES.find((v) => v.w === s.w && v.d === s.d && v.h === s.h)?.key ?? 'own';
  return (
    <View style={{ gap: Spacing.three }}>
      {car ? (
        <>
          <Chips
            options={[...VEHICLES.map((v) => ({ key: v.key, label: v.label })), { key: 'own', label: tr('Eigene Masse') }]}
            value={vehicle}
            onChange={(k) => {
              const v = VEHICLES.find((x) => x.key === k);
              if (v) onChange({ ...vanSpace(v), payload: s.payload ?? null, board: s.board });
            }}
          />
          <Hint>{tr('Richtwerte für den Laderaum. Miss dein Fahrzeug nach und passe die Zahlen an.')}</Hint>
        </>
      ) : null}
      <LengthField label={car ? tr('Länge') : tr('Breite')} value={s.w} step={step} min={30} onChange={(w) => onChange({ ...s, w })} />
      <LengthField label={car ? tr('Breite') : tr('Tiefe')} value={s.d} step={step} min={30} onChange={(d) => onChange({ ...s, d })} />
      {s.cat !== 'garden' ? <LengthField label={tr('Höhe')} value={s.h} step={car ? 1 : 5} min={20} max={3000} onChange={(h) => onChange({ ...s, h })} /> : null}
      {car && s.arch ? (
        <LengthField
          label={tr('Zwischen den Radkästen')}
          value={Math.round((s.d - 2 * s.arch.w) * 10) / 10}
          step={1}
          min={20}
          max={s.d}
          onChange={(v) => onChange({ ...s, arch: { ...s.arch!, w: Math.max(0, (s.d - v) / 2) } })}
        />
      ) : null}
      {car ? (
        <Field
          label={tr('Zuladung in kg (optional)')}
          value={s.payload ? String(s.payload) : ''}
          onChangeText={(t) => {
            const v = Number(t.replace(/[^\d]/g, ''));
            onChange({ ...s, payload: v > 0 ? Math.min(20000, v) : null });
          }}
          inputMode="numeric"
          placeholder={tr('Gesamtgewicht minus Leergewicht')}
        />
      ) : null}
      {s.cat === 'house' ? (
        <>
          <ToggleRow
            label={tr('Dachschräge')}
            description={tr('Zum Beispiel im Estrich. Der Plan prüft dann, was darunter passt.')}
            value={!!s.slope}
            onChange={(on) => onChange({ ...s, slope: on ? { side: 'back', knee: Math.min(90, s.h), run: Math.min(180, s.d) } : null })}
          />
          {s.slope ? (
            <>
              <Chips options={SIDES} value={s.slope.side} onChange={(side) => onChange({ ...s, slope: { ...s.slope!, side } })} />
              <LengthField label={tr('Höhe am niedrigen Rand')} value={s.slope.knee} min={0} max={s.h} onChange={(knee) => onChange({ ...s, slope: { ...s.slope!, knee } })} />
              <LengthField label={tr('Volle Höhe nach')} value={s.slope.run} min={10} onChange={(run) => onChange({ ...s, slope: { ...s.slope!, run } })} />
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/** Katalog mit kleinen 3D-Bildern: antippen stellt das Objekt in den Plan. */
export function KindPicker({ category, onPick }: { category: ProjectCategory; onPick: (k: string) => void }) {
  const theme = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two, paddingVertical: 2 }}>
      {kindsFor(category).map((k) => (
        <Pressable
          key={k.k}
          onPress={() => onPick(k.k)}
          accessibilityRole="button"
          accessibilityLabel={tr('{0} hinzufügen', k.label)}
          style={({ pressed }) => [styles.kind, { backgroundColor: pressed ? theme.accentSoft : theme.backgroundElement, borderColor: theme.border }]}>
          <KindPicture k={k.k} size={54} />
          <ThemedText type="label" numberOfLines={2} style={{ textAlign: 'center' }}>
            {k.label}
          </ThemedText>
          <ThemedText type="label" themeColor="textSecondary" style={{ fontWeight: 500 }}>
            {k.w >= 300 ? `${k.w / 100} × ${k.d / 100} m` : `${k.w} × ${k.d}`}
          </ThemedText>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** «Wichtig vor dem Start»: Regeln und Risiken je Kategorie, mit einem Tipp als Aufgabe übernehmbar. */
export function CheckCard({
  category,
  only,
  taken,
  onTake,
}: {
  category: ProjectCategory;
  /** Nutzertest R2 E14: nur die Hinweise, die zur Vorlage passen (Streichen braucht keine Baubewilligung) */
  only?: string[];
  taken: string[];
  onTake: (c: Check) => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const checks = only ? CHECKS[category].filter((c) => only.includes(c.key)) : CHECKS[category];
  return (
    <Card>
      {checks.map((c) => {
        const on = open === c.key;
        const has = taken.includes(c.title);
        return (
          <View key={c.key} style={{ gap: Spacing.two }}>
            <Pressable
              onPress={() => setOpen(on ? null : c.key)}
              accessibilityRole="button"
              accessibilityState={{ expanded: on }}
              accessibilityLabel={c.title}
              style={styles.check}>
              <Icon name={has ? 'check' : 'shield'} size={20} color={has ? theme.accent : theme.warning} />
              <ThemedText style={{ flex: 1, fontWeight: 600 }}>{c.title}</ThemedText>
              <View style={{ transform: [{ rotate: on ? '180deg' : '0deg' }] }}>
                <Icon name="chevronDown" size={18} color={theme.textSecondary} />
              </View>
            </Pressable>
            {on ? (
              <View style={{ gap: Spacing.two, paddingLeft: 32, paddingBottom: Spacing.two }}>
                <Hint>{c.text}</Hint>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                  {has ? <Hint>{tr('Ist als Aufgabe drin.')}</Hint> : <Button title={tr('Als Aufgabe')} icon="plus" variant="secondary" onPress={() => onTake(c)} />}
                  {c.url ? <Button title={tr('Mehr dazu')} variant="ghost" onPress={() => Linking.openURL(c.url!)} /> : null}
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
      <Hint>{tr('Allgemeine Hinweise für die Schweiz. Verbindlich ist, was Kanton, Gemeinde oder Fachperson sagen.')}</Hint>
    </Card>
  );
}

const styles = StyleSheet.create({
  round: { width: TouchTarget, height: TouchTarget, borderRadius: Radius.full, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  length: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  kind: { width: 96, minHeight: 116, borderRadius: Radius.control, borderWidth: 1, alignItems: 'center', justifyContent: 'flex-start', gap: 4, paddingVertical: Spacing.two, paddingHorizontal: 4 },
  check: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 4, minHeight: TouchTarget },
});

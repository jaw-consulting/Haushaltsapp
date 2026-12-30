import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Share, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { WrapImage, type WrapImageHandle } from '@/components/wrap-image';
import { Button, Hint, Screen } from '@/components/ui';
import { Radius, Spacing, WheelTints } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { sharePng } from '@/lib/share-image';
import { supabase } from '@/lib/supabase';
import { wrapScene } from '@/lib/wrap-image';
import { isoDate } from '@/lib/tasks';
import { monthName, shareFooter, weekdayName, wrapShareText, wrapUp, wrapYear, type WrapDone, type WrapTask, type WrapThanks, type Wrapped } from '@/lib/wrapped';
import { useHousehold } from '@/providers/household';

const PAGE = 1000;

/** Alles aus einer Tabelle, seitenweise (PostgREST liefert höchstens 1000 Zeilen auf einmal). */
async function all<T>(table: string, columns: string, household: string, from: string, to: string, dateCol: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq('household_id', household)
      .gte(dateCol, from)
      .lt(dateCol, to)
      .order(dateCol)
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** Wunsch der Testkunden (Runde 23): Familien-Jahresrückblick wie «Wrapped», zum Teilen. */
export default function Jahr() {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const { household, members } = useHousehold();
  const year = wrapYear(isoDate(new Date()));
  const [data, setData] = useState<{ done: WrapDone[]; thanks: WrapThanks[]; tasks: WrapTask[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imgState, setImgState] = useState<'idle' | 'busy' | 'downloaded'>('idle');
  const [imgError, setImgError] = useState<string | null>(null);
  const imgRef = useRef<WrapImageHandle>(null);
  const { width: screenW } = useWindowDimensions();
  const figureOf = usePersonFigure(members);
  const colorOf = usePersonColor(members);

  useEffect(() => {
    if (!household) return;
    let alive = true;
    // Ein Tag Rand auf beiden Seiten, gezählt wird in Zürcher Zeit
    const from = `${year - 1}-12-31`;
    const to = `${year + 1}-01-02`;
    Promise.all([
      all<WrapDone>('completions', 'member_id, task_id, completed_at, together_of', household.id, from, to, 'completed_at'),
      all<WrapThanks>('thanks', 'member_id, to_member_id, kind, created_at, rejected_at', household.id, from, to, 'created_at'),
      supabase.from('tasks').select('id, title, category').eq('household_id', household.id).limit(5000),
    ])
      .then(([done, thanks, tasks]) => {
        if (alive) setData({ done, thanks, tasks: (tasks.data ?? []) as WrapTask[] });
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [household, year]);

  const w: Wrapped | null = useMemo(() => (data ? wrapUp(year, data.done, data.thanks, data.tasks) : null), [data, year]);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.display_name;
  // Beim Teilen keine Kindernamen
  const adultName = (id: string) => {
    const m = members.find((x) => x.id === id);
    return m && (m.user_id || m.is_adult) ? m.display_name : undefined;
  };

  async function shareImage() {
    if (!imgRef.current || !w) return;
    setImgError(null);
    setImgState('busy');
    try {
      const { base64, svg } = await imgRef.current.png();
      const r = await sharePng(`diheime-${w.year}.png`, base64, svg);
      setImgState(r === 'downloaded' ? 'downloaded' : 'idle');
    } catch (e) {
      setImgState('idle');
      setImgError(friendlyError(e));
    }
  }

  async function share() {
    if (!w || !household) return;
    const text = `${wrapShareText(w, household.name, adultName)}\n\n${shareFooter(process.env.EXPO_PUBLIC_WEB_URL)}`;
    if (Platform.OS === 'web' && !(typeof navigator !== 'undefined' && 'share' in navigator)) {
      await Clipboard.setStringAsync(text);
      setCopied(true);
      return;
    }
    try {
      await Share.share({ message: text });
    } catch {
      await Clipboard.setStringAsync(text);
      setCopied(true);
    }
  }

  if (failed) return <Screen><Hint>{tr('Der Rückblick lässt sich gerade nicht laden. Versuch es später nochmals.')}</Hint></Screen>;
  if (!w) return <Screen><ActivityIndicator style={{ marginTop: Spacing.five }} /></Screen>;

  const tint = (k: keyof typeof WheelTints) => (dark ? WheelTints[k].dark : WheelTints[k].light);

  if (w.done === 0)
    return (
      <Screen>
        <SlideCard dark={dark} k="tasks" big="🌱" label={tr('Euer Jahr {0} fängt gerade erst an', w.year)} sub={tr('Hakt ein paar Ämtli ab, dann gibt es hier euren Rückblick.')} />
      </Screen>
    );

  const max = w.people[0]?.count ?? 1;
  return (
    <Screen>
      <View style={[styles.slide, { backgroundColor: theme.hero }]}>
        <ThemedText style={[styles.label, { color: theme.onHero }]}>{household?.name ?? ''}</ThemedText>
        <ThemedText style={[styles.big, { color: theme.onHero }]}>{tr('Unser Jahr {0}', w.year)}</ThemedText>
        <ThemedText style={{ color: theme.onHeroSoft }}>{tr('Was ihr zusammen geschafft habt')}</ThemedText>
      </View>
      <SlideCard dark={dark} k="tasks" big={`✅ ${w.done}`} label={tr('Ämtli erledigt')} sub={w.together ? tr('{0}-mal habt ihr zusammen angepackt 🤝', w.together) : undefined} />
      {w.topTask ? <SlideCard dark={dark} k="shopping" big="🏆" label={w.topTask.title} sub={tr('Euer Dauerbrenner: {0}-mal erledigt', w.topTask.count)} /> : null}
      {w.people.length > 1 ? (
        <View style={[styles.slide, { backgroundColor: tint('kids').bg, gap: Spacing.two }]}>
          <ThemedText style={[styles.label, { color: tint('kids').fg }]}>{tr('Alle haben mitgeholfen')}</ThemedText>
          {w.people.map((p) => (
            <View key={p.id} style={styles.row}>
              <Avatar name={nameOf(p.id) ?? '?'} color={colorOf(p.id)} emoji={figureOf(p.id)} size={34} />
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText style={{ color: tint('kids').fg, fontWeight: 700 }}>{tr('{0}: {1}', nameOf(p.id) ?? tr('Ehemalig'), p.count)}</ThemedText>
                <View style={[styles.bar, { width: `${Math.max(8, (p.count / max) * 100)}%`, backgroundColor: tint('kids').fg }]} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {w.busiestWeekday !== null && w.busiestMonth !== null ? (
        <SlideCard dark={dark} k="savings" big="🗓️" label={tr('Euer fleissigster Tag: {0}', weekdayName(w.busiestWeekday))} sub={tr('Und der stärkste Monat: {0}', monthName(w.busiestMonth))} />
      ) : null}
      {w.streak > 1 ? <SlideCard dark={dark} k="todo" big={`🔥 ${w.streak}`} label={tr('Tage am Stück dran')} sub={tr('Eure längste Serie im Jahr')} /> : null}
      {w.thanks || w.stars ? (
        <SlideCard
          dark={dark}
          k="projects"
          big={`💚 ${w.thanks}`}
          label={tr('Mal Danke gesagt')}
          sub={[w.topThanker && nameOf(w.topThanker.id) ? tr('Am dankbarsten: {0}', nameOf(w.topThanker.id)!) : '', w.stars ? (w.stars === 1 ? tr('⭐ 1 Stern für die Kinder') : tr('⭐ {0} Sterne für die Kinder', w.stars)) : ''].filter(Boolean).join(' · ')}
        />
      ) : null}
      <ThemedText type="smallBold">{tr('Euer Jahr als Bild')}</ThemedText>
      <View style={{ alignItems: 'center' }}>
        <WrapImage ref={imgRef} scene={wrapScene(w, shareFooter(process.env.EXPO_PUBLIC_WEB_URL), household?.name)} width={Math.min(screenW - 2 * Spacing.four, 420)} />
      </View>
      <Button
        title={imgState === 'downloaded' ? tr('Bild gespeichert, jetzt teilen') : tr('Bild teilen')}
        icon="send"
        onPress={shareImage}
        loading={imgState === 'busy'}
      />
      {imgError ? <Hint>{imgError}</Hint> : null}
      <Button title={copied ? tr('Kopiert, jetzt einfügen') : tr('Als Text teilen')} variant="secondary" onPress={share} />
      <Hint>{tr('Das Bild zeigt euren Haushaltsnamen und Zahlen, keine Personen und keine Beträge.')}</Hint>
    </Screen>
  );
}

type SlideProps = { k: keyof typeof WheelTints; big: string; label: string; sub?: string };
function SlideCard({ k, big, label, sub, dark }: SlideProps & { dark: boolean }) {
  const t = dark ? WheelTints[k].dark : WheelTints[k].light;
  return (
    <View style={[styles.slide, { backgroundColor: t.bg }]}>
      <ThemedText style={[styles.big, { color: t.fg }]} accessibilityRole="header">
        {big}
      </ThemedText>
      <ThemedText style={[styles.label, { color: t.fg }]}>{label}</ThemedText>
      {sub ? <ThemedText style={{ color: t.fg, opacity: 0.85 }}>{sub}</ThemedText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slide: { borderRadius: Radius.card, padding: Spacing.four, gap: Spacing.one, minHeight: 150, justifyContent: 'center' },
  big: { fontSize: 40, lineHeight: 48, fontWeight: 800 },
  label: { fontSize: 20, lineHeight: 26, fontWeight: 700 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  bar: { height: 8, borderRadius: 4 },
});

import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { tr } from '@/i18n';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { SectionTitle, Toast } from '@/components/controls';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Hint, ListGroup, ListRow, Screen, useElevation } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { searchLibrary, type LibraryTemplate } from '@/lib/library';
import { supabase } from '@/lib/supabase';
import { favorThanksTitle, markFavorThanked } from '@/lib/todos';
import { CATEGORY_META, type Category, type Effort } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';
import { goBack } from '@/lib/nav';

/** Schnellwahl, bevor man tippt: kleine Dinge, die sonst niemand sieht. */
const QUICK = [tr('Bett gemacht'), tr('Znüni vorbereitet'), tr('Geschirr abgewaschen'), tr('Kinder ins Bett gebracht'), tr('Einkauf erledigt')];
// Nutzertest R13 E48: ohne Kinder (WG, Paar) keine Familien-Vorschläge
const QUICK_NO_KIDS = [tr('Geschirr abgewaschen'), tr('Einkauf erledigt'), tr('Bad geputzt'), tr('Abfall rausgebracht'), tr('Gekocht')];
const STAR_QUICK = [tr('Zimmer ohne Aufforderung aufgeräumt'), tr('Beim Kochen geholfen'), tr('Lieb mit Geschwistern gespielt')];

/**
 * spec 16, T1-T6: Danke sagen in zwei bis drei Tipps (Person, Sache, senden).
 * Kind gewählt: Stern schenken mit Grund. Mit ?completion=…: Danke für schon Abgehaktes (Bonus).
 */
export default function ThanksScreen() {
  const params = useLocalSearchParams<{ to?: string; completion?: string; title?: string; todo?: string }>();
  const theme = useTheme();
  const elevation = useElevation();
  const { household, members, me } = useHousehold();
  const others = members.filter((m) => m.id !== me?.id);
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  const [to, setTo] = useState<string | null>(params.to ?? (others.length === 1 ? others[0].id : null));
  const [q, setQ] = useState(params.title ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; id?: string; star?: boolean } | null>(null);
  const hide = useCallback(() => setToast(null), []);

  const person = members.find((m) => m.id === to);
  const kid = !!person && !person.user_id && !person.is_adult;
  const hasKids = members.some((m) => !m.user_id && !m.is_adult);
  const bonus = !!params.completion;

  // Nutzertest R2 E11: statt allgemeiner Vorschläge, was die Person in den letzten Tagen wirklich erledigt hat
  const [recentFor, setRecentFor] = useState<{ who: string; list: { id: string; title: string; category: Category }[] }>({ who: '', list: [] });
  const recent = recentFor.who === to ? recentFor.list : [];
  const setRecent = (fn: (l: typeof recent) => typeof recent) => setRecentFor((r) => ({ who: r.who, list: fn(r.list) }));
  useEffect(() => {
    if (!person || kid || bonus || !me) return;
    let alive = true;
    (async () => {
      const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const { data: done } = await supabase
        .from('completions')
        .select('id, task_id, completed_at')
        .eq('member_id', person.id)
        .gte('completed_at', since)
        .order('completed_at', { ascending: false })
        .limit(12);
      const ids = (done ?? []).map((c) => c.id as string);
      if (!ids.length) return;
      const [{ data: tasks }, { data: given }] = await Promise.all([
        supabase.from('tasks').select('id, title, category').in('id', [...new Set((done ?? []).map((c) => c.task_id as string))]),
        supabase.from('thanks').select('completion_id, member_id, kind').in('completion_id', ids),
      ]);
      // schon von mir gedankt, oder der Eintrag ist selbst ein Danke
      const thanked = new Set((given ?? []).filter((g) => g.member_id === me.id || g.kind === 'thanks').map((g) => g.completion_id as string));
      const seen = new Set<string>();
      const list: { id: string; title: string; category: Category }[] = [];
      for (const c of done ?? []) {
        const t = (tasks ?? []).find((x) => x.id === c.task_id);
        // Selbst erfasste Danke-Einträge sind schon ein Danke; jedes Ämtli nur einmal
        if (!t || thanked.has(c.id as string) || seen.has(t.title as string)) continue;
        seen.add(t.title as string);
        list.push({ id: c.id as string, title: t.title as string, category: t.category as Category });
        if (list.length >= 4) break;
      }
      if (alive) setRecentFor({ who: person.id, list });
    })();
    return () => {
      alive = false;
    };
  }, [person, kid, bonus, me]);

  async function send(title: string, category: Category = 'other', effort: Effort = 's', completionId?: string): Promise<boolean> {
    if (!household || !person || busy) return false;
    const forCompletion = completionId ?? params.completion ?? null;
    setBusy(true);
    // R13 E49: zweiter Gefallen am selben Tag darf nicht als doppeltes Danke gelten
    if (params.todo && !kid && title === params.title && me) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const { data: today } = await supabase
        .from('thanks')
        .select('title')
        .eq('member_id', me.id)
        .eq('to_member_id', person.id)
        .is('rejected_at', null)
        .gte('created_at', startOfDay.toISOString());
      title = favorThanksTitle(
        [tr('Einen Gefallen'), tr('Noch einen Gefallen'), tr('Gefallen Nr. {0}')],
        (today ?? []).map((r) => (r as { title: string | null }).title ?? ''),
      );
    }
    const { data, error } = kid
      ? await supabase.rpc('gift_star', { p_kid_id: person.id, p_reason: title })
      : await supabase.rpc('send_thanks', {
          p_household_id: household.id,
          p_to_member_id: person.id,
          p_title: forCompletion ? null : title,
          p_category: category,
          p_effort: effort,
          p_note: note.trim() && note.trim() !== title ? note.trim() : null,
          p_completion_id: forCompletion,
        });
    setBusy(false);
    if (error) {
      setToast({ message: friendlyError(error) });
      return false;
    }
    tick();
    if (completionId) setRecent((r) => r.filter((x) => x.id !== completionId));
    if (params.todo) markFavorThanked(params.todo);
    setQ('');
    setNote('');
    setToast({
      message: kid ? tr('Stern für {0} verschenkt', person.display_name) : tr('Danke an {0} gesendet', person.display_name),
      id: kid ? undefined : (data as string),
    });
    if (bonus || params.todo) setTimeout(() => goBack(), 1800);
    return true;
  }

  /** K3: Getippter Text wird gesendet, nicht nur als Vorschlag angezeigt. */
  function typed(): { title: string; category?: Category; effort?: Effort } | null {
    const text = q.trim() || (!kid ? note.trim() : '');
    if (!text) return null;
    const match = kid ? undefined : searchLibrary(text, 5).find((r) => r.title.toLowerCase() === text.toLowerCase());
    return match ? { title: match.title, category: match.category, effort: match.effort } : { title: text };
  }
  function sendTyped() {
    const t = typed();
    return t ? send(t.title, t.category, t.effort) : Promise.resolve(false);
  }
  async function done() {
    // Steht noch etwas im Feld, wird es zuerst gesendet, sonst ginge der Dank verloren
    if (!bonus && person && typed()) {
      const ok = await sendTyped();
      if (!ok) return;
      setTimeout(() => goBack(), 900);
      return;
    }
    goBack();
  }

  async function undo() {
    if (!toast?.id) return;
    const { error } = await supabase.rpc('undo_thanks', { p_thanks_id: toast.id });
    setToast(error ? { message: friendlyError(error) } : null);
  }

  const results = q.trim() ? searchLibrary(q, 5) : [];
  const exact = results.some((r) => r.title.toLowerCase() === q.trim().toLowerCase());
  const row = (t: LibraryTemplate) => (
    <ListRow
      key={t.id}
      emoji={CATEGORY_META[t.category].icon}
      title={t.title}
      onPress={() => send(t.title, t.category, t.effort)}
      right={<ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('Danke')}</ThemedText>}
    />
  );
  const freeRow = (title: string, key = title) => (
    <ListRow
      key={key}
      emoji={kid ? '⭐' : '💚'}
      title={title}
      onPress={() => send(title)}
      right={<ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{kid ? tr('Stern') : tr('Danke')}</ThemedText>}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {others.length > 1 && !bonus ? (
          <>
            <SectionTitle>{tr('Wem?')}</SectionTitle>
            {/* Personen gross als Avatare statt kleiner Chips: ein Tipp, klar wer gemeint ist */}
            <View style={styles.people}>
              {others.map((m) => {
                const on = m.id === to;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setTo(m.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    accessibilityLabel={m.user_id ? m.display_name : tr('{0}, Kind', m.display_name)}
                    style={({ pressed }) => [styles.person, { opacity: pressed ? 0.7 : 1 }]}
                  >
                    <View style={{ opacity: on || !to ? 1 : 0.45 }}>
                      <Avatar name={m.display_name} color={colorOf(m.id)} emoji={figureOf(m.id)} size={60} ring={on ? theme.accent : undefined} />
                    </View>
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {m.user_id ? m.display_name : `${m.display_name} ⭐`}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {bonus ? (
          <>
            <Hint>{tr('{0} hat «{1}» erledigt. Ein Danke gibt 5 XP extra.', person?.display_name ?? '', params.title ?? '')}</Hint>
            <Field label={tr('Nachricht (optional)')} value={note} onChangeText={setNote} maxLength={140} placeholder={tr('z. B. Merci!')} />
            <Button title={tr('Danke senden')} onPress={() => send(params.title ?? '')} disabled={busy || !person} />
          </>
        ) : !person ? null : (
          <>
            {kid ? <Hint>{tr('Für Kinder gibt es Sterne statt Danke. Höchstens 3 pro Tag.')}</Hint> : null}
            <View style={[styles.search, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={kid ? tr('Wofür? z. B. Zimmer aufgeräumt') : tr('Wofür? z. B. Bett gemacht')}
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel={tr('Wofür?')}
                maxLength={80}
                returnKeyType="send"
                onSubmitEditing={() => void sendTyped()}
                style={[styles.input, { color: theme.text }]}
              />
            </View>
            {!kid ? (
              <Field label={tr('Nachricht (optional)')} value={note} onChangeText={setNote} maxLength={140} placeholder={tr('z. B. Merci!')} />
            ) : null}
            {q.trim() ? (
              <Button title={kid ? tr('Stern schenken') : tr('Danke senden')} onPress={() => void sendTyped()} disabled={busy} />
            ) : null}
            {q.trim() ? (
              <ListGroup title={tr('Vorschläge')}>
                {kid ? null : results.map(row)}
                {kid || !exact ? freeRow(q.trim(), 'free') : null}
              </ListGroup>
            ) : (
              <>
                {recent.length > 0 ? (
                  <ListGroup title={tr('Zuletzt erledigt von {0}', person?.display_name ?? '')}>
                    {recent.map((r) => (
                      <ListRow
                        key={r.id}
                        emoji={CATEGORY_META[r.category]?.icon ?? '💚'}
                        title={r.title}
                        onPress={() => send(r.title, r.category, 's', r.id)}
                        right={<ThemedText style={{ color: theme.accent, fontWeight: 700 }}>{tr('Danke')}</ThemedText>}
                      />
                    ))}
                  </ListGroup>
                ) : null}
                <ListGroup title={tr('Oft gedankt')}>{(kid ? STAR_QUICK : hasKids ? QUICK : QUICK_NO_KIDS).map((t) => freeRow(t))}</ListGroup>
              </>
            )}
          </>
        )}
        {person ? <Button title={tr('Fertig')} variant="secondary" onPress={() => void done()} disabled={busy} /> : null}
      </Screen>
      <Toast message={toast?.message ?? null} action={toast?.id ? tr('Rückgängig') : undefined} onAction={undo} onHide={hide} />
    </View>
  );
}

const styles = StyleSheet.create({
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.four, paddingVertical: Spacing.two },
  person: { alignItems: 'center', gap: 6, minWidth: 72 },
  search: { borderRadius: 18, borderWidth: 1, paddingHorizontal: Spacing.three, minHeight: 56, justifyContent: 'center' },
  input: { fontSize: 17, paddingVertical: 12, minWidth: 0 },
});

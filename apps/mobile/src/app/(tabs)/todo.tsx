import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { CheckCircle, SectionTitle, Toast } from '@/components/controls';
import { Icon } from '@/components/icons';
import { tick } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { TodoSheet } from '@/components/todo-sheet';
import { Button, Card, EmptyState, ErrorText, Hint, ListGroup, ListRow, TabScreen, useElevation } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { confirmDestructive } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { dueLabel, favorHint, groupTodos, hasFavor, readThankedFavors, splitTodos, TODO_COLUMNS, type Todo } from '@/lib/todos';
import { useHousehold } from '@/providers/household';

/**
 * spec 26 (Jamal 2026-12-23): eigene To-do-Liste statt Notizzettel. Privat; wer nicht dazu kommt, bittet jemanden
 * im Haushalt um einen Gefallen. Bewusst ohne Zwischenspeicher auf dem Gerät: die Liste ist privat, Geräte oft geteilt.
 */
export default function TodoScreen() {
  const theme = useTheme();
  const elevation = useElevation();
  const { neu } = useLocalSearchParams<{ neu?: string }>();
  const { household, members, me } = useHousehold();
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  const list = useLive<Todo>('todos', TODO_COLUMNS);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  // Abgehakt wirkt sofort, bis die Datenbank geantwortet hat
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  // «Neues To-do» im Plus-Menü: gleich ins Eingabefeld
  useEffect(() => {
    if (!neu) return;
    const t = setTimeout(() => input.current?.focus(), 250);
    return () => clearTimeout(t);
  }, [neu]);

  // Beim Verlassen Karte und Meldung schliessen (der Bildschirm bleibt im Hintergrund bestehen)
  useFocusEffect(
    useCallback(
      () => () => {
        setSheetId(null);
        setToast(null);
      },
      [],
    ),
  );

  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.display_name ?? tr('Jemand');
  // Nur Personen mit eigenem Login sehen eine Bitte
  const helpers = members.filter((m) => m.user_id && m.id !== me?.id);
  const rows = list.rows.map((t) =>
    t.id in local ? { ...t, done_at: local[t.id] ? (t.done_at ?? new Date().toISOString()) : null, done_by: local[t.id] ? (t.done_by ?? me?.id ?? null) : null } : t,
  );
  const { requests, open, doneForMe, done } = groupTodos(rows, me?.id);
  // R13 E49: schon verdankte Gefallen zeigen «Gedankt ✓» statt eines zweiten Danke
  const [thanked, setThanked] = useState<string[]>(() => readThankedFavors());
  useFocusEffect(useCallback(() => setThanked(readThankedFavors()), []));
  const current = rows.find((t) => t.id === sheetId) ?? null;

  /** Führt eine Änderung aus, lädt neu und meldet Fehler. Gibt zurück, ob es geklappt hat. */
  async function run(job: PromiseLike<{ error: unknown }>): Promise<boolean> {
    setError(null);
    const { error } = await job;
    if (error) setError(friendlyError(error));
    await list.reload();
    return !error;
  }

  async function insert(titles: string[]): Promise<boolean> {
    if (!household || !me) return false;
    return run(supabase.from('todos').insert(titles.map((title) => ({ household_id: household.id, member_id: me.id, title }))));
  }

  async function add() {
    const titles = splitTodos(text);
    if (titles.length === 0) return;
    const typed = text;
    setText('');
    const ok = await insert(titles);
    // Ein Gedanke darf nicht verloren gehen: bei einem Fehler zurück ins Feld
    if (!ok) setText((now) => (now ? `${typed}\n${now}` : typed));
  }

  async function setDone(t: Todo, value: boolean) {
    if (value) tick();
    setLocal((l) => ({ ...l, [t.id]: value }));
    const ok = await run(supabase.rpc('set_todo_done', { p_todo_id: t.id, p_done: value }));
    setLocal(({ [t.id]: _, ...rest }) => rest);
    if (ok && value) setToast({ message: tr('Erledigt'), undo: () => setDone(t, false) });
  }

  async function ask(t: Todo, memberId: string) {
    setSheetId(null);
    const ok = await run(supabase.rpc('ask_favor', { p_todo_id: t.id, p_to_member_id: memberId }));
    if (ok) setToast({ message: tr('{0} ist gefragt', nameOf(memberId)), undo: () => withdraw(t) });
  }

  async function withdraw(t: Todo) {
    setSheetId(null);
    await run(supabase.rpc('withdraw_favor', { p_todo_id: t.id }));
  }

  async function answer(t: Todo, accept: boolean) {
    setSheetId(null);
    const ok = await run(supabase.rpc('answer_favor', { p_todo_id: t.id, p_accept: accept }));
    if (ok) setToast({ message: accept ? tr('Steht jetzt auf deiner Liste') : tr('{0} weiss Bescheid', nameOf(t.member_id)) });
  }

  async function rename(t: Todo, title: string) {
    setSheetId(null);
    await run(supabase.from('todos').update({ title }).eq('id', t.id));
  }

  // spec 29: Datum und Erinnerung; die Karte bleibt offen, damit man beides nacheinander wählen kann
  async function plan(t: Todo, due_on: string | null, remind_at: string | null) {
    const ok = await run(supabase.from('todos').update({ due_on, remind_at }).eq('id', t.id));
    if (ok && remind_at && new Date(remind_at).getTime() > Date.now()) setToast({ message: tr('Erinnerung gespeichert') });
  }

  async function remove(t: Todo) {
    setSheetId(null);
    const ok = await run(supabase.from('todos').delete().eq('id', t.id));
    // Einfaches To-do versehentlich gelöscht: gleich wieder aufschreiben
    if (ok) setToast({ message: tr('To-do gelöscht'), undo: t.done_at ? undefined : () => insert([t.title]) });
  }

  function clearDone() {
    const ids = [...done, ...doneForMe].filter((t) => t.member_id === me?.id).map((t) => t.id);
    confirmDestructive(tr('Erledigtes löschen?'), tr('Alle erledigten To-dos auf deiner Liste werden gelöscht.'), tr('Löschen'), () => {
      run(supabase.from('todos').delete().in('id', ids));
    });
  }

  const own = open.filter((t) => t.member_id === me?.id);
  const forOthers = open.filter((t) => t.member_id !== me?.id);

  const row = (t: Todo) => {
    const mine = t.member_id === me?.id;
    const due = t.done_at ? null : dueLabel(t.due_on);
    const favor = favorHint(t, nameOf, me?.id);
    const hint = [due ? (t.remind_at ? `⏰ ${due.text}` : due.text) : null, favor].filter(Boolean).join(' · ');
    const person = mine ? (hasFavor(t) ? t.favor_to : null) : t.member_id;
    const canAsk = mine && !t.done_at && !hasFavor(t) && helpers.length > 0;
    return (
      <View key={t.id} style={styles.item}>
        <CheckCircle checked={!!t.done_at} onPress={() => setDone(t, !t.done_at)} label={tr('{0} erledigt', t.title)} />
        <Pressable onPress={() => setSheetId(t.id)} style={styles.itemText} accessibilityRole="button" accessibilityLabel={hint ? `${t.title}, ${hint}` : t.title}>
          <ThemedText style={t.done_at ? { textDecorationLine: 'line-through', opacity: 0.6 } : { fontWeight: 600 }}>{t.title}</ThemedText>
          {hint ? (
            due?.late ? (
              <ThemedText type="small" style={{ color: theme.overdue }}>
                {hint}
              </ThemedText>
            ) : (
              <Hint>{hint}</Hint>
            )
          ) : null}
        </Pressable>
        {person ? (
          <View style={styles.side}>
            <Avatar name={nameOf(person)} color={colorOf(person)} emoji={figureOf(person)} size={32} />
          </View>
        ) : null}
        {canAsk ? (
          <Pressable
            onPress={() => setSheetId(t.id)}
            accessibilityRole="button"
            accessibilityLabel={tr('Um Gefallen bitten: {0}', t.title)}
            style={({ pressed }) => [styles.sideWide, { opacity: pressed ? 0.6 : 1 }]}>
            {/* D15: Wort statt Papierflieger, der wirkte wie «teilen» */}
            <View style={[styles.pill, { borderColor: theme.accent }]}>
              <ThemedText style={[styles.pillText, { color: theme.accent }]}>{tr('Bitten')}</ThemedText>
            </View>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <TabScreen title={tr('To-do')} subtitle={tr('Privat, nur du siehst diese Liste')}>
        <View style={{ gap: Spacing.three }}>
          <View style={{ gap: Spacing.two }}>
            <View style={[styles.addRow, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, elevation]}>
              <TextInput
                ref={input}
                value={text}
                onChangeText={setText}
                placeholder={tr('Was geht dir durch den Kopf?')}
                placeholderTextColor={theme.textSecondary}
                returnKeyType="done"
                onSubmitEditing={add}
                submitBehavior="submit"
                accessibilityLabel={tr('Neues To-do')}
                style={[styles.addInput, { color: theme.text }]}
              />
              <Pressable
                onPress={add}
                disabled={!text.trim()}
                accessibilityRole="button"
                accessibilityLabel={tr('Auf die Liste')}
                style={[styles.addButton, { backgroundColor: theme.accentFill, opacity: text.trim() ? 1 : 0.4 }]}>
                <Icon name="plus" size={24} color={theme.onAccent} strokeWidth={2.6} />
              </Pressable>
            </View>
            <ErrorText>{error}</ErrorText>
          </View>

          {requests.map((t) => (
            <Card key={t.id}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
                <Avatar name={nameOf(t.member_id)} color={colorOf(t.member_id)} emoji={figureOf(t.member_id)} size={40} />
                <View style={{ flex: 1 }}>
                  <Hint>{tr('{0} bittet dich um einen Gefallen', nameOf(t.member_id))}</Hint>
                  <ThemedText style={{ fontWeight: 700 }}>{t.title}</ThemedText>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
                <View style={{ flexGrow: 1 }}>
                  <Button title={tr('Mache ich')} onPress={() => answer(t, true)} />
                </View>
                <View style={{ flexGrow: 1 }}>
                  <Button title={tr('Geht gerade nicht')} variant="secondary" onPress={() => answer(t, false)} />
                </View>
              </View>
            </Card>
          ))}

          {doneForMe.length > 0 ? (
            <ListGroup title={tr('Für dich erledigt')}>
              {doneForMe.map((t) => (
                <ListRow
                  key={t.id}
                  leading={<Avatar name={nameOf(t.done_by)} color={colorOf(t.done_by)} emoji={figureOf(t.done_by)} size={40} />}
                  title={t.title}
                  hint={tr('{0} hat das für dich gemacht.', nameOf(t.done_by))}
                  // D16: sichtbarer Knopf statt grauem «Danke sagen?»; R13 E49: nach dem Danken «Gedankt ✓»
                  right={
                    thanked.includes(t.id) ? (
                      <ThemedText style={[styles.pillText, { color: theme.textSecondary }]}>{tr('Gedankt ✓')}</ThemedText>
                    ) : (
                      <View style={[styles.pill, { backgroundColor: theme.accentFill, borderColor: theme.accent }]}>
                        <ThemedText style={[styles.pillText, { color: theme.onAccent }]}>{tr('Danke')}</ThemedText>
                      </View>
                    )
                  }
                  // Danke steht auf der Danke-Wand für alle, das To-do ist privat: darum ohne seinen Text
                  onPress={
                    thanked.includes(t.id)
                      ? undefined
                      : () => router.push({ pathname: '/thanks', params: { to: t.done_by!, title: tr('Einen Gefallen'), todo: t.id } })
                  }
                />
              ))}
            </ListGroup>
          ) : null}

          {forOthers.length > 0 ? (
            <View style={{ gap: Spacing.two }}>
              {/* D17: übernommene Gefallen getrennt von den eigenen To-dos */}
              <SectionTitle>{tr('Gefallen für andere')}</SectionTitle>
              <ListGroup>{forOthers.map(row)}</ListGroup>
            </View>
          ) : null}

          {own.length > 0 ? (
            <View style={{ gap: Spacing.two }}>
              <SectionTitle>{tr('Offen ({0})', own.length)}</SectionTitle>
              <ListGroup>{own.map(row)}</ListGroup>
            </View>
          ) : forOthers.length > 0 ? null : list.loading || requests.length > 0 ? null : (
            <EmptyState
              tint="planning"
              icon="todo"
              title={tr('Kopf frei')}
              text={
                helpers.length > 0
                  ? tr('Schreib auf, woran du denken willst. Kommst du nicht dazu, bitte jemanden um einen Gefallen.')
                  : tr('Schreib auf, woran du denken willst. Dann brauchst du keinen Notizzettel.')
              }
            />
          )}

          {done.length > 0 ? (
            <View style={{ gap: Spacing.two }}>
              <ListGroup>
                <ListRow icon="check" title={tr('Erledigt ({0})', done.length)} expanded={showDone} onPress={() => setShowDone((v) => !v)} />
                {showDone ? done.map(row) : null}
              </ListGroup>
              {showDone && done.some((t) => t.member_id === me?.id) ? (
                <Button title={tr('Erledigtes löschen')} variant="secondary" icon="trash" onPress={clearDone} />
              ) : null}
            </View>
          ) : null}
        </View>
      </TabScreen>
      <Toast
        message={toast?.message ?? null}
        action={toast?.undo ? tr('Rückgängig') : undefined}
        onAction={() => {
          toast?.undo?.();
          setToast(null);
        }}
        onHide={hideToast}
      />
      {current ? (
        <TodoSheet
          key={current.id}
          todo={current}
          meId={me?.id}
          helpers={helpers}
          nameOf={nameOf}
          colorOf={colorOf}
          onClose={() => setSheetId(null)}
          onRename={(title) => rename(current, title)}
          onPlan={(due, remind) => plan(current, due, remind)}
          onAsk={(id) => ask(current, id)}
          onWithdraw={() => withdraw(current)}
          onDecline={() => answer(current, false)}
          onDelete={() => remove(current)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  addRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, paddingLeft: Spacing.three, paddingRight: 6, minHeight: 60 },
  addInput: { flex: 1, minWidth: 0, width: '100%', fontSize: 17, paddingVertical: 12, minHeight: TouchTarget },
  addButton: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.one, minHeight: 56 },
  itemText: { flex: 1, justifyContent: 'center', minHeight: 52, paddingVertical: Spacing.two, paddingHorizontal: Spacing.one },
  sideWide: { minWidth: TouchTarget, minHeight: TouchTarget, marginRight: Spacing.two, alignItems: 'center', justifyContent: 'center' },
  pill: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  pillText: { fontSize: 14, lineHeight: 20, fontWeight: 700 },
  side: { width: TouchTarget, minHeight: TouchTarget, marginRight: Spacing.two, alignItems: 'center', justifyContent: 'center' },
});

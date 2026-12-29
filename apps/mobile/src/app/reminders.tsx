import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Segment } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen, ToggleRow } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { priorityOf } from '@/lib/priority';
import { markRemindersSeen, pushAllowed, registerForPush, sendSample, type PushResult } from '@/lib/push';
import { loadReminderSettings, REMINDER_DEFAULT, reminderLang, saveReminderSettings, shiftTime, SLOT_FIELDS, type ReminderSettings } from '@/lib/reminder-settings';
import { reminderFor, type ReminderItem, type Slot, type Tone } from '@/lib/reminders';
import { TASK_COLUMNS, type Task } from '@/lib/supabase';
import { addDays, isoDate } from '@/lib/tasks';
import { forPerson } from '@/lib/today';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';

const TONES: { key: Tone; label: string; hint: string }[] = [
  { key: 'kind', label: tr('Lieb'), hint: tr('Freundlich und ermutigend.') },
  { key: 'cheeky', label: tr('Frech'), hint: tr('Mit Humor und einem Augenzwinkern.') },
  { key: 'straight', label: tr('Klartext'), hint: tr('Redet dir ins Gewissen. Kinder bekommen das nie.') },
];
const SLOTS: { slot: Slot; label: string; hint: string }[] = [
  { slot: 'morning', label: tr('Am Morgen'), hint: tr('Was heute ansteht, das Wichtigste zuerst') },
  { slot: 'midday', label: tr('Am Mittag'), hint: tr('Nur wenn etwas Wichtiges noch offen ist') },
  { slot: 'evening', label: tr('Am Abend'), hint: tr('Letzte Chance für Wichtiges, Einkauf oder ein Lob') },
];
const ORDER: Slot[] = ['morning', 'midday', 'evening'];

/** spec 36: Erinnerungen, die motivieren. Ton, Zeiten und eine Vorschau mit den eigenen Ämtli. */
export default function Reminders() {
  const theme = useTheme();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { members, me } = useHousehold();
  const [s, setS] = useState<ReminderSettings>(REMINDER_DEFAULT);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [result, setResult] = useState<PushResult | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const tasks = useLive<Task>('tasks', TASK_COLUMNS, (q) => q.is('archived_at', null).is('done_at', null).order('due_on'));

  useEffect(() => {
    markRemindersSeen();
    pushAllowed().then(setAllowed);
  }, []);
  useEffect(() => {
    if (userId) loadReminderSettings(userId).then(setS);
  }, [userId]);

  async function save(patch: Partial<ReminderSettings>) {
    if (!userId) return;
    setS({ ...s, ...patch });
    const e = await saveReminderSettings(userId, patch);
    setError(e ? friendlyError(e) : null);
  }

  async function allow() {
    if (!userId) return;
    setError(null);
    try {
      const r = await registerForPush(userId);
      setResult(r);
      setAllowed(r === 'ok' || r === 'local');
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  // Vorschau: mit einem eigenen wichtigen Ämtli, sonst mit einem Beispiel
  const own = me ? tasks.rows.filter((t) => forPerson(t, me.id)) : [];
  const title = (own.find((t) => priorityOf(t) === 1) ?? own[0])?.title ?? tr('Abfall rausbringen');
  const today = isoDate(new Date());
  const date = addDays(today, Math.floor(n / 3));
  const meR = me ?? { id: 'me', household_id: 'h', display_name: '', share_weight: 1 };
  const base = { household_id: meR.household_id };
  const example = reminderFor(ORDER[n % 3], date, {
    me: [meR],
    members: members.length ? members : [meR],
    tasks: [{ ...base, id: 'x', title, due_on: date, priority: 1, category: 'other', repeat_unit: 'none', repeat_every: 1, assignment: 'person', assignee_id: meR.id, rotation_ids: [] }],
    items: [] as ReminderItem[],
    absences: [],
    importantDone: 0,
    lang: reminderLang(),
    tone: s.reminder_tone,
  })!;

  return (
    <Screen>
      {allowed === false ? (
        <Card style={{ gap: Spacing.two }}>
          <ThemedText type="section">{tr('Darf ich dich erinnern?')}</ThemedText>
          <Hint>{tr('Dann geht nichts Wichtiges mehr unter. Du bestimmst Ton und Zeiten, und nachts bin ich still.')}</Hint>
          <Button title={tr('Ja, erinnere mich')} onPress={allow} />
        </Card>
      ) : null}
      {result && result !== 'ok' && result !== 'local' ? (
        <Hint>
          {
            {
              denied: tr('Mitteilungen sind in den Systemeinstellungen ausgeschaltet.'),
              unsupported: tr('Mitteilungen gehen nur auf einem echten Handy.'),
              'not-configured': tr('Mitteilungen sind in dieser Test-Version noch nicht verfügbar.'),
              'install-first': tr('Auf dem iPhone zuerst die App installieren: Teilen › Zum Home-Bildschirm. Dann die App vom Startbildschirm öffnen und hier nochmals tippen.'),
            }[result]
          }
        </Hint>
      ) : null}

      <Card style={{ gap: Spacing.three }}>
        <ThemedText type="section">{tr('Wie soll ich mit dir reden?')}</ThemedText>
        <Segment options={TONES} value={s.reminder_tone} onChange={(reminder_tone) => save({ reminder_tone })} />
        <Hint>{TONES.find((t) => t.key === s.reminder_tone)!.hint}</Hint>
        <View style={[styles.bubble, { backgroundColor: theme.accentSoft }]} accessibilityLiveRegion="polite">
          <ThemedText type="small" themeColor="textSecondary">{`🏡 Diheime · ${SLOTS[n % 3].label}`}</ThemedText>
          <ThemedText style={{ fontWeight: 700 }}>{example.title}</ThemedText>
          <ThemedText>{example.body}</ThemedText>
        </View>
        <Button title={tr('Noch ein Beispiel')} variant="secondary" onPress={() => setN(n + 1)} />
        {allowed ? (
          <Button
            title={sent ? tr('Geschickt, schau oben nach') : tr('Schick mir das zur Probe')}
            variant="ghost"
            onPress={async () => {
              setSent(await sendSample(example.title, example.body).catch(() => false));
              setTimeout(() => setSent(false), 4000);
            }}
          />
        ) : null}
      </Card>

      <Card>
        {SLOTS.map(({ slot, label, hint }) => {
          const { on, at } = SLOT_FIELDS[slot];
          return (
            <View key={slot}>
              <ToggleRow label={label} description={hint} value={s[on]} onChange={(v) => save({ [on]: v })} />
              {s[on] ? (
                <View style={styles.time} accessibilityLabel={label}>
                  <Button title={tr('−15 Min')} variant="secondary" onPress={() => save({ [at]: shiftTime(slot, s[at], -15) })} />
                  <ThemedText style={styles.clock}>{s[at].slice(0, 5)}</ThemedText>
                  <Button title={tr('+15 Min')} variant="secondary" onPress={() => save({ [at]: shiftTime(slot, s[at], 15) })} />
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>
      <Card>
        <ToggleRow label={tr('Einkauf')} description={tr('Werktags am Abend, samstags am Morgen: was noch fehlt')} value={s.shopping_push} onChange={(v) => save({ shopping_push: v })} />
        <ToggleRow label={tr('Wochenrückblick')} description={tr('Sonntagabend: Was ihr diese Woche geschafft habt')} value={s.weekly_push} onChange={(v) => save({ weekly_push: v })} />
      </Card>
      <ErrorText>{error}</ErrorText>
      <Hint>{tr('Höchstens drei pro Tag. Ist nichts offen, bleibt es still. In den Ferien auch.')}</Hint>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubble: { borderRadius: Radius.card, padding: Spacing.three, gap: 2 },
  time: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingBottom: Spacing.two },
  clock: { flex: 1, textAlign: 'center', fontSize: 22, lineHeight: 28 },
});

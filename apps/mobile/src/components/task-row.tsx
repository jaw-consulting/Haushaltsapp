import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { tr , t } from '@/i18n';

import { CheckCircle } from '@/components/controls';
import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { usePendingTaskIds } from '@/hooks/use-outbox';
import { useTheme } from '@/hooks/use-theme';
import type { Member, Task } from '@/lib/supabase';
import { CATEGORY_META, dueLabel, dueShort, dueState, isoDate, repeatLabel } from '@/lib/tasks';

export function memberName(members: Member[], id: string | null): string | null {
  return members.find((m) => m.id === id)?.display_name ?? null;
}

/** S2: Personen, die nicht mehr im Haushalt sind, erscheinen im Verlauf als "Ehemaliges Mitglied". */
export function formerName(members: Member[], id: string | null): string {
  return memberName(members, id) ?? t('common.formerMember');
}

/** U4: kurze Vibration beim Abhaken (auf dem Handy). */
export function tick() {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/**
 * Ein Ämtli: Kreis antippen oder nach rechts wischen = erledigt (U4). Zeile antippen = Details (U5).
 * Kategorie-Icon und Fälligkeit als kleine Marke, damit die Liste ruhig bleibt.
 */
export function TaskRow({
  task,
  members,
  onComplete,
  showAssignee = true,
}: {
  task: Task;
  members: Member[];
  onComplete: (task: Task) => void | Promise<void>;
  showAssignee?: boolean;
}) {
  const theme = useTheme();
  const pending = usePendingTaskIds().has(task.id);
  const [justDone, setJustDone] = useState(false);
  const swipe = useRef<SwipeableMethods>(null);
  // Nach einem Wisch kein versehentliches Öffnen der Details (Web löst sonst zusätzlich einen Klick aus)
  const lastDrag = useRef(0);
  const today = isoDate(new Date());
  const state = dueState(task.due_on, today);
  const who = memberName(members, task.assignee_id);
  const standIn = memberName(members, task.stand_in_for);
  const meta = CATEGORY_META[task.category] ?? CATEGORY_META.other;
  const parts = [
    showAssignee ? (who ? (standIn ? tr('{0} für {1}', who, standIn) : who) : tr('Noch niemand')) : null,
    task.repeat_unit !== 'none' ? repeatLabel(task.repeat_unit, task.repeat_every) : null,
    pending ? 'wird gesendet' : null,
  ].filter(Boolean);
  const checked = !!task.done_at || pending || justDone;

  function done() {
    if (checked) return;
    tick();
    setJustDone(true);
    // kurz den gefüllten Haken zeigen, dann verschwindet die Zeile
    // Haken bleibt gesetzt, bis die Liste neu geladen ist (kein Zurückspringen während des Sendens)
    setTimeout(() => {
      Promise.resolve(onComplete(task)).finally(() => {
        setJustDone(false);
        swipe.current?.close();
      });
    }, 350);
  }

  const badge =
    state === 'overdue'
      ? { bg: theme.warningSoft, fg: theme.warning }
      : state === 'today'
        ? { bg: theme.accentSoft, fg: theme.accent }
        : { bg: theme.backgroundSelected, fg: theme.textSecondary };

  return (
    <Swipeable
      ref={swipe}
      friction={1.5}
      leftThreshold={90}
      overshootLeft={false}
      onSwipeableOpen={done}
      onSwipeableOpenStartDrag={() => (lastDrag.current = Date.now())}
      renderLeftActions={() => (
        <View style={[styles.swipeAction, { backgroundColor: theme.accent }]}>
          <Icon name="check" size={22} color={theme.onAccent} strokeWidth={3} />
          <ThemedText style={{ color: theme.onAccent, fontWeight: 700 }}>{tr('Erledigt')}</ThemedText>
        </View>
      )}>
      <View style={[styles.row, { backgroundColor: theme.backgroundElement, opacity: justDone ? 0.5 : 1 }]}>
        <CheckCircle checked={checked} onPress={() => !pending && done()} label={`${task.title} erledigt`} />
        <Pressable
          onPress={() => {
            if (Date.now() - lastDrag.current < 800) return;
            router.push({ pathname: '/task/[id]', params: { id: task.id } });
          }}
          style={({ pressed }) => [styles.body, { opacity: pressed ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={`${task.title}, ${dueLabel(task.due_on, today)}`}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <ThemedText numberOfLines={2} style={[{ fontWeight: 600 }, justDone ? { textDecorationLine: 'line-through' } : null]}>
              {task.title}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {`${meta.icon}  ${parts.join(' · ')}`}
            </ThemedText>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <View style={[styles.badge, { backgroundColor: badge.bg }]}>
              <ThemedText type="smallBold" style={{ color: badge.fg, fontSize: 12, lineHeight: 16 }}>
                {dueShort(task.due_on, today)}
              </ThemedText>
            </View>
            {task.swap_offered_by ? (
              <ThemedText type="small" style={{ color: theme.warning, fontSize: 12 }}>
                {tr('Zum Tausch')}
              </ThemedText>
            ) : null}
          </View>
        </Pressable>
      </View>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingLeft: Spacing.one, minHeight: 64 },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 10, paddingRight: Spacing.three, minHeight: 56 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  swipeAction: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingLeft: Spacing.four },
});

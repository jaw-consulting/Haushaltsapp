import { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { CategoryTile } from '@/components/avatar';
import { CheckCircle, ProgressRing } from '@/components/controls';
import { Icon } from '@/components/icons';
import { memberName, tick } from '@/components/task-row';
import { TaskToast } from '@/components/task-toast';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { PageInset, Radius, Spacing, TouchTarget } from '@/constants/theme';
import type { useComplete } from '@/hooks/use-complete';
import { usePendingTaskIds } from '@/hooks/use-outbox';
import { useTheme } from '@/hooks/use-theme';
import { tr } from '@/i18n';
import type { Member, Task } from '@/lib/supabase';
import { sharedNames } from '@/lib/today';
import { categoryLabel, dueLabel, dueShort, dueState } from '@/lib/tasks';

/**
 * Schnellübersicht hinter der Radmitte (spec 24): nur die Prio-1-Ämtli, direkt abhakbar. Die Karte wächst aus der Mitte.
 * Ist heute nichts Wichtiges offen, stehen da die nächsten wichtigen der Woche.
 */
export function ImportantSheet({
  visible,
  onClose,
  onAll,
  onOpen,
  onComplete,
  today,
  open,
  otherToday = 0,
  next,
  done,
  members,
  meId,
  showWho,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  onAll: () => void;
  onOpen: (t: Task) => void;
  onComplete: (t: Task) => void | Promise<void>;
  /** Heute als YYYY-MM-DD */
  today: string;
  /** Prio 1, heute fällig oder überfällig */
  open: Task[];
  /** Nutzertest R2 D1: wie viele eigene Ämtli heute noch in Prio 2 und 3 offen sind */
  otherToday?: number;
  /** Prio 1, später diese Woche */
  next: Task[];
  /** Prio 1, heute schon erledigt */
  done: number;
  members: Member[];
  /** Eigene Ämtli brauchen keinen Namen in der Zeile */
  meId?: string;
  showWho: boolean;
  actions: ReturnType<typeof useComplete>;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [grow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return;
    if (reduced) return grow.setValue(1);
    grow.setValue(0);
    Animated.spring(grow, { toValue: 1, friction: 8, tension: 90, useNativeDriver: true }).start();
  }, [visible, reduced, grow]);

  const total = open.length + done;
  const row = (t: Task) => (
    <QuickRow key={t.id} task={t} today={today} members={members} showWho={showWho && t.assignee_id !== meId} onOpen={onOpen} onComplete={onComplete} />
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.wrap}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.card,
            { backgroundColor: theme.backgroundElement },
            { opacity: grow, transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] },
          ]}
        >
          <View style={[styles.head, { backgroundColor: theme.hero }]}>
            <ProgressRing value={total ? done / total : 1} size={60} stroke={6} color={theme.joy} track="rgba(255,255,255,0.22)">
              {open.length === 0 ? (
                <Icon name="check" size={26} color={theme.onHero} strokeWidth={3} />
              ) : (
                <ThemedText style={{ color: theme.onHero, fontSize: 24, lineHeight: 30, fontWeight: 800 }}>{String(open.length)}</ThemedText>
              )}
            </ProgressRing>
            <View style={{ flex: 1 }}>
              <ThemedText type="section" accessibilityRole="header" style={{ color: theme.onHero }}>
                {tr('Das Wichtigste')}
              </ThemedText>
              <ThemedText type="small" style={{ color: theme.onHeroSoft }}>
                {open.length === 0
                  ? done > 0
                    ? tr('Alles Wichtige erledigt 🎉')
                    : tr('Heute ist nichts Wichtiges offen.')
                  : done > 0
                    ? tr('{0} von {1} erledigt', done, total)
                    : tr('Prio 1 für heute')}
              </ThemedText>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} style={styles.close}>
              <Icon name="close" size={22} color={theme.onHero} />
            </Pressable>
          </View>
          {open.length > 0 || next.length > 0 ? (
            <ScrollView style={{ maxHeight: height * 0.5 }} contentContainerStyle={{ paddingVertical: Spacing.two }}>
              {open.length > 0 ? (
                open.map(row)
              ) : (
                <>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.nextTitle}>
                    {tr('Als Nächstes')}
                  </ThemedText>
                  {next.slice(0, 3).map(row)}
                </>
              )}
            </ScrollView>
          ) : null}
          <View style={{ padding: Spacing.three, paddingTop: Spacing.two }}>
            <Button
              title={otherToday > 0 ? tr('Dazu heute {0} in Prio 2 und 3: ansehen', otherToday) : tr('Alle Ämtli ansehen')}
              variant="secondary"
              onPress={onAll}
            />
          </View>
        </Animated.View>
        <TaskToast actions={actions} />
      </View>
    </Modal>
  );
}

/** Eine Zeile zum schnellen Abhaken: ohne Wischen, dafür grosser Kreis. */
function QuickRow({
  task,
  today,
  members,
  showWho,
  onOpen,
  onComplete,
}: {
  task: Task;
  today: string;
  members: Member[];
  showWho: boolean;
  onOpen: (t: Task) => void;
  onComplete: (t: Task) => void | Promise<void>;
}) {
  const theme = useTheme();
  const pending = usePendingTaskIds().has(task.id);
  const [justDone, setJustDone] = useState(false);
  const checked = pending || justDone;
  const state = dueState(task.due_on, today);
  const overdue = state === 'overdue' && !checked;
  const who = showWho ? (task.assignment === 'all' ? sharedNames(task, members) : (memberName(members, task.assignee_id) ?? tr('offen'))) : categoryLabel(task.category);
  const meta = overdue ? `${dueLabel(task.due_on, today)} · ${who}` : state === 'upcoming' ? `${dueShort(task.due_on, today)} · ${who}` : who;

  function done() {
    if (checked) return;
    tick();
    setJustDone(true);
    // kurz den gefüllten Haken zeigen, dann verschwindet die Zeile
    setTimeout(() => {
      Promise.resolve(onComplete(task)).finally(() => setJustDone(false));
    }, 350);
  }
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onOpen(task)}
        accessibilityRole="button"
        accessibilityLabel={`${task.title}, ${dueLabel(task.due_on, today)}`}
        style={({ pressed }) => [styles.rowBody, { opacity: pressed ? 0.6 : 1 }]}
      >
        <CategoryTile category={task.category} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <ThemedText type="row" numberOfLines={2} style={checked ? { textDecorationLine: 'line-through', color: theme.textMuted } : null}>
            {task.title}
          </ThemedText>
          <ThemedText type="small" numberOfLines={1} style={{ color: overdue ? theme.overdue : theme.textSecondary, fontWeight: overdue ? 700 : 500 }}>
            {meta}
          </ThemedText>
        </View>
      </Pressable>
      <CheckCircle checked={checked} onPress={done} label={tr('{0} erledigt', task.title)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: PageInset },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)' },
  card: { width: '100%', maxWidth: 440, borderRadius: Radius.hero, overflow: 'hidden', boxShadow: '0 16px 48px rgba(0,0,0,0.3)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three },
  close: { width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  nextTitle: { fontWeight: 700, paddingHorizontal: Spacing.three, paddingTop: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: Spacing.two, minHeight: 64 },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: Spacing.three },
});

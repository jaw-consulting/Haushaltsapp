import * as Notifications from 'expo-notifications';
import { router, usePathname } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger } from 'expo-router/ui';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { Icon, type IconName } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { LocalReminders } from '@/components/local-reminders';
import { useWide } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useFamily } from '@/hooks/use-family';
import { useOutboxSync } from '@/hooks/use-outbox';
import { useTheme } from '@/hooks/use-theme';
import { plusHandler } from '@/lib/plus-button';
import { registerForPush, webPushGranted } from '@/lib/push';
import { syncReminderLang } from '@/lib/reminder-settings';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';
import { resumeAfterCamera } from '@/lib/expense-draft';
import { VoiceControl } from '@/components/voice-sheet';
import { TutorialCard } from '@/components/tutorial-bits';
import { useTutorialTarget } from '@/lib/tutorial';

/**
 * spec 20 (D10): Die App startet auf dem Dashboard «Start». Jeder Bereich (Ämtli, Einkauf, Finanzen, Projekte) ist eine
 * Kachel dort und hat oben links «‹ Start». Keine Tab-Leiste mehr, eine einzige Navigation auf Handy und Tablet.
 * Der Plus-Knopf schwebt unten rechts; jeder Bildschirm lässt unten genug Platz, damit er nichts verdeckt (U2).
 */
export default function TabsLayout() {
  const theme = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { session } = useAuth();
  const userId = session?.user.id;

  // S6: offline Abgehaktes nachschicken (Listen aktualisieren sich per Realtime)
  useOutboxSync();

  // Neustart während der Beleg-Kamera (Android beendet Browser oder App): zurück ins Formular
  const { household } = useHousehold();
  const householdId = household?.id;
  useEffect(() => {
    if (householdId && resumeAfterCamera(householdId) && !pathname.startsWith('/kasse/expense')) router.push('/kasse/expense');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdId]);

  // spec 30: keine persönlichen Mitteilungen auf dem gemeinsamen Tablet, ausser jemand schaltet sie in den Einstellungen ein
  const family = useFamily().active;
  const [local, setLocal] = useState(false);
  // Erinnerungen sind Kern der App (A3): beim ersten Öffnen nach Erlaubnis fragen
  useEffect(() => {
    // Im Browser nur still erneuern, wenn schon erlaubt (die Erlaubnis braucht einen Tipp in den Einstellungen)
    if (userId && !family && (Platform.OS !== 'web' || webPushGranted())) registerForPush(userId).then((r) => setLocal(r === 'local'), () => {});
    if (userId) syncReminderLang(userId).catch(() => {});
  }, [userId, family]);

  // Tipp auf eine Mitteilung öffnet den passenden Bildschirm (z. B. das angestupste Ämtli)
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
    });
    return () => sub.remove();
  }, []);

  // spec 17 V2: Plus öffnet ein kleines Menü (Neues Ämtli, Erledigt eintragen, Danke sagen),
  // ausser ein Bildschirm hat ihn übernommen (z. B. Einkauf: Eingabefeld)
  const [menu, setMenu] = useState(false);
  function onPlus() {
    const handler = plusHandler(pathname);
    if (handler) handler();
    else setMenu(true);
  }
  const go = (route: '/task/edit' | '/log-done' | '/thanks' | '/setup' | '/quick-round') => {
    setMenu(false);
    router.push(route);
  };

  const onTasks = pathname.startsWith('/tasks');
  const plusHidden = pathname.startsWith('/shopping') || pathname.startsWith('/todo');
  const plusRight = wide ? Spacing.five : Spacing.four;
  const plusBottom = Math.max(insets.bottom, Spacing.two) + Spacing.three;

  return (
    <Tabs style={{ flex: 1, backgroundColor: theme.background }}>
      {/* Die Routen brauchen ihre Trigger, sichtbar sind sie nicht: navigiert wird über die Kacheln auf «Start». */}
      <TabList style={styles.hidden}>
        <TabTrigger name="index" href="/" />
        <TabTrigger name="tasks" href="/tasks" />
        <TabTrigger name="todo" href="/todo" />
        <TabTrigger name="shopping" href="/shopping" />
        <TabTrigger name="household" href="/household" />
        <TabTrigger name="projects" href="/projects" />
        <TabTrigger name="savings" href="/savings" />
      </TabList>
      {userId && local && !family ? <LocalReminders userId={userId} /> : null}
      <View style={{ flex: 1 }}>
        <TabSlot style={{ flex: 1 }} />
        <TutorialCard bottom={plusBottom + 72} wide={wide} />
        {/* Einkauf und To-do haben ihr eigenes Eingabefeld mit Plus: kein zweiter Knopf */}
        {plusHidden ? null : <PlusButton onPress={onPlus} style={{ right: plusRight, bottom: plusBottom }} />}
        {/* spec 27: Sprechen, neben dem Plus */}
        <VoiceControl style={{ right: plusHidden ? plusRight : plusRight + 58 + 12, bottom: plusBottom }} />
      </View>
      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenu(false)} accessibilityLabel={tr('Schliessen')}>
          <View
            style={[
              styles.menu,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              { right: wide ? Spacing.five : Spacing.four, bottom: plusBottom + 72 },
            ]}
            accessibilityRole="menu">
            <MenuItem icon="plus" label={tr('Neues Ämtli')} onPress={() => go('/task/edit')} />
            <MenuItem
              icon="todo"
              label={tr('Neues To-do')}
              onPress={() => {
                setMenu(false);
                router.navigate({ pathname: '/todo', params: { neu: String(Date.now()) } });
              }}
            />
            {onTasks ? <MenuItem icon="grid" label={tr('Aus Vorlagen')} onPress={() => go('/setup')} /> : null}
            {onTasks ? <MenuItem icon="today" label={tr('Ich hab 10 Minuten')} onPress={() => go('/quick-round')} /> : null}
            <MenuItem icon="check" label={tr('Erledigt eintragen')} onPress={() => go('/log-done')} />
            <MenuItem icon="heart" label={tr('Danke sagen')} onPress={() => go('/thanks')} />
          </View>
        </Pressable>
      </Modal>
    </Tabs>
  );
}

function MenuItem({ icon, emoji, label, onPress }: { icon?: IconName; emoji?: string; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.menuItem, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
      <View style={[styles.menuIcon, { backgroundColor: theme.accentSoft }]}>
        {icon ? <Icon name={icon} size={20} color={theme.accent} /> : <ThemedText>{emoji}</ThemedText>}
      </View>
      <ThemedText style={{ fontWeight: 700, fontSize: 17 }}>{label}</ThemedText>
    </Pressable>
  );
}

function PlusButton({ onPress, style }: { onPress: () => void; style: ViewStyle }) {
  const theme = useTheme();
  // spec 17 V12: Rundgang zeigt hier "Neues Ämtli" und "Danke sagen"
  const plus = useTutorialTarget('plus');
  const thanks = useTutorialTarget('thanks');
  return (
    <View
      style={[
        styles.plusWrap,
        style,
        plus || thanks ? { borderWidth: 3, borderColor: theme.accent, borderRadius: 24, padding: 2 } : null,
      ]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={tr('Neu hinzufügen')}
        style={({ pressed }) => [styles.plus, { backgroundColor: theme.accentFill, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
        <Icon name="plus" size={28} color={theme.onAccent} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' },
  menu: { position: 'absolute', minWidth: 240, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.two, gap: 2 },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: TouchTarget + 8,
    paddingHorizontal: Spacing.two,
    borderRadius: 12,
  },
  menuIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  plusWrap: { position: 'absolute' },
  plus: {
    width: 58,
    height: 58,
    minWidth: TouchTarget,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 6px 16px rgba(21,99,186,0.32)',
  },
});

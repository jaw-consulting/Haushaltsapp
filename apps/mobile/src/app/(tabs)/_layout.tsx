import * as Notifications from 'expo-notifications';
import { router, usePathname } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr, t } from '@/i18n';

import { Icon, type IconName } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { useWide } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useOutboxSync } from '@/hooks/use-outbox';
import { useTheme } from '@/hooks/use-theme';
import { plusHandler } from '@/lib/plus-button';
import { registerForPush, webPushGranted } from '@/lib/push';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';
import { resumeAfterCamera } from '@/lib/expense-draft';
import { TutorialCard } from '@/components/tutorial-bits';
import { useTutorialTarget } from '@/lib/tutorial';

/** Bereiche, die unter "Mehr" liegen: dort bleibt "Mehr" markiert. */
const MORE_ROUTES = ['/household', '/projects', '/savings'];

/**
 * U1/spec 17 V2: vier Tabs (Heute, Ämtli, Einkauf, Mehr). Handy: unten. Breite Bildschirme: seitliche Leiste.
 * Die Navigation teilt sich den Platz mit dem Inhalt (kein Schweben), darum überdeckt sie nie einen Knopf (U2).
 */
export default function TabsLayout() {
  const theme = useTheme();
  const wide = useWide();
  // Handy quer: wenig Höhe, darum eine kompakte Leiste
  const compact = useWindowDimensions().height < 520;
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

  // Erinnerungen sind Kern der App (A3): beim ersten Öffnen nach Erlaubnis fragen
  useEffect(() => {
    // Im Browser nur still erneuern, wenn schon erlaubt (die Erlaubnis braucht einen Tipp in den Einstellungen)
    if (userId && (Platform.OS !== 'web' || webPushGranted())) registerForPush(userId).catch(() => {});
  }, [userId]);

  // Tipp auf eine Mitteilung öffnet den passenden Bildschirm (z. B. das angestupste Ämtli)
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
    });
    return () => sub.remove();
  }, []);

  const moreFocused = MORE_ROUTES.some((r) => pathname.startsWith(r));

  // spec 17 V2: Plus öffnet ein kleines Menü (Neues Ämtli, Erledigt eintragen, Danke sagen),
  // ausser ein Bildschirm hat ihn übernommen (z. B. Einkauf: Eingabefeld)
  const [menu, setMenu] = useState(false);
  function onPlus() {
    const handler = plusHandler(pathname);
    if (handler) handler();
    else setMenu(true);
  }
  const go = (route: '/task/edit' | '/log-done' | '/thanks') => {
    setMenu(false);
    router.push(route);
  };

  const list = (
    <TabList
      style={[
        wide ? styles.rail : styles.bar,
        {
          backgroundColor: theme.tabBar,
          borderColor: theme.border,
          paddingBottom: wide ? Spacing.three : Math.max(insets.bottom, Spacing.two),
          paddingTop: wide ? insets.top + (compact ? Spacing.two : Spacing.three) : Spacing.two,
          gap: wide && compact ? 0 : wide ? Spacing.two : 0,
        },
      ]}>
      {wide ? <PlusButton onPress={onPlus} wide compact={compact} /> : null}
      <TabTrigger name="index" href="/" asChild>
        <TabButton icon="today" label={t('tab.today')} wide={wide} compact={compact} />
      </TabTrigger>
      <TabTrigger name="tasks" href="/tasks" asChild>
        <TabButton icon="home" label={t('tab.tasks')} wide={wide} compact={compact} />
      </TabTrigger>
      <TabTrigger name="shopping" href="/shopping" asChild>
        <TabButton icon="cart" label={t('tab.shopping')} wide={wide} compact={compact} />
      </TabTrigger>
      <TabTrigger name="household" href="/household" asChild>
        <TabButton icon="more" label={t('tab.household')} wide={wide} compact={compact} forceFocused={moreFocused} />
      </TabTrigger>
      {/* Projekte und Sparziele sind über "Mehr" erreichbar */}
      <TabTrigger name="projects" href="/projects" style={styles.hidden} />
      <TabTrigger name="savings" href="/savings" style={styles.hidden} />
      {!wide ? <PlusButton onPress={onPlus} /> : null}
    </TabList>
  );

  return (
    <Tabs style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: theme.background }}>
      {wide ? list : null}
      <View style={{ flex: 1 }}>
        <TabSlot style={{ flex: 1 }} />
        <TutorialCard bottom={Spacing.three} wide={wide} />
      </View>
      {wide ? null : list}
      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenu(false)} accessibilityLabel={tr('Schliessen')}>
          <View
            style={[
              styles.menu,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              wide
                ? { left: 112, top: insets.top + Spacing.three }
                : { right: Spacing.three, bottom: Math.max(insets.bottom, Spacing.two) + 80 },
            ]}
            accessibilityRole="menu">
            <MenuItem icon="plus" label={tr('Neues Ämtli')} onPress={() => go('/task/edit')} />
            <MenuItem icon="check" label={tr('Erledigt eintragen')} onPress={() => go('/log-done')} />
            <MenuItem icon="heart" label={tr('Danke sagen')} onPress={() => go('/thanks')} />
          </View>
        </Pressable>
      </Modal>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & {
  ref?: React.Ref<any>;
  icon: IconName;
  label: string;
  wide: boolean;
  compact?: boolean;
  forceFocused?: boolean;
};

function TabButton({ icon, label, wide, compact, isFocused, forceFocused, ...props }: TabButtonProps) {
  const theme = useTheme();
  const focused = isFocused || forceFocused;
  const color = focused ? theme.accent : theme.textSecondary;
  return (
    <Pressable
      {...props}
      // Web: Links mit aria-current (eine Tab-Liste darf keinen Plus-Knopf enthalten), App: Tabs für VoiceOver/TalkBack
      accessibilityRole={Platform.OS === 'web' ? 'link' : 'tab'}
      accessibilityState={Platform.OS === 'web' ? undefined : { selected: !!focused }}
      aria-current={focused ? 'page' : undefined}
      accessibilityLabel={label}
      style={({ pressed }) => [
        wide ? styles.railTab : styles.tab,
        wide && compact ? { minHeight: 56 } : null,
        { opacity: pressed ? 0.7 : 1 },
      ]}>
      <View style={[styles.iconPill, { backgroundColor: focused ? theme.accentSoft : 'transparent' }]}>
        <Icon name={icon} size={22} color={color} strokeWidth={focused ? 2.3 : 2} />
      </View>
      <ThemedText style={[styles.label, { color, fontWeight: focused ? 700 : 600 }]} numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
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

function PlusButton({ onPress, wide, compact }: { onPress: () => void; wide?: boolean; compact?: boolean }) {
  const theme = useTheme();
  // spec 17 V12: Rundgang zeigt hier "Neues Ämtli" und "Danke sagen"
  const plus = useTutorialTarget('plus');
  const thanks = useTutorialTarget('thanks');
  return (
    <View
      style={[
        wide ? [styles.railPlusWrap, compact ? { marginBottom: Spacing.one } : null] : styles.plusWrap,
        plus || thanks ? { borderWidth: 3, borderColor: theme.accent, borderRadius: 24, padding: 2 } : null,
      ]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={tr('Neu hinzufügen')}
        style={({ pressed }) => [
          styles.plus,
          compact ? { width: 48, height: 48, borderRadius: 16 } : null,
          { backgroundColor: theme.accent, transform: [{ scale: pressed ? 0.94 : 1 }] },
        ]}>
        <Icon name="plus" size={28} color={theme.onAccent} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.two,
  },
  rail: {
    width: 96,
    flexDirection: 'column',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: Spacing.two,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56, gap: 2 },
  railTab: { width: 88, alignItems: 'center', justifyContent: 'center', minHeight: 64, gap: 2 },
  iconPill: { width: 56, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 16 },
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
  plusWrap: { width: 72, alignItems: 'center', justifyContent: 'center' },
  railPlusWrap: { marginBottom: Spacing.three },
  plus: {
    width: 58,
    height: 58,
    minWidth: TouchTarget,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 6px 16px rgba(18,105,79,0.32)',
  },
});

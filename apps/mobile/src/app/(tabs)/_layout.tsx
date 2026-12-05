import * as Notifications from 'expo-notifications';
import { router, usePathname } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr , t } from '@/i18n';

import { Icon, type IconName } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { useWide } from '@/components/ui';
import { Spacing, TouchTarget } from '@/constants/theme';
import { useOutboxSync } from '@/hooks/use-outbox';
import { useTheme } from '@/hooks/use-theme';
import { plusHandler } from '@/lib/plus-button';
import { registerForPush } from '@/lib/push';
import { useAuth } from '@/providers/auth';

/** Bereiche, die unter "Mehr" liegen: dort bleibt "Mehr" markiert. */
const MORE_ROUTES = ['/household', '/projects', '/savings'];

/**
 * U1: vier Tabs (Heute, Zuhause, Einkauf, Mehr). Handy: unten. Breite Bildschirme: seitliche Leiste.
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

  // Erinnerungen sind Kern der App (A3): beim ersten Öffnen nach Erlaubnis fragen
  useEffect(() => {
    if (userId) registerForPush(userId).catch(() => {});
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

  function onPlus() {
    const handler = plusHandler(pathname);
    if (handler) handler();
    else router.push('/quick-add');
  }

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
      <TabSlot style={{ flex: 1 }} />
      {wide ? null : list}
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & { ref?: React.Ref<any>; icon: IconName; label: string; wide: boolean; compact?: boolean; forceFocused?: boolean };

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
      style={({ pressed }) => [wide ? styles.railTab : styles.tab, wide && compact ? { minHeight: 56 } : null, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.iconPill, { backgroundColor: focused ? theme.accentSoft : 'transparent' }]}>
        <Icon name={icon} size={24} color={color} strokeWidth={focused ? 2.4 : 2} />
      </View>
      <ThemedText style={[styles.label, { color, fontWeight: focused ? 800 : 600 }]} numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function PlusButton({ onPress, wide, compact }: { onPress: () => void; wide?: boolean; compact?: boolean }) {
  const theme = useTheme();
  return (
    <View style={wide ? [styles.railPlusWrap, compact ? { marginBottom: Spacing.one } : null] : styles.plusWrap}>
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
  plusWrap: { width: 72, alignItems: 'center', justifyContent: 'center' },
  railPlusWrap: { marginBottom: Spacing.three },
  plus: {
    width: 56,
    height: 56,
    minWidth: TouchTarget,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 4px 12px rgba(20,145,111,0.35)',
  },
});

import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { useOutboxSync } from '@/hooks/use-outbox';
import { registerForPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';

export default function TabsLayout() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const { session } = useAuth();
  const { household } = useHousehold();
  const renovation = !!household?.enabled_modules.includes('renovation');
  const savings = !!household?.enabled_modules.includes('savings');
  const userId = session?.user.id;

  // D8: einmal nach der Einwilligung zur anonymen Statistik fragen
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    supabase
      .from('profiles')
      .select('analytics_consent_at')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (alive && !error && !data?.analytics_consent_at) router.push('/consent');
      });
    return () => {
      alive = false;
    };
  }, [userId]);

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

  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      labelStyle={{ selected: { color: colors.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Heute</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} md="today" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks">
        <NativeTabs.Trigger.Label>Ämtli</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'checklist', selected: 'checklist.checked' }} md="checklist" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="projects" hidden={!renovation}>
        <NativeTabs.Trigger.Label>Bau</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'hammer', selected: 'hammer.fill' }} md="construction" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="savings" hidden={!savings}>
        <NativeTabs.Trigger.Label>Sparen</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'banknote', selected: 'banknote.fill' }} md="savings" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="shopping">
        <NativeTabs.Trigger.Label>Einkauf</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'cart', selected: 'cart.fill' }} md="shopping_cart" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="household">
        <NativeTabs.Trigger.Label>Haushalt</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

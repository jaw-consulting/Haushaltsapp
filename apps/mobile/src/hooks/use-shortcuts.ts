import * as QuickActions from 'expo-quick-actions';
import { useQuickActionRouting } from 'expo-quick-actions/router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { SHORTCUTS } from '@/lib/shortcuts';

/** H8: Kurzbefehle auf dem App-Symbol (lange drücken) setzen und beim Antippen dorthin navigieren. */
export function useShortcuts(enabled: boolean) {
  useQuickActionRouting();
  useEffect(() => {
    if (Platform.OS === 'web') return;
    QuickActions.setItems(
      enabled
        ? SHORTCUTS.map((s) => ({
            id: s.id,
            title: s.title,
            subtitle: s.subtitle,
            icon: Platform.OS === 'ios' ? s.icon : null,
            params: { href: s.href },
          }))
        : [],
    ).catch(() => {});
  }, [enabled]);
}

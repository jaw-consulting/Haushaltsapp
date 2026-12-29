import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { Planned } from './local-plan';

// Mitteilungen, die sich das Handy selbst stellt (spec 36). Nötig, solange die Android-App keinen Push-Dienst hat:
// Sie kommen auch ohne Netz, kennen aber nur den Stand vom letzten Öffnen der App.
let queue: Promise<void> = Promise.resolve();

/** Ersetzt alle geplanten Mitteilungen. Nacheinander, damit sich zwei Läufe nicht mischen. */
export function setLocalReminders(plan: Planned[]): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  queue = queue
    .then(async () => {
      await Notifications.cancelAllScheduledNotificationsAsync();
      for (const p of plan) {
        await Notifications.scheduleNotificationAsync({
          identifier: p.id,
          content: { title: p.title, body: p.body, data: { url: p.url }, sound: true },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: 'default' },
        });
      }
    })
    .catch((e) => console.warn('Erinnerungen planen', e));
  return queue;
}

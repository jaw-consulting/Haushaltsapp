import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { tr } from '../i18n';

import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type PushResult = 'ok' | 'denied' | 'unsupported' | 'not-configured';

/**
 * Fragt die Erlaubnis für Mitteilungen und speichert das Expo-Push-Token.
 * Braucht ein EAS-Projekt (extra.eas.projectId in app.json); ohne das geht es auf echten Geräten nicht.
 */
export async function registerForPush(userId: string): Promise<PushResult> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return 'not-configured';

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: tr('Erinnerungen'),
      importance: AndroidImportance.DEFAULT,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return 'denied';

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await supabase.from('push_tokens').upsert({ token, user_id: userId, platform: Platform.OS as 'ios' | 'android' });
  return 'ok';
}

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

/** 'local' = kein Push-Dienst, aber erlaubt: das Handy stellt sich die Erinnerungen selbst (spec 36). */
export type PushResult = 'ok' | 'local' | 'denied' | 'unsupported' | 'not-configured' | 'install-first';

/**
 * Fragt die Erlaubnis für Mitteilungen und speichert das Expo-Push-Token.
 * Braucht ein EAS-Projekt (extra.eas.projectId in app.json); ohne das geht es auf echten Geräten nicht.
 */
export async function registerForPush(userId: string): Promise<PushResult> {
  if (Platform.OS === 'web') return registerWebPush(userId);
  if (!Device.isDevice) return 'unsupported';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: tr('Erinnerungen'),
      importance: AndroidImportance.DEFAULT,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return 'denied';

  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.from('push_tokens').upsert({ token, user_id: userId, platform: Platform.OS as 'ios' | 'android' });
    if (!error) return 'ok';
  } catch {
    // Android ohne Firebase: es gibt kein Push-Token
  }
  return 'local';
}

/** Öffentlicher VAPID-Schlüssel für Web-Push (kein Geheimnis): aus der Umgebung oder von Supabase. */
async function vapidPublicKey(): Promise<string> {
  if (process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY) return process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
  const { data } = await supabase.rpc('vapid_public_key');
  return typeof data === 'string' ? data : '';
}

function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Läuft die Web-App als installierte App (Startbildschirm)? */
function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

/**
 * Web-Push über den Service Worker (sw.js). Auf dem iPhone geht das nur, wenn die App auf dem
 * Startbildschirm installiert ist (iOS 16.4+). Die Subscription wird als JSON in push_tokens gespeichert.
 */
async function registerWebPush(userId: string): Promise<PushResult> {
  if (typeof window === 'undefined') return 'unsupported';
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return ios && !isStandalone() ? 'install-first' : 'unsupported';
  }
  const key = await vapidPublicKey();
  if (!key) return 'not-configured';
  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(key) }));
  const { error } = await supabase.from('push_tokens').upsert({ token: JSON.stringify(sub.toJSON()), user_id: userId, platform: 'web' });
  if (error) throw error;
  return 'ok';
}

/** Sind Mitteilungen auf diesem Gerät erlaubt? */
export async function pushAllowed(): Promise<boolean> {
  if (Platform.OS === 'web') return webPushGranted();
  return (await Notifications.getPermissionsAsync()).status === 'granted';
}

/** Probe-Mitteilung, sofort und nur auf diesem Gerät. */
export async function sendSample(title: string, body: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) return false;
    await reg.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: '/' } });
    return true;
  }
  await Notifications.scheduleNotificationAsync({ content: { title, body, data: { url: '/' } }, trigger: null });
  return true;
}

// Hinweis auf dem Start, bis die Seite «Erinnerungen» einmal offen war
const SEEN = 'reminders:seen';
export function markRemindersSeen() {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(SEEN, '1');
  } catch {
    // nicht speicherbar: Hinweis bleibt
  }
}
export function remindersSeen(): boolean {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage?.getItem(SEEN) === '1';
  } catch {
    return true;
  }
}

/** Ist auf diesem Gerät Web-Push schon erlaubt? Dann kann die App die Subscription still erneuern. */
export function webPushGranted(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
}

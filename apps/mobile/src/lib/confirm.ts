import { Alert, Platform } from 'react-native';
import { tr } from '@/i18n';

/**
 * Auftrag 23 (K1): Rückfrage vor dem Löschen, die auch im Web erscheint.
 * In react-native-web ist Alert.alert leer, darum dort window.confirm.
 */
export function confirmDestructive(title: string, message: string, confirmLabel: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    const ok = typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${title}\n\n${message}`) : false;
    if (ok) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: tr('Abbrechen'), style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}

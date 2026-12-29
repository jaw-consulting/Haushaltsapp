import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { PIN_LENGTH } from '@/lib/family-tablet';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

/** Vier Ziffern mit grossen Tasten. Nach der letzten Ziffer meldet sich das Feld und leert sich. */
export function PinPad({ onDone, disabled }: { onDone: (pin: string) => void; disabled?: boolean }) {
  const theme = useTheme();
  const [pin, setPin] = useState('');

  function press(k: string) {
    if (k === 'del') return setPin(pin.slice(0, -1));
    const next = pin + k;
    if (next.length < PIN_LENGTH) return setPin(next);
    setPin('');
    onDone(next);
  }

  return (
    <View style={{ alignItems: 'center', gap: Spacing.four }}>
      <View style={styles.dots} accessible accessibilityLabel={tr('{0} von {1} Ziffern', pin.length, PIN_LENGTH)}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View key={i} style={[styles.dot, { borderColor: theme.accent, backgroundColor: i < pin.length ? theme.accentFill : 'transparent' }]} />
        ))}
      </View>
      <View style={styles.pad}>
        {KEYS.map((k, i) =>
          k === '' ? (
            <View key={i} style={styles.key} />
          ) : (
            <Pressable
              key={i}
              disabled={disabled}
              onPress={() => press(k)}
              accessibilityRole="button"
              accessibilityLabel={k === 'del' ? tr('Ziffer löschen') : k}
              style={({ pressed }) => [
                styles.key,
                { backgroundColor: k === 'del' ? 'transparent' : pressed ? theme.backgroundSelected : theme.backgroundElement, opacity: disabled ? 0.4 : 1 },
              ]}>
              {k === 'del' ? (
                <Icon name="back" size={28} color={theme.text} />
              ) : (
                <ThemedText style={{ fontSize: 28, lineHeight: 36, fontWeight: 700 }}>{k}</ThemedText>
              )}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', gap: Spacing.three },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  pad: { width: 264, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  key: { width: 80, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});

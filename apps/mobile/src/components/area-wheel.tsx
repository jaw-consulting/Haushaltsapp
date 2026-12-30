import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Icon, type IconName } from '@/components/icons';

/** Testkunden 29.12. (Elif: «Die Icons sind noch Büro»): bunte Figuren statt Strich-Symbole; ausgeschaltete Bereiche bleiben Strich. */
const WHEEL_EMOJI: Record<string, string> = { tasks: '🧹', todo: '📝', shopping: '🛒', savings: '🐷', projects: '🔨', kids: '🧸', car: '🚗' };
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { wheelTint } from '@/constants/theme';

export type WheelArea = {
  key: string;
  icon: IconName;
  title: string;
  /** Kurze Zahl im Segment, z. B. offene Ämtli. */
  badge?: string;
  /** Für Screenreader: was der Bereich gerade sagt. */
  caption: string;
  onPress: () => void;
  /** Ausgeschaltet: nur Umriss, Antippen bietet das Einschalten an. */
  ghost?: boolean;
};

/**
 * Ringsegment von a0 bis a1 (Bogenmass, 0 = oben, im Uhrzeigersinn) mit gleich breiter Fuge `gap` (px) zum Nachbarn:
 * am Innenrand wird dafür mehr Winkel weggenommen als am Aussenrand.
 */
function segment(c: number, r0: number, r1: number, a0: number, a1: number, gap: number) {
  const p = (r: number, a: number) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
  const go = gap / 2 / r1;
  const gi = gap / 2 / r0;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${p(r1, a0 + go)} A ${r1} ${r1} 0 ${large} 1 ${p(r1, a1 - go)} L ${p(r0, a1 - gi)} A ${r0} ${r0} 0 ${large} 0 ${p(r0, a0 + gi)} Z`;
}

/**
 * Auswahlrad der Startseite (Jamal 2026-12-22, Vorlage aus seiner Vertriebsmatrix): Ring aus Bereichen, schlicht in
 * einer Farbe (weniger ist mehr), in der Mitte der Tag. Jedes Segment ist ein eigener Knopf mit Name, Symbol und Zahl.
 */
export function AreaWheel({ areas, size, center }: { areas: WheelArea[]; size: number; center: ReactNode }) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const n = Math.max(areas.length, 1);
  const cx = size / 2;
  const R = size / 2 - 2;
  const r = size * 0.21;
  // Kleine Räder (iPhone SE mit Hinweisen): Symbol und Schrift kleiner, Knöpfe näher zur Mitte, damit unten nichts abgeschnitten wird
  const k = Math.min(1, Math.max(0.8, size / 300));
  const mid = (R + r) / 2 + (k < 1 ? -2 : size * 0.025);
  const step = (2 * Math.PI) / n;
  // Knopf so breit wie das Segment erlaubt (lange Namen, grosse Schrift), so hoch, dass er die Mitte nicht berührt
  // Ab sechs Bereichen (mit To-do, spec 26) etwas kleiner, damit sich die Tippflächen der Nachbarn nicht überlappen
  const dense = n >= 6;
  const bw = Math.min(size * (dense ? 0.28 : 0.34), (2 * Math.PI * mid) / n - 10);
  const bh = size * (dense ? 0.18 : 0.21);
  // D24: Figur nie grösser als der Platz über der Beschriftung (kleines Rad mit 6 Feldern)
  const emo = Math.max(14, Math.min(Math.round(26 * k), Math.floor(bh - 26)));
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        {areas.map((a, i) => {
          const a0 = i * step - step / 2;
          const a1 = a0 + step;
          const d = n === 1 ? segment(cx, r, R, 0, 2 * Math.PI - 0.001, 0) : segment(cx, r, R, a0, a1, 8);
          return (
            <Path
              key={a.key}
              d={d}
              fill={a.ghost ? 'transparent' : wheelTint(a.key, dark).bg}
              stroke={a.ghost ? theme.border : 'transparent'}
              strokeWidth={a.ghost ? 1.5 : 0}
              strokeDasharray={a.ghost ? '6 5' : undefined}
            />
          );
        })}
      </Svg>
      {areas.map((a, i) => {
        const ang = i * step;
        const x = cx + mid * Math.sin(ang);
        const y = cx - mid * Math.cos(ang);
        return (
          <Pressable
            key={a.key}
            onPress={a.onPress}
            accessibilityRole="button"
            accessibilityLabel={a.badge ? `${a.title}: ${a.badge} ${a.caption}` : `${a.title}: ${a.caption}`}
            style={({ pressed }) => [
              styles.seg,
              {
                width: bw,
                height: bh,
                left: x - bw / 2,
                top: y - bh / 2,
                borderRadius: bh / 2,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              },
            ]}
          >
            <View>
              {a.ghost || !WHEEL_EMOJI[a.key] ? (
                <Icon name={a.icon} size={Math.round(26 * k)} color={a.ghost ? theme.textMuted : wheelTint(a.key, dark).fg} />
              ) : (
                <ThemedText accessible={false} style={{ fontSize: emo, lineHeight: Math.round(emo * 1.15), textAlign: 'center' }}>
                  {WHEEL_EMOJI[a.key]}
                </ThemedText>
              )}
              {a.badge ? (
                <View style={[styles.badge, { backgroundColor: theme.accentFill, borderColor: wheelTint(a.key, dark).bg }]}>
                  <ThemedText style={[styles.badgeText, { color: theme.onAccent }]}>{a.badge}</ThemedText>
                </View>
              ) : null}
            </View>
            <ThemedText
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.label, k < 1 && { fontSize: 13, lineHeight: 16 }, { color: a.ghost ? theme.textSecondary : theme.text }]}
            >
              {a.title}
            </ThemedText>
          </Pressable>
        );
      })}
      <View
        style={[
          styles.center,
          {
            width: r * 2 - 14,
            height: r * 2 - 14,
            left: cx - r + 7,
            top: cx - r + 7,
            borderRadius: r,
            backgroundColor: theme.backgroundElement,
            borderColor: theme.border,
          },
        ]}
      >
        {center}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { position: 'absolute', alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontSize: 14, lineHeight: 18, fontWeight: 700, maxWidth: '100%' },
  badge: {
    position: 'absolute',
    top: -8,
    right: -22,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  badgeText: { fontSize: 12, lineHeight: 15, fontWeight: 800 },
  center: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
});

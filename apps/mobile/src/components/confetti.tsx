import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** Feste Zufallszahl je Wurf und Teilchen (rein, damit React beim Neuzeichnen nichts springen lässt). */
function rnd(seed: string, i: number, k: number) {
  let h = 2166136261;
  for (const c of `${seed}:${i}:${k}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Testkunden 29.12. (Pascal: «Das Konfetti fliegt oben, ich hab unten getippt»): im Web vom letzten Tipp aus werfen. */
let lastTap: { x: number; y: number; at: number } | null = null;
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => (lastTap = { x: e.clientX, y: e.clientY, at: Date.now() }), { capture: true, passive: true });
}

const COLORS = ['#FF7A59', '#FFC857', '#7BC8A4', '#A78BFA', '#6EC1E4', '#F78FB3'];

/**
 * Richtung A, Schritt 3 (Testkunden 29.12.: «Abhaken soll sich wie ein kleiner Sieg anfühlen»): kurzer Konfetti-Wurf
 * von unten. Ohne Tippen-Sperre, bei «Bewegung reduzieren» aus. `burst` wechseln = neuer Wurf.
 */
export function Confetti({ burst }: { burst: string | number | null | undefined }) {
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [t] = useState(() => new Animated.Value(0));
  const pieces = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        dx: (rnd(String(burst), i, 1) - 0.5) * width * 0.6,
        up: height * (0.18 + rnd(String(burst), i, 2) * 0.17),
        spin: (rnd(String(burst), i, 3) - 0.5) * 900,
        size: 7 + rnd(String(burst), i, 4) * 6,
        round: i % 3 === 0,
        color: COLORS[i % COLORS.length],
      })),
    [burst, width, height],
  );

  useEffect(() => {
    if (!burst || reduced) return;
    t.setValue(0);
    Animated.timing(t, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [burst, reduced, t]);

  if (!burst || reduced) return null;
  // Tipp der letzten 3 Sekunden als Startpunkt; sonst unten in der Mitte
  // eslint-disable-next-line react-hooks/purity
  const tap = lastTap && Date.now() - lastTap.at < 3000 ? lastTap : null;
  const origin = tap ? { left: tap.x, top: tap.y } : { left: width / 2, bottom: 90 };
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, Platform.OS === 'web' && ({ position: 'fixed', zIndex: 50 } as unknown as object)]} accessible={false} importantForAccessibility="no-hide-descendants">
      {pieces.map((p, i) => {
        // Wurfparabel: schnell hoch, dann fallen
        const y = t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, -p.up, -p.up * 0.5] });
        const x = t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, p.dx * 0.75, p.dx] });
        const r = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] });
        const o = t.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] });
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              ...origin,
              width: p.size,
              height: p.round ? p.size : p.size * 0.5,
              borderRadius: p.round ? p.size / 2 : 2,
              backgroundColor: p.color,
              opacity: o,
              transform: [{ translateX: x }, { translateY: y }, { rotate: r }],
            }}
          />
        );
      })}
    </View>
  );
}

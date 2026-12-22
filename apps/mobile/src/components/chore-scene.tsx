import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { tr } from '@/i18n';

import { DrawnArt, isDrawn, SceneBack } from '@/components/chore-scene-art';
import { Burst } from '@/components/pet';
import { ThemedText } from '@/components/themed-text';
import { playSound } from '@/lib/kid-audio';
import { NOTES } from '@/lib/sound-files';
import { SCENE_BOX, type Scene, type SceneItem } from '@/lib/chore-scene';

const MOVE_MS = 520;
const EASE = Easing.bezier(0.3, 0.9, 0.3, 1);

function Art({ art, size }: { art: string; size: number }) {
  if (isDrawn(art)) return <DrawnArt art={art} size={size} />;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <ThemedText style={{ fontSize: size * 0.82, lineHeight: size * 1.05 }}>{art}</ThemedText>
    </View>
  );
}

/** Ein Gegenstand der Szene; p läuft von 0 (Unordnung) bis 1 (erledigt). */
function Item({ item, p, s }: { item: SceneItem; p: SharedValue<number>; s: number }) {
  const size = item.size * s;
  const { from, to, how, tilt = 0 } = item;
  const flies = how === 'move' || how === 'into';
  const style = useAnimatedStyle(() => {
    const v = p.get();
    const arc = flies ? Math.sin(Math.PI * v) * 34 : 0;
    return {
      opacity: how === 'into' ? (v > 0.8 ? Math.max(0, (1 - v) / 0.2) : 1) : how === 'clean' ? 1 - v : 1,
      transform: [
        { translateX: (from[0] + (to[0] - from[0]) * v) * s - size / 2 },
        { translateY: (from[1] + (to[1] - from[1]) * v - arc) * s - size / 2 },
        { rotate: `${tilt * (1 - v)}deg` },
        { scale: how === 'grow' ? 0.32 + 0.68 * v : how === 'into' ? 1 - 0.45 * v : how === 'clean' ? 1 - 0.5 * v : 1 },
      ],
      // Blumen wachsen aus dem Topf, nicht aus der Mitte
      transformOrigin: how === 'grow' ? '50% 100%' : '50% 50%',
    };
  });
  const shine = useAnimatedStyle(() => ({
    opacity: p.get(),
    transform: [{ translateX: to[0] * s - size / 2 }, { translateY: to[1] * s - size / 2 }, { scale: 0.3 + 0.6 * p.get() }],
  }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.item, style]}>
        <Art art={item.art} size={size} />
      </Animated.View>
      {how === 'clean' ? (
        <Animated.View pointerEvents="none" style={[styles.item, shine]}>
          <Art art="✨" size={size} />
        </Animated.View>
      ) : null}
    </>
  );
}

function Stage({ scene, width, children }: { scene: Scene; width: number; children: React.ReactNode }) {
  const s = width / SCENE_BOX.w;
  const big = scene.kind === 'pet' ? { at: [246, 118], size: 120 } : scene.kind === 'other' ? { at: [160, 116], size: 104 } : null;
  return (
    <View style={{ width, height: SCENE_BOX.h * s, overflow: 'hidden' }}>
      <SceneBack kind={scene.kind} width={width} />
      {big ? (
        <View pointerEvents="none" style={[styles.item, { left: (big.at[0] - big.size / 2) * s, top: (big.at[1] - big.size / 2) * s }]}>
          <Art art={scene.picture} size={big.size * s} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

const STEP_MS = 750;
const HOLD_MS = 1900;

function AutoItem({ item, i, n, clock, s }: { item: SceneItem; i: number; n: number; clock: SharedValue<number>; s: number }) {
  const total = n * STEP_MS + HOLD_MS;
  const p = useDerivedValue(() => {
    const ms = clock.get() * total;
    // zum Schluss kurz zurück zum Anfang, damit der Film ohne Sprung neu beginnt
    const back = Math.min(1, Math.max(0, (ms - total + 450) / 400));
    const v = Math.min(1, Math.max(0, (ms - 500 - i * STEP_MS) / 600));
    return v * v * (3 - 2 * v) * (1 - back);
  });
  return <Item item={item} p={p} s={s} />;
}

/** Kleiner Film auf der Ämtli-Karte: zeigt in einer Schleife, was zu tun ist. */
export function SceneFilm({ scene, playing }: { scene: Scene; playing: boolean }) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const clock = useSharedValue(0);
  const n = scene.items.length;
  useEffect(() => {
    if (!playing || reduced) return;
    clock.set(0);
    clock.set(withRepeat(withTiming(1, { duration: n * STEP_MS + HOLD_MS, easing: Easing.linear }), -1));
    return () => cancelAnimation(clock);
  }, [clock, n, playing, reduced]);
  return (
    <View style={styles.film} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} aria-hidden>
      {width > 0 ? (
        <Stage scene={scene} width={width}>
          {scene.items.map((item, i) => (
            <AutoItem key={i} item={item} i={i} n={n} clock={clock} s={width / SCENE_BOX.w} />
          ))}
        </Stage>
      ) : null}
    </View>
  );
}

function TapItem({ item, s, label, onTap }: { item: SceneItem; s: number; label: string; onTap: () => void }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  const [done, setDone] = useState(false);
  const hit = Math.max(60, item.size * s);
  return (
    <>
      <Item item={item} p={p} s={s} />
      {done ? null : (
        <Pressable
          onPress={() => {
            setDone(true);
            p.set(withTiming(1, { duration: reduced ? 0 : MOVE_MS, easing: EASE }));
            onTap();
          }}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={[styles.item, { left: item.from[0] * s - hit / 2, top: item.from[1] * s - hit / 2, width: hit, height: hit }]}
        />
      )}
    </>
  );
}

/** Mitmach-Szene: Das Kind tippt jeden Gegenstand an und räumt, putzt oder deckt so das Bild. */
export function ScenePlay({ scene, width, onStep, onComplete }: { scene: Scene; width: number; onStep: () => void; onComplete: () => void }) {
  const reduced = useReducedMotion();
  const s = width / SCENE_BOX.w;
  const [count, setCount] = useState(0);
  const n = scene.items.length;
  const all = count >= n;
  const x = useSharedValue(SCENE_BOX.w - 34);
  const y = useSharedValue(SCENE_BOX.h - 34);
  const wiggle = useSharedValue(0);
  const toolSize = 58 * s;
  const tool = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() * s - toolSize / 2 }, { translateY: y.get() * s - toolSize / 2 }, { rotate: `${wiggle.get()}deg` }],
  }));

  useEffect(() => {
    if (!all) return;
    const t = setTimeout(() => {
      playSound('star');
      onComplete();
    }, MOVE_MS);
    return () => clearTimeout(t);
    // nur einmal, wenn alles erledigt ist
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);

  function tap(item: SceneItem) {
    playSound(NOTES[count % NOTES.length]);
    setCount((c) => c + 1);
    onStep();
    if (!scene.tool) return;
    const ms = reduced ? 0 : 180;
    x.set(withTiming(item.from[0] + 14, { duration: ms }));
    y.set(withTiming(item.from[1] + (scene.kind === 'plants' ? -52 : 14), { duration: ms }));
    if (!reduced) wiggle.set(withSequence(withRepeat(withSequence(withTiming(-18, { duration: 80 }), withTiming(18, { duration: 80 })), 3), withTiming(0, { duration: 80 })));
  }

  return (
    <View style={styles.play}>
      <Stage scene={scene} width={width}>
        {scene.items.map((item, i) => (
          <TapItem key={i} item={item} s={s} label={tr('Teil {0} von {1} antippen', i + 1, n)} onTap={() => tap(item)} />
        ))}
        {scene.tool ? (
          <Animated.View pointerEvents="none" style={[styles.item, tool]}>
            <Art art={scene.tool} size={toolSize} />
          </Animated.View>
        ) : null}
        {all ? <Burst emojis={['✨', '⭐']} count={12} spread={width * 0.4} delay={MOVE_MS} /> : null}
      </Stage>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { position: 'absolute', left: 0, top: 0 },
  film: { alignSelf: 'stretch', aspectRatio: SCENE_BOX.w / SCENE_BOX.h, overflow: 'hidden', borderRadius: 16 },
  play: { borderRadius: 24, overflow: 'hidden' },
});

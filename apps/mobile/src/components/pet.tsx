import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { StarBuddy } from '@/components/star-buddy';
import { EggHalf, hasTail, PET_BOX, PET_HAND, PET_TAIL_ORIGIN, PetBody, PetTail, type Face } from '@/components/pet-art';
import { ThemedText } from '@/components/themed-text';
import { GROWN, stageOf, type Pet, type StageKey, type WearKey } from '@/lib/pets';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);
const IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

export type PetAct = 'hop' | 'eat' | 'dance' | 'leap' | 'wobble';
/** n zählt hoch, damit dasselbe Kunststück zweimal nacheinander geht. */
export type PetAction = { act: PetAct; n: number } | null;

export const ACT_MS: Record<PetAct, number> = { hop: 900, eat: 2300, dance: 2400, leap: 1700, wobble: 900 };

/** Das lebende Tier: atmet, blinzelt, wedelt, hüpft, frisst, tanzt und schläft (spec 22 T2). */
export function LivePet({
  pet,
  wear,
  size,
  action,
  asleep,
  reach = false,
  star = null,
  earned,
}: {
  pet: Pet;
  wear: WearKey | null;
  size: number;
  action: PetAction;
  asleep: boolean;
  /** Pfote ausgestreckt, um den Stern zu fangen */
  reach?: boolean;
  /** Muster des gefangenen Sterns in der Pfote */
  star?: number | null;
  /** Verdiente Sterne bestimmen die Wachstumsstufe (T10) */
  earned: number;
}) {
  const reduced = useReducedMotion();
  const [blink, setBlink] = useState(false);
  const [shown, setShown] = useState<number>(0); // zuletzt beendetes Kunststück
  const breath = useSharedValue(0);
  const wag = useSharedValue(0);
  const y = useSharedValue(0);
  const tilt = useSharedValue(0);
  const squash = useSharedValue(1);
  const height = (size * PET_BOX.h) / PET_BOX.w;
  const stage = stageOf(earned);
  const acting = action && action.n !== shown ? action.act : null;

  useEffect(() => {
    if (reduced) return;
    breath.set(withRepeat(withTiming(1, { duration: asleep ? 2200 : 1500, easing: Easing.inOut(Easing.sin) }), -1, true));
    if (asleep) {
      cancelAnimation(wag);
      wag.set(withTiming(0, { duration: 300 }));
    } else {
      wag.set(withRepeat(withSequence(withTiming(1, { duration: 420, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: 420, easing: Easing.inOut(Easing.sin) })), -1, true));
    }
    return () => {
      cancelAnimation(breath);
      cancelAnimation(wag);
    };
  }, [asleep, breath, reduced, wag]);

  // Blinzeln in unregelmässigen Abständen
  useEffect(() => {
    if (asleep || reduced) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setBlink(true);
        t = setTimeout(() => {
          setBlink(false);
          loop();
        }, 140);
      }, 2200 + Math.random() * 2600);
    };
    loop();
    return () => clearTimeout(t);
  }, [asleep, reduced]);

  useEffect(() => {
    if (!action) return;
    const t = setTimeout(() => setShown(action.n), ACT_MS[action.act]);
    if (!reduced) {
      const up = (h: number) => withSequence(withTiming(-h, { duration: 190, easing: OUT }), withTiming(0, { duration: 190, easing: Easing.in(Easing.quad) }));
      if (action.act === 'hop') {
        y.set(withSequence(up(size * 0.16), up(size * 0.08)));
        squash.set(withSequence(withTiming(1.05, { duration: 190 }), withTiming(0.93, { duration: 190 }), withTiming(1, { duration: 200 })));
      } else if (action.act === 'eat') {
        // wartet auf das Futter, kaut dann dreimal
        squash.set(withDelay(1050, withRepeat(withSequence(withTiming(0.95, { duration: 130 }), withTiming(1.02, { duration: 140 })), 3, false, () => squash.set(withTiming(1, { duration: 120 })))));
      } else if (action.act === 'leap') {
        // in die Knie, hoher Sprung mit dem Stern, landen, kleiner Nachhüpfer
        const high = withSequence(withTiming(-size * 0.42, { duration: 360, easing: OUT }), withTiming(0, { duration: 330, easing: Easing.in(Easing.quad) }));
        y.set(withDelay(160, withSequence(high, withTiming(0, { duration: 110 }), up(size * 0.18))));
        squash.set(
          withSequence(
            withTiming(0.86, { duration: 160 }),
            withTiming(1.1, { duration: 200 }),
            withTiming(1, { duration: 480 }),
            withTiming(0.88, { duration: 90 }),
            withTiming(1.04, { duration: 200 }),
            withTiming(1, { duration: 260 }),
          ),
        );
        tilt.set(withDelay(160, withSequence(withTiming(-10, { duration: 340, easing: OUT }), withTiming(0, { duration: 350, easing: IN_OUT }))));
      } else if (action.act === 'wobble') {
        // Das Ei schaukelt hin und her und pendelt aus
        tilt.set(withSequence(...[14, -13, 10, -7, 4, 0].map((deg, i) => withTiming(deg, { duration: i === 0 ? 90 : 150, easing: IN_OUT }))));
        y.set(up(size * 0.05));
      } else {
        y.set(withRepeat(up(size * 0.12), 6));
        tilt.set(withSequence(withRepeat(withSequence(withTiming(9, { duration: 380, easing: IN_OUT }), withTiming(-9, { duration: 380, easing: IN_OUT })), 3), withTiming(0, { duration: 120 })));
      }
    }
    return () => clearTimeout(t);
  }, [action, reduced, size, squash, tilt, y]);

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }, { rotate: `${tilt.get()}deg` }, { scaleY: squash.get() * (1 + breath.get() * 0.018) }],
  }));
  const tailStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${wag.get() * 7}deg` }] }));

  const face: Face = acting === 'eat' ? 'eat' : acting ? 'happy' : asleep ? 'sleep' : blink ? 'blink' : 'idle';
  return (
    <View style={{ width: size, height }}>
      <Animated.View style={[{ width: size, height, transformOrigin: '50% 100%' }, bodyStyle]}>
        {stage !== 'egg' && hasTail(pet.kind) ? (
          <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: PET_TAIL_ORIGIN }, tailStyle]}>
            <PetTail kind={pet.kind} size={size} earned={earned} />
          </Animated.View>
        ) : null}
        {/* eigene Ebene, sonst liegt der Schwanz im Browser vor dem Körper */}
        <View style={styles.front}>
          <PetBody kind={pet.kind} face={face} wear={wear} size={size} reach={reach || star !== null} earned={earned} />
        </View>
        {star !== null ? (
          <View style={[styles.front, handAt(size, stage)]}>
            <StarBuddy look={star} size={size * STAR_PART} />
          </View>
        ) : null}
      </Animated.View>
      {asleep && !acting ? (
        <ThemedText style={[styles.zzz, { fontSize: size * 0.14, lineHeight: size * 0.2 }]} accessibilityElementsHidden aria-hidden>
          💤
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Ruhiges Tier ohne Bewegung (Auswahl, «Wer bist du?»). */
export function StillPet({ pet, wear = null, size, earned = GROWN }: { pet: Pet; wear?: WearKey | null; size: number; earned?: number }) {
  const height = (size * PET_BOX.h) / PET_BOX.w;
  return (
    <View style={{ width: size, height }}>
      {stageOf(earned) !== 'egg' && hasTail(pet.kind) ? (
        <View style={StyleSheet.absoluteFill}>
          <PetTail kind={pet.kind} size={size} earned={earned} />
        </View>
      ) : null}
      <View style={styles.front}>
        <PetBody kind={pet.kind} face="idle" wear={wear} size={size} earned={earned} />
      </View>
    </View>
  );
}

function Particle({ t, i, total, emoji, spread }: { t: SharedValue<number>; i: number; total: number; emoji: string; spread: number }) {
  const angle = -Math.PI / 2 + ((i + 0.5) / total - 0.5) * Math.PI * 1.5;
  const far = spread * (0.7 + ((i * 37) % 10) / 20);
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: v < 0.65 ? Math.min(1, v * 12) : Math.max(0, 1 - (v - 0.65) / 0.35),
      transform: [
        { translateX: Math.cos(angle) * far * v },
        { translateY: Math.sin(angle) * far * v + spread * 0.75 * v * v },
        { rotate: `${(i % 2 ? 1 : -1) * 160 * v}deg` },
        { scale: 0.7 + v * 0.5 },
      ],
    };
  });
  return (
    <Animated.View style={[styles.center, style]}>
      <ThemedText style={{ fontSize: 26, lineHeight: 32 }}>{emoji}</ThemedText>
    </Animated.View>
  );
}

/** Sterne oder Herzen, die aus der Mitte sprühen. Neu starten: key ändern. */
export function Burst({ emojis, count = 12, spread = 150, delay = 0 }: { emojis: string[]; count?: number; spread?: number; delay?: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 1300, easing: Easing.out(Easing.quad) })));
  }, [delay, t]);
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <Particle key={i} t={t} i={i} total={count} emoji={emojis[i % emojis.length]} spread={spread} />
      ))}
    </View>
  );
}

const STAR_PART = 0.36;
const handAt = (size: number, stage: StageKey) => ({
  position: 'absolute' as const,
  left: (PET_HAND[stage].x / PET_BOX.w - STAR_PART / 2) * size,
  top: (PET_HAND[stage].y / PET_BOX.w - STAR_PART / 2) * size,
});

export const STAR_FLY_MS = 1150;
/** Der neue Stern fliegt im Bogen von oben rechts in die Pfote und zieht Glitzer nach. */
export function FlyingStar({ look, size, from, earned }: { look: number; size: number; from: { x: number; y: number }; earned: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withTiming(1, { duration: STAR_FLY_MS, easing: Easing.inOut(Easing.quad) }));
  }, [t]);
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={[styles.front, handAt(size, stageOf(earned))]} aria-hidden>
      {[3, 2, 1].map((i) => (
        <FlightItem key={i} t={t} late={i * 0.07} from={from}>
          <ThemedText style={{ fontSize: size * 0.13, lineHeight: size * 0.18, opacity: 1 - i * 0.2 }}>✨</ThemedText>
        </FlightItem>
      ))}
      <FlightItem t={t} late={0} from={from} spin>
        <StarBuddy look={look} size={size * STAR_PART} />
      </FlightItem>
    </View>
  );
}

function FlightItem({ t, late, from, spin = false, children }: { t: SharedValue<number>; late: number; from: { x: number; y: number }; spin?: boolean; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const v = Math.max(0, t.get() - late);
    const left = 1 - v;
    return {
      opacity: Math.min(1, v * 8),
      transform: [
        { translateX: from.x * left },
        // Bogen: erst unter die Pfote tauchen, dann von unten hinein
        { translateY: from.y * left + Math.sin(Math.PI * v) * Math.abs(from.y) * 0.35 },
        { rotate: `${spin ? 360 * left : 0}deg` },
        { scale: spin ? 0.6 + 0.4 * v : 1 },
      ],
    };
  });
  return <Animated.View style={[{ position: spin ? 'relative' : 'absolute' }, style]}>{children}</Animated.View>;
}

/** T10: Die Schale springt auf, beide Hälften fliegen weg. */
export function Hatching({ kind, size }: { kind: Pet['kind']; size: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withTiming(1, { duration: 950, easing: OUT }));
  }, [t]);
  const top = useAnimatedStyle(() => {
    const v = t.get();
    return { opacity: 1 - v * v * v, transform: [{ translateX: -size * 0.45 * v }, { translateY: -size * 0.75 * v }, { rotate: `${-75 * v}deg` }] };
  });
  const bottom = useAnimatedStyle(() => {
    const v = t.get();
    return { opacity: 1 - v * v * v, transform: [{ translateX: size * 0.5 * v }, { translateY: size * 0.3 * v }, { rotate: `${50 * v}deg` }] };
  });
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shells]} aria-hidden>
      <Animated.View style={[styles.shell, bottom]}>
        <EggHalf kind={kind} size={size} half="bottom" />
      </Animated.View>
      <Animated.View style={[styles.shell, top]}>
        <EggHalf kind={kind} size={size} half="top" />
      </Animated.View>
    </View>
  );
}

/** T3: Das Lieblingsessen fliegt von unten ins Maul und verschwindet. */
export function FlyingFood({ emoji, from }: { emoji: string; from: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    // kurz zeigen, was es gibt, dann ins Maul
    t.set(withDelay(450, withTiming(1, { duration: 650, easing: IN_OUT })));
  }, [t]);
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return { opacity: v < 0.92 ? 1 : (1 - v) / 0.08, transform: [{ translateY: from * (1 - v) }, { scale: 1.3 - 0.8 * v }] };
  });
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]} aria-hidden>
      <Animated.View style={style}>
        <ThemedText style={{ fontSize: 52, lineHeight: 62 }}>{emoji}</ThemedText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  front: { zIndex: 1 },
  shells: { zIndex: 2, alignItems: 'center', justifyContent: 'flex-end' },
  shell: { position: 'absolute', bottom: 0 },
  zzz: { position: 'absolute', top: 0, right: 0 },
});

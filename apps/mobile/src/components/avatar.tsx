import { StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { areaColor, PersonColors, Radius } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { Member } from '@/lib/supabase';

/**
 * Feste Farbe pro Person (spec 20, D2): Reihenfolge nach Beitritt, damit sie sich nie ändert,
 * solange niemand austritt. Wird für Avatar, Statistik und "Bezahlt von" verwendet.
 */
export function usePersonColor(members: Member[]) {
  const dark = useColorScheme() === 'dark';
  const palette = dark ? PersonColors.dark : PersonColors.light;
  const order = [...members].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).map((m) => m.id);
  return (memberId: string | null | undefined) => {
    const i = memberId ? order.indexOf(memberId) : -1;
    return i < 0 ? (dark ? '#6F6B64' : '#8C877D') : palette[i % palette.length];
  };
}

/**
 * Testkunden 29.12.: «Ich bin ein Frosch, Mama ist nur ein N.» Jede Person hat eine Figur: die gewählte (members.avatar)
 * oder eine feste nach Beitrittsreihenfolge, damit auch Erwachsene ohne Wahl ein Tier haben.
 */
export const ADULT_FIGURES = ['🦊', '🐻', '🐼', '🦉', '🐨', '🐢', '🦔', '🐧'] as const;
export function usePersonFigure(members: Member[]) {
  const order = [...members].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  // Feste Tiere nur aus denen, die niemand selbst gewählt hat (sonst zwei Füchse)
  const taken = new Set(order.map((m) => m.avatar?.trim()).filter(Boolean));
  const free = ADULT_FIGURES.filter((f) => !taken.has(f));
  const pool = free.length ? free : [...ADULT_FIGURES];
  const fig = new Map<string, string>();
  let n = 0;
  for (const m of order) fig.set(m.id, m.avatar?.trim() || pool[n++ % pool.length]);
  return (memberId: string | null | undefined): string | undefined => (memberId ? fig.get(memberId) : undefined);
}

/** Kreis in der Personenfarbe mit Figur (Emoji) oder, ohne Figur, mit Initiale. */
export function Avatar({
  name,
  color,
  size = 36,
  ring,
  emoji,
}: {
  name: string;
  color: string;
  size?: number;
  /** Ringfarbe für "gewählt" */
  ring?: string;
  /** Figur der Person (usePersonFigure) */
  emoji?: string;
}) {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  const circle = (
    <View accessible={false} style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: emoji ? color + '40' : color }]}>
      {emoji ? (
        <ThemedText style={{ fontSize: Math.round(size * 0.58), lineHeight: Math.round(size * 0.74) }}>{emoji}</ThemedText>
      ) : (
        <ThemedText style={{ color: '#FFFFFF', fontWeight: 800, fontSize: Math.round(size * 0.42), lineHeight: Math.round(size * 0.52) }}>
          {initial}
        </ThemedText>
      )}
    </View>
  );
  if (!ring) return circle;
  // gewählt: Ring mit kleinem Abstand
  return <View style={{ padding: 2.5, borderRadius: size, borderWidth: 2.5, borderColor: ring }}>{circle}</View>;
}

/** Farbige Kachel mit Bereichs-Symbol (spec 20, D2/D8): Fläche und Symbol in der Bereichsfarbe. */
export function CategoryTile({ category, size = 40, icon }: { category: string | null | undefined; size?: number; icon?: IconName }) {
  const dark = useColorScheme() === 'dark';
  const c = areaColor(category, dark);
  return (
    <View style={[styles.tile, { width: size, height: size, backgroundColor: c.bg }]} accessible={false}>
      <Icon name={icon ?? categoryIcon(category)} size={Math.round(size * 0.55)} color={c.fg} />
    </View>
  );
}

const CAT_ICON: Record<string, IconName> = {
  kitchen: 'catKitchen',
  cleaning: 'catCleaning',
  tidying: 'catTidying',
  laundry: 'catLaundry',
  shopping: 'cart',
  waste: 'trash',
  heating: 'catHeating',
  garden: 'catGarden',
  plants: 'catGarden',
  pets: 'catPets',
  planning: 'list',
  children: 'catChildren',
  vehicle: 'catCar',
  house: 'hammer',
  family: 'catFamily',
  other: 'catOther',
};
export function categoryIcon(category: string | null | undefined): IconName {
  return CAT_ICON[category ?? 'other'] ?? 'catOther';
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  tile: { borderRadius: Radius.tile, alignItems: 'center', justifyContent: 'center' },
});

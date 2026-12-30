import { Pressable, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { StillPet } from '@/components/pet';
import { useTeam } from '@/components/team-bits';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { playSound } from '@/lib/kid-audio';
import type { Kid, KidStars } from '@/lib/kids';
import { petOf } from '@/lib/pets';

const PET = 44;

/** spec 22 T9: Die Tiere aller Kinder laufen gemeinsam zur Wochen-Belohnung der Familie. Kein Vergleich unter Geschwistern. */
export function FamilyGoal({ kids, stars }: { kids: Kid[]; stars: KidStars[] }) {
  const theme = useTheme();
  const team = useTeam();
  const reward = team.goal?.reward;
  if (team.loading || !reward) return null;
  const c = team.card(team.thisWeek);
  const part = Math.min(1, c.points / Math.max(1, c.target));
  const pets = kids
    .flatMap((k) => {
      const pet = petOf(k.avatar);
      return pet ? [{ pet, earned: Number(stars.find((s) => s.member_id === k.id)?.earned ?? 0) }] : [];
    })
    .slice(0, 4);
  const text = c.reached ? tr('Geschafft! Zeit für: {0}', reward) : tr('Alle zusammen für: {0}', reward);
  // Tiere überlappen leicht, damit auch vier Kinder auf den Weg passen
  const herd = PET + Math.max(0, pets.length - 1) * PET * 0.6;
  return (
    <Pressable
      onPress={() => playSound(c.reached ? 'jingle' : 'pop')}
      accessibilityRole="button"
      accessibilityLabel={`${text}, ${Math.round(part * 100)} %`}
      style={[styles.card, { backgroundColor: theme.joySoft }]}>
      <ThemedText type="smallBold">{text}</ThemedText>
      <View style={styles.row}>
        <View style={[styles.lane, { height: PET * 1.1 + 14 }]}>
          <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.fill, { width: `${Math.max(4, part * 100)}%`, backgroundColor: theme.joy }]} />
          </View>
          {/* Der Abstandhalter schiebt die Tiere anteilig nach rechts, ohne über das Ende hinaus */}
          <View style={styles.walk}>
            <View style={{ flexGrow: part }} />
            <View style={{ width: herd, height: PET * 1.1 }}>
              {pets.map((p, i) => (
                <View key={i} style={{ position: 'absolute', left: i * PET * 0.6 }}>
                  <StillPet pet={p.pet} size={PET} earned={p.earned} />
                </View>
              ))}
            </View>
            <View style={{ flexGrow: 1 - part }} />
          </View>
        </View>
        <ThemedText style={styles.goal}>{c.reached ? '🎉' : '🏁'}</ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  lane: { flex: 1, justifyContent: 'flex-end' },
  track: { height: 12, borderRadius: Radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.full },
  walk: { position: 'absolute', left: 0, right: 0, bottom: 10, flexDirection: 'row' },
  goal: { fontSize: 32, lineHeight: 40 },
});

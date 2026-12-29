import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { tr } from '@/i18n';

import { LivePet, type PetAction } from '@/components/pet';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hasVoice, playSound, speak } from '@/lib/kid-audio';
import type { Pet, WearKey } from '@/lib/pets';
import { AGE_BANDS, clearOpenRiddle, keepRiddle, openRiddle, pickRiddle, recentRiddles, rememberRiddle, triesFor, type AgeBand } from '@/lib/riddles';

/** spec 25: Altersspanne wählen, nie das genaue Alter. Beim ersten Öffnen des Kindermodus. */
export function AgePicker({ name, error, onPick }: { name: string; error: string | null; onPick: (b: AgeBand) => Promise<void> }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: Spacing.four }}>
      <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
        {tr('Wie alt bist du, {0}?', name)}
      </ThemedText>
      <View style={styles.ages}>
        {AGE_BANDS.map((b) => (
          <Pressable
            key={b.key}
            disabled={busy}
            onPress={async () => {
              playSound('pop');
              setBusy(true);
              await onPick(b.key);
              setBusy(false);
            }}
            accessibilityRole="button"
            accessibilityLabel={tr('{0} Jahre', b.label)}
            style={({ pressed }) => [
              styles.age,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: busy ? 0.6 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] },
            ]}>
            <ThemedText style={{ fontSize: 48, lineHeight: 60 }}>{b.emoji}</ThemedText>
            <ThemedText type="title">{b.label}</ThemedText>
          </Pressable>
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
        {tr('Danach richten sich die Rätsel. Eltern können es später ändern.')}
      </ThemedText>
    </View>
  );
}

const NEXT_MS = 1500;

/** Rätsel vor der Belohnung: eine Frage, grosse Antworten, beliebig viele Anläufe. Falsch ist nie schlimm (T6). */
export function RiddleView({
  kidId,
  band,
  reward,
  pet,
  wear,
  earned,
  busy,
  error,
  onSolved,
  onClose,
}: {
  kidId: string;
  band: AgeBand;
  reward: { title: string; emoji: string };
  pet: Pet;
  wear: WearKey | null;
  earned: number;
  busy: boolean;
  error: string | null;
  onSolved: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [riddle, setRiddle] = useState(() => openRiddle(kidId, band));
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const [action, setAction] = useState<PetAction>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voiced = hasVoice(riddle.q);
  const over = !solved && wrong.length >= triesFor(band);

  useEffect(() => {
    rememberRiddle(kidId, riddle.id);
    speak(riddle.q);
  }, [kidId, riddle]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function answer(o: string) {
    if (solved || over || busy) return;
    if (o === riddle.answer) {
      setSolved(true);
      clearOpenRiddle(kidId);
      playSound('star');
      setAction({ act: 'hop', n: 1 });
      timer.current = setTimeout(onSolved, 900);
      return;
    }
    playSound('pop');
    const now = [...wrong, o];
    setWrong(now);
    if (now.length < triesFor(band)) return speak(tr('Fast! Probier es nochmals.'));
    speak(tr('Hier kommt ein neues Rätsel.'));
    timer.current = setTimeout(() => {
      setWrong([]);
      setRiddle(keepRiddle(kidId, band, pickRiddle(band, recentRiddles(kidId))));
    }, NEXT_MS);
  }

  const say = solved ? tr('Richtig!') : over ? tr('Hier kommt ein neues Rätsel.') : wrong.length > 0 ? tr('Fast! Probier es nochmals.') : ' ';
  // Bilder und kurze Zahlen gross, Wörter kleiner
  const short = riddle.options.every((o) => [...o].length <= 5);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={[styles.prize, { backgroundColor: theme.joySoft }]}>
        <ThemedText type="smallBold">{tr('Rätsel für: {0}', `${reward.emoji} ${reward.title}`)}</ThemedText>
      </View>
      <LivePet pet={pet} wear={wear} size={104} action={action} asleep={false} earned={earned} />
      {/* Vorgelesen werden die Rätsel der Jüngeren, die Grösseren lesen selbst */}
      <Pressable
        onPress={() => speak(riddle.q)}
        disabled={!voiced}
        accessibilityRole={voiced ? 'button' : 'text'}
        accessibilityLabel={voiced ? `${riddle.q} ${tr('Vorlesen')}` : riddle.q}
        style={styles.question}>
        <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
          {riddle.q}
        </ThemedText>
        {voiced ? <ThemedText style={{ fontSize: 22, lineHeight: 30 }}>🔊</ThemedText> : null}
      </Pressable>
      {riddle.picture ? <ThemedText style={styles.picture}>{riddle.picture}</ThemedText> : null}
      <View style={styles.options}>
        {riddle.options.map((o) => {
          const bad = wrong.includes(o);
          const good = solved && o === riddle.answer;
          return (
            <Pressable
              key={o}
              onPress={() => answer(o)}
              disabled={bad || over || solved}
              accessibilityRole="button"
              accessibilityLabel={o}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: good ? theme.accentFill : theme.backgroundElement,
                  borderColor: good ? theme.accent : theme.border,
                  opacity: bad ? 0.35 : 1,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                },
              ]}>
              <ThemedText style={[short ? styles.big : styles.word, good ? { color: theme.onAccent } : null]}>{o}</ThemedText>
            </Pressable>
          );
        })}
      </View>
      <View accessibilityLiveRegion="polite" style={{ minHeight: 28 }}>
        <ThemedText type="smallBold">{say}</ThemedText>
      </View>
      <ErrorText>{error}</ErrorText>
      {/* Speichern fehlgeschlagen: Das Rätsel bleibt gelöst, nur nochmals senden */}
      {error && solved ? <Button title={tr('Nochmals versuchen')} onPress={onSolved} loading={busy} /> : null}
      <Button title={tr('Später')} variant="secondary" onPress={onClose} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  ages: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, justifyContent: 'center', maxWidth: 420, alignSelf: 'center' },
  age: { width: 150, minHeight: 140, borderRadius: Radius.hero, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  page: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.three, width: '100%', maxWidth: 560, alignSelf: 'center' },
  prize: { borderRadius: Radius.full, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  question: { alignItems: 'center', gap: Spacing.one },
  picture: { fontSize: 34, lineHeight: 46, textAlign: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, justifyContent: 'center', alignSelf: 'stretch' },
  option: { flexGrow: 1, flexBasis: '40%', minHeight: 84, borderRadius: Radius.card, borderWidth: 2, alignItems: 'center', justifyContent: 'center', padding: Spacing.two },
  big: { fontSize: 34, lineHeight: 46, fontWeight: 800 },
  word: { fontSize: 18, lineHeight: 24, fontWeight: 700, textAlign: 'center' },
});

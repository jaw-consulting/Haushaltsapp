import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Hint } from '@/components/ui';
import { PageInset, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getLang, tr } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { clearDraft } from '@/lib/expense-draft';
import { canListen, listen, type SpeechEnd, type SpeechSession } from '@/lib/speech';
import { aiChoice, setAiChoice, useUltra } from '@/lib/ultra';
import { needsConfirm } from '@/lib/voice/clean';
import { understandLocal } from '@/lib/voice/local';
import { buildContext, describePlan, type Described, type Source } from '@/lib/voice/plan';
import { askAi, loadSource, runActions, type Line } from '@/lib/voice/run';
import type { VoiceAction, VoiceRequest, VoiceResult } from '@/lib/voice/types';
import { useHousehold } from '@/providers/household';

const SPEECH_LANG = { de: 'de-CH', fr: 'fr-CH', en: 'en-GB' } as const;

type Step =
  | { name: 'listen' }
  | { name: 'type'; note?: string; blocked?: boolean }
  | { name: 'think' }
  | { name: 'consent' }
  | { name: 'confirm'; src: Source; result: VoiceResult; note: string }
  | { name: 'result'; lines: Line[]; say: string; question: string; note: string };

function endNote(reason: SpeechEnd): string {
  switch (reason) {
    case 'blocked':
      return Platform.OS === 'web'
        ? tr('Das Mikrofon ist gesperrt. Erlaube es in den Einstellungen deines Browsers oder tippe hier.')
        : tr('Das Mikrofon ist gesperrt. Erlaube es in den Einstellungen der App oder tippe hier.');
    case 'network':
      return tr('Zum Mitschreiben braucht es Internet. Du kannst auch tippen.');
    case 'unavailable':
      return tr('Hier kann die App nicht selbst zuhören. Tipp ins Feld und nimm das Mikrofon deiner Tastatur.');
    default:
      return tr('Ich habe nichts gehört. Versuch es nochmals oder tippe hier.');
  }
}

/** spec 27: Knopf und Blatt für Sprachbefehle. Erscheint nur für Haushalte mit «Ultra». */
export function VoiceControl({ style }: { style: ViewStyle }) {
  const theme = useTheme();
  const { household, members, me } = useHousehold();
  const ultra = useUltra(household?.id);
  const [step, setStep] = useState<Step | null>(null);
  const [text, setText] = useState('');
  const session = useRef<SpeechSession | null>(null);
  const source = useRef<Promise<Source> | null>(null);
  const previous = useRef<VoiceRequest['previous']>(null);
  // Zählt hoch, sobald etwas Neues beginnt oder das Blatt zugeht: späte Antworten werden dann verworfen
  const turn = useRef(0);
  useEffect(() => () => session.current?.cancel(), []);

  if (!household || !me || !ultra.active) return null;
  const load = () => loadSource(household, members, me);

  function close() {
    turn.current++;
    session.current?.cancel();
    session.current = null;
    previous.current = null;
    setStep(null);
  }

  function begin(next: Step) {
    turn.current++;
    session.current?.cancel();
    setText('');
    source.current = load();
    source.current.catch(() => {});
    setStep(next);
  }

  /** Läuft direkt im Tipp: Safari gibt das Mikrofon sonst nicht frei. */
  function speak() {
    if (!canListen()) return begin({ name: 'type', note: endNote('unavailable') });
    begin({ name: 'listen' });
    const mine = turn.current;
    session.current = listen(SPEECH_LANG[getLang()], {
      onText: (t) => mine === turn.current && setText(t),
      onEnd: (reason, said) => {
        if (mine !== turn.current) return;
        if (reason === 'done') submit(said);
        else setStep({ name: 'type', note: endNote(reason), blocked: reason === 'blocked' });
      },
    });
  }

  function submit(said: string) {
    const clean = said.trim();
    if (!clean) return;
    setText(clean);
    if (aiChoice() === null) setStep({ name: 'consent' });
    else understand(clean);
  }

  async function understand(said: string) {
    const mine = ++turn.current;
    setStep({ name: 'think' });
    try {
      const src = await (source.current ?? load()).catch(load);
      const context = buildContext(src);
      let result: VoiceResult | null = null;
      let note = '';
      if (aiChoice()) {
        const answer = await askAi(src.household.id, { text: said, context, previous: previous.current });
        if (answer.ok) result = answer.result;
        else if (answer.reason === 'limit') note = tr('Die KI-Befehle für diesen Monat sind aufgebraucht. Bis zum nächsten Monat verstehe ich nur einfache Sätze.');
        else if (answer.reason === 'ultra_required') note = tr('Ultra ist nicht mehr aktiv. Ich verstehe nur einfache Sätze.');
        else note = tr('Die KI antwortet gerade nicht. Ich verstehe im Moment nur einfache Sätze.');
      }
      if (mine !== turn.current) return;
      result ??= understandLocal(said, context);
      if (needsConfirm(result.actions)) setStep({ name: 'confirm', src, result, note });
      else await execute(src, result, note, said);
    } catch (e) {
      if (mine === turn.current) setStep({ name: 'type', note: friendlyError(e) });
    }
  }

  async function execute(src: Source, result: VoiceResult, note: string, said: string) {
    const mine = ++turn.current;
    setStep({ name: 'think' });
    const lines = await runActions(src, result.actions);
    if (mine !== turn.current) return;
    // Nur etwas öffnen: direkt hin, ohne Umweg über das Ergebnis
    if (lines.length === 1 && lines[0].route && !result.say && !result.question) return follow(lines[0].route);
    previous.current = {
      text: said,
      done: lines.filter((l) => !l.error).map((l) => [l.label, l.title, l.detail].filter(Boolean).join(': ')),
      question: result.question,
    };
    setStep({ name: 'result', lines, say: result.say, question: result.question, note });
  }

  function follow(route: string) {
    close();
    // Das Gesagte gilt, nicht ein alter Entwurf
    if (route.startsWith('/kasse/expense')) clearDraft();
    router.push(route as never);
  }

  return (
    <>
      <Pressable
        onPress={speak}
        accessibilityRole="button"
        accessibilityLabel={tr('Sprechen')}
        style={({ pressed }) => [
          styles.mic,
          style,
          { backgroundColor: theme.backgroundElement, borderColor: theme.accent, transform: [{ scale: pressed ? 0.94 : 1 }] },
        ]}>
        <Icon name="mic" size={26} color={theme.accent} />
      </Pressable>
      <Sheet visible={step !== null} onClose={close}>
        {step?.name === 'listen' ? (
          <Listening text={text} onDone={() => session.current?.stop()} onType={() => begin({ name: 'type' })} />
        ) : step?.name === 'type' ? (
          <Typing note={step.note} blocked={step.blocked} text={text} onText={setText} onSend={() => submit(text)} onSpeak={canListen() ? speak : undefined} />
        ) : step?.name === 'think' ? (
          <Thinking text={text} />
        ) : step?.name === 'consent' ? (
          <Consent
            text={text}
            onChoose={(on) => {
              setAiChoice(on);
              understand(text);
            }}
          />
        ) : step?.name === 'confirm' ? (
          <Confirm
            text={text}
            rows={step.result.actions.map((a: VoiceAction) => describePlan(step.src, a))}
            onYes={() => execute(step.src, step.result, step.note, text)}
            onNo={close}
          />
        ) : step?.name === 'result' ? (
          <Result step={step} text={text} onFollow={follow} onAgain={speak} onClose={close} />
        ) : null}
      </Sheet>
    </>
  );
}

function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: theme.background, maxHeight: height * 0.88 }]}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Schliessen')} style={styles.close}>
            <Icon name="close" size={22} color={theme.textSecondary} />
          </Pressable>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: Math.max(insets.bottom, Spacing.three) + Spacing.two }]}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Head({ children }: { children: string }) {
  return (
    <ThemedText type="section" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
      {children}
    </ThemedText>
  );
}

function Said({ children }: { children: string }) {
  return (
    <ThemedText themeColor="textSecondary" numberOfLines={3} style={{ textAlign: 'center' }}>
      {`«${children}»`}
    </ThemedText>
  );
}

function Pulse({ busy = false }: { busy?: boolean }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const [wave] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: busy ? 500 : 900, useNativeDriver: true }),
        Animated.timing(wave, { toValue: 0, duration: busy ? 500 : 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [wave, reduced, busy]);
  return (
    <View style={styles.pulseBox}>
      <Animated.View
        style={[styles.pulse, { backgroundColor: theme.accentSoft, transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] }) }] }]}
      />
      <View style={[styles.pulseCore, { backgroundColor: busy ? theme.accentSoft : theme.accentFill }]}>
        <Icon name={busy ? 'more' : 'mic'} size={34} color={busy ? theme.accent : theme.onAccent} />
      </View>
    </View>
  );
}

function Listening({ text, onDone, onType }: { text: string; onDone: () => void; onType: () => void }) {
  return (
    <>
      <Head>{tr('Ich höre zu')}</Head>
      <Pulse />
      {text ? (
        <ThemedText style={{ textAlign: 'center', fontSize: 20, lineHeight: 28, fontWeight: 600 }}>{text}</ThemedText>
      ) : (
        <View style={{ gap: Spacing.one }}>
          <Hint>{tr('Zum Beispiel:')}</Hint>
          <ThemedText>{tr('«Anna putzt jeden Montag das Bad»')}</ThemedText>
          <ThemedText>{tr('«Milch und Brot auf die Einkaufsliste»')}</ThemedText>
          <ThemedText>{tr('«Staubsaugen ist erledigt»')}</ThemedText>
        </View>
      )}
      {text ? <Button title={tr('Fertig')} onPress={onDone} /> : <Button title={tr('Lieber tippen')} variant="ghost" onPress={onType} />}
      <Hint>
        {Platform.OS === 'web'
          ? tr('Zum Mitschreiben schickt dein Browser den Ton an seinen Hersteller (Chrome: Google, Safari: Apple).')
          : tr('Zum Mitschreiben nutzt die App die Spracherkennung deines Geräts. Der Ton kann dafür an deren Anbieter gehen (Android: meist Google).')}
      </Hint>
    </>
  );
}

function Typing({ note, blocked, text, onText, onSend, onSpeak }: { note?: string; blocked?: boolean; text: string; onText: (t: string) => void; onSend: () => void; onSpeak?: () => void }) {
  return (
    <>
      <Head>{tr('Was soll ich tun?')}</Head>
      {note ? <Hint>{note}</Hint> : null}
      {blocked && Platform.OS !== 'web' ? <Button title={tr('Einstellungen öffnen')} variant="secondary" onPress={() => Linking.openSettings()} /> : null}
      <Field
        label={tr('Dein Befehl')}
        value={text}
        onChangeText={onText}
        placeholder={tr('z. B. Bad putzen jeden Montag')}
        multiline
        maxLength={800}
        autoFocus
        style={{ minHeight: 88, textAlignVertical: 'top' }}
      />
      <Button title={tr('Los')} disabled={!text.trim()} onPress={onSend} />
      {onSpeak ? <Button title={tr('Sprechen')} icon="mic" variant="ghost" onPress={onSpeak} /> : null}
    </>
  );
}

function Thinking({ text }: { text: string }) {
  return (
    <>
      <Head>{tr('Einen Moment')}</Head>
      <Pulse busy />
      <Said>{text}</Said>
    </>
  );
}

function Consent({ text, onChoose }: { text: string; onChoose: (on: boolean) => void }) {
  return (
    <>
      <Head>{tr('Darf die KI mithelfen?')}</Head>
      <Said>{text}</Said>
      <ThemedText>
        {tr('Damit ich dich gut verstehe, gehen dein Satz, eure Namen, Ämtli und die Einkaufsliste an die KI Claude von Anthropic in den USA. Dort werden sie höchstens 30 Tage gespeichert. Deine Stimme geht nicht dorthin.')}
      </ThemedText>
      <Button title={tr('Ja, mit KI')} onPress={() => onChoose(true)} />
      <Button title={tr('Nein, nur einfache Sätze')} variant="secondary" onPress={() => onChoose(false)} />
      <Hint>{tr('Du kannst das später in den Einstellungen ändern.')}</Hint>
    </>
  );
}

function Row({ row, error, children }: { row: Described; error?: string; children?: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ThemedText type="small" style={{ color: error ? theme.danger : theme.accent, fontWeight: 700 }}>
          {error ? tr('Hat nicht geklappt') : row.label}
        </ThemedText>
        {row.title ? <ThemedText type="row">{row.title}</ThemedText> : null}
        {error || row.detail ? (
          <ThemedText type="small" themeColor="textSecondary">
            {error ?? row.detail}
          </ThemedText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Confirm({ text, rows, onYes, onNo }: { text: string; rows: Described[]; onYes: () => void; onNo: () => void }) {
  return (
    <>
      <Head>{tr('Soll ich das machen?')}</Head>
      <Said>{text}</Said>
      {rows.map((r, i) => (
        <Row key={i} row={r} />
      ))}
      <Button title={tr('Ja, machen')} onPress={onYes} />
      <Button title={tr('Nein')} variant="secondary" onPress={onNo} />
    </>
  );
}

function Result({
  step,
  text,
  onFollow,
  onAgain,
  onClose,
}: {
  step: Extract<Step, { name: 'result' }>;
  text: string;
  onFollow: (route: string) => void;
  onAgain: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  // Je Zeile: null = zurückgenommen, sonst Fehlermeldung vom Rückgängig
  const [undone, setUndone] = useState<Record<number, string | null>>({});
  const [busy, setBusy] = useState(false);
  const open = step.lines.map((l, i) => ({ l, i })).filter(({ l, i }) => l.undo && undone[i] === undefined);

  async function undo(which: { l: Line; i: number }[]) {
    setBusy(true);
    // Rückwärts, damit aufeinander aufbauende Änderungen sauber zurückgehen
    for (const { l, i } of [...which].reverse()) {
      let error: string | null = null;
      try {
        await l.undo?.();
      } catch (e) {
        error = friendlyError(e);
      }
      setUndone((u) => ({ ...u, [i]: error }));
    }
    setBusy(false);
  }

  const failed = step.lines.length === 0 || step.lines.every((l) => l.error);
  return (
    <>
      <Head>{step.question ? tr('Eine Frage dazu') : failed ? (step.say ? tr('Antwort') : tr('Das hat nicht geklappt')) : tr('Erledigt')}</Head>
      <Said>{text}</Said>
      {step.note ? <Hint>{step.note}</Hint> : null}
      {step.lines.map((l, i) => (
        <Row key={i} row={undone[i] === null ? { ...l, label: tr('Zurückgenommen') } : l} error={undone[i] || l.error}>
          {l.route ? (
            <RowAction label={l.label === tr('Öffnen') ? tr('Öffnen') : tr('Prüfen')} onPress={() => onFollow(l.route!)} />
          ) : l.undo && undone[i] === undefined ? (
            <RowAction label={tr('Rückgängig')} disabled={busy} onPress={() => undo([{ l, i }])} />
          ) : null}
        </Row>
      ))}
      {open.length > 1 ? <Button title={tr('Alles rückgängig')} variant="ghost" disabled={busy} onPress={() => undo(open)} /> : null}
      {step.say ? <ThemedText accessibilityLiveRegion="polite">{step.say}</ThemedText> : null}
      {step.question ? (
        <ThemedText accessibilityLiveRegion="polite" style={{ color: theme.text, fontWeight: 700 }}>
          {step.question}
        </ThemedText>
      ) : null}
      <Button title={step.question ? tr('Antworten') : tr('Weiter sprechen')} icon="mic" onPress={onAgain} />
      <Button title={tr('Schliessen')} variant="secondary" onPress={onClose} />
    </>
  );
}

function RowAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={styles.rowAction}>
      <ThemedText type="small" style={{ color: theme.accent, fontWeight: 700 }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mic: {
    position: 'absolute',
    width: 58,
    height: 58,
    minWidth: TouchTarget,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 6px 16px rgba(0,0,0,0.16)',
  },
  wrap: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { width: '100%', maxWidth: 560, borderTopLeftRadius: Radius.hero, borderTopRightRadius: Radius.hero, overflow: 'hidden' },
  close: { position: 'absolute', right: Spacing.two, top: Spacing.two, width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  body: { padding: PageInset, paddingTop: Spacing.four, gap: Spacing.three },
  pulseBox: { height: 120, alignItems: 'center', justifyContent: 'center' },
  pulse: { position: 'absolute', width: 104, height: 104, borderRadius: 52 },
  pulseCore: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: Radius.control, paddingVertical: 12, paddingLeft: Spacing.three, paddingRight: Spacing.one },
  rowAction: { minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: 12 },
});

import Constants from 'expo-constants';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getLang, tr } from '@/i18n';
import { FAQ_ROUTES, indexFaq, parseCommand, searchFaq, templatesFor, type Faq } from '@/lib/support';
import { supabase } from '@/lib/supabase';
import { startTutorial } from '@/lib/tutorial';
import { useHousehold } from '@/providers/household';

type Action = { label: string; run: () => void };
type Msg = { id: number; from: 'bot' | 'me'; text: string; actions?: Action[] };

const FAQ_COLUMNS = 'nr, section, question, keywords, answer, button';

/** Gerät für das Feedback: Plattform und Version, im Browser die Kennung (gekürzt). */
function deviceInfo(): string {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') return navigator.userAgent.slice(0, 200);
  return `${Platform.OS} ${String(Platform.Version)}`.slice(0, 200);
}

/**
 * spec 17 V10–V12: Hilfe & Support als Chat. Stichwortsuche über die FAQ (Tabelle support_faq),
 * Antworten mit Sprung-Knöpfen, "#feedback …" geht ans Team, "tutorial" startet den Rundgang. Ohne KI.
 */
export default function Support() {
  const theme = useTheme();
  const { household } = useHousehold();
  const { intro, from } = useLocalSearchParams<{ intro?: string; from?: string }>();
  const [faq, setFaq] = useState<Faq[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [input, setInput] = useState('');
  const nextId = useRef(1);
  const scroll = useRef<ScrollViewInstance>(null);
  const index = useMemo(() => indexFaq(faq ?? []), [faq]);

  function tour() {
    startTutorial(household?.household_type === 'single');
    router.dismissTo('/');
  }

  const [messages, setMessages] = useState<Msg[]>(() =>
    intro
      ? [
          {
            id: 0,
            from: 'bot',
            text: tr('Willkommen! Soll ich dir in einer Minute zeigen, wie die App funktioniert?'),
            actions: [
              { label: tr("Ja, zeig's mir"), run: tour },
              { label: tr('Später'), run: () => (router.canGoBack() ? router.back() : router.replace('/')) },
            ],
          },
        ]
      : [
          {
            id: 0,
            from: 'bot',
            text: tr(
              'Hallo! Wie kann ich helfen? Schreib deine Frage, z. B. «Wie lade ich jemanden ein?». Mit #feedback und deiner Nachricht schreibst du direkt dem Team.',
            ),
            actions: [{ label: tr('Tutorial starten'), run: tour }],
          },
        ],
  );

  // FAQ in der App-Sprache, sonst Deutsch
  useEffect(() => {
    let alive = true;
    (async () => {
      const lang = getLang();
      let { data, error } = await supabase.from('support_faq').select(FAQ_COLUMNS).eq('lang', lang).order('nr');
      if (!error && (data ?? []).length === 0 && lang !== 'de')
        ({ data, error } = await supabase.from('support_faq').select(FAQ_COLUMNS).eq('lang', 'de').order('nr'));
      if (!alive) return;
      if (error) setFailed(true);
      else setFaq((data as Faq[]) ?? []);
    })();
    return () => {
      alive = false;
    };
  }, []);

  function add(...list: Omit<Msg, 'id'>[]) {
    setMessages((m) => [...m, ...list.map((x) => ({ ...x, id: nextId.current++ }))]);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }

  function actionFor(button: string | null): Action[] {
    if (!button) return [];
    const target = FAQ_ROUTES[button];
    if (!target) return [];
    if (target === 'tutorial') return [{ label: tr(button), run: tour }];
    return [{ label: tr(button), run: () => router.push(target as never) }];
  }

  function answer(f: Faq, others: Faq[]) {
    add({
      from: 'bot',
      text: f.answer,
      actions: [
        ...actionFor(f.button),
        ...others.map((o) => ({ label: o.question, run: () => (add({ from: 'me', text: o.question }), answer(o, [])) })),
      ],
    });
  }

  async function send() {
    const text = input.trim();
    if (!text) return;
    setInput('');
    add({ from: 'me', text });
    const cmd = parseCommand(text);
    if (cmd.kind === 'tutorial') {
      add({ from: 'bot', text: tr('Los geht’s!') });
      setTimeout(tour, 400);
      return;
    }
    if (cmd.kind === 'feedback') {
      if (!cmd.message) {
        add({ from: 'bot', text: tr('Schreib deine Nachricht gleich nach #feedback, z. B. «#feedback Ich hätte gern einen Kalender».') });
        return;
      }
      const { error } = await supabase.from('feedback').insert({
        message: cmd.message.slice(0, 4000),
        platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
        app_version: Constants.expoConfig?.version ?? null,
        screen: (from || '/support').slice(0, 120),
        device: deviceInfo(),
        source: 'chat',
      });
      add({
        from: 'bot',
        text: error ? tr('Das hat nicht geklappt. Bist du online? Versuch es bitte nochmals.') : tr('Danke, ist beim Team angekommen.'),
      });
      return;
    }
    if (failed || !faq) {
      add({ from: 'bot', text: tr('Die Hilfe ist gerade nicht erreichbar. Bist du online?') });
      return;
    }
    // Passt ein Stichwort zu Vorlagen ("Wäsche"), zuerst anbieten, dafür ein Ämtli anzulegen
    const templates = templatesFor(cmd.text);
    if (templates.length > 0) {
      add({
        from: 'bot',
        text: tr('Willst du ein Ämtli dafür anlegen?'),
        actions: templates.map((t) => ({ label: t.title, run: () => router.push({ pathname: '/task/edit', params: { template: t.id } }) })),
      });
    }
    const hits = searchFaq(cmd.text, index);
    if (hits.length === 0 && templates.length > 0) return;
    if (hits.length === 0) {
      add({
        from: 'bot',
        text: tr(
          'Dazu habe ich nichts gefunden. Versuch es mit anderen Worten, oder schreib #feedback und deine Frage, dann meldet sich das Team.',
        ),
      });
      return;
    }
    answer(hits[0], hits.slice(1));
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          {messages.map((m) => (
            <View key={m.id} style={{ alignItems: m.from === 'me' ? 'flex-end' : 'flex-start', gap: Spacing.one }}>
              <View
                accessibilityRole="text"
                accessibilityLabel={(m.from === 'me' ? tr('Du: ') : tr('Hilfe: ')) + m.text}
                style={[
                  styles.bubble,
                  m.from === 'me'
                    ? { backgroundColor: theme.accentFill, borderBottomRightRadius: 4 }
                    : { backgroundColor: theme.backgroundElement, borderBottomLeftRadius: 4 },
                ]}>
                <ThemedText style={m.from === 'me' ? { color: theme.onAccent } : null}>{m.text}</ThemedText>
              </View>
              {m.actions?.length ? (
                <View style={styles.actions}>
                  {m.actions.map((a) => (
                    <Pressable
                      key={a.label}
                      onPress={a.run}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.action, { borderColor: theme.accent, opacity: pressed ? 0.6 : 1 }]}>
                      <ThemedText type="smallBold" style={{ color: theme.accent }}>
                        {a.label}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
        <View style={[styles.inputRow, { borderTopColor: theme.border, backgroundColor: theme.background }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            onSubmitEditing={send}
            placeholder={tr('Frage oder #feedback …')}
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel={tr('Nachricht an die Hilfe')}
            returnKeyType="send"
            maxLength={2000}
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
          />
          <Pressable
            onPress={send}
            disabled={!input.trim()}
            accessibilityRole="button"
            accessibilityLabel={tr('Senden')}
            style={[styles.send, { backgroundColor: theme.accentFill, opacity: input.trim() ? 1 : 0.4 }]}>
            <Icon name="send" size={22} color={theme.onAccent} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  list: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth * 0.7, alignSelf: 'center' },
  bubble: { maxWidth: '85%', borderRadius: 18, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, maxWidth: '95%', alignSelf: 'stretch' },
  // lange Fragen brechen um statt aus dem Bildschirm zu laufen
  action: {
    borderWidth: 1.5,
    borderRadius: 22,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    minHeight: TouchTarget,
    justifyContent: 'center',
    maxWidth: '100%',
    flexShrink: 1,
  },
  inputRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    padding: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 24, paddingHorizontal: Spacing.three, fontSize: 16 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});

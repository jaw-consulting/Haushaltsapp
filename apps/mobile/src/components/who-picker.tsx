import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { useKids } from '@/components/kid-bits';
import { ParentGate } from '@/components/parent-gate';
import { StillPet } from '@/components/pet';
import { PinPad } from '@/components/pin-pad';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { loginWithPassword, switchTo } from '@/lib/family-login';
import { checkPin, pinWait, profileOf, resetPin, setCurrentPerson, setPin } from '@/lib/family-tablet';
import { lockToKid, unlockKid } from '@/lib/kid-lock';
import { petOf, wearChoice, wornItem } from '@/lib/pets';
import type { Member } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';

type Step = 'pin' | 'gate' | 'password' | 'new-pin' | 'no-login';

/** Familientablet (spec 30): erster Bildschirm. Antippen öffnet das Profil; Erwachsene sind durch PIN oder Eltern-Prüfung geschützt. */
export function WhoPicker() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household, members } = useHousehold();
  const { kids, stars } = useKids();
  const color = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  const [open, setOpen] = useState<{ member: Member; step: Step } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isKid = (m: Member) => !m.user_id && !m.is_adult;
  const hasKids = members.some(isKid);
  const people = [...members].sort((a, b) => Number(isKid(a)) - Number(isKid(b)));

  function go(member: Member, step: Step) {
    setError(null);
    setOpen({ member, step });
  }
  function close() {
    setError(null);
    setOpen(null);
  }

  function pick(m: Member) {
    setError(null);
    if (isKid(m)) {
      lockToKid(m.id);
      return setCurrentPerson(m.id);
    }
    if (!m.user_id) return go(m, 'no-login');
    const p = profileOf(m.user_id);
    if (p.pin) return go(m, 'pin');
    if (!p.login && session?.user.id !== m.user_id) return go(m, 'password');
    if (!p.asked) return go(m, 'new-pin');
    // Ohne PIN hält die Eltern-Prüfung wenigstens die Kinder draussen
    if (hasKids) return go(m, 'gate');
    enter(m);
  }

  async function enter(m: Member) {
    setBusy(true);
    setError(null);
    const r = await switchTo(m.user_id!).catch((e: unknown) => ({ error: e }));
    setBusy(false);
    if (r === 'password') {
      setOpen({ member: m, step: 'password' });
      return setError(tr('Bitte melde dich auf diesem Tablet neu an.'));
    }
    if (r !== 'ok') return setError(friendlyError(r.error));
    unlockKid();
    setCurrentPerson(m.id);
  }

  async function password(m: Member, email: string, pw: string) {
    setBusy(true);
    setError(null);
    const r = await loginWithPassword(m.user_id!, email, pw).catch((e: unknown) => ({ error: e }));
    setBusy(false);
    if (r === 'wrong-person') return setError(tr('Dieses Konto gehört nicht zu {0}.', m.display_name));
    if (r !== 'ok') return setError(friendlyError(r.error));
    resetPin(m.user_id!);
    go(m, 'new-pin');
  }

  const m = open?.member;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.wrap}>
          {!m ? (
            <>
              <View style={{ gap: Spacing.one }}>
                <ThemedText themeColor="textSecondary" style={{ textAlign: 'center' }}>
                  {household?.name}
                </ThemedText>
                <ThemedText type="title" accessibilityRole="header" style={{ textAlign: 'center' }}>
                  {tr('Wer bist du?')}
                </ThemedText>
              </View>
              <ErrorText>{error}</ErrorText>
              <View style={styles.grid}>
                {people.map((p) => {
                  const kid = kids.find((k) => k.id === p.id);
                  const pet = petOf(kid?.avatar ?? null);
                  const earned = Number(stars.find((s) => s.member_id === p.id)?.earned ?? 0);
                  return (
                    <Pressable
                      key={p.id}
                      disabled={busy}
                      onPress={() => pick(p)}
                      accessibilityRole="button"
                      accessibilityLabel={tr('Ich bin {0}', p.display_name)}
                      style={({ pressed }) => [
                        styles.tile,
                        { backgroundColor: theme.backgroundElement, borderColor: theme.border, transform: [{ scale: pressed ? 0.97 : 1 }] },
                      ]}>
                      <View style={styles.face}>
                        {isKid(p) && pet ? (
                          <StillPet pet={pet} wear={wornItem(earned, wearChoice(p.id))} size={108} earned={earned} />
                        ) : (
                          <Avatar name={p.display_name} color={color(p.id)} emoji={figureOf(p.id)} size={96} />
                        )}
                      </View>
                      <ThemedText type="subtitle" numberOfLines={1}>
                        {p.display_name}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <View style={styles.step}>
              <View style={{ alignItems: 'center', gap: Spacing.two }}>
                <Avatar name={m.display_name} color={color(m.id)} emoji={figureOf(m.id)} size={72} />
                <ThemedText type="subtitle">{tr('Hallo {0}!', m.display_name)}</ThemedText>
              </View>
              {open.step === 'pin' ? (
                <EnterPin userId={m.user_id!} busy={busy} onPass={() => enter(m)} onForgot={() => go(m, 'password')} />
              ) : open.step === 'gate' ? (
                <ParentGate onPass={() => enter(m)} />
              ) : open.step === 'new-pin' ? (
                <ChoosePin
                  busy={busy}
                  onChosen={(pin) => {
                    setPin(m.user_id!, pin);
                    enter(m);
                  }}
                />
              ) : open.step === 'password' ? (
                <Password busy={busy} name={m.display_name} onSubmit={(email, pw) => password(m, email, pw)} />
              ) : (
                <Hint>
                  {tr('{0} hat noch kein eigenes Login. Unter Einstellungen › Mitglieder kann eine Admin-Person eine Einladung schicken.', m.display_name)}
                </Hint>
              )}
              <ErrorText>{error}</ErrorText>
              <Button title={tr('Zurück')} variant="ghost" onPress={close} disabled={busy} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function EnterPin({ userId, busy, onPass, onForgot }: { userId: string; busy: boolean; onPass: () => void; onForgot: () => void }) {
  const [wrong, setWrong] = useState(false);
  const [wait, setWait] = useState(() => pinWait(userId));
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setWait(pinWait(userId)), 500);
    return () => clearInterval(t);
  }, [waiting, userId]);

  return (
    <View style={{ gap: Spacing.three }}>
      <ThemedText style={{ textAlign: 'center' }}>{tr('Gib deine PIN ein')}</ThemedText>
      <PinPad
        disabled={waiting || busy}
        onDone={(pin) => {
          if (checkPin(userId, pin)) return onPass();
          setWrong(true);
          setWait(pinWait(userId));
        }}
      />
      <View style={{ alignItems: 'center' }}>
      {waiting ? (
        <ErrorText>{tr('Zu viele Versuche. Bitte warte {0} Sekunden.', wait)}</ErrorText>
      ) : wrong ? (
        <ErrorText>{tr('Diese PIN stimmt nicht.')}</ErrorText>
      ) : null}
      </View>
      <Button title={tr('PIN vergessen?')} variant="ghost" onPress={onForgot} />
    </View>
  );
}

/** PIN zweimal eintippen, oder bewusst ohne. Auch in den Einstellungen gebraucht. */
export function ChoosePin({ busy, onChosen }: { busy?: boolean; onChosen: (pin: string | null) => void }) {
  const [first, setFirst] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState(false);
  return (
    <View style={{ gap: Spacing.three }}>
      <ThemedText style={{ textAlign: 'center' }}>{first ? tr('Gleiche PIN nochmals') : tr('Wähle eine PIN für dein Profil')}</ThemedText>
      <PinPad
        key={first ? 'b' : 'a'}
        disabled={busy}
        onDone={(pin) => {
          setMismatch(false);
          if (!first) return setFirst(pin);
          if (pin === first) return onChosen(pin);
          setFirst(null);
          setMismatch(true);
        }}
      />
      <View style={{ alignItems: 'center' }}>{mismatch ? <ErrorText>{tr('Die zwei PINs sind verschieden. Bitte nochmals.')}</ErrorText> : null}</View>
      <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
        {tr('So bleiben deine privaten To-dos auf diesem Gerät privat.')}
      </ThemedText>
      <Button title={tr('Ohne PIN')} variant="ghost" onPress={() => onChosen(null)} disabled={busy} />
    </View>
  );
}

function Password({ busy, name, onSubmit }: { busy: boolean; name: string; onSubmit: (email: string, pw: string) => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const can = /^\S+@\S+\.\S+$/.test(email.trim()) && pw.length >= 8;
  return (
    <View style={{ gap: Spacing.three }}>
      <Hint>{tr('Melde dich einmal mit deinem Konto an. Danach merkt sich dieses Gerät {0}.', name)}</Hint>
      <Field label={tr('E-Mail')} value={email} onChangeText={setEmail} placeholder="du@beispiel.ch" keyboardType="email-address" autoCapitalize="none" autoComplete="off" />
      <Field label={tr('Passwort')} value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="off" onSubmitEditing={() => can && onSubmit(email, pw)} />
      <Button title={tr('Anmelden')} loading={busy} disabled={!can} onPress={() => onSubmit(email, pw)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.four, gap: Spacing.five },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, justifyContent: 'center', maxWidth: 760 },
  tile: { width: 168, minHeight: 196, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.three },
  face: { height: 116, alignItems: 'center', justifyContent: 'center' },
  step: { width: '100%', maxWidth: 420, gap: Spacing.four },
});

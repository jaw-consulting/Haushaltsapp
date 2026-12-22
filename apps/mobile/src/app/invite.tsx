import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Share, Text } from 'react-native';
import { APP_NAME } from '@/constants/brand';
import { tr } from '@/i18n';

import { Button, Card, ErrorText, Field, Hint, Loading, Screen } from '@/components/ui';
import { shareUrl } from '@/lib/auth-links';
import { friendlyError } from '@/lib/errors';
import { daysLeft, inviteSharePath } from '@/lib/invite';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Invite() {
  const { household, members, me } = useHousehold();
  // S1: persönliche Einladung übernimmt eine Person ohne Login mitsamt Verlauf
  const { memberId } = useLocalSearchParams<{ memberId?: string }>();
  const person = memberId ? members.find((m) => m.id === memberId) : undefined;
  const [invite, setInvite] = useState<{ token: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [copied, setCopied] = useState(false);

  async function requestInvite() {
    if (memberId) return supabase.rpc('create_member_invitation', { p_member_id: memberId, p_valid_days: 14 });
    return supabase.rpc('create_invitation', { p_household_id: household!.id, p_valid_days: 7 });
  }

  function apply({ data, error }: Awaited<ReturnType<typeof requestInvite>>) {
    if (error) return setError(friendlyError(error));
    setError(null);
    setInvite((data as { token: string; expires_at: string }[])[0]);
  }

  async function create() {
    setError(null);
    setInvite(null);
    setCopied(false);
    apply(await requestInvite());
  }

  useEffect(() => {
    let alive = true;
    requestInvite().then((r) => alive && apply(r));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function revoke() {
    if (!invite) return;
    await supabase.from('invitations').update({ revoked_at: new Date().toISOString() }).eq('token', invite.token);
    create();
  }

  if (error) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        <Button title={tr('Nochmals versuchen')} onPress={create} />
      </Screen>
    );
  }
  if (!invite) return <Loading />;

  const link = shareUrl(inviteSharePath(invite.token, household!.name, me?.display_name));
  const message = person
    ? tr('Hallo {0}, hier ist dein Zugang zu unserem Haushalt «{1}» in {3}. Öffne den Link, erstelle ein Konto und du bist dabei: {2}', person.display_name, household!.name, link, APP_NAME)
    : tr('Tritt unserem Haushalt «{0}» in {2} bei. Öffne den Link, erstelle ein Konto und du bist dabei: {1}', household!.name, link, APP_NAME);
  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());

  function sendMail() {
    const subject = tr('Einladung zum Haushalt «{0}» in {1}', household!.name, APP_NAME);
    Linking.openURL(`mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`);
  }

  async function copy() {
    await Clipboard.setStringAsync(link);
    setCopied(true);
  }

  async function share() {
    // Web ohne Teilen-Funktion (z. B. Desktop-Browser): Link kopieren
    if (Platform.OS === 'web' && !(typeof navigator !== 'undefined' && 'share' in navigator)) return copy();
    try {
      await Share.share({ message });
    } catch {
      await copy();
    }
  }

  return (
    <Screen>
      <Hint>
        {person
          ? tr('Lade {0} ein. Wer den Link öffnet, erstellt ein Konto und übernimmt «{1}» mit allen Ämtli und dem Verlauf. Gültig {2} Tage, nur einmal.', person.display_name, person.display_name, daysLeft(invite.expires_at))
          : tr('Wer den Link öffnet, erstellt ein Konto und ist danach direkt in eurem Haushalt. Gültig {0} Tage.', daysLeft(invite.expires_at))}
      </Hint>
      <Card>
        <Field
          label={tr('Per E-Mail einladen')}
          value={email}
          onChangeText={setEmail}
          placeholder="name@beispiel.ch"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        <Button title={tr('E-Mail schreiben')} onPress={sendMail} disabled={!validEmail} />
        <Hint>{tr('Öffnet dein Mailprogramm mit fertigem Text und Link.')}</Hint>
      </Card>
      <Card>
        <Text selectable style={{ fontSize: 13, color: '#5F5B53' }}>
          {link}
        </Text>
        <Button title={tr('Link teilen (z. B. WhatsApp)')} onPress={share} />
        <Button title={copied ? tr('Link kopiert') : tr('Link kopieren')} variant="secondary" onPress={copy} />
      </Card>
      <Button title={tr('Link ungültig machen und neuen erstellen')} variant="danger" onPress={revoke} />
    </Screen>
  );
}

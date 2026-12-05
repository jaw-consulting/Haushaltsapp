import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Share, Text } from 'react-native';

import { Button, Card, ErrorText, Field, Hint, Loading, Screen } from '@/components/ui';
import { shareUrl } from '@/lib/auth-links';
import { friendlyError } from '@/lib/errors';
import { daysLeft, invitePath } from '@/lib/invite';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Invite() {
  const { household, members } = useHousehold();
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
        <Button title="Nochmals versuchen" onPress={create} />
      </Screen>
    );
  }
  if (!invite) return <Loading />;

  const link = shareUrl(invitePath(invite.token));
  const message = person
    ? `Hallo ${person.display_name}, hier ist dein Zugang zu unserem Haushalt «${household!.name}». Öffne den Link, erstelle ein Konto und du bist dabei: ${link}`
    : `Tritt unserem Haushalt «${household!.name}» bei. Öffne den Link, erstelle ein Konto und du bist dabei: ${link}`;
  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());

  function sendMail() {
    const subject = `Einladung zum Haushalt «${household!.name}»`;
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
          ? `Lade ${person.display_name} ein. Wer den Link öffnet, erstellt ein Konto und übernimmt «${person.display_name}» mit allen Ämtli und dem Verlauf. Gültig ${daysLeft(invite.expires_at)} Tage, nur einmal.`
          : `Wer den Link öffnet, erstellt ein Konto und ist danach direkt in eurem Haushalt. Gültig ${daysLeft(invite.expires_at)} Tage.`}
      </Hint>
      <Card>
        <Field
          label="Per E-Mail einladen"
          value={email}
          onChangeText={setEmail}
          placeholder="name@beispiel.ch"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        <Button title="E-Mail schreiben" onPress={sendMail} disabled={!validEmail} />
        <Hint>Öffnet dein Mailprogramm mit fertigem Text und Link.</Hint>
      </Card>
      <Card>
        <Text selectable style={{ fontSize: 13, color: '#687076' }}>
          {link}
        </Text>
        <Button title="Link teilen (z. B. WhatsApp)" onPress={share} />
        <Button title={copied ? 'Link kopiert' : 'Link kopieren'} variant="secondary" onPress={copy} />
      </Card>
      <Button title="Link ungültig machen und neuen erstellen" variant="danger" onPress={revoke} />
    </Screen>
  );
}

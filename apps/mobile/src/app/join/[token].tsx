import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { SignInForm } from '@/components/sign-in-form';
import { Button, Card, ErrorText, Field, Hint, Loading, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { daysLeft, invitePath, parseInviteToken } from '@/lib/invite';
import { forgetInvite, rememberInvite } from '@/lib/pending-invite';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { useHousehold } from '@/providers/household';

type Preview = { household_name: string; expires_at: string; is_valid: boolean; already_member: boolean; for_member_name: string | null };

const dayCount = (n: number) => (n === 1 ? tr('1 Tag') : tr('{0} Tage', n));

export default function Join() {
  const { token: raw, h: hhName, von } = useLocalSearchParams<{ token: string; h?: string; von?: string }>();
  const token = parseInviteToken(raw ?? '');
  const { session } = useAuth();
  const { household, refresh } = useHousehold();
  const [preview, setPreview] = useState<Preview | null | undefined>(undefined);
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ohne Konto: Einladung merken, damit sie nach dem Registrieren wieder erscheint
  useEffect(() => {
    if (token && !session) rememberInvite(token);
  }, [token, session]);

  // Erledigt (beigetreten, schon dabei, ungültig): nicht mehr dorthin zurückführen
  useEffect(() => {
    if (preview === null || preview?.already_member || preview?.is_valid === false) forgetInvite();
  }, [preview]);

  useEffect(() => {
    if (!session || !token) return;
    supabase.rpc('get_invitation', { p_token: token }).then(({ data, error }) => {
      if (error) setError(friendlyError(error));
      setPreview(((data as Preview[] | null) ?? [])[0] ?? null);
    });
  }, [session, token]);

  if (!token) {
    return (
      <Screen>
        <Title>{tr('Ungültiger Link')}</Title>
        <Hint>{tr('Dieser Einladungslink ist unvollständig. Bitte um einen neuen Link.')}</Hint>
      </Screen>
    );
  }

  if (!session) {
    return (
      <Screen>
        <Title>
          {von && hhName ? tr('{0} lädt dich zu «{1}» ein', von, hhName) : hhName ? tr('Einladung zu «{0}»', hhName) : tr('Du wurdest eingeladen')}
        </Title>
        <Hint>{tr('Erstelle ein Konto oder melde dich an. Danach trittst du dem Haushalt mit einem Tipp bei.')}</Hint>
        {/* Bedienbarkeit: Eingeladene sind fast immer neu, darum gleich «Konto erstellen» */}
        <SignInForm returnPath={invitePath(token)} initialMode="register" />
      </Screen>
    );
  }

  if (preview === undefined && !error) return <Loading />;

  if (!preview) {
    return (
      <Screen>
        <Title>{tr('Einladung nicht gefunden')}</Title>
        <ErrorText>{error}</ErrorText>
        <Hint>{tr('Prüfe den Link oder bitte um einen neuen.')}</Hint>
      </Screen>
    );
  }

  if (preview.already_member) {
    return (
      <Screen>
        <Title>{tr('Schon dabei')}</Title>
        <Hint>{tr('Du bist bereits Mitglied von «{0}».', preview.household_name)}</Hint>
        <Button title={tr('Zum Haushalt')} onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  if (household) {
    return (
      <Screen>
        <Title>{tr('Bereits in einem Haushalt')}</Title>
        <Hint>{tr('Du gehörst schon zu «{0}». Im Moment kann man nur einem Haushalt angehören. Tritt zuerst aus, um «{1}» beizutreten.', household.name, preview.household_name)}</Hint>
      </Screen>
    );
  }

  if (!preview.is_valid) {
    return (
      <Screen>
        <Title>{tr('Einladung abgelaufen')}</Title>
        <Hint>{tr('Die Einladung zu «{0}» gilt nicht mehr. Bitte um einen neuen Link.', preview.household_name)}</Hint>
      </Screen>
    );
  }

  async function accept() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('accept_invitation', { p_token: token, p_display_name: displayName.trim() });
    if (error) {
      setBusy(false);
      setError(friendlyError(error));
      return;
    }
    forgetInvite();
    await refresh();
    // Bedienbarkeit: Wer dazukommt, sieht zuerst die noch offenen Ämtli und kann sich welche nehmen
    router.replace({ pathname: '/assign', params: { first: '1' } });
  }

  return (
    <Screen>
      <Title>{preview.household_name}</Title>
      <Card>
        {preview.for_member_name ? (
          <Hint>{tr('Du übernimmst «{0}» mit allen Ämtli und dem bisherigen Verlauf. Die Einladung gilt noch {1}.', preview.for_member_name, dayCount(daysLeft(preview.expires_at)))}</Hint>
        ) : (
          <Hint>{tr('Du wurdest eingeladen, diesem Haushalt beizutreten. Die Einladung gilt noch {0}.', dayCount(daysLeft(preview.expires_at)))}</Hint>
        )}
      </Card>
      <Field
        label={tr('Dein Name im Haushalt')}
        value={displayName}
        onChangeText={setDisplayName}
        placeholder={preview.for_member_name ?? tr('z. B. Sara')}
        maxLength={50}
      />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Beitreten')} onPress={accept} loading={busy} disabled={!displayName.trim() && !preview.for_member_name} />
    </Screen>
  );
}

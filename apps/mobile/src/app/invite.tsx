import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Button, Card, ErrorText, Hint, Loading, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { daysLeft, invitePath } from '@/lib/invite';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

export default function Invite() {
  const { household } = useHousehold();
  const [invite, setInvite] = useState<{ token: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function requestInvite() {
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

  const link = Linking.createURL(invitePath(invite.token));

  return (
    <Screen>
      <Hint>Lass die Person den QR-Code mit der Handykamera scannen oder schick ihr den Link.</Hint>
      <Card>
        <View style={{ alignItems: 'center', padding: 16, backgroundColor: '#fff', borderRadius: 12 }}>
          <QRCode value={link} size={220} />
        </View>
        <Hint>Gültig für {daysLeft(invite.expires_at)} Tage. Alle mit diesem Link können beitreten, bis er abläuft.</Hint>
      </Card>
      <Button
        title="Link teilen"
        onPress={() => Share.share({ message: `Tritt unserem Haushalt «${household!.name}» bei: ${link}` })}
      />
      <Button title="Link ungültig machen und neuen erstellen" variant="danger" onPress={revoke} />
    </Screen>
  );
}

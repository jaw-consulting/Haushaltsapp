import { router } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';

import { Button, ErrorText, Field, Hint, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Neues Passwort setzen (nach dem Link aus "Passwort vergessen"). */
export default function ResetPassword() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.replace('/');
  }

  return (
    <Screen>
      <Title>{tr('Neues Passwort')}</Title>
      <Field label={tr('Neues Passwort')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder={tr('mindestens 8 Zeichen')} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Speichern')} onPress={save} loading={busy} disabled={password.length < 8} />
      <Hint>{tr('Danach bist du angemeldet.')}</Hint>
    </Screen>
  );
}

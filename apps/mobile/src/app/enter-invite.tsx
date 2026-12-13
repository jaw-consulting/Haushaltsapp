import { router } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { parseInviteToken } from '@/lib/invite';

export default function EnterInvite() {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  function next() {
    const token = parseInviteToken(text);
    if (!token) return setError('Das sieht nicht wie ein Einladungslink aus.');
    router.push({ pathname: '/join/[token]', params: { token } });
  }

  return (
    <Screen>
      <Hint>Scanne den QR-Code mit der Kamera deines Handys oder füge den Link hier ein.</Hint>
      <Field label="Einladungslink" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} placeholder="haushaltsapp://join/…" />
      <ErrorText>{error}</ErrorText>
      <Button title="Weiter" onPress={next} disabled={!text.trim()} />
    </Screen>
  );
}

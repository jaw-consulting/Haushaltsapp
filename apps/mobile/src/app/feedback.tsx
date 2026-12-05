import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { tr } from '@/i18n';

import { Button, ErrorText, Field, Hint, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { fileExtension } from '@/lib/projects';
import { supabase } from '@/lib/supabase';
import { pickImage, type PickedFile } from '@/lib/upload';
import { useAuth } from '@/providers/auth';

/** Feedback-Knopf (spec 9): Text, optional ein Screenshot. Landet beim Team. */
export default function Feedback() {
  const { session } = useAuth();
  const [message, setMessage] = useState('');
  const [shot, setShot] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!session || !message.trim()) return;
    setBusy(true);
    setError(null);
    let path: string | null = null;
    if (shot) {
      path = `${session.user.id}/${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}.${fileExtension(shot.name, shot.mime)}`;
      const body = await (await fetch(shot.uri)).arrayBuffer();
      const up = await supabase.storage.from('feedback').upload(path, body, { contentType: shot.mime });
      if (up.error) path = null; // Text trotzdem senden
    }
    const { error } = await supabase.from('feedback').insert({
      message: message.trim(),
      screenshot_path: path,
      platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
      app_version: Constants.expoConfig?.version ?? null,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setSent(true);
  }

  if (sent) {
    return (
      <Screen>
        <Title>{tr('Danke!')}</Title>
        <Hint>{tr('Dein Feedback ist bei uns angekommen. Wir lesen alles.')}</Hint>
        <Button title={tr('Schliessen')} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Hint>{tr('Was gefällt dir, was stört, was fehlt? Schreib es uns direkt.')}</Hint>
      <Field label={tr('Dein Feedback')} value={message} onChangeText={setMessage} multiline maxLength={4000} placeholder={tr('z. B. Ich hätte gern …')} numberOfLines={5} />
      <Button title={shot ? tr('Screenshot: {0}', shot.name) : tr('Screenshot anhängen (optional)')} variant="secondary" onPress={async () => setShot(await pickImage())} />
      <Hint>{tr('Das Feedback ist mit deinem Konto verknüpft, damit wir bei Fragen nachhaken können.')}</Hint>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Senden')} loading={busy} disabled={!message.trim()} onPress={send} />
    </Screen>
  );
}

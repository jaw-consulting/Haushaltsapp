import { useState } from 'react';
import { tr } from '@/i18n';

import { Button, Card, ErrorText, Hint, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth';
import { useConsent } from '@/providers/consent';

/** D8: einmalige Frage, seit dem Bedienbarkeits-Test erst ab dem zweiten Tag (nicht als erster Bildschirm). Standard ist "nein", die Antwort lässt sich in den Einstellungen ändern. */
export default function Consent() {
  const { session } = useAuth();
  const { answered } = useConsent();
  const [busy, setBusy] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(consent: boolean) {
    if (!session) return;
    setBusy(consent);
    const { error } = await supabase.from('profiles').upsert({ user_id: session.user.id, analytics_consent: consent });
    setBusy(null);
    if (error) return setError(friendlyError(error));
    // Die Navigation führt danach von selbst weiter (Guard im Root-Layout)
    answered();
  }

  return (
    <Screen>
      <Title>{tr('Dürfen wir anonym mitzählen?')}</Title>
      <Card>
        <Hint>{tr('Wir möchten wissen, ob die App wirklich hilft: zum Beispiel wie viele Haushalte zu zweit abhaken. Dafür zählen wir anonym ein paar Ereignisse.')}</Hint>
        <Hint>{tr('Nie dabei: Ämtli-Titel, Kommentare, Beträge, Namen oder E-Mail-Adressen. Keine Werbung, keine Weitergabe an Dritte.')}</Hint>
        <Hint>{tr('Du kannst das jederzeit in den Einstellungen ändern.')}</Hint>
      </Card>
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Ja, anonym mithelfen')} loading={busy === true} disabled={busy !== null} onPress={() => answer(true)} />
      <Button title={tr('Nein, danke')} variant="secondary" loading={busy === false} disabled={busy !== null} onPress={() => answer(false)} />
    </Screen>
  );
}

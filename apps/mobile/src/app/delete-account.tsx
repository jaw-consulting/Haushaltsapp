import { router } from 'expo-router';
import { useState } from 'react';
import { tr } from '@/i18n';
import { confirmDestructive } from '@/lib/confirm';

import { Button, Card, ErrorText, Field, Hint, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

const CONFIRM = tr('LÖSCHEN');

/** S9 / D7: Konto löschen. Persönliche Daten weg, frühere Beiträge bleiben im Haushalt anonym. */
export default function DeleteAccount() {
  const { household, members, me } = useHousehold();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastLogin = !!me && !members.some((m) => m.id !== me.id && m.user_id);

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
    // Nutzertest R11 E44: Antwort kam zu spät oder ein zweiter Tipp meldet 401, obwohl das Konto schon weg ist
    const gone = error ? !!(await supabase.auth.getUser().catch(() => ({ error: true }))).error : false;
    if (error && !gone) {
      setBusy(false);
      // Die Funktion meldet nur «non-2xx»: verständlich sagen, was zu tun ist (Nutzertest R2 E28)
      const raw = friendlyError(error) ?? '';
      return setError(/non-2xx|Edge Function/i.test(raw) ? tr('Das Löschen hat nicht geklappt. Bitte versuch es nochmals oder schreib uns über «Hilfe».') : raw);
    }
    // Nutzertest R2 E10: die Anmeldeseite verabschiedet sich kurz, statt kommentarlos zu erscheinen
    try {
      globalThis.sessionStorage?.setItem('account-deleted', '1');
    } catch {
      // ohne Speicher eben ohne Abschied
    }
    // Das Konto gibt es nicht mehr: nur lokal abmelden (der Server antwortet sonst 401) und sicher zur Anmeldung
    // (Nutzertest R2: im WG-Haushalt als letzte Person blieb die Seite sonst stehen)
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    router.replace('/sign-in');
  }

  function confirm() {
    confirmDestructive(tr('Konto endgültig löschen?'), tr('Das lässt sich nicht rückgängig machen.'), tr('Konto löschen'), remove);
  }

  return (
    <Screen>
      <Title>{tr('Konto löschen')}</Title>
      <Card>
        <Hint>{tr('Gelöscht werden deine E-Mail-Adresse, dein Name, deine Einstellungen und Geräte für Mitteilungen.')}</Hint>
        <Hint>{tr('Was du im Haushalt erledigt oder eingezahlt hast, bleibt für die anderen sichtbar, aber ohne deinen Namen («Ehemaliges Mitglied»).')}</Hint>
        {household && lastLogin ? (
          <Hint>{tr('Du bist die letzte Person mit Konto in «{0}». Der Haushalt wird mit allen Daten gelöscht.', household.name)}</Hint>
        ) : null}
        <Hint>{tr('Sicherungskopien werden nach spätestens 30 Tagen überschrieben.')}</Hint>
      </Card>
      <Field label={tr('Zum Bestätigen {0} eintippen', CONFIRM)} value={text} onChangeText={setText} autoCapitalize="characters" autoCorrect={false} />
      <ErrorText>{error}</ErrorText>
      {busy ? <Hint>{tr('Das dauert einen Moment …')}</Hint> : null}
      <Button title={tr('Konto löschen')} variant="danger" loading={busy} disabled={text.trim().toUpperCase() !== CONFIRM} onPress={confirm} />
    </Screen>
  );
}

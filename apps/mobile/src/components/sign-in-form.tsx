import { useState } from 'react';

import { Button, ErrorText, Field, Hint } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/**
 * Anmeldung per E-Mail-Code (6 Ziffern). Kein Passwort, kein Link-Wechsel zwischen Mail-App und App.
 * Apple und Google folgen, sobald die Entwicklerkonten bereitstehen (siehe technik.md).
 */
export function SignInForm() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());

  async function sendCode() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) setError(friendlyError(error));
    else setStep('code');
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError(friendlyError(error));
  }

  if (step === 'email') {
    return (
      <>
        <Field
          label="E-Mail"
          value={email}
          onChangeText={setEmail}
          placeholder="du@beispiel.ch"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => validEmail && sendCode()}
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Code senden" onPress={sendCode} loading={busy} disabled={!validEmail} />
        <Hint>Wir schicken dir einen Code per E-Mail. Ein Passwort brauchst du nicht.</Hint>
      </>
    );
  }

  return (
    <>
      <Hint>Code an {email.trim()} gesendet.</Hint>
      <Field
        label="Code aus der E-Mail"
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
        placeholder="123456"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={8}
        onSubmitEditing={verify}
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Anmelden" onPress={verify} loading={busy} disabled={code.length < 6} />
      <Button title="Andere E-Mail verwenden" variant="secondary" onPress={() => setStep('email')} />
    </>
  );
}

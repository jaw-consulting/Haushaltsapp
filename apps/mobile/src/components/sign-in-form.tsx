import { useEffect, useState } from 'react';
import { tr } from '@/i18n';

import { Button, ErrorText, Field, Hint } from '@/components/ui';
import { enabledProviders, returnUrl, signInWithProvider, type OAuthProvider } from '@/lib/auth-links';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Mode = 'login' | 'register' | 'forgot';

const PROVIDER_LABEL: Record<OAuthProvider, string> = { apple: tr('Mit Apple anmelden'), google: tr('Mit Google anmelden') };

/**
 * Anmeldung mit E-Mail und Passwort, dazu Apple/Google (nur wenn im Supabase-Projekt eingeschaltet).
 * returnPath: wohin Bestätigungsmail und Apple/Google zurückführen, z. B. die Einladung.
 */
export function SignInForm({ returnPath = '', initialMode = 'login' }: { returnPath?: string; initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [providers, setProviders] = useState<OAuthProvider[]>([]);

  useEffect(() => {
    let alive = true;
    enabledProviders().then((p) => alive && setProviders(p));
    return () => {
      alive = false;
    };
  }, []);

  async function oauth(provider: OAuthProvider) {
    setError(null);
    try {
      await signInWithProvider(provider, returnPath);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());
  const validPassword = password.length >= 8;

  function switchTo(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    setInfo(null);
    const mail = email.trim().toLowerCase();
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
      if (error) setError(friendlyError(error));
    } else if (mode === 'register') {
      const { data, error } = await supabase.auth.signUp({ email: mail, password, options: { emailRedirectTo: returnUrl(returnPath) } });
      if (error) setError(friendlyError(error));
      else if (!data.session) setInfo(tr('Fast geschafft: Bitte bestätige deine E-Mail-Adresse über den Link in der Mail und melde dich dann an.'));
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: returnUrl('reset-password') });
      if (error) setError(friendlyError(error));
      else setInfo(tr('Wir haben dir einen Link geschickt, mit dem du ein neues Passwort setzen kannst.'));
    }
    setBusy(false);
  }

  const canSubmit = validEmail && (mode === 'forgot' || validPassword);

  return (
    <>
      {mode !== 'forgot'
        ? providers.map((p) => <Button key={p} title={PROVIDER_LABEL[p]} variant="secondary" onPress={() => oauth(p)} />)
        : null}
      {mode !== 'forgot' && providers.length ? <Hint>{tr('oder mit E-Mail und Passwort')}</Hint> : null}
      <Field
        label={tr('E-Mail')}
        value={email}
        onChangeText={setEmail}
        placeholder="du@beispiel.ch"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
      />
      {mode !== 'forgot' ? (
        <Field
          label={tr('Passwort')}
          value={password}
          onChangeText={setPassword}
          placeholder={mode === 'register' ? tr('mindestens 8 Zeichen') : ''}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          textContentType={mode === 'register' ? 'newPassword' : 'password'}
          onSubmitEditing={() => canSubmit && submit()}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      {info ? <Hint>{info}</Hint> : null}
      <Button
        title={mode === 'login' ? tr('Anmelden') : mode === 'register' ? tr('Konto erstellen') : tr('Link senden')}
        onPress={submit}
        loading={busy}
        disabled={!canSubmit}
      />
      {mode === 'login' ? (
        <>
          <Button title={tr('Neu hier? Konto erstellen')} variant="secondary" onPress={() => switchTo('register')} />
          <Button title={tr('Passwort vergessen?')} variant="secondary" onPress={() => switchTo('forgot')} />
        </>
      ) : (
        <Button title={tr('Zurück zur Anmeldung')} variant="secondary" onPress={() => switchTo('login')} />
      )}
    </>
  );
}

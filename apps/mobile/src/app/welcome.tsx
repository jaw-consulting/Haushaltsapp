import { router } from 'expo-router';

import { Button, Hint, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';

export default function Welcome() {
  return (
    <Screen>
      <Title>Los geht’s</Title>
      <Hint>Erstelle einen neuen Haushalt oder tritt einem bestehenden bei.</Hint>
      <Button title="Neuen Haushalt erstellen" onPress={() => router.push('/create-household')} />
      <Button title="Ich habe eine Einladung" variant="secondary" onPress={() => router.push('/enter-invite')} />
      <Button title="Abmelden" variant="secondary" onPress={() => supabase.auth.signOut()} />
      <Button title="Konto löschen" variant="danger" onPress={() => router.push('/delete-account')} />
    </Screen>
  );
}

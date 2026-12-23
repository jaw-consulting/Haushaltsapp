import { router } from 'expo-router';
import { useEffect } from 'react';
import { tr } from '@/i18n';

import { View } from 'react-native';

import { Button, Hint, Screen, Title } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { pendingInvite } from '@/lib/pending-invite';
import { supabase } from '@/lib/supabase';

export default function Welcome() {
  // Wer über eine Einladung kam, landet nach dem Registrieren direkt wieder dort
  useEffect(() => {
    const token = pendingInvite();
    if (token) router.replace(`/join/${token}`);
  }, []);

  return (
    <Screen>
      <Title>{tr('Los geht’s')}</Title>
      <Hint>{tr('Erstelle einen neuen Haushalt oder tritt einem bestehenden bei.')}</Hint>
      <Button title={tr('Neuen Haushalt erstellen')} onPress={() => router.push('/create-household')} />
      <Button title={tr('Ich habe eine Einladung')} variant="secondary" onPress={() => router.push('/enter-invite')} />
      {/* Erster Eindruck: nur zwei klare Wege; Abmelden und Löschen leise darunter */}
      <View style={{ height: Spacing.four }} />
      <Button title={tr('Abmelden')} variant="ghost" onPress={() => supabase.auth.signOut()} />
      <Button title={tr('Konto löschen')} variant="danger" onPress={() => router.push('/delete-account')} />
    </Screen>
  );
}

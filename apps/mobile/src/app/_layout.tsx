import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { supabase } from '@/lib/supabase';
import { useColorScheme } from 'react-native';

import { AuthProvider, useAuth } from '@/providers/auth';
import { HouseholdProvider, useHousehold } from '@/providers/household';

SplashScreen.preventAutoHideAsync();

/** D8: Einwilligung zur anonymen Statistik einmal beim Einrichten fragen (vor Haushalt erstellen/beitreten). */
function useConsentPrompt(userId: string | undefined, ready: boolean) {
  useEffect(() => {
    if (!userId || !ready) return;
    let alive = true;
    supabase
      .from('profiles')
      .select('analytics_consent_at')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (alive && !error && !data?.analytics_consent_at) router.push('/consent');
      });
    return () => {
      alive = false;
    };
  }, [userId, ready]);
}

function RootStack() {
  const { session, loading: authLoading } = useAuth();
  const { household, loading: hhLoading } = useHousehold();
  const ready = !authLoading && (!session || !hhLoading);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  useConsentPrompt(session?.user.id, ready);
  if (!ready) return null;

  const signedIn = !!session;
  const hasHousehold = !!household;

  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      {/* Beitritt per Link ist immer erreichbar; der Bildschirm zeigt bei Bedarf die Anmeldung */}
      <Stack.Screen name="join/[token]" options={{ title: 'Einladung' }} />

      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && !hasHousehold}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="create-household" options={{ title: 'Haushalt erstellen' }} />
        <Stack.Screen name="enter-invite" options={{ title: 'Einladung eingeben' }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && hasHousehold}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="setup" options={{ title: 'Ämtli auswählen', gestureEnabled: false, headerBackVisible: false }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Ämtli' }} />
        <Stack.Screen name="task/edit" options={{ title: 'Ämtli', presentation: 'modal' }} />
        <Stack.Screen name="history" options={{ title: 'Verlauf' }} />
        <Stack.Screen name="week" options={{ title: 'Eure Woche' }} />
        <Stack.Screen name="areas" options={{ title: 'Ressorts' }} />
        <Stack.Screen name="absence" options={{ title: 'Abwesenheit' }} />
        <Stack.Screen name="settings" options={{ title: 'Einstellungen' }} />
        <Stack.Screen name="project/[id]" options={{ title: 'Projekt' }} />
        <Stack.Screen name="project/edit" options={{ title: 'Projekt', presentation: 'modal' }} />
        <Stack.Screen name="project/expense" options={{ title: 'Kosten', presentation: 'modal' }} />
        <Stack.Screen name="contacts" options={{ title: 'Handwerker' }} />
        <Stack.Screen name="savings/[id]" options={{ title: 'Sparziel' }} />
        <Stack.Screen name="savings/edit" options={{ title: 'Sparziel', presentation: 'modal' }} />
        <Stack.Screen name="invite" options={{ title: 'Mitglieder einladen', presentation: 'modal' }} />
        <Stack.Screen name="add-person" options={{ title: 'Person ohne Login', presentation: 'modal' }} />
        <Stack.Screen name="modules" options={{ title: 'Module' }} />
        <Stack.Screen name="member/[id]" options={{ title: 'Mitglied' }} />
        <Stack.Screen name="plus" options={{ title: 'Haushalt Plus', presentation: 'modal' }} />
        <Stack.Screen name="export" options={{ title: 'Daten exportieren' }} />
        <Stack.Screen name="leave" options={{ title: 'Haushalt verlassen', presentation: 'modal' }} />
        <Stack.Screen name="delete-household" options={{ title: 'Haushalt löschen', presentation: 'modal' }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="consent" options={{ title: 'Statistik', presentation: 'modal', gestureEnabled: false }} />
        <Stack.Screen name="feedback" options={{ title: 'Feedback', presentation: 'modal' }} />
        <Stack.Screen name="delete-account" options={{ title: 'Konto löschen', presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <HouseholdProvider>
          <RootStack />
        </HouseholdProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

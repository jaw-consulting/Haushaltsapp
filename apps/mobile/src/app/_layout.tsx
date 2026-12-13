import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { Colors } from '@/constants/theme';
import { useShortcuts } from '@/hooks/use-shortcuts';
import '@/lib/pwa';
import { AuthProvider, useAuth } from '@/providers/auth';
import { ConsentProvider, useConsent } from '@/providers/consent';
import { HouseholdProvider, useHousehold } from '@/providers/household';

SplashScreen.preventAutoHideAsync();

// Kopfleisten der Unterseiten in den App-Farben
const navTheme = (dark: boolean) => {
  const base = dark ? DarkTheme : DefaultTheme;
  const c = Colors[dark ? 'dark' : 'light'];
  return {
    ...base,
    colors: { ...base.colors, primary: c.accent, background: c.background, card: c.background, border: c.border, text: c.text },
  };
};

function RootStack() {
  const { session, loading: authLoading } = useAuth();
  const { household, loading: hhLoading } = useHousehold();
  const consent = useConsent();
  const ready = !authLoading && (!session || (!hhLoading && !consent.loading));

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  useShortcuts(ready && !!session && !!household);
  if (!ready) return null;

  const signedIn = !!session;
  const hasHousehold = !!household;
  // D8: Statistik-Frage einmal nach dem Anmelden, vor Haushalt erstellen/beitreten
  const setUp = signedIn && !consent.needed;

  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      {/* Beitritt per Link ist immer erreichbar; der Bildschirm zeigt bei Bedarf die Anmeldung */}
      <Stack.Screen name="join/[token]" options={{ title: 'Einladung' }} />

      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && consent.needed}>
        <Stack.Screen name="consent" options={{ title: 'Statistik', headerBackVisible: false, gestureEnabled: false }} />
      </Stack.Protected>

      <Stack.Protected guard={setUp && !hasHousehold}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="create-household" options={{ title: 'Haushalt erstellen' }} />
        <Stack.Screen name="enter-invite" options={{ title: 'Einladung eingeben' }} />
      </Stack.Protected>

      <Stack.Protected guard={setUp && hasHousehold}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="setup" options={{ title: 'Ämtli auswählen', gestureEnabled: false, headerBackVisible: false }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Ämtli' }} />
        <Stack.Screen name="task/edit" options={{ title: 'Ämtli', presentation: 'modal' }} />
        <Stack.Screen name="history" options={{ title: 'Verlauf' }} />
        <Stack.Screen name="log-done" options={{ title: 'Erledigt eintragen', presentation: 'modal' }} />
        <Stack.Screen name="week" options={{ title: 'Eure Woche' }} />
        <Stack.Screen name="shares" options={{ title: 'Zielanteil' }} />
        <Stack.Screen name="areas" options={{ title: 'Ressorts' }} />
        <Stack.Screen name="absence" options={{ title: 'Abwesenheit' }} />
        <Stack.Screen name="settings" options={{ title: 'Einstellungen' }} />
        <Stack.Screen name="project/[id]" options={{ title: 'Projekt' }} />
        <Stack.Screen name="project/edit" options={{ title: 'Projekt', presentation: 'modal' }} />
        <Stack.Screen name="project/expense" options={{ title: 'Kosten', presentation: 'modal' }} />
        <Stack.Screen name="project/phase" options={{ title: 'Phase', presentation: 'modal' }} />
        <Stack.Screen name="project/material" options={{ title: 'Material', presentation: 'modal' }} />
        <Stack.Screen name="project/drawing" options={{ title: 'Plan' }} />
        <Stack.Screen name="shortcuts" options={{ title: 'Kurzbefehle' }} />
        <Stack.Screen name="quick-add" options={{ title: 'Schnell erfassen', presentation: 'modal' }} />
        <Stack.Screen name="kids/index" options={{ title: 'Kinder-Modus' }} />
        <Stack.Screen name="kids/[member]" options={{ headerShown: false }} />
        <Stack.Screen name="kids/parents" options={{ title: 'Für Eltern' }} />
        <Stack.Screen name="contacts" options={{ title: 'Handwerker' }} />
        <Stack.Screen name="savings/[id]" options={{ title: 'Sparziel' }} />
        <Stack.Screen name="savings/edit" options={{ title: 'Sparziel', presentation: 'modal' }} />
        <Stack.Screen name="room/[key]" options={{ title: 'Raum' }} />
        <Stack.Screen name="plan-week" options={{ title: 'Woche verteilen', presentation: 'modal' }} />
        <Stack.Screen name="quick-round" options={{ title: 'Schnell-Runde', presentation: 'modal' }} />
        <Stack.Screen name="team" options={{ title: 'Gemeinsames Ziel' }} />
        <Stack.Screen name="kasse/expense" options={{ title: 'Ausgabe', presentation: 'modal' }} />
        <Stack.Screen name="kasse/plan" options={{ title: 'Monatliche Einzahlung' }} />
        <Stack.Screen name="kasse/month" options={{ title: 'Monatsabschluss' }} />
        <Stack.Screen name="kasse/recurring" options={{ title: 'Wiederkehrende Ausgaben' }} />
        <Stack.Screen name="invite" options={{ title: 'Mitglieder einladen', presentation: 'modal' }} />
        <Stack.Screen name="add-person" options={{ title: 'Person ohne Login', presentation: 'modal' }} />
        <Stack.Screen name="modules" options={{ title: 'Module' }} />
        <Stack.Screen name="member/[id]" options={{ title: 'Mitglied' }} />
        <Stack.Screen name="plus" options={{ title: 'Haushalt Plus', presentation: 'modal' }} />
        <Stack.Screen name="export" options={{ title: 'Daten exportieren' }} />
        <Stack.Screen name="install" options={{ title: 'Als App installieren' }} />
        <Stack.Screen name="leave" options={{ title: 'Haushalt verlassen', presentation: 'modal' }} />
        <Stack.Screen name="delete-household" options={{ title: 'Haushalt löschen', presentation: 'modal' }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="reset-password" options={{ title: 'Passwort' }} />
        <Stack.Screen name="feedback" options={{ title: 'Feedback', presentation: 'modal' }} />
        <Stack.Screen name="delete-account" options={{ title: 'Konto löschen', presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  // Web: Browserleiste und Formularfelder passen sich der Sonne/Mond-Wahl an
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const bg = Colors[colorScheme].background;
    document.documentElement.style.colorScheme = colorScheme;
    document.body.style.backgroundColor = bg;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
  }, [colorScheme]);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={navTheme(colorScheme === 'dark')}>
        <AuthProvider>
          <HouseholdProvider>
            <ConsentProvider>
              <RootStack />
            </ConsentProvider>
          </HouseholdProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

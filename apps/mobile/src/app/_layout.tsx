// Zuerst: Speicher bereitstellen, damit Sprache und Design beim Start gelesen werden können
import '@/lib/storage';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import {
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
  useFonts,
} from '@expo-google-fonts/nunito';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { tr } from '@/i18n';

import { Icon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { WhoPicker } from '@/components/who-picker';
import { Colors } from '@/constants/theme';
import { useAppUpdate } from '@/hooks/use-app-update';
import { useFamily, useFamilyIdle } from '@/hooks/use-family';
import { useHomeWidgets } from '@/hooks/use-home-widgets';
import { useShortcuts } from '@/hooks/use-shortcuts';
import { setCurrentPerson } from '@/lib/family-tablet';
import { isKidPath, lockedKid, subscribeKidLock, unlockKid } from '@/lib/kid-lock';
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
    // spec 20 (D3): Kopfleisten ebenfalls in Nunito
    fonts: {
      regular: { fontFamily: 'Nunito_600SemiBold', fontWeight: '600' as const },
      medium: { fontFamily: 'Nunito_700Bold', fontWeight: '700' as const },
      bold: { fontFamily: 'Nunito_800ExtraBold', fontWeight: '800' as const },
      heavy: { fontFamily: 'Nunito_900Black', fontWeight: '900' as const },
    },
  };
};

/** Bildschirme ohne «‹ Startseite» (Einrichtung, Kinder). */
const NO_HOME = ['(tabs)', 'setup', 'consent', 'kids/[member]', 'join/[token]'];

function HomeButton() {
  const dark = useColorScheme() === 'dark';
  const c = Colors[dark ? 'dark' : 'light'];
  // D21: auf schmalen Handys stiess «Startseite» an den mittigen Titel: dort nur Pfeil und Haus
  const compact = useWindowDimensions().width < 420;
  return (
    <Pressable
      onPress={() => router.replace('/')}
      accessibilityRole="link"
      accessibilityLabel={tr('Zurück zur Startseite')}
      hitSlop={8}
      style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: Platform.OS === 'web' ? 12 : 0, minHeight: 44 }}>
      <Icon name="back" size={20} color={c.accent} strokeWidth={2.4} />
      {compact ? (
        <Icon name="home" size={22} color={c.accent} strokeWidth={2.2} />
      ) : (
        <ThemedText style={{ color: c.accent, fontWeight: 700, fontSize: 17 }}>{tr('Startseite')}</ThemedText>
      )}
    </Pressable>
  );
}

function RootStack() {
  const { session, loading: authLoading } = useAuth();
  const { household, me, loading: hhLoading } = useHousehold();
  const consent = useConsent();
  // spec 20 (D3): Nunito und Fredoka laden, bevor die App erscheint (bei Fehler weiter mit Systemschrift)
  const [fontsLoaded, fontError] = useFonts({ Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black, Fredoka_600SemiBold });
  // Im Browser nicht auf die Schrift warten: Text erscheint sofort in der Ersatzschrift und wechselt dann zu Nunito.
  // Spart beim ersten Öffnen auf langsamem Netz rund eine Sekunde leeren Bildschirm.
  const fontsReady = Platform.OS === 'web' || fontsLoaded || !!fontError;
  const ready = fontsReady && !authLoading && (!session || (!hhLoading && !consent.loading));

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // spec 30: Familientablet fragt zuerst «Wer bist du?»
  const family = useFamily();
  const asking = ready && !!session && !consent.needed && family.locked;
  const touched = useFamilyIdle(family.active && !family.locked);
  useAppUpdate(asking);
  const meId = me?.id;
  useEffect(() => {
    // Solange nicht gefragt wird, gilt die angemeldete Person (sonst käme die Frage mitten in der Einrichtung)
    if (ready && meId && !family.active) setCurrentPerson(meId);
  }, [ready, meId, family.active]);
  useHomeWidgets(ready, !!session, family.active);
  useShortcuts(ready && !asking && !!session && !!household);

  // K2: Kinder-Modus gesperrt? Dann führt jeder andere Weg (Zurück, Link, Neuladen) zurück zum Kind.
  const pathname = usePathname();
  const [kidLock, setKidLock] = useState(() => lockedKid());
  useEffect(() => subscribeKidLock(() => setKidLock(lockedKid())), []);
  useEffect(() => {
    if (!ready || asking || !session || !household || !kidLock) return;
    if (!isKidPath(pathname, kidLock)) router.replace({ pathname: '/kids/[member]', params: { member: kidLock } });
  }, [ready, asking, session, household, kidLock, pathname]);
  // Nach der Auswahl: Erwachsene beginnen auf der Startseite, nie dort, wo die vorige Person war
  const personId = family.active ? family.person?.id : undefined;
  const adult = family.person?.user_id != null;
  const shown = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!ready) return;
    if (asking) shown.current = '';
    else if (shown.current === '' && personId) {
      shown.current = personId;
      if (!adult) return;
      unlockKid();
      // spec 33: vom Widget gekommen und erst danach gewählt, wer da ist
      if (pathname === '/eintragen') return;
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    }
  }, [ready, asking, personId, adult, pathname]);
  if (!ready) return null;
  if (asking) return <WhoPicker />;

  const signedIn = !!session;
  const hasHousehold = !!household;
  // D8: Statistik-Frage einmal nach dem Anmelden, vor Haushalt erstellen/beitreten
  const setUp = signedIn && !consent.needed;

  return (
    <View
      style={{ flex: 1 }}
      onStartShouldSetResponderCapture={() => {
        touched();
        return false;
      }}>
      <Stack
        screenOptions={({ navigation, route }) => ({
          headerBackButtonDisplayMode: 'minimal',
          // spec 20 (D10): ruhige Kopfleiste ohne Trennlinie, Titel mittig wie auf dem Handy üblich
          headerShadowVisible: false,
          headerTitleAlign: 'center',
          headerTitleStyle: { fontFamily: 'Nunito_800ExtraBold', fontWeight: '800', fontSize: 17 },
          // Direkt geöffnet (Link, Neuladen im Browser): kein Zurück vorhanden, darum zur Startseite
          headerLeft:
            hasHousehold && setUp && !NO_HOME.includes(route.name) && !navigation.canGoBack()
              ? () => <HomeButton />
              : undefined,
        })}>
        {/* Beitritt per Link ist immer erreichbar; der Bildschirm zeigt bei Bedarf die Anmeldung */}
        <Stack.Screen name="join/[token]" options={{ title: tr('Einladung') }} />

        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={signedIn && consent.needed}>
          <Stack.Screen name="consent" options={{ title: tr('Statistik'), headerBackVisible: false, gestureEnabled: false }} />
        </Stack.Protected>

        <Stack.Protected guard={setUp && !hasHousehold}>
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
          <Stack.Screen name="create-household" options={{ title: tr('Haushalt erstellen') }} />
          <Stack.Screen name="enter-invite" options={{ title: tr('Einladung eingeben') }} />
        </Stack.Protected>

        <Stack.Protected guard={setUp && hasHousehold}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="setup" options={{ title: tr('Ämtli auswählen'), gestureEnabled: false, headerBackVisible: false }} />
          <Stack.Screen name="task/[id]" options={{ title: tr('Ämtli') }} />
          <Stack.Screen name="task/edit" options={{ title: tr('Ämtli'), presentation: 'modal' }} />
          <Stack.Screen name="history" options={{ title: tr('Verlauf') }} />
          <Stack.Screen name="log-done" options={{ title: tr('Erledigt eintragen'), presentation: 'modal' }} />
          <Stack.Screen name="thanks" options={{ title: tr('Danke sagen'), presentation: 'modal' }} />
          <Stack.Screen name="week" options={{ title: tr('Eure Woche') }} />
          <Stack.Screen name="kalender" options={{ title: tr('Woche') }} />
          <Stack.Screen name="menu" options={{ title: tr('Menüplan') }} />
          <Stack.Screen name="meal" options={{ title: tr('Gericht'), presentation: 'modal' }} />
          <Stack.Screen name="event" options={{ title: tr('Termin'), presentation: 'modal' }} />
          <Stack.Screen name="shares" options={{ title: tr('Aufteilung') }} />
          <Stack.Screen name="absence" options={{ title: tr('Abwesenheit') }} />
          <Stack.Screen name="settings" options={{ title: tr('Einstellungen') }} />
          <Stack.Screen name="reminders" options={{ title: tr('Erinnerungen') }} />
          <Stack.Screen name="stats" options={{ title: tr('Statistik') }} />
          <Stack.Screen name="jahr" options={{ title: tr('Jahresrückblick') }} />
          <Stack.Screen name="members" options={{ title: tr('Mitglieder') }} />
          <Stack.Screen name="support" options={{ title: tr('Hilfe & Support') }} />
          <Stack.Screen name="project/[id]" options={{ title: tr('Projekt') }} />
          <Stack.Screen name="project/area" options={{ title: tr('Bauplaner') }} />
          <Stack.Screen name="project/new" options={{ title: tr('Neues Projekt') }} />
          <Stack.Screen name="project/plan" options={{ title: tr('Plan') }} />
          <Stack.Screen name="project/build" options={{ title: tr('KI-Entwurf') }} />
          <Stack.Screen name="project/edit" options={{ title: tr('Projekt'), presentation: 'modal' }} />
          <Stack.Screen name="project/expense" options={{ title: tr('Kosten'), presentation: 'modal' }} />
          <Stack.Screen name="project/phase" options={{ title: tr('Phase'), presentation: 'modal' }} />
          <Stack.Screen name="project/material" options={{ title: tr('Material'), presentation: 'modal' }} />
          <Stack.Screen name="project/drawing" options={{ title: tr('Plan') }} />
          <Stack.Screen name="shortcuts" options={{ title: tr('Kurzbefehle') }} />
          <Stack.Screen name="widgets" options={{ title: tr('Widgets') }} />
          <Stack.Screen name="eintragen" options={{ title: tr('Eintragen') }} />
          <Stack.Screen name="quick-add" options={{ title: tr('Schnell erfassen'), presentation: 'modal' }} />
          <Stack.Screen name="kids/index" options={{ title: tr('Kinder-Modus') }} />
          <Stack.Screen name="kids/[member]" options={{ headerShown: false }} />
          <Stack.Screen name="kids/parents" options={{ title: tr('Für Eltern') }} />
          <Stack.Screen name="contacts" options={{ title: tr('Handwerker') }} />
          <Stack.Screen name="savings/[id]" options={{ title: tr('Sparziel') }} />
          <Stack.Screen name="savings/edit" options={{ title: tr('Sparziel'), presentation: 'modal' }} />
          <Stack.Screen name="quick-round" options={{ title: tr('Schnell-Runde'), presentation: 'modal' }} />
          <Stack.Screen name="team" options={{ title: tr('Gemeinsames Ziel') }} />
          <Stack.Screen name="assign" options={{ title: tr('Ämtli verteilen') }} />
          <Stack.Screen name="kasse/expense" options={{ title: tr('Ausgabe'), presentation: 'modal' }} />
          <Stack.Screen name="kasse/plan" options={{ title: tr('Monatliche Einzahlung') }} />
          <Stack.Screen name="kasse/month" options={{ title: tr('Monatsbilanz') }} />
          <Stack.Screen name="kasse/request" options={{ title: tr('Geld fordern'), presentation: 'modal' }} />
          <Stack.Screen name="kasse/recurring" options={{ title: tr('Fixkosten') }} />
          <Stack.Screen name="auto/vehicle" options={{ title: tr('Fahrzeug'), presentation: 'modal' }} />
          <Stack.Screen name="auto/cost" options={{ title: tr('Autokosten'), presentation: 'modal' }} />
          <Stack.Screen name="auto/trip" options={{ title: tr('Geschäftsfahrt'), presentation: 'modal' }} />
          <Stack.Screen name="auto/export" options={{ title: tr('Export für Steuern') }} />
          <Stack.Screen name="invite" options={{ title: tr('Mitglieder einladen'), presentation: 'modal' }} />
          <Stack.Screen name="add-person" options={{ title: tr('Person ohne Login'), presentation: 'modal' }} />
          <Stack.Screen name="modules" options={{ title: tr('Funktionen') }} />
          <Stack.Screen name="member/[id]" options={{ title: tr('Mitglied') }} />
          <Stack.Screen name="plus" options={{ title: tr('Haushalt Plus'), presentation: 'modal' }} />
          <Stack.Screen name="export" options={{ title: tr('Daten exportieren') }} />
          <Stack.Screen name="language" options={{ title: tr('Sprache') }} />
          <Stack.Screen name="figure" options={{ title: tr('Deine Figur') }} />
          <Stack.Screen name="install" options={{ title: tr('Als App installieren') }} />
          <Stack.Screen name="leave" options={{ title: tr('Haushalt verlassen'), presentation: 'modal' }} />
          <Stack.Screen name="delete-household" options={{ title: tr('Haushalt löschen'), presentation: 'modal' }} />
        </Stack.Protected>

        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="reset-password" options={{ title: tr('Passwort') }} />
          <Stack.Screen name="feedback" options={{ title: tr('Feedback'), presentation: 'modal' }} />
          <Stack.Screen name="delete-account" options={{ title: tr('Konto löschen'), presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
    </View>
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

import { router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';
import { getLangPref, LANGS, tr } from '@/i18n';

import { ChoosePin } from '@/components/who-picker';
import { usePlus } from '@/components/plus-bits';
import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { ListGroup, ListRow , Button, Card, ErrorText, Hint, Screen, ToggleRow } from '@/components/ui';
import { useFamily, useHasPin } from '@/hooks/use-family';
import { rememberSession } from '@/lib/family-login';
import { setFamilyMode, setPin } from '@/lib/family-tablet';
import { appStand } from '@/lib/app-update';
import { hasHomeWidgets } from '@/lib/home-widgets';
import { MODULES } from '@/lib/modules';
import { isInstalled } from '@/lib/pwa';
import { getThemePref, setThemePref, subscribeThemePref, type ThemePref } from '@/lib/theme-pref';
import { aiChoice, setAiChoice, useUltra } from '@/lib/ultra';
import { useHousehold } from '@/providers/household';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { registerForPush, type PushResult } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { startTutorial } from '@/lib/tutorial';
import { useAuth } from '@/providers/auth';

type Profile = { reminder_time: string; daily_push: boolean; weekly_push: boolean; analytics_consent: boolean | null };
const DEFAULT: Profile = { reminder_time: '07:30:00', daily_push: true, weekly_push: true, analytics_consent: null };

const THEME_LABEL: Record<ThemePref, string> = { auto: tr('Wie das Gerät'), light: tr('Hell'), dark: tr('Dunkel') };
const NEXT_THEME: Record<ThemePref, ThemePref> = { auto: 'light', light: 'dark', dark: 'auto' };

/** spec 17 V7: Einstellungen bündeln Erinnerungen, Abwesenheit, Funktionen, Sprache, Design, Konto, Export, Plus. */
/** A3: Morgen-Push mit Zeit pro Person, Wochenrückblick am Sonntagabend. D8: Nutzungsstatistik abschaltbar. */
export default function Settings() {
  const stand = appStand();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [profile, setProfile] = useState<Profile>(DEFAULT);
  const [push, setPush] = useState<PushResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { household, members, me, isAdmin } = useHousehold();
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  const family = useFamily();
  const hasPin = useHasPin(userId);
  const [pinOpen, setPinOpen] = useState(false);
  const plus = usePlus();
  const ultra = useUltra(household?.id);
  const [voiceAi, setVoiceAi] = useState(() => aiChoice() === true);
  const themePref = useSyncExternalStore(subscribeThemePref, getThemePref, getThemePref);

  function tour() {
    startTutorial(household?.household_type === 'single');
    router.dismissTo('/');
  }
  const active = MODULES.filter((m) => household?.enabled_modules.includes(m.key));

  useEffect(() => {
    if (!userId) return;
    supabase
      .from('profiles')
      .select('reminder_time, daily_push, weekly_push, analytics_consent')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => data && setProfile(data as Profile));
  }, [userId]);

  async function save(patch: Partial<Profile>) {
    if (!userId) return;
    const next = { ...profile, ...patch };
    setProfile(next);
    const { error } = await supabase.from('profiles').upsert({ user_id: userId, ...next });
    setError(error ? friendlyError(error) : null);
  }

  function shiftTime(minutes: number) {
    const [h, m] = profile.reminder_time.split(':').map(Number);
    const total = (h * 60 + m + minutes + 24 * 60) % (24 * 60);
    save({ reminder_time: `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}:00` });
  }

  return (
    <Screen>
      <ListGroup title={tr('Haushalt')}>
        <ListRow icon="users" tint="laundry" title={tr('Mitglieder')} hint={tr('Einladen, Rollen, Kinder')} onPress={() => router.push('/members')} />
        {members.some((m) => !m.user_id && !m.is_adult) ? (
          <ListRow icon="star" tint="children" title={tr('Kinder')} hint={tr('Alter für die Rätsel, Ämtli, Belohnungen')} onPress={() => router.push('/kids/parents')} />
        ) : null}
        <ListRow icon="chart" tint="cleaning" title={tr('Statistik')} hint={tr('Wer macht wie viel')} onPress={() => router.push('/stats')} />
        <ListRow icon="help" tint="other" title={tr('Hilfe & Support')} hint={tr('Fragen, Tutorial, Feedback')} onPress={() => router.push('/support')} />
        {/* Nutzertest R9 E31: Rundgang auch später leicht finden */}
        <ListRow icon="star" tint="other" title={tr('Rundgang durch die App')} hint={tr('In einer Minute erklärt')} onPress={tour} />
        <ListRow icon="plane" tint="vehicle" title={tr('Abwesenheit')} hint={tr('Ferien, krank, unterwegs')} onPress={() => router.push('/absence')} />
        <ListRow
          icon="grid"
          tint="cleaning"
          title={tr('Funktionen')}
          hint={active.map((m) => m.label).join(', ') || tr('Keine')}
          onPress={isAdmin ? () => router.push('/modules') : undefined}
        />
        <ListRow
          icon="star"
          tint="kitchen"
          title={tr('Haushalt Plus')}
          hint={
            plus.active
              ? plus.trial
                ? tr('Gratis-Test: noch {0} {1}', plus.daysLeft, plus.daysLeft === 1 ? tr('Tag') : tr('Tage'))
                : tr('Aktiv für alle im Haushalt')
              : tr('Nicht aktiv. Alles bleibt lesbar.')
          }
          onPress={() => router.push('/plus')}
        />
      </ListGroup>

      {members.length > 1 ? (
        <Card>
          <ToggleRow
            label={tr('Familientablet')}
            description={tr('Dieses Gerät fragt beim Öffnen «Wer bist du?» und zeigt dann das Profil dieser Person.')}
            value={family.active}
            onChange={(v) => {
              setPinOpen(false);
              setFamilyMode(v);
              if (v && session) rememberSession(session);
            }}
          />
          {family.active && userId ? (
            pinOpen ? (
              <ChoosePin
                onChosen={(pin) => {
                  setPin(userId, pin);
                  setPinOpen(false);
                }}
              />
            ) : (
              <Button title={hasPin ? tr('Meine PIN ändern') : tr('PIN für mein Profil wählen')} variant="secondary" onPress={() => setPinOpen(true)} />
            )
          ) : null}
        </Card>
      ) : null}

      {ultra.active ? (
        <Card>
          <ToggleRow
            label={tr('Sprachbefehle mit KI')}
            description={tr('Dein Satz, eure Namen und Listen gehen dafür an Anthropic (USA)')}
            value={voiceAi}
            onChange={(v) => {
              setVoiceAi(v);
              setAiChoice(v);
            }}
          />
        </Card>
      ) : null}

      <SectionLabel>{tr('Mitteilungen')}</SectionLabel>
      <Card>
        <ToggleRow
          label={tr('Morgen-Erinnerung')}
          description={tr('Eine Mitteilung mit deinen Ämtli des Tages')}
          value={profile.daily_push}
          onChange={(v) => save({ daily_push: v })}
        />
        {profile.daily_push ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
            <Button title={tr('−30 Min')} variant="secondary" onPress={() => shiftTime(-30)} />
            <ThemedText style={{ flex: 1, textAlign: 'center', fontSize: 22 }}>{profile.reminder_time.slice(0, 5)}</ThemedText>
            <Button title={tr('+30 Min')} variant="secondary" onPress={() => shiftTime(30)} />
          </View>
        ) : null}
        <ToggleRow
          label={tr('Wochenrückblick')}
          description={tr('Sonntagabend: Was ihr diese Woche geschafft habt')}
          value={profile.weekly_push}
          onChange={(v) => save({ weekly_push: v })}
        />
      </Card>
      <Hint>{tr('Überfällige Ämtli erinnern wir einmal nach 24 Stunden. Anstupsen kommt immer neutral von der App.')}</Hint>
      <ListGroup>
        <ListRow
          icon="bell"
          title={tr('Mitteilungen auf diesem Gerät erlauben')}
          onPress={async () => {
            if (userId) setPush(await registerForPush(userId));
          }}
        />
      </ListGroup>
      {push ? (
        <Hint>
          {
            {
              ok: tr('Mitteilungen sind eingerichtet.'),
              denied: tr('Mitteilungen sind in den Systemeinstellungen ausgeschaltet.'),
              unsupported: tr('Mitteilungen gehen nur auf einem echten Handy.'),
              'not-configured': tr('Mitteilungen sind in dieser Test-Version noch nicht verfügbar.'),
              'install-first': tr('Auf dem iPhone zuerst die App installieren: Teilen › Zum Home-Bildschirm. Dann die App vom Startbildschirm öffnen und hier nochmals tippen.'),
            }[push]
          }
        </Hint>
      ) : null}
      <ListGroup title={tr('Darstellung')}>
        {me ? (
          <ListRow
            leading={<Avatar name={me.display_name} color={colorOf(me.id)} emoji={figureOf(me.id)} size={40} />}
            title={tr('Deine Figur')}
            hint={tr('Tier statt Buchstabe')}
            onPress={() => router.push('/figure')}
          />
        ) : null}
        <ListRow
          icon="chat"
          title={tr('Sprache')}
          hint={LANGS.find((l) => l.key === getLangPref())?.label ?? tr('Wie das Gerät')}
          onPress={() => router.push('/language')}
        />
        <ListRow
          icon={themePref === 'dark' ? 'moon' : 'sun'}
          title={tr('Design')}
          hint={THEME_LABEL[themePref]}
          onPress={() => setThemePref(NEXT_THEME[themePref])}
        />
        {Platform.OS === 'web' && !isInstalled() ? (
          <ListRow
            icon="download"
            title={tr('Als App installieren')}
            hint={tr('Home-Bildschirm, Vollbild')}
            onPress={() => router.push('/install')}
          />
        ) : null}
        {hasHomeWidgets() ? (
          <ListRow icon="grid" title={tr('Widgets')} hint={tr('Einkauf und To-do auf dem Startbildschirm')} onPress={() => router.push('/widgets')} />
        ) : null}
        {/* Kurzbefehle gibt es nur in der installierten App, nicht im Browser */}
        {Platform.OS === 'web' ? null : (
          <ListRow icon="send" title={tr('Kurzbefehle')} hint={tr('App-Symbol, Siri')} onPress={() => router.push('/shortcuts')} />
        )}
      </ListGroup>

      <SectionLabel>{tr('Datenschutz')}</SectionLabel>
      <Card>
        <ToggleRow
          label={tr('Anonyme Nutzungsstatistik')}
          description={tr('Hilft uns, die App zu verbessern. Ohne Inhalte: keine Ämtli-Titel, Kommentare oder Beträge.')}
          value={profile.analytics_consent === true}
          onChange={(v) => save({ analytics_consent: v })}
        />
      </Card>
      <ErrorText>{error}</ErrorText>


      <ListGroup title={tr('Konto')}>
        <ListRow icon="download" title={tr('Daten exportieren')} onPress={() => router.push('/export')} />
        <ListRow icon="logout" title={tr('Abmelden')} onPress={() => supabase.auth.signOut(family.active ? { scope: 'local' } : undefined)} />
        <ListRow icon="logout" tone="danger" title={tr('Haushalt verlassen')} onPress={() => router.push('/leave')} />
        {isAdmin ? (
          <ListRow icon="trash" tone="danger" title={tr('Haushalt löschen')} onPress={() => router.push('/delete-household')} />
        ) : null}
        <ListRow icon="trash" tone="danger" title={tr('Konto löschen')} onPress={() => router.push('/delete-account')} />
      </ListGroup>
      {stand ? <Hint>{tr('Version {0}, Stand {1}', stand.version, formatDateTime(stand.date))}</Hint> : null}
    </Screen>
  );
}

/** Abschnittsname wie bei ListGroup, für Karten mit Schaltern. */
function SectionLabel({ children }: { children: string }) {
  return (
    <ThemedText type="smallBold" themeColor="textSecondary" style={{ paddingHorizontal: Spacing.one, marginBottom: -Spacing.one }}>
      {children}
    </ThemedText>
  );
}

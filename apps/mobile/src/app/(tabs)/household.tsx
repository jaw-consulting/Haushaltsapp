import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';

import { usePlus } from '@/components/plus-bits';
import { ProposalCard, ShareStats, useOpenProposal } from '@/components/share-bits';
import { ThemedText } from '@/components/themed-text';
import { Columns, ListGroup, ListRow, TabScreen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { MODULES } from '@/lib/modules';
import { isInstalled } from '@/lib/pwa';
import { getThemePref, setThemePref, subscribeThemePref, type ThemePref } from '@/lib/theme-pref';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

const THEME_LABEL: Record<ThemePref, string> = { auto: 'Wie das Gerät', light: 'Hell', dark: 'Dunkel' };
const NEXT_THEME: Record<ThemePref, ThemePref> = { auto: 'light', light: 'dark', dark: 'auto' };

/** U1: "Mehr" bündelt Statistik, Mitglieder, Projekte, Finanzen und Einstellungen als ruhige Liste. */
export default function More() {
  const theme = useTheme();
  const { household, members, me, isAdmin } = useHousehold();
  const plus = usePlus();
  const { proposal, reload } = useOpenProposal();
  const themePref = useSyncExternalStore(subscribeThemePref, getThemePref, getThemePref);
  if (!household) return null;

  // S7: Single-Haushalt ohne Fairness-Übersicht
  const adults = members.filter((m) => m.user_id && m.share_weight > 0).length;
  const has = (k: (typeof MODULES)[number]['key']) => household.enabled_modules.includes(k);
  const active = MODULES.filter((m) => has(m.key));

  const left = (
    <View style={{ gap: Spacing.three }}>
      {proposal ? <ProposalCard proposal={proposal} onDone={reload} /> : null}
      {adults > 1 ? <ShareStats compact /> : null}

      <ListGroup title={`Mitglieder (${members.length})`}>
        {members.map((m) => (
          <ListRow
            key={m.id}
            emoji={m.user_id ? '🙂' : '🧒'}
            title={`${m.display_name}${m.id === me?.id ? ' (du)' : ''}`}
            hint={m.role === 'admin' ? 'Admin' : m.user_id ? 'Mitglied' : 'ohne Login'}
            onPress={isAdmin ? () => router.push({ pathname: '/member/[id]', params: { id: m.id } }) : undefined}
          />
        ))}
        {isAdmin ? (
          <ListRow icon="send" title="Mitglieder einladen" hint="Per Link oder E-Mail" onPress={() => router.push('/invite')} />
        ) : null}
        {isAdmin ? (
          <ListRow icon="plus" title="Person ohne Login" hint="z. B. für kleine Kinder" onPress={() => router.push('/add-person')} />
        ) : null}
      </ListGroup>
    </View>
  );

  const right = (
    <View style={{ gap: Spacing.three }}>
      <ListGroup title="Haushalt">
        {has('renovation') ? (
          <ListRow icon="hammer" title="Bau & Umbau" hint="Projekte, Kosten, Handwerker" onPress={() => router.navigate('/projects')} />
        ) : null}
        {has('savings') ? (
          <ListRow icon="piggy" title="Finanzen" hint="Haushaltskasse und Sparziele" onPress={() => router.navigate('/savings')} />
        ) : null}
        {members.some((m) => !m.user_id) ? (
          <ListRow icon="star" title="Kinder-Modus" hint="Ämtli mit Bildern und Sternen" onPress={() => router.push('/kids')} />
        ) : null}
        <ListRow icon="chart" title="Eure Woche" hint="Wer hat was gemacht" onPress={() => router.push('/week')} />
        {adults > 1 ? (
          <ListRow icon="users" title="Zielanteil" hint="Wer übernimmt wie viel" onPress={() => router.push('/shares')} />
        ) : null}
        <ListRow icon="plane" title="Abwesenheit" hint="Ferien, Geschäftsreise" onPress={() => router.push('/absence')} />
        <ListRow icon="home" title="Ressorts" hint="Feste Zuständigkeiten" onPress={() => router.push('/areas')} />
      </ListGroup>

      <ListGroup title="Einstellungen">
        <ListRow icon="bell" title="Erinnerungen und Statistik" onPress={() => router.push('/settings')} />
        <ListRow
          icon={themePref === 'dark' ? 'moon' : 'sun'}
          title="Design"
          hint={THEME_LABEL[themePref]}
          onPress={() => setThemePref(NEXT_THEME[themePref])}
        />
        {Platform.OS === 'web' && !isInstalled() ? (
          <ListRow icon="download" title="Als App installieren" hint="Home-Bildschirm, Vollbild" onPress={() => router.push('/install')} />
        ) : null}
        <ListRow icon="send" title="Kurzbefehle" hint="App-Symbol, Siri" onPress={() => router.push('/shortcuts')} />
        <ListRow
          icon="grid"
          title="Module"
          hint={active.map((m) => m.label).join(', ') || 'Keine'}
          onPress={isAdmin ? () => router.push('/modules') : undefined}
        />
        <ListRow
          icon="star"
          title="Haushalt Plus"
          hint={
            plus.active
              ? plus.trial
                ? `Gratis-Test: noch ${plus.daysLeft} ${plus.daysLeft === 1 ? 'Tag' : 'Tage'}`
                : 'Aktiv für alle im Haushalt'
              : 'Nicht aktiv. Alles bleibt lesbar.'
          }
          onPress={() => router.push('/plus')}
        />
        <ListRow icon="download" title="Daten exportieren" onPress={() => router.push('/export')} />
        <ListRow icon="chat" title="Feedback an das Team" onPress={() => router.push('/feedback')} />
      </ListGroup>

      <ListGroup title="Konto">
        <ListRow icon="logout" title="Abmelden" onPress={() => supabase.auth.signOut()} />
        <ListRow icon="logout" tone="danger" title="Haushalt verlassen" onPress={() => router.push('/leave')} />
        {isAdmin ? <ListRow icon="trash" tone="danger" title="Haushalt löschen" onPress={() => router.push('/delete-household')} /> : null}
        <ListRow icon="trash" tone="danger" title="Konto löschen" onPress={() => router.push('/delete-account')} />
      </ListGroup>
      <ThemedText type="small" style={{ color: theme.textSecondary, textAlign: 'center' }}>
        {household.name}
      </ThemedText>
    </View>
  );

  return (
    <TabScreen title="Mehr" subtitle={household.name}>
      <Columns>
        {left}
        {right}
      </Columns>
    </TabScreen>
  );
}

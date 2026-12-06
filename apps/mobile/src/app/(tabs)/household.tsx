import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';
import { tr, LANGS, getLangPref } from '@/i18n';

import { usePlus } from '@/components/plus-bits';
import { LevelCard, useLevels } from '@/components/level-bits';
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

const THEME_LABEL: Record<ThemePref, string> = { auto: tr('Wie das Gerät'), light: tr('Hell'), dark: tr('Dunkel') };
const NEXT_THEME: Record<ThemePref, ThemePref> = { auto: 'light', light: 'dark', dark: 'auto' };

/** U1: "Mehr" bündelt Statistik, Mitglieder, Projekte, Finanzen und Einstellungen als ruhige Liste. */
export default function More() {
  const theme = useTheme();
  const { household, members, me, isAdmin } = useHousehold();
  const plus = usePlus();
  const { proposal, reload } = useOpenProposal();
  const levels = useLevels();
  const themePref = useSyncExternalStore(subscribeThemePref, getThemePref, getThemePref);
  if (!household) return null;

  // S7: Single-Haushalt ohne Fairness-Übersicht
  const adults = members.filter((m) => m.user_id && m.share_weight > 0).length;
  const has = (k: (typeof MODULES)[number]['key']) => household.enabled_modules.includes(k);
  const active = MODULES.filter((m) => has(m.key));

  const left = (
    <View style={{ gap: Spacing.three }}>
      {proposal ? <ProposalCard proposal={proposal} onDone={reload} /> : null}
      {me ? <LevelCard info={levels.of(me.id)} /> : null}
      {adults > 1 ? <ShareStats compact /> : null}

      <ListGroup title={tr('Mitglieder ({0})', members.length)}>
        {members.map((m) => (
          <ListRow
            key={m.id}
            emoji={m.user_id ? '🙂' : '🧒'}
            title={m.id === me?.id ? tr('{0} (du)', m.display_name) : m.display_name}
            hint={[
              m.role === 'admin' ? tr('Admin') : m.user_id ? tr('Mitglied') : tr('ohne Login'),
              m.share_weight > 0 ? tr('Level {0}', levels.of(m.id).level) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={
              isAdmin
                ? () => router.push({ pathname: '/member/[id]', params: { id: m.id } })
                : m.id !== me?.id
                  ? () => router.push({ pathname: '/thanks', params: { to: m.id } })
                  : undefined
            }
          />
        ))}
        {isAdmin ? (
          <ListRow icon="send" title={tr('Mitglieder einladen')} hint={tr('Per Link oder E-Mail')} onPress={() => router.push('/invite')} />
        ) : null}
        {isAdmin ? (
          <ListRow
            icon="plus"
            title={tr('Person ohne Login')}
            hint={tr('z. B. für kleine Kinder')}
            onPress={() => router.push('/add-person')}
          />
        ) : null}
      </ListGroup>
    </View>
  );

  const right = (
    <View style={{ gap: Spacing.three }}>
      <ListGroup title={tr('Haushalt')}>
        {has('renovation') ? (
          <ListRow
            icon="hammer"
            title={tr('Bau & Umbau')}
            hint={tr('Projekte, Kosten, Handwerker')}
            onPress={() => router.navigate('/projects')}
          />
        ) : null}
        {has('savings') ? (
          <ListRow
            icon="piggy"
            title={tr('Finanzen')}
            hint={tr('Haushaltskasse und Sparziele')}
            onPress={() => router.navigate('/savings')}
          />
        ) : null}
        {members.some((m) => !m.user_id) ? (
          <ListRow icon="star" title={tr('Kinder-Modus')} hint={tr('Ämtli mit Bildern und Sternen')} onPress={() => router.push('/kids')} />
        ) : null}
        <ListRow icon="chart" title={tr('Eure Woche')} hint={tr('Wer hat was gemacht')} onPress={() => router.push('/week')} />
        {adults > 1 ? (
          <ListRow icon="users" title={tr('Zielanteil')} hint={tr('Wer übernimmt wie viel')} onPress={() => router.push('/shares')} />
        ) : null}
        <ListRow icon="plane" title={tr('Abwesenheit')} hint={tr('Ferien, Geschäftsreise')} onPress={() => router.push('/absence')} />
        <ListRow icon="home" title={tr('Ressorts')} hint={tr('Feste Zuständigkeiten')} onPress={() => router.push('/areas')} />
      </ListGroup>

      <ListGroup title={tr('Einstellungen')}>
        <ListRow icon="bell" title={tr('Erinnerungen und Statistik')} onPress={() => router.push('/settings')} />
        <ListRow
          icon={themePref === 'dark' ? 'moon' : 'sun'}
          title={tr('Design')}
          hint={THEME_LABEL[themePref]}
          onPress={() => setThemePref(NEXT_THEME[themePref])}
        />
        <ListRow
          icon="chat"
          title={tr('Sprache')}
          hint={LANGS.find((l) => l.key === getLangPref())?.label ?? tr('Wie das Gerät')}
          onPress={() => router.push('/language')}
        />
        {Platform.OS === 'web' && !isInstalled() ? (
          <ListRow
            icon="download"
            title={tr('Als App installieren')}
            hint={tr('Home-Bildschirm, Vollbild')}
            onPress={() => router.push('/install')}
          />
        ) : null}
        <ListRow icon="send" title={tr('Kurzbefehle')} hint={tr('App-Symbol, Siri')} onPress={() => router.push('/shortcuts')} />
        <ListRow
          icon="grid"
          title={tr('Module')}
          hint={active.map((m) => m.label).join(', ') || tr('Keine')}
          onPress={isAdmin ? () => router.push('/modules') : undefined}
        />
        <ListRow
          icon="star"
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
        <ListRow icon="download" title={tr('Daten exportieren')} onPress={() => router.push('/export')} />
        <ListRow icon="chat" title={tr('Feedback an das Team')} onPress={() => router.push('/feedback')} />
      </ListGroup>

      <ListGroup title={tr('Konto')}>
        <ListRow icon="logout" title={tr('Abmelden')} onPress={() => supabase.auth.signOut()} />
        <ListRow icon="logout" tone="danger" title={tr('Haushalt verlassen')} onPress={() => router.push('/leave')} />
        {isAdmin ? (
          <ListRow icon="trash" tone="danger" title={tr('Haushalt löschen')} onPress={() => router.push('/delete-household')} />
        ) : null}
        <ListRow icon="trash" tone="danger" title={tr('Konto löschen')} onPress={() => router.push('/delete-account')} />
      </ListGroup>
      <ThemedText type="small" style={{ color: theme.textSecondary, textAlign: 'center' }}>
        {household.name}
      </ThemedText>
    </View>
  );

  return (
    <TabScreen title={tr('Mehr')} subtitle={household.name}>
      <Columns>
        {left}
        {right}
      </Columns>
    </TabScreen>
  );
}

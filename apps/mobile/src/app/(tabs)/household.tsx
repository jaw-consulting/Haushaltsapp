import { router } from 'expo-router';
import { View } from 'react-native';

import { ProposalCard, useOpenProposal } from '@/components/share-bits';
import { ListGroup, ListRow, TabScreen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { tr } from '@/i18n';
import { useHousehold } from '@/providers/household';

/** spec 17 V7: "Mehr" hat genau sieben Einträge. Alles andere liegt eine Ebene tiefer. */
export default function More() {
  const { household, members } = useHousehold();
  const { proposal, reload } = useOpenProposal();
  if (!household) return null;
  const has = (k: string) => household.enabled_modules.includes(k as never);
  const kids = members.filter((m) => !m.user_id).length;
  const off = tr('Ausgeschaltet. Unter Einstellungen › Funktionen einschalten.');

  return (
    <TabScreen title={tr('Mehr')} subtitle={household.name}>
      <View style={{ gap: Spacing.three }}>
        {proposal ? <ProposalCard proposal={proposal} onDone={reload} /> : null}
        <ListGroup>
          <ListRow
            icon="chart"
            tint="cleaning"
            title={tr('Statistik')}
            hint={tr('Wer macht wie viel, Level, Verlauf')}
            onPress={() => router.push('/stats')}
          />
          <ListRow
            icon="users"
            tint="laundry"
            title={tr('Mitglieder')}
            hint={tr('{0} im Haushalt, einladen', members.length)}
            onPress={() => router.push('/members')}
          />
          <ListRow
            icon="piggy"
            tint="shopping"
            title={tr('Finanzen')}
            hint={
              has('savings') && has('car')
                ? tr('Haushaltskasse, Fixkosten, Sparziele, Auto')
                : has('savings')
                  ? tr('Haushaltskasse, Fixkosten und Sparziele')
                  : has('car')
                    ? tr('Autokosten, Laden, Belege')
                    : off
            }
            onPress={() =>
              router.push(has('savings') ? '/savings' : has('car') ? { pathname: '/savings', params: { tab: 'auto' } } : '/modules')
            }
          />
          <ListRow
            icon="hammer"
            tint="kitchen"
            title={tr('Projekte')}
            hint={has('renovation') ? tr('Bau & Umbau, Kosten, Handwerker') : off}
            onPress={() => router.push(has('renovation') ? '/projects' : '/modules')}
          />
          {household.household_type === 'single' && kids === 0 ? null : (
          <ListRow
            icon="star"
            tint="children"
            title={tr('Kinder')}
            hint={kids > 0 ? tr('Kinder-Modus mit Bildern und Sternen') : tr('Kind ohne Login hinzufügen')}
            onPress={() => router.push(kids > 0 ? '/kids' : '/add-person')}
          />
          )}
          <ListRow
            icon="bell"
            tint="other"
            title={tr('Einstellungen')}
            hint={tr('Erinnerungen, Sprache, Design, Konto')}
            onPress={() => router.push('/settings')}
          />
          <ListRow
            icon="help"
            tint="other"
            title={tr('Hilfe & Support')}
            hint={tr('Fragen, Tutorial, Feedback')}
            onPress={() => router.push('/support')}
          />
        </ListGroup>
      </View>
    </TabScreen>
  );
}

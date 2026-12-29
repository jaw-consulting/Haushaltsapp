import { router } from 'expo-router';
import { View } from 'react-native';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { LevelCard, useLevels } from '@/components/level-bits';
import { ShareStats } from '@/components/share-bits';
import { TeamCard } from '@/components/team-bits';
import { Columns, ListGroup, ListRow, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { tr } from '@/i18n';
import { useHousehold } from '@/providers/household';

/** spec 17 V7: Statistik. Prozent nach Aufwand, Anzahl, Level, Wochenverlauf, Aufteilung. */
export default function Stats() {
  const { members, me } = useHousehold();
  const levels = useLevels();
  const adults = members.filter((m) => m.user_id && m.share_weight > 0);
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  // Nutzertest H5: allein im Haushalt kein gemeinsames Ziel und keine Rangliste
  const single = adults.length < 2;

  return (
    <Screen>
      <Columns>
        <View style={{ gap: Spacing.three }}>
          {me ? <LevelCard info={levels.of(me.id)} parts={levels.parts(me.id)} /> : null}
          {adults.length > 1 ? <ShareStats /> : null}
        </View>
        <View style={{ gap: Spacing.three }}>
          {single ? null : <TeamCard />}
          {single ? null : (
          <ListGroup title={tr('Level')}>
            {adults.map((m) => (
              <ListRow
                key={m.id}
                leading={<Avatar name={m.display_name} color={colorOf(m.id)} emoji={figureOf(m.id)} size={36} />}
                title={m.id === me?.id ? tr('{0} (du)', m.display_name) : m.display_name}
                hint={tr('Level {0} · {1} XP', levels.of(m.id).level, levels.of(m.id).xp)}
              />
            ))}
          </ListGroup>
          )}
          <ListGroup>
            <ListRow icon="chart" title={tr('Wochenverlauf')} hint={tr('Wer hat was gemacht')} onPress={() => router.push('/week')} />
            {single ? null : <ListRow icon="star" title={tr('Jahresrückblick')} hint={tr('Euer Jahr zum Teilen')} onPress={() => router.push('/jahr')} />}
            <ListRow icon="list" title={tr('Verlauf')} hint={tr('Alles Erledigte')} onPress={() => router.push('/history')} />
            {single ? null : (
              <ListRow
                icon="star"
                title={tr('Gemeinsames Ziel')}
                hint={tr('XP pro Woche und Belohnung')}
                onPress={() => router.push('/team')}
              />
            )}
            {adults.length > 1 ? (
              <ListRow icon="users" title={tr('Aufteilung')} hint={tr('Wer übernimmt wie viel')} onPress={() => router.push('/shares')} />
            ) : null}
          </ListGroup>
        </View>
      </Columns>
    </Screen>
  );
}

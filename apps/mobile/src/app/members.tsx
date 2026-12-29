import { router } from 'expo-router';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { useLevels } from '@/components/level-bits';
import { ListGroup, ListRow, Screen } from '@/components/ui';
import { tr } from '@/i18n';
import { useHousehold } from '@/providers/household';

/** spec 17 V7: Mitglieder mit Rolle und Level; Admins laden ein und verwalten, alle können danken. */
export default function Members() {
  const { members, me, isAdmin } = useHousehold();
  const levels = useLevels();
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  return (
    <Screen>
      <ListGroup title={tr('Mitglieder ({0})', members.length)}>
        {members.map((m) => (
          <ListRow
            key={m.id}
            leading={<Avatar name={m.display_name} color={colorOf(m.id)} emoji={figureOf(m.id)} size={40} />}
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
      </ListGroup>
      {isAdmin ? (
        <ListGroup>
          <ListRow icon="send" title={tr('Mitglieder einladen')} hint={tr('Per Link oder E-Mail')} onPress={() => router.push('/invite')} />
          <ListRow
            icon="plus"
            title={tr('Person ohne Login')}
            hint={tr('Kinder oder Erwachsene ohne Handy')}
            onPress={() => router.push('/add-person')}
          />
        </ListGroup>
      ) : null}
    </Screen>
  );
}

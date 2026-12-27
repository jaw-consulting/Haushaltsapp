import { useState } from 'react';

import { Card, Hint, ListGroup, ListRow, Screen } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { tr } from '@/i18n';
import { canPinWidget, hasHomeWidgets, pinWidget, type WidgetKind } from '@/lib/home-widgets';

/** spec 33: Widgets erklären und mit einem Tipp auf den Startbildschirm legen. */
export default function Widgets() {
  const [canPin] = useState(canPinWidget);
  const add = (kind: WidgetKind) => (canPin ? () => pinWidget(kind) : undefined);
  if (!hasHomeWidgets()) {
    return (
      <Screen>
        <Hint>{tr('Widgets gibt es in der Android-App ab Version 1.2.')}</Hint>
      </Screen>
    );
  }
  return (
    <Screen>
      <ListGroup title={canPin ? tr('Antippen zum Hinzufügen') : undefined}>
        <ListRow icon="cart" tint="shopping" title={tr('Einkaufsliste')} hint={tr('Sehen, was fehlt. Plus trägt gleich etwas ein.')} onPress={add('shopping')} />
        <ListRow icon="todo" tint="planning" title={tr('To-do')} hint={tr('Deine offenen To-dos. Plus schreibt ein neues auf.')} onPress={add('todo')} />
        <ListRow icon="grid" tint="cleaning" title={tr('Schnell eintragen')} hint={tr('Einkauf, To-do, Ämtli oder Termin mit einem Tipp')} onPress={add('quick')} />
      </ListGroup>
      <Card>
        <ThemedText type="smallBold">{tr('Von Hand')}</ThemedText>
        <Hint>{tr('Freie Stelle auf dem Startbildschirm lange drücken, «Widgets» wählen, «Diheime» suchen und das Widget an seinen Platz ziehen.')}</Hint>
      </Card>
      <Hint>{tr('Die Listen im Widget werden neu, sobald du die App öffnest. Unten im Widget steht, von wann sie sind.')}</Hint>
    </Screen>
  );
}

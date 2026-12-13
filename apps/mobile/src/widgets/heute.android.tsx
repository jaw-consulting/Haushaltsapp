import { Column, Row, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { HeuteWidgetProps } from '@/lib/widget-data';

/** H7: Widget "Heute" (Android). Läuft isoliert: keine Hooks, keine Variablen von aussen. */
const Heute = (props: HeuteWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  return (
    <Column verticalArrangement="top" modifiers={[fillMaxSize(), background(dark ? '#1C1F24' : '#F4F3EF'), paddingAll(12)]}>
      <Text color={dark ? '#3CC79E' : '#14916F'} style={{ typography: 'titleSmall', fontWeight: 'bold' }}>
        {props.headline}
      </Text>
      {props.items.map((i, n) => (
        <Row key={n}>
          <Text color={dark ? '#F2F3F5' : '#1B1D22'} maxLines={1} overflow="ellipsis" style={{ typography: 'bodySmall' }}>
            {`${i.icon} ${i.title} · ${i.who}`}
          </Text>
        </Row>
      ))}
      {props.items.length === 0 ? (
        <Text color={dark ? '#A3A8B0' : '#6A6E76'} style={{ typography: 'bodySmall' }}>
          Schön! Nichts mehr fällig.
        </Text>
      ) : null}
    </Column>
  );
};

export default createWidget('Heute', Heute, { headline: 'Heute', open: 0, items: [] });

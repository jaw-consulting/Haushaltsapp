import { Column, Row, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { HeuteWidgetProps } from '@/lib/widget-data';

/** H7: Widget "Heute" (Android). Läuft isoliert: keine Hooks, keine Variablen von aussen. */
const Heute = (props: HeuteWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  return (
    <Column verticalArrangement="top" modifiers={[fillMaxSize(), background(dark ? '#1A1E24' : '#F7F4EE'), paddingAll(12)]}>
      <Text color={dark ? '#6AAEF5' : '#1563BA'} style={{ typography: 'titleSmall', fontWeight: 'bold' }}>
        {props.headline}
      </Text>
      {props.items.map((i, n) => (
        <Row key={n}>
          <Text color={dark ? '#F1EFEA' : '#1C1B19'} maxLines={1} overflow="ellipsis" style={{ typography: 'bodySmall' }}>
            {`${i.icon} ${i.title} · ${i.who}`}
          </Text>
        </Row>
      ))}
      {props.items.length === 0 ? (
        <Text color={dark ? '#A9A69E' : '#5F5B53'} style={{ typography: 'bodySmall' }}>
          Schön! Nichts mehr fällig.
        </Text>
      ) : null}
    </Column>
  );
};

export default createWidget('Heute', Heute, { headline: 'Heute', open: 0, items: [] });

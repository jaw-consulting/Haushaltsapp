import { HStack, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { HeuteWidgetProps } from '@/lib/widget-data';

/** H7: Widget "Heute" (iOS). Läuft isoliert: keine Hooks, keine Variablen von aussen. */
const Heute = (props: HeuteWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const max = env.widgetFamily === 'systemSmall' ? 2 : 4;
  return (
    <VStack alignment="leading" spacing={4} modifiers={[containerBackground('#F4F3EF', 'widget'), widgetURL('haushaltsapp:///')]}>
      <Text modifiers={[font({ weight: 'bold', size: 15 }), foregroundStyle('#0D7558')]}>{props.headline}</Text>
      {props.items.slice(0, max).map((i, n) => (
        <HStack key={n} spacing={6}>
          <Text modifiers={[font({ size: 14 })]}>{i.icon}</Text>
          <Text modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle('#1B1D22')]}>{i.title}</Text>
          {env.widgetFamily === 'systemSmall' ? null : <Text modifiers={[font({ size: 12 }), foregroundStyle('#5E626A')]}>{i.who}</Text>}
        </HStack>
      ))}
      {props.items.length === 0 ? (
        <Text modifiers={[font({ size: 13 }), foregroundStyle('#5E626A')]}>Schön! Nichts mehr fällig.</Text>
      ) : null}
    </VStack>
  );
};

export default createWidget('Heute', Heute, { headline: 'Heute', open: 0, items: [] });

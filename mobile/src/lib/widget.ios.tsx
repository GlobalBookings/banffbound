import { Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import { widgetTimeline } from './itinerary';
import type { AppState } from './trip';
const nextStop = createWidget('NextStop', (props: { heading: string; name: string; time: string }) => {
  'widget';
  return (
    <VStack spacing={6} alignment="leading">
      <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle('#528b78')]}>
        {props.heading || 'BANFFBOUND'}
      </Text>
      <Text modifiers={[font({ size: 18, weight: 'bold' })]}>{props.name || 'Your next stop'}</Text>
      <Text modifiers={[font({ size: 13 })]}>{props.time || 'Open My Trip'}</Text>
    </VStack>
  );
});
export function refreshWidget(s: AppState) {
  nextStop.updateTimeline(widgetTimeline(s));
}

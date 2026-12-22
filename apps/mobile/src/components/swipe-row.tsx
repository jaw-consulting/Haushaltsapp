import type { ReactNode, Ref } from 'react';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

export type SwipeRowMethods = Pick<SwipeableMethods, 'close'>;

export type SwipeRowProps = {
  ref?: Ref<SwipeRowMethods>;
  enabled?: boolean;
  /** Fläche, die beim Wischen nach rechts erscheint */
  left: ReactNode;
  /** Knöpfe, die nach dem Wischen nach links stehen bleiben */
  right?: ReactNode;
  /** weit genug nach rechts gewischt */
  onSwipeRight: () => void;
  onDragStart: () => void;
  onClosed: () => void;
  children: ReactNode;
};

/** So weit muss der Finger seitlich gehen, bevor die Zeile mitkommt: Scrollen hat Vorrang. */
const DRAG_OFFSET = 30;

/** Wischbare Zeile (Android/iOS). Im Web gilt swipe-row.web.tsx. */
export function SwipeRow({ ref, enabled = true, left, right, onSwipeRight, onDragStart, onClosed, children }: SwipeRowProps) {
  return (
    <Swipeable
      ref={ref as Ref<SwipeableMethods>}
      friction={1.5}
      dragOffsetFromLeft={DRAG_OFFSET}
      dragOffsetFromRight={-DRAG_OFFSET}
      leftThreshold={90}
      overshootLeft={false}
      rightThreshold={60}
      overshootRight={false}
      enabled={enabled}
      onSwipeableOpen={(direction) => {
        // nach rechts gewischt (linke Aktion sichtbar) = erledigt; nach links = Knöpfe stehen lassen
        if (direction === 'right') onSwipeRight();
      }}
      onSwipeableOpenStartDrag={onDragStart}
      onSwipeableClose={onClosed}
      renderLeftActions={() => left}
      renderRightActions={right ? () => right : undefined}>
      {children}
    </Swipeable>
  );
}

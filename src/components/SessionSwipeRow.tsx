import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, LayoutChangeEvent, PanResponder, StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import {
  clampSwipeOffset,
  decideSwipeRelease,
  shouldClaimSwipe,
} from '../utils/swipeToClear';
import MenuIcon, { MenuIconName } from './MenuIcons';

const SLIDE_OUT_MS = 160;
// The coloured area fades in over this many px of movement, so none shows at rest.
const FADE_IN_DISTANCE = 24;
const ICON_SIZE = 24;

/** What a right swipe does: 'clear' hides a completed session, 'discard' deletes an active one. */
export type SessionSwipeAction = 'clear' | 'discard';

const LOOKS: Record<SessionSwipeAction, { color: string; icon: MenuIconName }> = {
  clear: { color: colors.success, icon: 'broom' },
  discard: { color: colors.danger, icon: 'delete' },
};

type Props = {
  /** Picks the area revealed under the row: green broom for 'clear', red trash for 'discard'. */
  action: SessionSwipeAction;
  /** Called once the row has slid off to the right; the row stays off until it unmounts. */
  onSwipe: () => void;
  children: React.ReactNode;
};

// Swiping right reveals a coloured area on the left. The layout is always left-to-right
// (ADR-0020 Amendment 3), so positive movement is "right" and the area is placed with `left`.
export default function SessionSwipeRow({ action, onSwipe, children }: Props) {
  const translateX = useRef(new Animated.Value(0)).current;
  const widthRef = useRef(0);
  const onSwipeRef = useRef(onSwipe);
  // True from the slide-off on: no second swipe while the row leaves the list.
  const pendingRef = useRef(false);

  useEffect(() => {
    onSwipeRef.current = onSwipe;
  }, [onSwipe]);

  const springBack = useCallback(() => {
    Animated.spring(translateX, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
  }, [translateX]);

  const restore = useCallback(() => {
    pendingRef.current = false;
    springBack();
  }, [springBack]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          !pendingRef.current && shouldClaimSwipe(gesture.dx, gesture.dy),
        // The list must not take a claimed swipe away.
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_event, gesture) => {
          translateX.setValue(clampSwipeOffset(gesture.dx));
        },
        onPanResponderRelease: (_event, gesture) => {
          const width = widthRef.current;
          if (decideSwipeRelease(gesture.dx, gesture.vx, width) === 'cancel') {
            springBack();
            return;
          }
          pendingRef.current = true;
          Animated.timing(translateX, {
            toValue: width,
            duration: SLIDE_OUT_MS,
            useNativeDriver: true,
          }).start(({ finished }) => {
            if (finished) {
              onSwipeRef.current();
            } else {
              restore();
            }
          });
        },
        onPanResponderTerminate: springBack,
      }),
    [translateX, springBack, restore],
  );

  const revealOpacity = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [0, FADE_IN_DISTANCE],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [translateX],
  );

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    widthRef.current = event.nativeEvent.layout.width;
  }, []);

  const look = LOOKS[action];

  return (
    <View onLayout={onLayout}>
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.reveal, { backgroundColor: look.color, opacity: revealOpacity }]}>
        <MenuIcon name={look.icon} color={colors.background} size={ICON_SIZE} />
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX }] }} {...panResponder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  reveal: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.lg,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingLeft: spacing.lg,
  },
});

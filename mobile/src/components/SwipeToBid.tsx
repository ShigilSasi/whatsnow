import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/whatnot';

interface SwipeToBidProps {
  amountLabel: string;
  disabled?: boolean;
  onBidConfirmed: () => void;
}

const TRACK_WIDTH = 230;
const THUMB_SIZE = 46;
const MAX_TRANSLATE = TRACK_WIDTH - THUMB_SIZE - 8;

export function SwipeToBid({ amountLabel, disabled = false, onBidConfirmed }: SwipeToBidProps) {
  const translateX = useSharedValue(0);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .onUpdate((e) => {
          const next = Math.max(0, Math.min(e.translationX, MAX_TRANSLATE));
          translateX.value = next;
        })
        .onEnd(() => {
          if (translateX.value >= MAX_TRANSLATE * 0.72) {
            runOnJS(onBidConfirmed)();
          }
          translateX.value = withSpring(0, { damping: 16, stiffness: 180 });
        }),
    [disabled, onBidConfirmed, translateX]
  );

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View style={[styles.track, disabled && styles.trackDisabled]}>
      <Text style={styles.label}>
        {disabled ? 'Auction Ended' : `Bid ${amountLabel} →`}
      </Text>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={[styles.thumb, thumbStyle]}>
          <Ionicons name="chevron-forward" size={20} color={COLORS.yellowText} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.yellow,
    justifyContent: 'center',
    paddingHorizontal: 4,
    position: 'relative',
  },
  trackDisabled: {
    backgroundColor: COLORS.surfaceLight,
  },
  label: {
    color: COLORS.yellowText,
    fontWeight: '800',
    fontSize: 15,
    textAlign: 'center',
    paddingLeft: 32,
  },
  thumb: {
    position: 'absolute',
    left: 4,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
});

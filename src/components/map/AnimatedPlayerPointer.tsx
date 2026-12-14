import React, { useEffect } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  View,
  ViewStyle,
  useAnimatedValue,
} from 'react-native';
import { useReducedMotion } from '../../motion/reduced-motion';

export interface AnimatedPlayerPointerProps {
  role?: 'runner' | 'hunter';
  heading?: number;
  size?: number;
  style?: ViewStyle;
}

/**
 * AnimatedPlayerPointer
 * Directional tactical heading arrow (no vision cone) that smoothly rotates with device gyro/compass.
 */
export function AnimatedPlayerPointer({
  role = 'runner',
  heading = 0,
  size = 56,
  style,
}: AnimatedPlayerPointerProps): React.JSX.Element {
  const reducedMotion = useReducedMotion();
  const animatedHeading = useAnimatedValue(heading);

  // Smooth rotation when heading updates
  useEffect(() => {
    Animated.timing(animatedHeading, {
      toValue: heading,
      duration: reducedMotion ? 0 : 250,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [heading, reducedMotion, animatedHeading]);

  const rotation = animatedHeading.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });

  const imageSource =
    role === 'hunter'
      ? require('../../../assets/map/pointers/hunter-pointer.png')
      : require('../../../assets/map/pointers/runner-pointer.png');

  // Both pointer assets (128x128) are centered at (64, 64) with no vision cone.
  return (
    <View style={[styles.container, { width: size, height: size }, style]}>
      <Animated.View
        style={{
          width: size,
          height: size,
          transform: [{ rotate: rotation }],
        }}
      >
        <Image
          source={imageSource}
          style={{
            width: size,
            height: size,
          }}
          resizeMode="contain"
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

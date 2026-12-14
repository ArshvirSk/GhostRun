import { useEffect, useRef, useState, useCallback } from 'react';
import { Animated, Easing, useAnimatedValue } from 'react-native';

export interface UseSheetModalAnimationOptions {
  slideDistance?: number;
  fadeInDuration?: number;
  fadeOutDuration?: number;
  slideOutDuration?: number;
}

export function useSheetModalAnimation(
  visible: boolean,
  onClose: () => void,
  options?: UseSheetModalAnimationOptions,
) {
  const slideDistance = options?.slideDistance ?? 500;
  const fadeInDuration = options?.fadeInDuration ?? 130;
  const fadeOutDuration = options?.fadeOutDuration ?? 100;
  const slideOutDuration = options?.slideOutDuration ?? 120;

  const [mounted, setMounted] = useState(visible);
  const fadeAnim = useAnimatedValue(visible ? 1 : 0);
  const slideAnim = useAnimatedValue(visible ? 0 : slideDistance);
  const isFirstRender = useRef(true);
  const visibleRef = useRef(visible);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      if (!visible) {
        return;
      }
    }

    if (visible) {
      const rafId = requestAnimationFrame(() => setMounted(true));
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: fadeInDuration,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
      return () => cancelAnimationFrame(rafId);
    } else {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: fadeOutDuration,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: slideDistance,
          duration: slideOutDuration,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && !visibleRef.current) {
          setMounted(false);
        }
      });
    }
  }, [
    visible,
    slideDistance,
    fadeInDuration,
    fadeOutDuration,
    slideOutDuration,
    fadeAnim,
    slideAnim,
  ]);

  const handleClose = useCallback(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: fadeOutDuration,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: slideDistance,
        duration: slideOutDuration,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setMounted(false);
        onClose();
      }
    });
  }, [fadeOutDuration, slideOutDuration, slideDistance, onClose, fadeAnim, slideAnim]);

  return { mounted: visible || mounted, fadeAnim, slideAnim, handleClose };
}

export interface UseDialogModalAnimationOptions {
  fadeInDuration?: number;
  fadeOutDuration?: number;
}

export function useDialogModalAnimation(
  visible: boolean,
  onClose: () => void,
  options?: UseDialogModalAnimationOptions,
) {
  const fadeInDuration = options?.fadeInDuration ?? 130;
  const fadeOutDuration = options?.fadeOutDuration ?? 100;

  const [mounted, setMounted] = useState(visible);
  const fadeAnim = useAnimatedValue(visible ? 1 : 0);
  const scaleAnim = useAnimatedValue(visible ? 1 : 0.92);
  const isFirstRender = useRef(true);
  const visibleRef = useRef(visible);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      if (!visible) {
        return;
      }
    }

    if (visible) {
      const rafId = requestAnimationFrame(() => setMounted(true));
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: fadeInDuration,
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 130,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
      return () => cancelAnimationFrame(rafId);
    } else {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: fadeOutDuration,
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 0.94,
          duration: fadeOutDuration,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && !visibleRef.current) {
          setMounted(false);
        }
      });
    }
  }, [visible, fadeInDuration, fadeOutDuration, fadeAnim, scaleAnim]);

  const handleClose = useCallback(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: fadeOutDuration,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 0.94,
        duration: fadeOutDuration,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setMounted(false);
        onClose();
      }
    });
  }, [fadeOutDuration, onClose, fadeAnim, scaleAnim]);

  return { mounted: visible || mounted, fadeAnim, scaleAnim, handleClose };
}

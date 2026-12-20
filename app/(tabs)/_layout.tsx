import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Pressable,
  useWindowDimensions,
  BackHandler,
  NativeSyntheticEvent,
  NativeScrollEvent,
  ScrollView,
  useAnimatedValue,
} from 'react-native';
import { Slot, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../../src/theme/ThemeProvider';
import { triggerHaptic } from '../../src/motion/haptics';
import { getCompactMenuPreference } from '../../src/lib/accessibility';
import { useTranslation } from '../../src/lib/useTranslation';

import { PlayContent } from './play';
import { ModesContent } from './modes';
import { YouContent } from './you';

function YouTabIcon({ focused }: { color: string; focused: boolean }) {
  const { colors, isDark } = useTheme();
  const [initial, setInitial] = useState('A');

  useEffect(() => {
    AsyncStorage.getItem('@ghostrun:profile').then((val) => {
      if (val) {
        try {
          const parsed = JSON.parse(val);
          if (parsed.display_name) {
            setInitial(parsed.display_name.trim().charAt(0).toUpperCase() || 'A');
          }
        } catch {
          // ignore
        }
      }
    });
  }, []);

  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: focused
          ? colors.primary
          : isDark
            ? colors.surfaceMuted
            : colors.borderDark,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontFamily: 'Archivo-Black',
          fontSize: 11,
          fontWeight: '900',
          color: focused ? colors.primaryText : isDark ? colors.textMuted : '#FFFFFF',
        }}
      >
        {initial}
      </Text>
    </View>
  );
}

function TabIconWrapper({ children }: { focused: boolean; children: React.ReactNode }) {
  return (
    <View
      style={{
        width: 50,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </View>
  );
}

/**
 * Maps the active route pathname to its exact visual slot index if it is a tab route:
 * 0 -> Play (left)
 * 1 -> Modes (center)
 * 2 -> You (right)
 * Returns null if the pathname belongs to a sub-screen (e.g. /friends, /leaderboard, /settings)
 */
function getTabIndexFromPathname(pathname: string): number | null {
  if (pathname === '/play' || pathname === '/(tabs)/play' || pathname === '/') return 0;
  if (pathname === '/modes' || pathname === '/(tabs)/modes') return 1;
  if (pathname === '/you' || pathname === '/(tabs)/you') return 2;
  return null;
}

const savedTabState = { index: 0 };

function getSavedTabIndex() {
  return savedTabState.index;
}

function setSavedTabIndex(index: number) {
  savedTabState.index = index;
}

export default function TabsLayout() {
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { width: screenWidth } = useWindowDimensions();

  const [activeTabIndex, setActiveTabIndex] = useState(() => {
    const directIdx = getTabIndexFromPathname(pathname);
    return directIdx !== null && directIdx !== 0 ? directIdx : getSavedTabIndex();
  });
  const activeTabIndexRef = useRef(activeTabIndex);
  const isDraggingRef = useRef(false);
  const [compactMenu, setCompactMenu] = useState(false);

  useEffect(() => {
    void getCompactMenuPreference().then(setCompactMenu);
  }, [pathname]);

  const pagerRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const scrollX = useAnimatedValue(activeTabIndex * (screenWidth || 1));

  // Geometry calculations for floating bottom bar and sliding pill
  const paddingH = 16;
  const navbarMarginH = 24;
  const usableWidth = Math.max(0, screenWidth - navbarMarginH * 2 - paddingH * 2);
  const tabWidth = usableWidth > 0 ? usableWidth / 3 : 0;
  const pillWidth = 56;
  const pillOffset = (tabWidth - pillWidth) / 2;

  const x0 = paddingH + pillOffset;
  const x1 = paddingH + tabWidth + pillOffset;
  const x2 = paddingH + 2 * tabWidth + pillOffset;

  const pillTranslateX = scrollX.interpolate({
    inputRange: [0, screenWidth || 1, 2 * (screenWidth || 1)],
    outputRange: [x0, x1, x2],
    extrapolate: 'clamp',
  });

  const prevPathnameRef = useRef(pathname);

  // Keep activeTabIndex in sync when pathname changes
  useEffect(() => {
    const prev = prevPathnameRef.current;
    prevPathnameRef.current = pathname;

    const prevWasSubscreen = getTabIndexFromPathname(prev) === null;
    const currentIsTab = getTabIndexFromPathname(pathname) !== null;

    // Case 1: Returning via Back from a subscreen (like /friends, /leaderboard, /settings)
    // Restore the exact tab the user was on before navigating away!
    if (prevWasSubscreen && currentIsTab) {
      const restoredIndex = getSavedTabIndex();
      activeTabIndexRef.current = restoredIndex;
      setActiveTabIndex(restoredIndex);
      if (screenWidth > 0) {
        pagerRef.current?.scrollTo({ x: restoredIndex * screenWidth, animated: false });
        scrollX.setValue(restoredIndex * screenWidth);
      }
      return;
    }

    // Case 2: Intentional deep link or router navigation to /modes or /you
    const targetIndex = getTabIndexFromPathname(pathname);
    if (
      targetIndex !== null &&
      targetIndex !== activeTabIndexRef.current &&
      !isDraggingRef.current
    ) {
      setSavedTabIndex(targetIndex);
      activeTabIndexRef.current = targetIndex;
      setActiveTabIndex(targetIndex);
      if (screenWidth > 0) {
        pagerRef.current?.scrollTo({ x: targetIndex * screenWidth, animated: true });
      }
    }
  }, [pathname, screenWidth, scrollX]);

  // Initial scroll to match current pathname on mount
  const initialOffsetSetRef = useRef(false);
  useEffect(() => {
    if (!initialOffsetSetRef.current && screenWidth > 0) {
      const initialIdx = getTabIndexFromPathname(pathname) ?? getSavedTabIndex();
      if (initialIdx > 0) {
        pagerRef.current?.scrollTo({ x: initialIdx * screenWidth, animated: false });
        scrollX.setValue(initialIdx * screenWidth);
      }
      initialOffsetSetRef.current = true;
    }
  }, [screenWidth, pathname, scrollX]);

  // Handle Tab Press from Bottom Navbar (pure scroll without polluting router history stack)
  const handleTabPress = useCallback(
    (index: number) => {
      triggerHaptic('buttonTap');
      setSavedTabIndex(index);
      activeTabIndexRef.current = index;
      setActiveTabIndex(index);
      if (screenWidth > 0) {
        pagerRef.current?.scrollTo({ x: index * screenWidth, animated: true });
      }
    },
    [screenWidth],
  );

  // Android Hardware Back Button: ONLY intercept if active route is actually a tab
  // If user is on a pushed screen (/friends, /leaderboard, /settings), let system pop naturally!
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const tabIdx = getTabIndexFromPathname(pathname);
      if (tabIdx !== null && activeTabIndexRef.current > 0) {
        handleTabPress(0);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [pathname, handleTabPress]);

  // Handle real-time finger drag across the screen
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      scrollX.setValue(x);
      if (screenWidth > 0) {
        const currentIdx = Math.min(2, Math.max(0, Math.round(x / screenWidth)));
        if (currentIdx !== activeTabIndexRef.current) {
          setSavedTabIndex(currentIdx);
          activeTabIndexRef.current = currentIdx;
          setActiveTabIndex(currentIdx);
        }
      }
    },
    [screenWidth, scrollX],
  );

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    isDraggingRef.current = false;
    if (screenWidth > 0) {
      const x = e.nativeEvent.contentOffset.x;
      const newIndex = Math.min(2, Math.max(0, Math.round(x / screenWidth)));
      if (newIndex !== activeTabIndexRef.current) {
        triggerHaptic('buttonTap');
        setSavedTabIndex(newIndex);
        activeTabIndexRef.current = newIndex;
        setActiveTabIndex(newIndex);
      }
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Master Stitched Horizontal Pager: Play <-> Modes <-> You edge-to-edge */}
      <Animated.ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        nestedScrollEnabled={true}
        showsHorizontalScrollIndicator={false}
        bounces={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onScrollBeginDrag={() => {
          isDraggingRef.current = true;
        }}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        style={{ flex: 1 }}
      >
        {/* Page 0: Play */}
        <View style={{ width: screenWidth, flex: 1 }}>
          <PlayContent />
        </View>

        {/* Page 1: Modes & Mutators */}
        <View style={{ width: screenWidth, flex: 1 }}>
          <ModesContent />
        </View>

        {/* Page 2: You Profile */}
        <View style={{ width: screenWidth, flex: 1 }}>
          <YouContent />
        </View>
      </Animated.ScrollView>

      {/* Floating Tactical Bottom Navbar with Real-Time Sliding Pill */}
      <View
        style={[
          styles.navbarContainer,
          {
            height: compactMenu ? 52 : 66,
            left: compactMenu ? 44 : 24,
            right: compactMenu ? 44 : 24,
            backgroundColor: isDark ? colors.surfaceElevated : '#FFFFFF',
            borderColor: isDark ? colors.border : 'rgba(0, 0, 0, 0.12)',
            bottom: Math.max(insets.bottom, 16) + 10,
          },
        ]}
      >
        {/* Animated Accent Slider Pill */}
        {tabWidth > 0 && (
          <Animated.View
            style={[
              styles.sliderPill,
              {
                width: pillWidth,
                backgroundColor: colors.primaryLight,
                transform: [{ translateX: pillTranslateX }],
              },
            ]}
          />
        )}

        {/* Tab 0: Play */}
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTabIndex === 0 }}
          accessibilityLabel="Play"
          onPress={() => handleTabPress(0)}
          android_ripple={{ color: 'transparent' }}
          style={[styles.tabButton, { width: tabWidth }]}
        >
          <TabIconWrapper focused={activeTabIndex === 0}>
            <Ionicons
              name={activeTabIndex === 0 ? 'map' : 'map-outline'}
              size={19}
              color={activeTabIndex === 0 ? colors.primary : colors.textMuted}
            />
          </TabIconWrapper>
          <Text
            style={[
              styles.tabLabel,
              { color: activeTabIndex === 0 ? colors.primary : colors.textMuted },
            ]}
          >
            {t('tabs.play')}
          </Text>
        </Pressable>

        {/* Tab 1: Modes */}
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTabIndex === 1 }}
          accessibilityLabel="Modes"
          onPress={() => handleTabPress(1)}
          android_ripple={{ color: 'transparent' }}
          style={[styles.tabButton, { width: tabWidth }]}
        >
          <TabIconWrapper focused={activeTabIndex === 1}>
            <Ionicons
              name={activeTabIndex === 1 ? 'trophy' : 'trophy-outline'}
              size={19}
              color={activeTabIndex === 1 ? colors.primary : colors.textMuted}
            />
          </TabIconWrapper>
          <Text
            style={[
              styles.tabLabel,
              { color: activeTabIndex === 1 ? colors.primary : colors.textMuted },
            ]}
          >
            {t('tabs.modes')}
          </Text>
        </Pressable>

        {/* Tab 2: You */}
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTabIndex === 2 }}
          accessibilityLabel="You"
          onPress={() => handleTabPress(2)}
          android_ripple={{ color: 'transparent' }}
          style={[styles.tabButton, { width: tabWidth }]}
        >
          <TabIconWrapper focused={activeTabIndex === 2}>
            <YouTabIcon
              color={activeTabIndex === 2 ? colors.primary : colors.textMuted}
              focused={activeTabIndex === 2}
            />
          </TabIconWrapper>
          <Text
            style={[
              styles.tabLabel,
              { color: activeTabIndex === 2 ? colors.primary : colors.textMuted },
            ]}
          >
            {t('tabs.you')}
          </Text>
        </Pressable>
      </View>

      {/* Hidden Slot satisfying Expo Router route hierarchy */}
      <View style={styles.hiddenSlot} pointerEvents="none">
        <Slot />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  navbarContainer: {
    position: 'absolute',
    left: 24,
    right: 24,
    height: 66,
    borderRadius: 36,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    zIndex: 100,
  },
  sliderPill: {
    position: 'absolute',
    top: 7,
    height: 32,
    left: 0,
    borderRadius: 16,
    zIndex: 1,
  },
  tabButton: {
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    zIndex: 2,
  },
  tabLabel: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  hiddenSlot: {
    position: 'absolute',
    width: 0,
    height: 0,
    opacity: 0,
    overflow: 'hidden',
  },
});

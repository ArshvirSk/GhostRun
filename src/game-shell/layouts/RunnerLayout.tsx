import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import type { HudWidgetProps } from '../types';

interface RunnerLayoutProps extends HudWidgetProps {
  topWidgets: React.ReactNode;
  bannerWidgets: React.ReactNode;
  actionWidgets: React.ReactNode[];
  overlayWidgets: React.ReactNode;
  sheetWidgets: React.ReactNode;
}

export const RunnerLayout = memo(function RunnerLayout({
  topWidgets,
  bannerWidgets,
  actionWidgets,
  overlayWidgets,
  sheetWidgets,
}: RunnerLayoutProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();

  // The shell enforces max 3 action buttons
  const visibleActions = actionWidgets.slice(0, 3);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Unified Top HUD + Banner Stack (prevents vertical overlap regardless of HUD height) */}
      <View
        pointerEvents="box-none"
        style={[styles.topStack, { top: Math.max(insets.top, 12) + 4 }]}
      >
        {topWidgets}
        {bannerWidgets}
      </View>

      {/* Overlay Slot */}
      {overlayWidgets}

      {/* Unified Bottom Sheet + Floating Action Bar (Above corner SOS/Radio triggers) */}
      {(sheetWidgets || visibleActions.length > 0) && (
        <View
          pointerEvents="box-none"
          style={[styles.actionBar, { bottom: Math.max(insets.bottom, 16) + 76 }]}
        >
          {sheetWidgets}
          {visibleActions.length > 0 && (
            <View pointerEvents="box-none" style={styles.actionsPill}>
              {visibleActions.map((action, i) => (
                <React.Fragment key={i}>{action}</React.Fragment>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  topStack: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 25,
    gap: 6,
  },
  actionBar: {
    position: 'absolute',
    bottom: 92,
    left: 16,
    right: 16,
    zIndex: 25,
    alignItems: 'center',
    gap: 8,
  },
  actionsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
});

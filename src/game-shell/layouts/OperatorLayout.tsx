import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../ui/Text';
import { useTheme } from '../../theme/ThemeProvider';
import type { HudWidgetProps } from '../types';

interface OperatorLayoutProps extends HudWidgetProps {
  topWidgets: React.ReactNode;
  bannerWidgets: React.ReactNode;
  actionWidgets: React.ReactNode[];
  overlayWidgets: React.ReactNode;
  sheetWidgets: React.ReactNode;
}

export const OperatorLayout = memo(function OperatorLayout({
  topWidgets,
  bannerWidgets,
  actionWidgets,
  overlayWidgets,
  sheetWidgets,
}: OperatorLayoutProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const visibleActions = actionWidgets.slice(0, 3);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Unified Top HUD + Operator Banner Stack */}
      <View
        pointerEvents="box-none"
        style={[styles.topStack, { top: Math.max(insets.top, 12) + 4 }]}
      >
        {topWidgets}

        <View
          style={[
            styles.operatorBanner,
            {
              backgroundColor: tokens.colors.surface,
              borderColor: tokens.colors.accent,
              borderRadius: tokens.radii.card,
              shadowColor: tokens.colors.backgroundDark,
            },
          ]}
        >
          <Ionicons color={tokens.colors.accent} name="radio" size={18} />
          <View style={{ flex: 1 }}>
            <Text variant="label" style={{ color: tokens.colors.accent }}>
              TACTICAL OPERATOR CONSOLE
            </Text>
            <Text variant="body" style={{ color: tokens.colors.textMuted, fontSize: 11 }}>
              Remote coordinator. GPS tracking bypassed. Tag immunity active.
            </Text>
          </View>
        </View>

        {bannerWidgets}
      </View>

      {/* Overlay Slot */}
      {overlayWidgets}

      {/* Unified Bottom Sheet + Operator Action Bar */}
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
  operatorBanner: {
    marginHorizontal: 14,
    padding: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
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

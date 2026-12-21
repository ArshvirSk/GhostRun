import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { buildFloorLevelsDesc, formatFloorLabel } from '../../lib/barometerCore';
import { triggerHaptic } from '../../motion/haptics';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../../ui/Text';

export interface FloorOccupancyBadge {
  floor: number;
  color: string;
}

export interface FloorElevatorRailProps {
  minFloor: number;
  maxFloor: number;
  currentFloor: number;
  onSelectFloor: (floor: number) => void;
  occupancy?: FloorOccupancyBadge[];
  barometerActive?: boolean;
  onTarePress?: () => void;
}

const ACTIVE_LIME = '#D9F94F';

/**
 * Stacked Vertical Floor Elevator Rail (`4F` -> `B1`) used in both
 * Host Step 4 Multi-Floor Setup and Live GameShell HUD.
 * Highlights the caller's active story in neon lime and displays occupancy dots
 * on stories where teammates or active beacons are located.
 */
export const FloorElevatorRail = memo(function FloorElevatorRail({
  minFloor,
  maxFloor,
  currentFloor,
  onSelectFloor,
  occupancy = [],
  barometerActive = false,
  onTarePress,
}: FloorElevatorRailProps) {
  const { colors } = useTheme();
  const levels = buildFloorLevelsDesc(minFloor, maxFloor);
  const compact = levels.length >= 7;

  return (
    <View
      style={[
        styles.rail,
        compact && { padding: 3, gap: 3, width: 42 },
        {
          backgroundColor: 'rgba(17, 16, 26, 0.92)',
          borderColor: colors.borderDark,
        },
      ]}
    >
      {levels.map((floor) => {
        const isCurrent = Math.round(currentFloor) === floor;
        const dots = occupancy.filter((b) => Math.round(b.floor) === floor).slice(0, 3);
        return (
          <Pressable
            key={floor}
            accessibilityRole="button"
            accessibilityLabel={`Select floor ${formatFloorLabel(floor)}`}
            onPress={() => {
              triggerHaptic('buttonTap');
              onSelectFloor(floor);
            }}
            style={[
              styles.rung,
              compact && { minHeight: 22, width: 34, borderRadius: 6 },
              isCurrent
                ? { backgroundColor: ACTIVE_LIME, borderColor: ACTIVE_LIME }
                : { backgroundColor: 'rgba(36, 33, 52, 0.85)', borderColor: colors.borderDark },
            ]}
          >
            <Text
              variant="mono"
              style={{
                fontSize: compact ? 10 : 11,
                fontWeight: '900',
                color: isCurrent ? '#0E0D15' : colors.text,
              }}
            >
              {formatFloorLabel(floor)}
            </Text>
            {dots.length > 0 && (
              <View style={styles.dotsRow}>
                {dots.map((dot, idx) => (
                  <View
                    key={`${floor}-${idx}`}
                    style={[
                      styles.occDot,
                      {
                        backgroundColor: dot.color,
                        borderColor: isCurrent ? '#0E0D15' : '#11101A',
                      },
                    ]}
                  />
                ))}
              </View>
            )}
          </Pressable>
        );
      })}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          barometerActive
            ? 'Recalibrate ground floor barometer tare'
            : 'Ground floor manual reference'
        }
        onPress={() => {
          triggerHaptic('buttonTap');
          if (onTarePress) {
            onTarePress();
          } else {
            onSelectFloor(0);
          }
        }}
        style={[
          styles.tareFooter,
          { borderColor: barometerActive ? colors.success : colors.borderDark },
        ]}
      >
        <Ionicons
          name={barometerActive ? 'speedometer-outline' : 'swap-vertical-outline'}
          size={13}
          color={barometerActive ? colors.success : colors.textMuted}
        />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  rail: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    alignItems: 'center',
    width: 46,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
  },
  rung: {
    width: 36,
    minHeight: 28,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 2,
    marginTop: 1,
  },
  occDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    borderWidth: 0.5,
  },
  tareFooter: {
    width: 36,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(26, 24, 38, 0.9)',
  },
});

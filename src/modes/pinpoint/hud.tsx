import React, { memo, useState } from 'react';
import { StyleSheet, View, TouchableOpacity, Image, Modal, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui/Text';
import { GeoJSONSource, Layer } from '../../lib/map';
import { buildAzimuthVectorLine, buildSectorQuadrantPolygon } from './liveHelpers';
import type { HudWidget, HudWidgetProps } from '../types';

function formatMiniClock(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

/**
 * Top HUD Dock displaying current Pinpoint Round, Clue Unlock Level, Next Clue Countdown, and Score Multiplier.
 */
export const PinpointTopWidget = memo(function PinpointTopWidget({ state }: HudWidgetProps) {
  const pp = (state as any).pinpoint || (state as any).game?.pinpoint;
  if (!pp) return null;

  const roundNum = pp.current_round ?? 1;
  const totalRounds = pp.total_rounds ?? 3;
  const phaseMode: 'scouting' | 'active' = pp.phase_mode === 'scouting' ? 'scouting' : 'active';
  const clueLevel = pp.clues_unlocked ?? 0;
  const sector = (pp.sector_quadrant as 'NW' | 'NE' | 'SW' | 'SE' | null) ?? null;
  const bearing = (pp.bearing_to_target_deg as number | null) ?? null;
  const nextClueInSec = (pp.next_clue_in_s as number | null) ?? null;
  const nextClueLabel = (pp.next_clue_label as string | null) ?? null;
  const roundTitle = (pp.round_title as string | null) ?? `Landmark ${roundNum}`;
  const multiplier =
    clueLevel === 1 ? '0.9x' : clueLevel === 2 ? '0.8x' : clueLevel >= 3 ? '0.7x' : '1.0x';

  let clueHeadline = 'CLUE 0: PURE SIGHT';
  if (phaseMode === 'scouting') {
    clueHeadline = pp.waiting_for_rival ? 'WAITING FOR RIVAL SCOUT' : 'PHASE 1: SCOUT LANDMARK';
  } else if (clueLevel === 1) {
    clueHeadline = 'CLUE 1: SONAR ACTIVE';
  } else if (clueLevel === 2) {
    clueHeadline = sector ? `CLUE 2: SECTOR ${sector}` : 'CLUE 2: SECTOR LOCK';
  } else if (clueLevel >= 3) {
    clueHeadline =
      bearing !== null ? `CLUE 3: AZIMUTH ${Math.round(bearing)} DEG` : 'CLUE 3: AZIMUTH VECTOR';
  }

  const subStatus =
    phaseMode === 'scouting'
      ? 'SNAP A LANDMARK'
      : nextClueInSec !== null && nextClueLabel
        ? `${nextClueLabel} IN ${formatMiniClock(nextClueInSec)}`
        : roundTitle.toUpperCase();

  return (
    <View style={styles.topContainer}>
      <View style={styles.badgeLeft}>
        <Text style={styles.badgeLabel}>ROUND</Text>
        <Text style={styles.badgeValue}>
          {roundNum}/{totalRounds}
        </Text>
      </View>

      <View style={styles.badgeCenter}>
        <Text
          style={styles.clueTitle}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {clueHeadline}
        </Text>
        <Text style={styles.scoreSubtext} numberOfLines={1}>
          {subStatus}
        </Text>
      </View>

      <View style={styles.badgeRight}>
        <Text style={styles.badgeLabel}>MULT</Text>
        <Text style={[styles.badgeValue, clueLevel > 0 ? styles.multAmber : styles.multMint]}>
          {multiplier}
        </Text>
      </View>
    </View>
  );
});

/**
 * Interactive Target photo thumbnail (opens full reference brief) & Align/Capture trigger in the action row.
 */
export const PinpointTargetThumbnailWidget = memo(function PinpointTargetThumbnailWidget({
  state,
  actions,
}: HudWidgetProps) {
  const insets = useSafeAreaInsets();
  const [previewOpen, setPreviewOpen] = useState(false);
  const pp = (state as any).pinpoint || (state as any).game?.pinpoint;
  const targetPhoto = pp?.target_photo_url;
  const isScouting = pp?.phase_mode === 'scouting';
  const waitingForRival = Boolean(pp?.waiting_for_rival);
  if (!pp) return null;

  const roundNum = pp.current_round ?? 1;
  const totalRounds = pp.total_rounds ?? 3;
  const roundTitle = (pp.round_title as string | null) ?? `Landmark Objective ${roundNum}`;
  const clueLevel = pp.clues_unlocked ?? 0;
  const hasRealPhoto = Boolean(
    targetPhoto &&
    (targetPhoto.startsWith('https://') ||
      targetPhoto.startsWith('http://') ||
      targetPhoto.startsWith('file://')),
  );

  const handleOpenViewfinder = () => {
    if (waitingForRival) return;
    setPreviewOpen(false);
    actions.openPinpointViewfinder?.();
  };

  return (
    <View style={[styles.actionRow, isScouting && styles.scoutOnlyRow]}>
      {!isScouting && Boolean(targetPhoto) && (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => setPreviewOpen(true)}
          style={styles.thumbnailContainer}
          accessibilityRole="button"
          accessibilityLabel={
            hasRealPhoto
              ? 'Inspect full-size target reference photo'
              : 'Inspect target landmark details'
          }
        >
          {hasRealPhoto ? (
            <Image source={{ uri: targetPhoto }} style={styles.targetImage} resizeMode="cover" />
          ) : (
            <View style={styles.noPhotoThumb}>
              <Ionicons name="location" size={22} color="#00F0FF" />
            </View>
          )}
          <View style={styles.thumbnailLabel}>
            <Text style={styles.thumbnailLabelText}>{hasRealPhoto ? 'INSPECT' : 'MAP PIN'}</Text>
          </View>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        activeOpacity={waitingForRival ? 1 : 0.85}
        disabled={waitingForRival}
        onPress={handleOpenViewfinder}
        style={[
          styles.captureFab,
          isScouting && styles.scoutFab,
          waitingForRival && styles.waitingFab,
        ]}
        accessibilityRole="button"
        accessibilityLabel={
          waitingForRival
            ? 'Waiting for rival team scout'
            : isScouting
              ? 'Scout Landmark Camera'
              : 'Open Pinpoint Camera Viewfinder'
        }
      >
        <Ionicons
          name={waitingForRival ? 'hourglass-outline' : 'camera'}
          size={17}
          color={waitingForRival ? '#E2E8F0' : isScouting ? '#04121A' : '#000000'}
        />
        <Text
          style={[
            styles.captureFabText,
            isScouting && styles.scoutFabText,
            waitingForRival && { color: '#E2E8F0' },
          ]}
        >
          {waitingForRival
            ? 'WAITING FOR RIVAL...'
            : isScouting
              ? 'SCOUT LANDMARK'
              : 'ALIGN & CAPTURE'}
        </Text>
      </TouchableOpacity>

      {/* Reference Target Fullscreen Inspector Modal */}
      {Boolean(targetPhoto) && (
        <Modal
          visible={previewOpen}
          animationType="fade"
          transparent
          onRequestClose={() => setPreviewOpen(false)}
        >
          <View
            style={[
              styles.previewBackdrop,
              {
                paddingTop: Math.max(insets.top, 16) + 12,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
            ]}
          >
            <View style={styles.previewCard}>
              <View style={styles.previewHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.previewEyebrow}>
                    TARGET REFERENCE • ROUND {roundNum}/{totalRounds}
                  </Text>
                  <Text style={styles.previewTitle} numberOfLines={2}>
                    {roundTitle}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close target photo preview"
                  onPress={() => setPreviewOpen(false)}
                  style={styles.previewCloseBtn}
                >
                  <Ionicons name="close" size={20} color="#E2E8F0" />
                </Pressable>
              </View>

              {hasRealPhoto ? (
                <Image
                  source={{ uri: targetPhoto }}
                  style={styles.previewImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.noPhotoPreview}>
                  <Ionicons name="compass-outline" size={44} color="#00F0FF" />
                  <Text style={styles.noPhotoPreviewTitle}>MAP LANDMARK</Text>
                  <Text style={styles.noPhotoPreviewSub}>
                    No photo is available for {roundTitle}. Use your distance and direction clues to
                    find this spot and take a photo.
                  </Text>
                </View>
              )}

              <View style={styles.previewHintBox}>
                <Ionicons name="compass-outline" size={16} color="#00F0FF" />
                <Text style={styles.previewHintText}>
                  {clueLevel === 0
                    ? 'Match the exact viewpoint, brickwork, signage, or skyline framing.'
                    : clueLevel === 1
                      ? 'Sonar active: faster pings mean you are closing in on the landmark.'
                      : clueLevel === 2
                        ? `Target confirmed in the ${pp.sector_quadrant || ''} sector highlighted on your map.`
                        : 'Direction guide unlocked: follow the amber line to align.'}
                </Text>
              </View>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleOpenViewfinder}
                style={styles.previewCaptureBtn}
              >
                <Ionicons name="camera" size={18} color="#000000" />
                <Text style={styles.previewCaptureText}>OPEN CAMERA VIEWFINDER</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
});

/**
 * Progressive Hint 1 (T+0:45): Subtle edge-screen ambient glow aura reflecting Hot/Cold proximity.
 */
export const PinpointSonarAuraOverlay = memo(function PinpointSonarAuraOverlay({
  state,
}: HudWidgetProps) {
  const pp = (state as any).pinpoint || (state as any).game?.pinpoint;
  if (!pp || (pp.clues_unlocked ?? 0) < 1 || !pp.sonar_aura_color) return null;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.sonarAuraBorder,
        {
          borderColor: pp.sonar_aura_color,
        },
      ]}
    />
  );
});

/**
 * Progressive Hints 2 & 3 (T+1:30 & T+2:15): MapLibre Sector Quadrant highlight and Azimuth Vector line.
 */
export const PinpointMapLayer = memo(function PinpointMapLayer({ state, ownFix }: HudWidgetProps) {
  const pp = (state as any).pinpoint || (state as any).game?.pinpoint;
  const area = state.game?.area;
  if (!pp || !area) return null;

  const clueLevel = pp.clues_unlocked ?? 0;
  const quadrant = (pp.sector_quadrant as 'NW' | 'NE' | 'SW' | 'SE' | null) ?? null;
  const targetLat = pp.target_lat as number | undefined;
  const targetLng = pp.target_lng as number | undefined;

  return (
    <>
      {clueLevel >= 2 && quadrant && (
        <GeoJSONSource
          id="pinpoint-sector-quadrant"
          data={buildSectorQuadrantPolygon(area.latitude, area.longitude, area.radius_m, quadrant)}
        >
          <Layer
            id="pinpoint-sector-fill"
            type="fill"
            paint={{ 'fill-color': '#10B981', 'fill-opacity': 0.14 }}
          />
          <Layer
            id="pinpoint-sector-outline"
            type="line"
            paint={{ 'line-color': '#10B981', 'line-width': 2, 'line-dasharray': [4, 2] }}
          />
        </GeoJSONSource>
      )}

      {clueLevel >= 3 && ownFix && targetLat != null && targetLng != null && (
        <GeoJSONSource
          id="pinpoint-azimuth-vector"
          data={buildAzimuthVectorLine(ownFix.latitude, ownFix.longitude, targetLat, targetLng)}
        >
          <Layer
            id="pinpoint-azimuth-line"
            type="line"
            paint={{
              'line-color': '#F59E0B',
              'line-width': 3,
              'line-dasharray': [3, 2],
            }}
          />
        </GeoJSONSource>
      )}
    </>
  );
});

export const pinpointWidgets: HudWidget[] = [
  {
    id: 'pinpoint_top_dock',
    slot: 'top',
    roles: ['runner', 'hunter', 'solo'],
    phases: ['live'],
    priority: 10,
    Component: PinpointTopWidget,
  },
  {
    id: 'pinpoint_target_thumb',
    slot: 'actions',
    roles: ['runner', 'hunter', 'solo'],
    phases: ['live'],
    priority: 5,
    Component: PinpointTargetThumbnailWidget,
  },
  {
    id: 'pinpoint_sonar_aura',
    slot: 'overlay',
    roles: ['runner', 'hunter', 'solo'],
    phases: ['live'],
    priority: 12,
    Component: PinpointSonarAuraOverlay,
  },
  {
    id: 'pinpoint_map_layer',
    slot: 'mapLayer',
    roles: ['runner', 'hunter', 'solo'],
    phases: ['live'],
    priority: 8,
    Component: PinpointMapLayer,
  },
];

const styles = StyleSheet.create({
  topContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#0F172A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  badgeLeft: {
    alignItems: 'flex-start',
    minWidth: 40,
    flexShrink: 0,
  },
  badgeCenter: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeRight: {
    alignItems: 'flex-end',
    minWidth: 44,
    flexShrink: 0,
  },
  badgeLabel: {
    fontFamily: 'SegoeUI-Bold',
    fontSize: 9,
    color: '#64748B',
    letterSpacing: 0.8,
  },
  badgeValue: {
    fontFamily: 'Archivo-Bold',
    fontSize: 13,
    color: '#F1F5F9',
  },
  clueTitle: {
    fontFamily: 'Archivo-Bold',
    fontSize: 11,
    color: '#00F0FF',
    letterSpacing: 1,
  },
  scoreSubtext: {
    fontFamily: 'SegoeUI-Bold',
    fontSize: 9,
    color: '#C8FF00',
    letterSpacing: 0.6,
    marginTop: 1,
  },
  multMint: {
    color: '#10B981',
  },
  multAmber: {
    color: '#F59E0B',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0F172A',
    borderColor: '#1E293B',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
  },
  scoutOnlyRow: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  thumbnailContainer: {
    width: 58,
    height: 58,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#00F0FF',
    position: 'relative',
  },
  targetImage: {
    width: '100%',
    height: '100%',
  },
  thumbnailLabel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(9, 13, 20, 0.85)',
    paddingVertical: 2,
    alignItems: 'center',
  },
  thumbnailLabelText: {
    fontFamily: 'SegoeUI-Bold',
    fontSize: 7,
    color: '#00F0FF',
    letterSpacing: 0.5,
  },
  captureFab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#C8FF00',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 6,
  },
  scoutFab: {
    backgroundColor: '#00F0FF',
    minWidth: 210,
    height: 48,
    paddingHorizontal: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    elevation: 6,
    shadowColor: '#00F0FF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  waitingFab: {
    backgroundColor: '#334155',
    borderColor: '#475569',
    shadowOpacity: 0,
  },
  captureFabText: {
    fontFamily: 'Archivo-Black',
    fontSize: 11,
    color: '#000000',
    letterSpacing: 0.8,
  },
  scoutFabText: {
    fontSize: 12,
    color: '#04121A',
    letterSpacing: 1,
  },
  sonarAuraBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 4,
    opacity: 0.45,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 15, 0.92)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  previewCard: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#00F0FF',
    padding: 16,
    gap: 12,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  previewEyebrow: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    color: '#00F0FF',
    letterSpacing: 1,
  },
  previewTitle: {
    fontFamily: 'Archivo-Black',
    fontSize: 17,
    color: '#F8FAFC',
    marginTop: 2,
  },
  previewCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '100%',
    height: 320,
    borderRadius: 10,
    backgroundColor: '#1E293B',
  },
  noPhotoThumb: {
    flex: 1,
    backgroundColor: '#0B1324',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 10,
  },
  noPhotoPreview: {
    width: '100%',
    minHeight: 200,
    borderRadius: 10,
    backgroundColor: '#0B1324',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 10,
  },
  noPhotoPreviewTitle: {
    fontFamily: 'Archivo-Bold',
    fontSize: 13,
    color: '#00F0FF',
    letterSpacing: 1,
  },
  noPhotoPreviewSub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
  },
  previewHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#162033',
    borderRadius: 8,
    padding: 10,
  },
  previewHintText: {
    flex: 1,
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 16,
  },
  previewCaptureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#C8FF00',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 10,
  },
  previewCaptureText: {
    fontFamily: 'Archivo-Black',
    fontSize: 12,
    color: '#000000',
    letterSpacing: 0.6,
  },
});

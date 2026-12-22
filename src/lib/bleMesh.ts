import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import type { BleObservedPacket } from './bleMeshCore';

export * from './bleMeshCore';

const STORAGE_KEY_BLE_MESH_ENABLED = 'ghostrun.ble_mesh_enabled_v1';

export interface BleCapabilities {
  hasBle: boolean;
  isEnabled: boolean;
  hasPermissions: boolean;
  isScanning: boolean;
  isAdvertising: boolean;
}

export interface BleStartResult {
  scanning: boolean;
  advertising: boolean;
  reason: string;
}

interface NativeGhostRunBleMesh {
  getCapabilities(): Promise<BleCapabilities>;
  startMesh(frameBase64: string): Promise<BleStartResult>;
  updateFrame(frameBase64: string): Promise<boolean>;
  stopMesh(): Promise<boolean>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

const nativeBle: NativeGhostRunBleMesh | undefined = NativeModules?.GhostRunBleMesh;
const bleEmitter = nativeBle ? new NativeEventEmitter(nativeBle as any) : null;

export function isBleNativeSupported(): boolean {
  return Platform.OS === 'android' && Boolean(nativeBle);
}

export async function isBleMeshEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(STORAGE_KEY_BLE_MESH_ENABLED);
    return val !== 'false';
  } catch {
    return true;
  }
}

export async function setBleMeshEnabled(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY_BLE_MESH_ENABLED, enabled ? 'true' : 'false');
  } catch {
    // Non-fatal persistence failure
  }
}

export async function getBleCapabilities(): Promise<BleCapabilities> {
  if (!nativeBle || Platform.OS !== 'android') {
    return {
      hasBle: false,
      isEnabled: false,
      hasPermissions: false,
      isScanning: false,
      isAdvertising: false,
    };
  }
  try {
    return await nativeBle.getCapabilities();
  } catch {
    return {
      hasBle: false,
      isEnabled: false,
      hasPermissions: false,
      isScanning: false,
      isAdvertising: false,
    };
  }
}

export async function requestBleMeshPermissions(): Promise<'granted' | 'denied' | 'unavailable'> {
  if (Platform.OS !== 'android') return 'unavailable';
  const apiLevel = Number(Platform.Version) || 0;
  try {
    if (apiLevel >= 31) {
      const perms = [
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      ].filter(Boolean);
      const results = await PermissionsAndroid.requestMultiple(perms);
      const allGranted = perms.every((p) => results[p] === PermissionsAndroid.RESULTS.GRANTED);
      return allGranted ? 'granted' : 'denied';
    }
    const fineRes = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    );
    return fineRes === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function startBleMesh(frameBase64: string): Promise<BleStartResult> {
  if (!nativeBle || Platform.OS !== 'android') {
    return { scanning: false, advertising: false, reason: 'native_unavailable' };
  }
  try {
    return await nativeBle.startMesh(frameBase64);
  } catch {
    return { scanning: false, advertising: false, reason: 'start_failed' };
  }
}

export async function updateBleMeshFrame(frameBase64: string): Promise<boolean> {
  if (!nativeBle || Platform.OS !== 'android') return false;
  try {
    return await nativeBle.updateFrame(frameBase64);
  } catch {
    return false;
  }
}

export async function stopBleMesh(): Promise<void> {
  if (!nativeBle || Platform.OS !== 'android') return;
  try {
    await nativeBle.stopMesh();
  } catch {
    // Ignore teardown failures
  }
}

export function subscribeBlePackets(handler: (packet: BleObservedPacket) => void): {
  remove: () => void;
} {
  if (!bleEmitter) {
    return { remove: () => {} };
  }
  const sub = bleEmitter.addListener('GhostRunBlePacket', (raw: unknown) => {
    const evt = raw as Partial<BleObservedPacket> | null;
    if (!evt || typeof evt.frameBase64 !== 'string' || typeof evt.rssi !== 'number') return;
    handler({
      frameBase64: evt.frameBase64,
      rssi: evt.rssi,
      timestampMs: typeof evt.timestampMs === 'number' ? evt.timestampMs : Date.now(),
    });
  });
  return { remove: () => sub.remove() };
}

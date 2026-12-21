import { useCallback, useEffect, useRef, useState } from 'react';
import { Barometer } from 'expo-sensors';
import {
  BAROMETER_STANDARD_PRESSURE_HPA,
  filterPocketPressureSpikes,
  pressureToHeightM,
  stepFloorWithHysteresis,
} from './barometerCore';

export interface BarometerHookOptions {
  enabled: boolean;
  currentFloor: number;
  minFloor: number;
  maxFloor: number;
  floorHeightM: number;
  initialTareHpa?: number | null;
  onAutoFloorChange?: (nextFloor: number) => void;
}

export interface BarometerHookState {
  available: boolean;
  calibrated: boolean;
  tarePressureHpa: number;
  livePressureHpa: number | null;
  relativeHeightM: number;
  tareGroundNow: () => number;
}

const SAMPLE_WINDOW = 5;

/**
 * Live Barometer Sensor Hook with rolling pocket-spike filter and hysteresis.
 * Falls back cleanly (`available: false`) on devices lacking hardware pressure sensors
 * so the manual elevator stack rail stays responsive everywhere.
 */
export function useBarometerFloor({
  enabled,
  currentFloor,
  minFloor,
  maxFloor,
  floorHeightM,
  initialTareHpa = null,
  onAutoFloorChange,
}: BarometerHookOptions): BarometerHookState {
  const [available, setAvailable] = useState(false);
  const [tarePressureHpa, setTarePressureHpa] = useState<number>(
    initialTareHpa ?? BAROMETER_STANDARD_PRESSURE_HPA,
  );
  const [calibrated, setCalibrated] = useState<boolean>(initialTareHpa !== null);
  const [livePressureHpa, setLivePressureHpa] = useState<number | null>(null);
  const [relativeHeightM, setRelativeHeightM] = useState<number>(0);

  const samplesRef = useRef<number[]>([]);
  const floorRef = useRef<number>(currentFloor);
  const tareRef = useRef<number>(tarePressureHpa);
  const calibratedRef = useRef<boolean>(calibrated);
  const onFloorChangeRef = useRef(onAutoFloorChange);

  useEffect(() => {
    floorRef.current = currentFloor;
  }, [currentFloor]);

  useEffect(() => {
    tareRef.current = tarePressureHpa;
  }, [tarePressureHpa]);

  useEffect(() => {
    calibratedRef.current = calibrated;
  }, [calibrated]);

  useEffect(() => {
    onFloorChangeRef.current = onAutoFloorChange;
  }, [onAutoFloorChange]);

  const tareGroundNow = useCallback(() => {
    const filtered =
      samplesRef.current.length > 0
        ? filterPocketPressureSpikes(samplesRef.current)
        : (livePressureHpa ?? BAROMETER_STANDARD_PRESSURE_HPA);
    const rounded = Number(filtered.toFixed(1));
    setTarePressureHpa(rounded);
    tareRef.current = rounded;
    setCalibrated(true);
    calibratedRef.current = true;
    setRelativeHeightM(0);
    return rounded;
  }, [livePressureHpa]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let sub: { remove: () => void } | null = null;

    void (async () => {
      try {
        const hasSensor = await Barometer.isAvailableAsync().catch(() => false);
        if (!active) return;
        setAvailable(Boolean(hasSensor));
        if (!hasSensor) return;

        Barometer.setUpdateInterval?.(750);
        sub = Barometer.addListener(({ pressure }) => {
          if (!active || !Number.isFinite(pressure) || pressure <= 300 || pressure >= 1200) {
            return;
          }
          const nextWindow = [...samplesRef.current, pressure].slice(-SAMPLE_WINDOW);
          samplesRef.current = nextWindow;
          const smoothed = filterPocketPressureSpikes(nextWindow);
          setLivePressureHpa(Number(smoothed.toFixed(1)));

          if (!calibratedRef.current) {
            const p0 = Number(smoothed.toFixed(1));
            tareRef.current = p0;
            setTarePressureHpa(p0);
            calibratedRef.current = true;
            setCalibrated(true);
          }

          const height = pressureToHeightM(smoothed, tareRef.current);
          setRelativeHeightM(height);

          const candidate = stepFloorWithHysteresis({
            previousFloor: floorRef.current,
            heightM: height,
            floorHeightM,
            minFloor,
            maxFloor,
          });
          if (candidate !== floorRef.current) {
            floorRef.current = candidate;
            onFloorChangeRef.current?.(candidate);
          }
        });
      } catch {
        if (active) setAvailable(false);
      }
    })();

    return () => {
      active = false;
      sub?.remove();
    };
  }, [enabled, floorHeightM, minFloor, maxFloor]);

  return {
    available,
    calibrated,
    tarePressureHpa,
    livePressureHpa,
    relativeHeightM,
    tareGroundNow,
  };
}

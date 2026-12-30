import { useEffect, useRef, useState } from 'react';
import type { TelemetryMessage } from '../types/robot';
import { effectiveQuality, liveAgeMs, messageTimeouts } from '../lib/telemetry';
import type { UiSettings } from './useUiSettings';

const SONAR_NO_RETURN = 4.9; // Pioneer reports 5.0 m when no echo is received
const CONSECUTIVE_SAMPLES = 2; // debounce isolated sonar spikes (~400 ms at 5 Hz)

export interface CollisionRisk {
  distance: number;
  sensor: number;
}

export function useCollisionAlert(
  telemetry: TelemetryMessage | null,
  settings: UiSettings,
  receivedAt: number,
): CollisionRisk | null {
  const [risk, setRisk] = useState<CollisionRisk | null>(null);
  const hitsRef = useRef(0);

  useEffect(() => {
    if (!settings.collisionAlerts || !telemetry || !telemetry.driver_connected) {
      hitsRef.current = 0;
      setRisk(null);
      return;
    }

    const info = telemetry.sonar_info;
    const now = Date.now();
    const ageMs = info ? liveAgeMs(info.age_ms, receivedAt, now) : null;
    const quality = info
      ? effectiveQuality(info.quality, ageMs, messageTimeouts(telemetry).sonar)
      : 'unavailable';

    if (!info || quality !== 'fresh') {
      hitsRef.current = 0;
      setRisk(null);
      return;
    }

    let nearest = Infinity;
    let sensor = -1;
    for (const entry of info.sensors) {
      const raw = entry.range;
      if (
        entry.state === 'valid' &&
        raw !== null &&
        Number.isFinite(raw) &&
        raw > 0 &&
        raw < SONAR_NO_RETURN &&
        raw < nearest
      ) {
        nearest = raw;
        sensor = entry.index;
      }
    }

    if (nearest <= settings.collisionDistance) {
      hitsRef.current += 1;
      if (hitsRef.current >= CONSECUTIVE_SAMPLES) {
        setRisk({ distance: nearest, sensor });
      }
    } else {
      hitsRef.current = 0;
      setRisk(null);
    }

    // If telemetry stops arriving while this socket stays open, clear the
    // alert as soon as the backend freshness window expires.
    const timeouts = messageTimeouts(telemetry);
    const remainingMs = Math.max(0, timeouts.sonar * 1000 - (ageMs ?? 0));
    const timer = window.setTimeout(() => {
      hitsRef.current = 0;
      setRisk(null);
    }, remainingMs + 50);
    return () => window.clearTimeout(timer);
  }, [telemetry, receivedAt, settings.collisionAlerts, settings.collisionDistance]);

  return risk;
}

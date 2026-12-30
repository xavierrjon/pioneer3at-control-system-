import type {
  BatteryInfo,
  MotorStateInfo,
  OdometryInfo,
  SonarInfo,
  StallInfo,
  TelemetryMessage,
  TelemetryQuality,
  TelemetryTimeouts,
} from '../types/robot';

export const DEFAULT_TELEMETRY_TIMEOUTS: TelemetryTimeouts = {
  odom: 0.6,
  battery: 1.5,
  sonar: 1.5,
  motor: 1.5,
  stall: 1.5,
};

export const SONAR_COUNT = 16;
export const SONAR_MAX_RANGE = 5;

export function liveAgeMs(groupAgeMs: number | null | undefined, receivedAt: number, now: number): number | null {
  if (groupAgeMs === null || groupAgeMs === undefined) return null;
  const elapsed = receivedAt > 0 ? Math.max(0, now - receivedAt) : 0;
  return groupAgeMs + elapsed;
}

export function effectiveQuality(
  quality: TelemetryQuality,
  ageMs: number | null | undefined,
  timeoutMs: number,
): TelemetryQuality {
  if (quality === 'fresh' && ageMs !== null && ageMs !== undefined && ageMs > timeoutMs * 1000) {
    return 'stale';
  }
  return quality;
}

export function formatAge(ageMs: number | null | undefined): string {
  if (ageMs === null || ageMs === undefined) return 'sem leitura';
  if (ageMs < 500) return 'agora';
  const seconds = ageMs / 1000;
  if (seconds < 60) {
    const digits = seconds < 10 ? 1 : 0;
    return `há ${seconds.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} s`;
  }
  const minutes = Math.floor(seconds / 60);
  return `há ${minutes} min`;
}

export function unavailableBattery(): BatteryInfo {
  return {
    voltage: null,
    level: 'unknown',
    quality: 'unavailable',
    reason: 'unavailable',
    age_ms: null,
    thresholds: { low: 11.8, high: 12.5, hysteresis: 0.2 },
  };
}

export function unavailableOdometry(): OdometryInfo {
  return {
    quality: 'unavailable',
    reason: 'unavailable',
    age_ms: null,
    linear_velocity: 0,
    angular_velocity: 0,
    pose: { x: 0, y: 0, yaw: 0 },
    orientation: {
      reliable: true,
      source: 'measured',
      yaw: 0,
      reason: null,
    },
  };
}

export function unavailableSonarInfo(): SonarInfo {
  const sensors = Array.from({ length: SONAR_COUNT }, (_, index) => ({
    index,
    range: null,
    state: 'unavailable' as const,
  }));
  return {
    quality: 'unavailable',
    age_ms: null,
    sensors,
    counts: {
      valid: 0,
      no_echo: 0,
      no_reading: 0,
      invalid: 0,
      stale: 0,
      unavailable: SONAR_COUNT,
    },
  };
}

export function unavailableMotorState(): MotorStateInfo {
  return {
    state: 'unknown',
    enabled: null,
    quality: 'unavailable',
    age_ms: null,
    reason: 'unavailable',
    raw: null,
  };
}

export function unavailableStallInfo(): StallInfo {
  return {
    quality: 'unavailable',
    reason: 'unavailable',
    age_ms: null,
    left: null,
    right: null,
    left_vel: null,
    right_vel: null,
  };
}

export function messageTimeouts(telemetry: TelemetryMessage | null): TelemetryTimeouts {
  return telemetry?.timeouts ?? DEFAULT_TELEMETRY_TIMEOUTS;
}

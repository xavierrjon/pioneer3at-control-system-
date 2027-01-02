import type { SonarInfo, SonarSensor, SonarSensorState, TelemetryQuality } from '../types/robot';
import { formatNumber } from './format';
import { formatAge, SONAR_COUNT } from './telemetry';

export const SONAR_NO_RETURN = 4.9; // P2OS reports 5.0 m when no echo is received.
export const SONAR_DEFAULT_NEAR_M = 0.4;

export interface SonarReading {
  index: number;
  state: SonarSensorState;
  raw: number | null;
  near: boolean;
  display: string;
  spoken: string;
}

export interface SonarCounts {
  valid: number;
  near: number;
  no_echo: number;
  no_reading: number;
  invalid: number;
  stale: number;
  unavailable: number;
}

function unavailableSensors(): SonarSensor[] {
  return Array.from({ length: SONAR_COUNT }, (_, index) => ({
    index,
    range: null,
    state: 'unavailable' as const,
  }));
}

export interface SonarPose {
  index: number;
  x: number;
  y: number;
  angle: number;
}

/**
 * Posições dos 16 sonares do Pioneer 3-AT conforme p3at_params.sonar_pose em
 * ros2_ws/src/p2os2/p2os_driver/src/robot_params.cpp (x para frente, y para a
 * esquerda, em mm; angle em graus a partir do eixo frontal).
 */
export const SONAR_POSES: SonarPose[] = [
  { index: 0, x: 145, y: 130, angle: 90 },
  { index: 1, x: 185, y: 115, angle: 50 },
  { index: 2, x: 220, y: 80, angle: 30 },
  { index: 3, x: 240, y: 25, angle: 10 },
  { index: 4, x: 240, y: -25, angle: -10 },
  { index: 5, x: 220, y: -80, angle: -30 },
  { index: 6, x: 185, y: -115, angle: -50 },
  { index: 7, x: 145, y: -130, angle: -90 },
  { index: 8, x: -145, y: -130, angle: -90 },
  { index: 9, x: -185, y: -115, angle: -130 },
  { index: 10, x: -220, y: -80, angle: -150 },
  { index: 11, x: -240, y: -25, angle: -170 },
  { index: 12, x: -240, y: 25, angle: 170 },
  { index: 13, x: -220, y: 80, angle: 150 },
  { index: 14, x: -185, y: 115, angle: 130 },
  { index: 15, x: -145, y: 130, angle: 90 },
];

export function buildSonarReadings(
  sonarInfo: SonarInfo | null,
  quality: TelemetryQuality,
  nearThreshold: number | null,
): { readings: SonarReading[]; counts: SonarCounts } {
  const sensors = sonarInfo?.sensors?.length === SONAR_COUNT ? sonarInfo.sensors : unavailableSensors();
  const threshold =
    nearThreshold !== null && Number.isFinite(nearThreshold) && nearThreshold > 0 ? nearThreshold : null;

  const readings: SonarReading[] = sensors.map((sensor) => {
    let state: SonarSensorState = sensor.state;
    if (quality === 'stale') state = 'stale';
    else if (quality === 'unavailable') state = 'unavailable';
    else if (quality === 'invalid') state = 'invalid';
    const raw = sensor.range;

    if (state === 'no_reading') {
      return { index: sensor.index, state, raw: null, near: false, display: '—', spoken: 'sem leitura' };
    }
    if (state === 'no_echo') {
      return {
        index: sensor.index,
        state,
        raw,
        near: false,
        display: '5+',
        spoken: 'sem eco, 5 metros ou mais',
      };
    }
    if (state === 'invalid') {
      return { index: sensor.index, state, raw: null, near: false, display: '!', spoken: 'leitura inválida' };
    }
    if (state === 'stale') {
      return { index: sensor.index, state, raw: null, near: false, display: '—', spoken: 'leitura desatualizada' };
    }
    if (state === 'unavailable') {
      return {
        index: sensor.index,
        state,
        raw: null,
        near: false,
        display: '—',
        spoken: 'dados indisponíveis',
      };
    }
    if (raw === null || !Number.isFinite(raw) || raw <= 0 || raw >= SONAR_NO_RETURN) {
      return { index: sensor.index, state: 'no_reading', raw: null, near: false, display: '—', spoken: 'sem leitura' };
    }
    const near = threshold !== null && raw <= threshold;
    return {
      index: sensor.index,
      state: 'valid',
      raw,
      near,
      display: formatNumber(raw, 2),
      spoken: `${formatNumber(raw, 2)} metros${near ? ', obstáculo próximo' : ''}`,
    };
  });

  const counts: SonarCounts = {
    valid: 0,
    near: 0,
    no_echo: 0,
    no_reading: 0,
    invalid: 0,
    stale: 0,
    unavailable: 0,
  };
  for (const reading of readings) {
    if (reading.state === 'valid') {
      counts.valid += 1;
      if (reading.near) counts.near += 1;
    } else {
      counts[reading.state] += 1;
    }
  }

  return { readings, counts };
}

export function summarizeSonar(
  quality: TelemetryQuality,
  ageMs: number | null,
  counts: SonarCounts,
): string {
  if (quality === 'unavailable') return 'Sonares indisponíveis · aguardando o driver P2OS';
  if (quality === 'stale') {
    return `Dados desatualizados (${formatAge(ageMs)}) · ${SONAR_COUNT} sensores sem leitura atual`;
  }
  const parts = [`${counts.valid} válidos`, `${counts.no_echo} sem eco`, `${counts.no_reading} sem leitura`];
  if (counts.invalid > 0) parts.push(`${counts.invalid} inválidos`);
  if (counts.stale > 0) parts.push(`${counts.stale} desatualizados`);
  if (counts.unavailable > 0) parts.push(`${counts.unavailable} indisponíveis`);
  return parts.join(' · ');
}

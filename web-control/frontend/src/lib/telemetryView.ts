import type {
  BatteryInfo,
  BatteryLevel,
  OrientationInfo,
  TelemetryMessage,
  TelemetryQuality,
} from '../types/robot';
import { formatNumber, normalizeDegrees } from './format';
import { effectiveQuality, formatAge, liveAgeMs, messageTimeouts } from './telemetry';
import type { StateDisplay, Tone } from './status';

export interface BatteryDisplay {
  voltageValue: number | null;
  level: BatteryLevel;
  segments: number;
  state: StateDisplay;
  message: string;
}

export interface TelemetryView {
  battery: {
    info: BatteryInfo | null;
    quality: TelemetryQuality;
    ageMs: number | null;
    display: BatteryDisplay;
  };
  odometry: {
    info: TelemetryMessage['odometry'] | null;
    quality: TelemetryQuality;
    ageMs: number | null;
    fresh: boolean;
    linear: number | null;
    angular: number | null;
    pose: { x: number; y: number } | null;
    orientation: OrientationInfo | null;
    heading: number | null;
    estimatedHeading: boolean;
    notice: { tone: Tone; text: string } | null;
  };
  sonar: {
    info: TelemetryMessage['sonar_info'] | null;
    quality: TelemetryQuality;
    ageMs: number | null;
  };
  driverTelemetry: boolean;
  panelNote: string;
}

const LEVEL_SEGMENTS: Record<BatteryLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  unknown: 0,
};

export function describeBattery(
  info: BatteryInfo | null,
  quality: TelemetryQuality,
  ageMs: number | null,
): BatteryDisplay {
  const voltage = info?.voltage ?? null;
  const voltageText = voltage === null ? null : `${formatNumber(voltage, 1)} V`;
  const level: BatteryLevel = info?.level ?? 'unknown';

  if (quality === 'fresh' && voltageText && (level === 'low' || level === 'medium' || level === 'high')) {
    const state: StateDisplay =
      level === 'high'
        ? { label: 'Bem carregada', tone: 'ok', glyph: 'check' }
        : level === 'medium'
          ? { label: 'Carga intermediária', tone: 'warn', glyph: 'alert' }
          : { label: 'Carga baixa', tone: 'danger', glyph: 'alert' };
    const message =
      level === 'high'
        ? 'Tensão compatível com carga elevada.'
        : level === 'medium'
          ? 'Há carga disponível, mas o conjunto não está plenamente carregado.'
          : 'Carga baixa — recomenda-se recarregar antes de uma operação longa.';
    return {
      voltageValue: voltage,
      level,
      segments: LEVEL_SEGMENTS[level],
      state,
      message,
    };
  }

  if (quality === 'stale') {
    return {
      voltageValue: null,
      level: 'unknown',
      segments: 0,
      state: { label: 'Leitura desatualizada', tone: 'warn', glyph: 'wait' },
      message: voltageText
        ? `Última leitura: ${voltageText} (${formatAge(ageMs)}).`
        : `Sem leitura de tensão (${formatAge(ageMs)}).`,
    };
  }

  if (quality === 'invalid') {
    const outOfRange = info?.reason === 'out_of_range';
    return {
      voltageValue: null,
      level: 'unknown',
      segments: 0,
      state: { label: 'Sem leitura', tone: 'danger', glyph: 'error' },
      message:
        outOfRange && voltageText
          ? `Leitura inválida: tensão recebida ${voltageText}, fora da faixa plausível para o conjunto.`
          : 'Leitura inválida de tensão recebida do driver.',
    };
  }

  if (quality === 'fresh') {
    return {
      voltageValue: null,
      level: 'unknown',
      segments: 0,
      state: { label: 'Sem classificação', tone: 'neutral', glyph: 'minus' },
      message: 'Aguardando uma leitura válida de tensão.',
    };
  }

  return {
    voltageValue: null,
    level: 'unknown',
    segments: 0,
    state: { label: 'Sem leitura', tone: 'neutral', glyph: 'minus' },
    message: 'Aguardando dados de tensão do driver P2OS.',
  };
}

export function deriveTelemetryView(
  telemetry: TelemetryMessage | null,
  receivedAt: number,
  now: number,
): TelemetryView {
  const timeouts = messageTimeouts(telemetry);

  const batteryInfo = telemetry?.battery ?? null;
  const batteryAge = batteryInfo ? liveAgeMs(batteryInfo.age_ms, receivedAt, now) : null;
  const batteryQuality: TelemetryQuality = batteryInfo
    ? effectiveQuality(batteryInfo.quality, batteryAge, timeouts.battery)
    : 'unavailable';

  const odometry = telemetry?.odometry ?? null;
  const odomAge = odometry ? liveAgeMs(odometry.age_ms, receivedAt, now) : null;
  const odomQuality: TelemetryQuality = odometry
    ? effectiveQuality(odometry.quality, odomAge, timeouts.odom)
    : 'unavailable';
  const odomFresh = odomQuality === 'fresh' && odometry !== null;
  const orientation = odomFresh ? odometry.orientation : null;
  const estimatedHeading = Boolean(orientation && !orientation.reliable);
  const heading = orientation ? normalizeDegrees(orientation.yaw) : null;

  const sonarInfo = telemetry?.sonar_info ?? null;
  const sonarAge = sonarInfo ? liveAgeMs(sonarInfo.age_ms, receivedAt, now) : null;
  const sonarQuality: TelemetryQuality = sonarInfo
    ? effectiveQuality(sonarInfo.quality, sonarAge, timeouts.sonar)
    : 'unavailable';

  const driverTelemetry = Boolean(telemetry?.driver_connected);
  const panelNote = !telemetry
    ? 'Aguardando a primeira leitura de telemetria'
    : !driverTelemetry
      ? 'Aguardando o driver P2OS para receber leituras'
      : 'Tensão do conjunto, odometria e sonares';

  let notice: { tone: Tone; text: string } | null = null;
  if (telemetry && odomQuality === 'stale') {
    notice = {
      tone: 'warn',
      text: `Odometria desatualizada (${formatAge(odomAge)}). Velocidades, posição e orientação foram ocultadas.`,
    };
  } else if (telemetry && odomQuality === 'invalid') {
    notice = {
      tone: 'danger',
      text: 'Odometria inválida recebida do driver. Velocidades, posição e orientação foram ocultadas.',
    };
  } else if (telemetry && driverTelemetry && odomQuality === 'unavailable') {
    notice = {
      tone: 'warn',
      text: 'Odometria indisponível; aguardando o tópico /odom.',
    };
  } else if (odomFresh && orientation && !orientation.reliable) {
    notice = {
      tone: 'warn',
      text: 'O yaw medido ficou estático durante a rotação; a orientação exibida é estimada pela integração de angular.z.',
    };
  }

  return {
    battery: {
      info: batteryInfo,
      quality: batteryQuality,
      ageMs: batteryAge,
      display: describeBattery(batteryInfo, batteryQuality, batteryAge),
    },
    odometry: {
      info: odometry,
      quality: odomQuality,
      ageMs: odomAge,
      fresh: odomFresh,
      linear: odomFresh ? odometry.linear_velocity : null,
      angular: odomFresh ? odometry.angular_velocity : null,
      pose: odomFresh ? { x: odometry.pose.x, y: odometry.pose.y } : null,
      orientation,
      heading,
      estimatedHeading,
      notice,
    },
    sonar: {
      info: sonarInfo,
      quality: sonarQuality,
      ageMs: sonarAge,
    },
    driverTelemetry,
    panelNote,
  };
}

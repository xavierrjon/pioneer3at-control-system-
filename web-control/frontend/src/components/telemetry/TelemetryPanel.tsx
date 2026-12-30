import { useEffect, useState } from 'react';
import type {
  BatteryInfo,
  BatteryLevel,
  TelemetryMessage,
  TelemetryQuality,
} from '../../types/robot';
import { formatNumber, normalizeDegrees } from '../../lib/format';
import { effectiveQuality, formatAge, liveAgeMs, messageTimeouts } from '../../lib/telemetry';
import type { StateDisplay, Tone } from '../../lib/status';
import { StateIcon } from '../status/StateIcon';
import { HeadingIndicator } from './HeadingIndicator';
import { SonarBank } from './SonarBank';

interface Props {
  telemetry: TelemetryMessage | null;
  receivedAt: number;
  alertThreshold: number | null;
}

interface BatteryDisplay {
  voltageValue: number | null;
  level: BatteryLevel;
  segments: number;
  state: StateDisplay;
  message: string;
}

const LEVEL_SEGMENTS: Record<BatteryLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  unknown: 0,
};

function describeBattery(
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
          ? { label: 'Carga média', tone: 'warn', glyph: 'alert' }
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
      state: {
        label: outOfRange ? 'Fora da faixa esperada' : 'Leitura inválida',
        tone: 'danger',
        glyph: 'error',
      },
      message:
        outOfRange && voltageText
          ? `Tensão recebida: ${voltageText} — fora da faixa plausível para o conjunto.`
          : 'Valor de tensão inválido recebido do driver.',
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

export function TelemetryPanel({ telemetry, receivedAt, alertThreshold }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
  }, [receivedAt]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  const timeouts = messageTimeouts(telemetry);

  const batteryInfo = telemetry?.battery ?? null;
  const batteryAge = batteryInfo ? liveAgeMs(batteryInfo.age_ms, receivedAt, now) : null;
  const batteryQuality: TelemetryQuality = batteryInfo
    ? effectiveQuality(batteryInfo.quality, batteryAge, timeouts.battery)
    : 'unavailable';
  const batteryDisplay = describeBattery(batteryInfo, batteryQuality, batteryAge);

  const odometry = telemetry?.odometry ?? null;
  const odomAge = odometry ? liveAgeMs(odometry.age_ms, receivedAt, now) : null;
  const odomQuality: TelemetryQuality = odometry
    ? effectiveQuality(odometry.quality, odomAge, timeouts.odom)
    : 'unavailable';
  const odomFresh = odomQuality === 'fresh' && odometry !== null;
  const linear = odomFresh ? odometry.linear_velocity : null;
  const angular = odomFresh ? odometry.angular_velocity : null;
  const pose = odomFresh ? odometry.pose : null;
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

  let odomNotice: { tone: Tone; text: string } | null = null;
  if (telemetry && odomQuality === 'stale') {
    odomNotice = {
      tone: 'warn',
      text: `Odometria desatualizada (${formatAge(odomAge)}). Velocidades, posição e orientação foram ocultadas.`,
    };
  } else if (telemetry && odomQuality === 'invalid') {
    odomNotice = {
      tone: 'danger',
      text: 'Odometria inválida recebida do driver. Velocidades, posição e orientação foram ocultadas.',
    };
  } else if (telemetry && driverTelemetry && odomQuality === 'unavailable') {
    odomNotice = {
      tone: 'warn',
      text: 'Odometria indisponível; aguardando o tópico /odom.',
    };
  } else if (odomFresh && orientation && !orientation.reliable) {
    odomNotice = {
      tone: 'warn',
      text: 'O yaw medido ficou estático durante a rotação; a orientação exibida é estimada pela integração de angular.z.',
    };
  }

  const numberOrDash = (value: number | null, digits = 2) =>
    value === null ? '—' : formatNumber(value, digits);

  return (
    <section className="panel telemetry-panel" aria-labelledby="telemetry-title">
      <div className="panel__header">
        <div>
          <h2 id="telemetry-title" className="panel__title">
            Telemetria
          </h2>
          <p className="panel__note">{panelNote}</p>
        </div>
      </div>

      <dl className="telemetry-overview">
        <div className={`readout readout--battery readout--battery-${batteryQuality}`}>
          <dt className="readout__label">Bateria</dt>
          <dd className="readout__body battery-card__body">
            <div className="battery-card__top">
              <p
                className={`readout__figure battery-card__voltage${
                  batteryDisplay.voltageValue === null ? ' readout__figure--empty' : ''
                }`}
              >
                {batteryDisplay.voltageValue !== null ? (
                  <>
                    {formatNumber(batteryDisplay.voltageValue, 1)} <span className="readout__unit">V</span>
                  </>
                ) : (
                  '—'
                )}
              </p>
              <div className="battery-card__level">
                <span
                  className={`battery-gauge battery-gauge--${batteryDisplay.level} battery-gauge--${batteryQuality}`}
                  role="img"
                  aria-label={`Nível qualitativo da bateria: ${batteryDisplay.state.label}`}
                >
                  {[1, 2, 3].map((segment) => (
                    <span
                      key={segment}
                      className={`battery-gauge__segment${
                        segment <= batteryDisplay.segments ? ' battery-gauge__segment--on' : ''
                      }`}
                    />
                  ))}
                  <span className="battery-gauge__cap" aria-hidden="true" />
                </span>
                <p className={`state state--${batteryDisplay.state.tone} readout__state`}>
                  <StateIcon glyph={batteryDisplay.state.glyph} />
                  {batteryDisplay.state.label}
                </p>
              </div>
            </div>
            <p className="battery-card__message">{batteryDisplay.message}</p>
            <p className="battery-card__meta">
              Classificação qualitativa por tensão do conjunto; não representa porcentagem de carga.
            </p>
          </dd>
        </div>

        <div className="readout">
          <dt className="readout__label">Velocidade linear</dt>
          <dd className="readout__body">
            <p className="readout__value">
              {numberOrDash(linear)} <span className="readout__unit">m/s</span>
            </p>
          </dd>
        </div>

        <div className="readout">
          <dt className="readout__label">Velocidade angular</dt>
          <dd className="readout__body">
            <p className="readout__value">
              {numberOrDash(angular)} <span className="readout__unit">rad/s</span>
            </p>
          </dd>
        </div>

        <div className="readout readout--heading">
          <dt className="readout__label">
            Orientação
            {estimatedHeading && <span className="readout__tag">estimada</span>}
          </dt>
          <dd className="readout__body readout__body--heading">
            <p className="readout__value">{heading === null ? '—' : `${formatNumber(heading, 1)}°`}</p>
            <HeadingIndicator degrees={heading} estimated={estimatedHeading} />
          </dd>
        </div>

        <div className="readout">
          <dt className="readout__label">Posição X</dt>
          <dd className="readout__body">
            <p className="readout__value">
              {numberOrDash(pose ? pose.x : null)} <span className="readout__unit">m</span>
            </p>
          </dd>
        </div>

        <div className="readout">
          <dt className="readout__label">Posição Y</dt>
          <dd className="readout__body">
            <p className="readout__value">
              {numberOrDash(pose ? pose.y : null)} <span className="readout__unit">m</span>
            </p>
          </dd>
        </div>
      </dl>

      {odomNotice && (
        <p className={`telemetry-notice telemetry-notice--${odomNotice.tone}`} role="status">
          {odomNotice.text}
        </p>
      )}

      <SonarBank
        sonarInfo={sonarInfo}
        quality={sonarQuality}
        ageMs={sonarAge}
        alertThreshold={alertThreshold}
      />
    </section>
  );
}

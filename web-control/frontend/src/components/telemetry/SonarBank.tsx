import type { CSSProperties } from 'react';
import type { SonarInfo, SonarSensor, SonarSensorState } from '../../types/robot';
import { formatNumber } from '../../lib/format';
import { formatAge, SONAR_COUNT, SONAR_MAX_RANGE } from '../../lib/telemetry';

const SONAR_NO_RETURN = 4.9; // P2OS reports 5.0 m when no echo is received.

interface Props {
  sonarInfo: SonarInfo | null;
  quality: SonarInfo['quality'];
  ageMs: number | null;
  alertThreshold: number | null;
}

interface Reading {
  index: number;
  state: SonarSensorState;
  raw: number | null;
  height: number;
  alert: boolean;
  display: string;
  spoken: string;
}

function unavailableSensors(): SonarSensor[] {
  return Array.from({ length: SONAR_COUNT }, (_, index) => ({
    index,
    range: null,
    state: 'unavailable' as const,
  }));
}

export function SonarBank({ sonarInfo, quality, ageMs, alertThreshold }: Props) {
  const sensors = sonarInfo?.sensors?.length === SONAR_COUNT ? sonarInfo.sensors : unavailableSensors();

  const readings: Reading[] = sensors.map((sensor) => {
    let state: SonarSensorState = sensor.state;
    if (quality === 'stale') state = 'stale';
    else if (quality === 'unavailable') state = 'unavailable';
    else if (quality === 'invalid') state = 'invalid';
    const raw = sensor.range;

    if (state === 'no_reading') {
      return {
        index: sensor.index,
        state,
        raw: null,
        height: 0,
        alert: false,
        display: '—',
        spoken: 'sem leitura',
      };
    }
    if (state === 'no_echo') {
      return {
        index: sensor.index,
        state,
        raw,
        height: 0,
        alert: false,
        display: '5+',
        spoken: 'sem eco, 5 metros ou mais',
      };
    }
    if (state === 'invalid') {
      return {
        index: sensor.index,
        state,
        raw: null,
        height: 0,
        alert: false,
        display: '!',
        spoken: 'leitura inválida',
      };
    }
    if (state === 'stale') {
      return {
        index: sensor.index,
        state,
        raw: null,
        height: 0,
        alert: false,
        display: '—',
        spoken: 'leitura desatualizada',
      };
    }
    if (state === 'unavailable') {
      return {
        index: sensor.index,
        state,
        raw: null,
        height: 0,
        alert: false,
        display: '—',
        spoken: 'dados indisponíveis',
      };
    }
    if (raw === null || !Number.isFinite(raw) || raw <= 0 || raw >= SONAR_NO_RETURN) {
      return {
        index: sensor.index,
        state: 'no_reading',
        raw: null,
        height: 0,
        alert: false,
        display: '—',
        spoken: 'sem leitura',
      };
    }
    const alert = alertThreshold !== null && raw <= alertThreshold;
    return {
      index: sensor.index,
      state: 'valid',
      raw,
      height: Math.min(100, Math.max(2, (raw / SONAR_MAX_RANGE) * 100)),
      alert,
      display: formatNumber(raw, 2),
      spoken: `${formatNumber(raw, 2)} metros${alert ? ', dentro da distância de alerta' : ''}`,
    };
  });

  const count = (state: SonarSensorState) => readings.filter((reading) => reading.state === state).length;
  const validCount = count('valid');
  const noEchoCount = count('no_echo');
  const missingCount = count('no_reading');
  const invalidCount = count('invalid');
  const staleCount = count('stale');
  const unavailableCount = count('unavailable');

  let summary: string;
  if (quality === 'unavailable') {
    summary = 'Sonares indisponíveis · aguardando o driver P2OS';
  } else if (quality === 'stale') {
    summary = `Dados desatualizados (${formatAge(ageMs)}) · ${staleCount} sensores sem leitura atual`;
  } else {
    const parts = [
      `${validCount} válidos`,
      `${noEchoCount} sem eco`,
      `${missingCount} sem leitura`,
    ];
    if (invalidCount > 0) parts.push(`${invalidCount} inválidos`);
    if (staleCount > 0) parts.push(`${staleCount} desatualizados`);
    if (unavailableCount > 0) parts.push(`${unavailableCount} indisponíveis`);
    summary = parts.join(' · ');
  }

  const frontSensors = readings.slice(0, 8);
  const rearSensors = [...readings.slice(8, 16)].reverse();

  const renderRow = (items: Reading[], row: 'front' | 'rear') => (
    <div className={`sonar-row sonar-row--${row}`}>
      <div className="sonar-row__header">
        <span className="sonar-row__title">{row === 'front' ? 'Frente' : 'Traseira'}</span>
        <span className="sonar-row__order">
          {row === 'front' ? 'sensores 0–7 · esquerda → direita' : 'sensores 15–8 · esquerda → direita'}
        </span>
      </div>
      <ol
        className="sonar-grid"
        aria-label={
          row === 'front'
            ? 'Sonares frontais, da esquerda para a direita'
            : 'Sonares traseiros, da esquerda para a direita'
        }
      >
        {items.map((reading) => {
          const thresholdStyle =
            alertThreshold === null
              ? undefined
              : ({
                  '--sonar-limit': `${(Math.min(alertThreshold, SONAR_MAX_RANGE) / SONAR_MAX_RANGE) * 100}%`,
                } as CSSProperties);
          return (
            <li
              key={reading.index}
              className={`sonar-cell sonar-cell--${reading.state}${reading.alert ? ' sonar-cell--alert' : ''}`}
              aria-label={`Sensor ${reading.index}: ${reading.spoken}`}
              title={`Sensor ${reading.index}: ${reading.spoken}`}
            >
              <span className="sonar-cell__index" aria-hidden="true">
                {String(reading.index).padStart(2, '0')}
              </span>
              <span className="sonar-cell__rail" aria-hidden="true" style={thresholdStyle}>
                {alertThreshold !== null && quality === 'fresh' && reading.state === 'valid' && (
                  <span className="sonar-cell__limit" />
                )}
                {reading.state === 'valid' && (
                  <span className="sonar-cell__fill" style={{ height: `${reading.height}%` }} />
                )}
              </span>
              <span className="sonar-cell__value" aria-hidden="true">
                {reading.display}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );

  return (
    <div className="sonar">
      <div className="sonar__header">
        <div>
          <div className="sonar__heading">
            <h3 className="telemetry-subtitle">Sonares</h3>
            <span className="sonar__unit">distância em metros · 16 canais</span>
          </div>
          <p className="sonar__summary">{summary}</p>
        </div>
        <ul className="sonar-legend" aria-label="Legenda dos sonares">
          {alertThreshold !== null && (
            <li>
              <span className="sonar-legend__swatch sonar-legend__swatch--alert" aria-hidden="true" />
              ≤ {formatNumber(alertThreshold)} m
            </li>
          )}
          <li>
            <span className="sonar-legend__swatch sonar-legend__swatch--valid" aria-hidden="true" />
            Válida
          </li>
          <li>
            <span className="sonar-legend__swatch sonar-legend__swatch--noecho" aria-hidden="true" />
            Sem eco
          </li>
          <li>
            <span className="sonar-legend__swatch sonar-legend__swatch--missing" aria-hidden="true" />
            Sem leitura
          </li>
          <li>
            <span className="sonar-legend__swatch sonar-legend__swatch--invalid" aria-hidden="true" />
            Inválida
          </li>
          <li>
            <span className="sonar-legend__swatch sonar-legend__swatch--stale" aria-hidden="true" />
            Desatualizada
          </li>
          <li>
            <span className="sonar-legend__swatch sonar-legend__swatch--unavailable" aria-hidden="true" />
            Indisponível
          </li>
        </ul>
      </div>

      <div className="sonar-map" aria-label="Disposição física dos sonares: frente acima, traseira abaixo">
        {renderRow(frontSensors, 'front')}
        <div className="sonar-map__chassis" aria-hidden="true" />
        {renderRow(rearSensors, 'rear')}
      </div>
    </div>
  );
}

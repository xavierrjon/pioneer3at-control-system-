import type { SonarInfo, TelemetryQuality } from '../../types/robot';
import { formatNumber } from '../../lib/format';
import { buildSonarReadings, SONAR_POSES, summarizeSonar, type SonarReading } from '../../lib/sonar';
import { SONAR_COUNT } from '../../lib/telemetry';

interface Props {
  sonarInfo: SonarInfo | null;
  quality: TelemetryQuality;
  ageMs: number | null;
  alertThreshold: number | null;
  variant?: 'desktop' | 'mobile';
}

const CENTER = 280;
const NODE_RADIUS = 214;

function nodePosition(reading: SonarReading): { x: number; y: number; ux: number; uy: number } {
  const pose = SONAR_POSES[reading.index] ?? { x: 1, y: 0, angle: 0 };
  // Bearing derived from the physical P3AT sonar pose (x front, y left).
  const bearing = Math.atan2(pose.y, pose.x);
  const ux = -Math.sin(bearing);
  const uy = -Math.cos(bearing);
  return {
    x: CENTER + ux * NODE_RADIUS,
    y: CENTER + uy * NODE_RADIUS,
    ux,
    uy,
  };
}

function SensorNode({ reading, alertThreshold }: { reading: SonarReading; alertThreshold: number | null }) {
  const { x, y, ux, uy } = nodePosition(reading);
  const near = reading.near && alertThreshold !== null;
  const stateClass = reading.state === 'valid' && near ? 'near' : reading.state;
  const classNames = ['sonar-node', `sonar-node--${stateClass}`];
  if (reading.state === 'valid') classNames.push('sonar-node--valid');

  const rayLength =
    reading.state === 'valid' && reading.raw !== null
      ? 16 + Math.min(1, Math.max(0, reading.raw / 5)) * 48
      : 0;
  const rayStartX = x + ux * 25;
  const rayStartY = y + uy * 25;
  const rayEndX = x + ux * (25 + rayLength);
  const rayEndY = y + uy * (25 + rayLength);

  return (
    <g
      className={classNames.join(' ')}
      role="img"
      aria-label={`Sensor ${reading.index}: ${reading.spoken}`}
      data-sensor={reading.index}
      data-state={reading.state}
      data-near={near ? 'true' : 'false'}
    >
      <title>{`Sensor ${reading.index}: ${reading.spoken}`}</title>
      {rayLength > 0 && (
        <line
          className="sonar-node__ray"
          x1={rayStartX}
          y1={rayStartY}
          x2={rayEndX}
          y2={rayEndY}
        />
      )}
      <circle className="sonar-node__circle" cx={x} cy={y} r="21" />
      <text className="sonar-node__index" x={x} y={y - 5} textAnchor="middle">
        {String(reading.index).padStart(2, '0')}
      </text>
      <text className="sonar-node__value" x={x} y={y + 10} textAnchor="middle">
        {reading.display}
      </text>
    </g>
  );
}

export function SonarRadar({
  sonarInfo,
  quality,
  ageMs,
  alertThreshold,
  variant = 'desktop',
}: Props) {
  const { readings, counts } = buildSonarReadings(sonarInfo, quality, alertThreshold);
  const summary = summarizeSonar(quality, ageMs, counts);
  const readingsForDisplay = readings.length === SONAR_COUNT ? readings : [];
  const threshold = alertThreshold !== null && alertThreshold > 0 ? alertThreshold : null;
  const nearCount = threshold !== null ? counts.near : 0;

  return (
    <div className={`sonar-radar sonar-radar--${variant}`}>
      <div className="sonar-radar__header">
        <div>
          <div className="sonar-radar__heading">
            <h3 className="sonar-radar__title">Sonares</h3>
            <span className="sonar-radar__unit">16 canais · metros</span>
          </div>
          <p className="sonar-radar__summary">{summary}</p>
        </div>
        {nearCount > 0 && (
          <span className="sonar-radar__alert-badge" role="status">
            {nearCount} próximo{nearCount > 1 ? 's' : ''}
          </span>
        )}
      </div>

      <div className="sonar-radar__stage">
        <svg
          className="sonar-radar__svg"
          viewBox="0 0 560 560"
          role="group"
          aria-label="Mapa circular dos 16 sonares ao redor do Pioneer 3-AT"
        >
          <defs>
            <radialGradient id="sonar-radar-bg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(63, 140, 255, 0.10)" />
              <stop offset="62%" stopColor="rgba(63, 140, 255, 0.03)" />
              <stop offset="100%" stopColor="rgba(63, 140, 255, 0)" />
            </radialGradient>
            <linearGradient id="sonar-robot-body" x1="0" y1="0" x2="0.8" y2="1">
              <stop offset="0" stopColor="#c83238" />
              <stop offset="0.55" stopColor="#a5242a" />
              <stop offset="1" stopColor="#70161b" />
            </linearGradient>
          </defs>

          <circle cx={CENTER} cy={CENTER} r="258" className="sonar-radar__halo" />
          <circle cx={CENTER} cy={CENTER} r="214" className="sonar-radar__ring sonar-radar__ring--outer" />
          <circle cx={CENTER} cy={CENTER} r="156" className="sonar-radar__ring" />
          <circle cx={CENTER} cy={CENTER} r="98" className="sonar-radar__ring" />
          <circle cx={CENTER} cy={CENTER} r="214" fill="url(#sonar-radar-bg)" />
          {Array.from({ length: 8 }, (_, index) => {
            const angle = (index * Math.PI) / 4;
            return (
              <line
                key={index}
                className="sonar-radar__spoke"
                x1={CENTER}
                y1={CENTER}
                x2={CENTER + Math.sin(angle) * 214}
                y2={CENTER - Math.cos(angle) * 214}
              />
            );
          })}
          {threshold !== null && (
            <circle
              className="sonar-radar__threshold"
              cx={CENTER}
              cy={CENTER}
              r={Math.min(214, Math.max(42, (threshold / 5) * 214))}
            />
          )}

          <g className="sonar-robot-top" aria-hidden="true">
            <rect x="238" y="236" width="14" height="26" rx="5" className="sonar-robot-top__wheel" />
            <rect x="308" y="236" width="14" height="26" rx="5" className="sonar-robot-top__wheel" />
            <rect x="238" y="298" width="14" height="26" rx="5" className="sonar-robot-top__wheel" />
            <rect x="308" y="298" width="14" height="26" rx="5" className="sonar-robot-top__wheel" />
            <rect x="248" y="226" width="64" height="108" rx="15" className="sonar-robot-top__body" />
            <rect x="258" y="238" width="44" height="78" rx="10" className="sonar-robot-top__deck" />
            <path d="M280 214 L266 238 H294 Z" className="sonar-robot-top__nose" />
            <circle cx="280" cy="264" r="8" className="sonar-robot-top__sensor" />
            <circle cx="280" cy="302" r="5" className="sonar-robot-top__sensor" />
          </g>

          <text x={CENTER} y="24" textAnchor="middle" className="sonar-radar__axis">
            FRENTE
          </text>
          <text x={CENTER} y="548" textAnchor="middle" className="sonar-radar__axis">
            TRÁS
          </text>

          {readingsForDisplay.map((reading) => (
            <SensorNode key={reading.index} reading={reading} alertThreshold={threshold} />
          ))}
        </svg>
      </div>

      <ul className="sonar-legend" aria-label="Legenda dos sonares">
        {threshold !== null && (
          <li>
            <span className="sonar-legend__swatch sonar-legend__swatch--near" aria-hidden="true" />
            ≤ {formatNumber(threshold)} m (próximo)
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

      <ul className="sr-only" aria-label="Leituras dos 16 sonares">
        {readings.map((reading) => (
          <li key={reading.index}>
            Sensor {reading.index}: {reading.spoken}
          </li>
        ))}
      </ul>
    </div>
  );
}

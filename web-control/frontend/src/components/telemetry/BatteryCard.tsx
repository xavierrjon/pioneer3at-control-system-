import type { TelemetryView } from '../../lib/telemetryView';
import { formatNumber } from '../../lib/format';
import { formatAge } from '../../lib/telemetry';
import { StateIcon } from '../status/StateIcon';

interface Props {
  battery: TelemetryView['battery'];
}

function qualityLabel(quality: string): string {
  switch (quality) {
    case 'fresh': return 'fresca';
    case 'stale': return 'desatualizada';
    case 'invalid': return 'inválida';
    default: return 'indisponível';
  }
}

export function BatteryCard({ battery }: Props) {
  const { display, quality, ageMs } = battery;
  return (
    <div className={`telemetry-card telemetry-card--battery battery-card battery-card--${quality}`}>
      <div className="telemetry-card__head">
        <span className="telemetry-card__label">Bateria</span>
        <span className={`state state--${display.state.tone}`}>
          <StateIcon glyph={display.state.glyph} />
          {display.state.label}
        </span>
      </div>

      <div className="battery-card__top">
        <p className={`battery-card__voltage${display.voltageValue === null ? ' battery-card__voltage--empty' : ''}`}>
          {display.voltageValue !== null ? (
            <>
              {formatNumber(display.voltageValue, 1)} <span className="battery-card__unit">V</span>
            </>
          ) : (
            '—'
          )}
        </p>
        <span
          className={`battery-gauge battery-gauge--${display.level} battery-gauge--${quality}`}
          role="img"
          aria-label={`Nível qualitativo da bateria: ${display.state.label}`}
        >
          {[1, 2, 3].map((segment) => (
            <span
              key={segment}
              className={`battery-gauge__segment${
                segment <= display.segments ? ' battery-gauge__segment--on' : ''
              }`}
            />
          ))}
          <span className="battery-gauge__cap" aria-hidden="true" />
        </span>
      </div>

      <p className="battery-card__message">{display.message}</p>
      <p className="battery-card__meta">
        Leitura {qualityLabel(quality)} · {formatAge(ageMs)}. <span className="battery-card__meta-note">Tensão do conjunto (não é % de carga).</span>
      </p>
    </div>
  );
}

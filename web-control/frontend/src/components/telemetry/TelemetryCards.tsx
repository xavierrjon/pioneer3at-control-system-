import type { TelemetryView } from '../../lib/telemetryView';
import { formatNumber } from '../../lib/format';
import { formatAge } from '../../lib/telemetry';
import { HeadingIndicator } from './HeadingIndicator';
import { BatteryCard } from './BatteryCard';

interface Props {
  view: TelemetryView;
  variant?: 'desktop' | 'mobile';
}

function numberOrDash(value: number | null, digits = 2): string {
  return value === null ? '—' : formatNumber(value, digits);
}

function qualityLabel(quality: string): string {
  switch (quality) {
    case 'fresh': return 'fresca';
    case 'stale': return 'desatualizada';
    case 'invalid': return 'inválida';
    default: return 'indisponível';
  }
}

export function TelemetryCards({ view, variant = 'desktop' }: Props) {
  const odom = view.odometry;
  const pose = odom.pose;
  const heading = odom.heading;
  const notice = odom.notice;
  const odomMeta = `Odometria ${qualityLabel(odom.quality)} · ${formatAge(odom.ageMs)}`;

  return (
    <div className={`telemetry-cards telemetry-cards--${variant}`}>
      {notice && (
        <p className={`odom-notice odom-notice--${notice.tone}`} role="status">
          {notice.text}
        </p>
      )}
      <div className="telemetry-meta" aria-label={odomMeta}>
        <span className={`telemetry-meta__dot telemetry-meta__dot--${odom.quality}`} aria-hidden="true" />
        <span>{odomMeta}</span>
      </div>

      <div className="telemetry-card telemetry-card--metric">
        <span className="telemetry-card__label">Velocidade linear</span>
        <p className="telemetry-card__value">
          {numberOrDash(odom.linear)} <span className="telemetry-card__unit">m/s</span>
        </p>
      </div>

      <div className="telemetry-card telemetry-card--metric">
        <span className="telemetry-card__label">Velocidade angular</span>
        <p className="telemetry-card__value">
          {numberOrDash(odom.angular)} <span className="telemetry-card__unit">rad/s</span>
        </p>
      </div>

      <div className="telemetry-card telemetry-card--metric">
        <span className="telemetry-card__label">Posição X</span>
        <p className="telemetry-card__value">
          {numberOrDash(pose ? pose.x : null)} <span className="telemetry-card__unit">m</span>
        </p>
      </div>

      <div className="telemetry-card telemetry-card--metric">
        <span className="telemetry-card__label">Posição Y</span>
        <p className="telemetry-card__value">
          {numberOrDash(pose ? pose.y : null)} <span className="telemetry-card__unit">m</span>
        </p>
      </div>

      <div className="telemetry-card telemetry-card--orientation">
        <div className="telemetry-card__head">
          <span className="telemetry-card__label">Orientação</span>
          {odom.estimatedHeading && <span className="tag">estimada</span>}
        </div>
        <div className="orientation-card__body">
          <p className="telemetry-card__value">
            {heading === null ? '—' : `${formatNumber(heading, 1)}°`}
          </p>
          <HeadingIndicator degrees={heading} estimated={odom.estimatedHeading} />
        </div>
      </div>

      <BatteryCard battery={view.battery} />
    </div>
  );
}

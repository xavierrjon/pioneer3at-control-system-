import type { CSSProperties } from 'react';
import { formatNumber } from '../../lib/format';

interface Props {
  linearSpeed: number;
  angularSpeed: number;
  maxLinear: number | null;
  maxAngular: number | null;
  setLinearSpeed: (value: number) => void;
  setAngularSpeed: (value: number) => void;
}

export function VelocityControls({
  linearSpeed,
  angularSpeed,
  maxLinear,
  maxAngular,
  setLinearSpeed,
  setAngularSpeed,
}: Props) {
  const linearValue = maxLinear === null ? linearSpeed : Math.min(linearSpeed, maxLinear);
  const angularValue = maxAngular === null ? angularSpeed : Math.min(angularSpeed, maxAngular);

  const linearProgress =
    maxLinear === null ? 0 : Math.min(100, Math.max(0, ((linearValue - 0.01) / (maxLinear - 0.01)) * 100));
  const angularProgress =
    maxAngular === null ? 0 : Math.min(100, Math.max(0, ((angularValue - 0.01) / (maxAngular - 0.01)) * 100));

  return (
    <div className="velocity-controls" aria-label="Velocidades de movimento">
      <div className="speed-control">
        <div className="speed-control__head">
          <label htmlFor="linear-speed" className="speed-control__label">
            Velocidade linear
          </label>
          <output htmlFor="linear-speed" className="speed-control__value">
            {formatNumber(linearValue)} <span className="speed-control__unit">m/s</span>
          </output>
        </div>
        <input
          id="linear-speed"
          type="range"
          className="range"
          min={0.01}
          max={maxLinear ?? 0.4}
          step={0.01}
          value={linearValue}
          disabled={maxLinear === null}
          aria-valuetext={`${formatNumber(linearValue)} metros por segundo`}
          onChange={(event) => setLinearSpeed(Number(event.target.value))}
          style={{ '--range-progress': `${linearProgress}%` } as CSSProperties}
        />
        <div className="speed-control__scale">
          <span>0,01</span>
          <span>{maxLinear === null ? 'Aguardando limite' : `Máx. ${formatNumber(maxLinear)} m/s`}</span>
        </div>
      </div>

      <div className="speed-control">
        <div className="speed-control__head">
          <label htmlFor="angular-speed" className="speed-control__label">
            Velocidade angular
          </label>
          <output htmlFor="angular-speed" className="speed-control__value">
            {formatNumber(angularValue)} <span className="speed-control__unit">rad/s</span>
          </output>
        </div>
        <input
          id="angular-speed"
          type="range"
          className="range"
          min={0.01}
          max={maxAngular ?? 0.8}
          step={0.01}
          value={angularValue}
          disabled={maxAngular === null}
          aria-valuetext={`${formatNumber(angularValue)} radianos por segundo`}
          onChange={(event) => setAngularSpeed(Number(event.target.value))}
          style={{ '--range-progress': `${angularProgress}%` } as CSSProperties}
        />
        <div className="speed-control__scale">
          <span>0,01</span>
          <span>{maxAngular === null ? 'Aguardando limite' : `Máx. ${formatNumber(maxAngular)} rad/s`}</span>
        </div>
      </div>
    </div>
  );
}

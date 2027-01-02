import { Gauge, LockKeyhole, RotateCw } from 'lucide-react';
import type { Readiness } from '../../lib/readiness';
import { DIRECTION_LABELS } from '../../lib/status';
import { formatNumber } from '../../lib/format';
import type { Direction, Status } from '../../types/robot';
import { SpinControls } from '../controls/SpinControls';
import { RobotPhoto } from './RobotPhoto';

interface Props {
  status: Status | null;
  readiness: Readiness;
  canMove: boolean;
  busy: boolean;
  pressedDirection: Direction | null;
  linearSpeed: number;
  angularSpeed: number;
  spinDirection: 'left' | 'right';
  setSpinDirection: (direction: 'left' | 'right') => void;
  spin360: () => void;
  startSpin: (direction: 'left' | 'right') => void;
  stop: () => void;
}

export function RobotHero({
  status,
  readiness,
  canMove,
  busy,
  pressedDirection,
  linearSpeed,
  angularSpeed,
  spinDirection,
  setSpinDirection,
  spin360,
  startSpin,
  stop,
}: Props) {
  const spinActive = Boolean(status?.spin.active);
  const activeDirection = pressedDirection ?? status?.active_direction ?? null;

  let operationalLabel = readiness.title;
  let operationalTone: 'ok' | 'warn' | 'danger' | 'neutral' | 'active' = readiness.tone;
  if (spinActive) {
    operationalLabel = 'Giro de 360° em andamento';
    operationalTone = 'active';
  } else if (activeDirection) {
    operationalLabel = `Movimento ativo: ${DIRECTION_LABELS[activeDirection]}`;
    operationalTone = 'active';
  } else if (readiness.ready) {
    operationalLabel = 'Pronto para mover';
    operationalTone = 'ok';
  }

  const noticeTone = spinActive ? 'accent' : readiness.tone;
  const noticeText = spinActive
    ? 'Giro autônomo em andamento. Cancele o giro para voltar a comandos manuais.'
    : readiness.detail;

  return (
    <section className="panel hero-panel" aria-labelledby="hero-title">
      <div className="panel__header hero-panel__header">
        <div>
          <p className="panel__eyebrow">Estação de operação</p>
          <h2 id="hero-title" className="panel__title">
            Pioneer 3-AT
          </h2>
        </div>
        <span className={`operational-pill operational-pill--${operationalTone}`} role="status" aria-live="polite">
          <span className="operational-pill__dot" aria-hidden="true" />
          {operationalLabel}
        </span>
      </div>

      <div className="hero-stage">
        <div className="hero-stage__glow" aria-hidden="true" />
        <RobotPhoto className="hero-stage__art" />
      </div>

      <div className={`notice notice--${noticeTone} hero-notice`} role="status">
        {spinActive ? (
          <RotateCw className="icon icon--sm" aria-hidden="true" />
        ) : readiness.ready ? (
          <Gauge className="icon icon--sm" aria-hidden="true" />
        ) : (
          <LockKeyhole className="icon icon--sm" aria-hidden="true" />
        )}
        <div>
          <p className="hero-notice__title">{readiness.title}</p>
          <p className="hero-notice__detail">{noticeText}</p>
        </div>
      </div>

      <div className="hero-commands" aria-label="Velocidades comandadas">
        <div className="command-tile">
          <span className="command-tile__label">Linear comandada</span>
          <p className="command-tile__value">
            {formatNumber(linearSpeed)} <span className="command-tile__unit">m/s</span>
          </p>
        </div>
        <div className="command-tile">
          <span className="command-tile__label">Angular comandada</span>
          <p className="command-tile__value">
            {formatNumber(angularSpeed)} <span className="command-tile__unit">rad/s</span>
          </p>
        </div>
      </div>

      <SpinControls
        status={status}
        canMove={canMove}
        busy={busy}
        spinDirection={spinDirection}
        setSpinDirection={setSpinDirection}
        spin360={spin360}
        startSpin={startSpin}
        stop={stop}
        variant="desktop"
      />
    </section>
  );
}

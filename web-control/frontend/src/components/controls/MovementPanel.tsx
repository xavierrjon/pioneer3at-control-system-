import { LockKeyhole, RotateCw, TriangleAlert } from 'lucide-react';
import type { CollisionRisk } from '../../hooks/useCollisionAlert';
import type { Readiness } from '../../lib/readiness';
import type { Direction, Status, TelemetryMessage } from '../../types/robot';
import { DIRECTION_LABELS } from '../../lib/status';
import { CollisionAlert } from '../feedback/CollisionAlert';
import { DirectionPad } from './DirectionPad';
import { VelocityControls } from './VelocityControls';

interface Props {
  status: Status | null;
  telemetry: TelemetryMessage | null;
  readiness: Readiness;
  canMove: boolean;
  busy: boolean;
  pressedDirection: Direction | null;
  linearSpeed: number;
  angularSpeed: number;
  collisionRisk: CollisionRisk | null;
  startHold: (direction: Direction, pointerId?: number) => void;
  endHold: (pointerId?: number) => void;
  stop: () => void;
  setLinearSpeed: (value: number) => void;
  setAngularSpeed: (value: number) => void;
  onOpenSettings: () => void;
}

const TONE_BY_READINESS = {
  ok: 'neutral',
  warn: 'warn',
  danger: 'danger',
  neutral: 'neutral',
} as const;

export function MovementPanel({
  status,
  telemetry,
  readiness,
  canMove,
  busy,
  pressedDirection,
  linearSpeed,
  angularSpeed,
  collisionRisk,
  startHold,
  endHold,
  stop,
  setLinearSpeed,
  setAngularSpeed,
  onOpenSettings,
}: Props) {
  const spinActive = Boolean(status?.spin.active);
  const activeDirection = pressedDirection ?? status?.active_direction ?? null;
  const blockedNotice: { tone: 'neutral' | 'warn' | 'danger' | 'accent'; text: string } | null = spinActive
    ? { tone: 'accent', text: 'Giro de 360° em andamento. Use Parar ou Cancelar giro para interromper.' }
    : readiness.ready
      ? null
      : { tone: TONE_BY_READINESS[readiness.tone], text: readiness.detail };

  let motionLabel = 'Parado · pronto';
  let motionTone: 'ready' | 'active' | 'blocked' = 'ready';
  if (spinActive) {
    motionLabel = 'Giro autônomo em andamento';
    motionTone = 'active';
  } else if (activeDirection) {
    motionLabel = `Movimento ativo: ${DIRECTION_LABELS[activeDirection]}`;
    motionTone = 'active';
  } else if (!canMove) {
    motionLabel = 'Movimento bloqueado';
    motionTone = 'blocked';
  }

  const stallInfo = telemetry?.stall_info ?? null;
  const stallLabel =
    stallInfo?.quality === 'fresh'
      ? [stallInfo.left ? 'roda esquerda' : null, stallInfo.right ? 'roda direita' : null]
          .filter(Boolean)
          .join(' e ')
      : '';

  return (
    <section className="panel movement-panel" aria-labelledby="movement-title">
      <div className="panel__header">
        <div>
          <p className="panel__eyebrow">Controle manual</p>
          <h2 id="movement-title" className="panel__title">
            Movimentação
          </h2>
          <p className="panel__note">Pressione e segure uma direção. Solte para parar.</p>
        </div>
        <span className={`motion-status motion-status--${motionTone}`} role="status" aria-live="polite">
          {motionLabel}
        </span>
      </div>

      {collisionRisk && <CollisionAlert risk={collisionRisk} onOpenSettings={onOpenSettings} />}

      {stallLabel && (
        <p className="notice notice--danger" role="alert">
          <TriangleAlert className="icon icon--sm" aria-hidden="true" />
          Travamento detectado: {stallLabel}. Verifique obstáculos ou carga antes de continuar.
        </p>
      )}

      {blockedNotice && (
        <p className={`notice notice--${blockedNotice.tone}`} role="status">
          {blockedNotice.tone === 'accent' ? (
            <RotateCw className="icon icon--sm" aria-hidden="true" />
          ) : (
            <LockKeyhole className="icon icon--sm" aria-hidden="true" />
          )}
          {blockedNotice.text}
        </p>
      )}

      <div className="movement-layout">
        <DirectionPad
          canMove={canMove}
          busy={busy}
          pressedDirection={pressedDirection}
          startHold={startHold}
          endHold={endHold}
          stop={stop}
        />
        <VelocityControls
          linearSpeed={linearSpeed}
          angularSpeed={angularSpeed}
          maxLinear={status?.limits.linear ?? null}
          maxAngular={status?.limits.angular ?? null}
          setLinearSpeed={setLinearSpeed}
          setAngularSpeed={setAngularSpeed}
        />
      </div>
    </section>
  );
}

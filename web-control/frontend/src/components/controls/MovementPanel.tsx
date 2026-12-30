import { LockKeyhole, RotateCw, TriangleAlert } from 'lucide-react';
import type { CollisionRisk } from '../../hooks/useCollisionAlert';
import type { Direction, Status, TelemetryMessage } from '../../types/robot';
import { DIRECTION_LABELS } from '../../lib/status';
import { CollisionAlert } from '../feedback/CollisionAlert';
import { DirectionPad } from './DirectionPad';
import { VelocityControls } from './VelocityControls';

interface Props {
  status: Status | null;
  telemetry: TelemetryMessage | null;
  connected: boolean;
  active: boolean;
  canMove: boolean;
  busy: boolean;
  pressedDirection: Direction | null;
  linearSpeed: number;
  angularSpeed: number;
  collisionRisk: CollisionRisk | null;
  startHold: (direction: Direction) => void;
  endHold: () => void;
  stop: () => void;
  setLinearSpeed: (value: number) => void;
  setAngularSpeed: (value: number) => void;
  onOpenSettings: () => void;
}

interface Notice {
  tone: 'neutral' | 'warn' | 'danger' | 'accent';
  text: string;
}

function getBlockedNotice(status: Status | null, connected: boolean, active: boolean): Notice | null {
  if (!connected) return { tone: 'neutral', text: 'Sem conexão com o backend.' };
  if (!active) return { tone: 'warn', text: 'Painel em modo leitura. Outro dispositivo está com o controle ativo.' };
  if (!status) return { tone: 'neutral', text: 'Aguardando o estado do sistema.' };
  if (status.estop_active) {
    return { tone: 'danger', text: 'Emergência ativa. Libere a emergência e habilite os motores para mover.' };
  }
  if (status.watchdog_locked) {
    return { tone: 'danger', text: 'Controle bloqueado pelo watchdog. Retome o controle para liberar o movimento.' };
  }
  if (status.driver.state === 'starting') return { tone: 'neutral', text: 'Aguardando o driver P2OS conectar.' };
  if (status.driver.state === 'stopping') {
    return { tone: 'neutral', text: 'Driver P2OS encerrando. O movimento fica bloqueado.' };
  }
  if (status.driver.state === 'error') {
    return { tone: 'warn', text: 'Driver P2OS com erro. Verifique a conexão e tente ligar novamente.' };
  }
  if (status.driver.state === 'connected' && !status.driver_connected) {
    return { tone: 'warn', text: 'Sem telemetria do Pioneer. Verifique a conexão com o driver.' };
  }
  if (!status.driver_connected) {
    return { tone: 'neutral', text: 'Driver P2OS desconectado. Ligue o driver para liberar o movimento.' };
  }
  if (!status.motor_enabled) {
    return { tone: 'neutral', text: 'Motores desabilitados. Habilite os motores para mover.' };
  }
  if (status.spin.active) {
    return { tone: 'accent', text: 'Giro de 360° em andamento. Use Parar para cancelar.' };
  }
  return null;
}

export function MovementPanel({
  status,
  telemetry,
  connected,
  active,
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
  const activeDirection = status?.active_direction ?? null;
  const notice = getBlockedNotice(status, connected, active);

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

  const live = Boolean(telemetry?.driver_connected);
  const stallLabel = live
    ? [telemetry?.stall.left ? 'roda esquerda' : null, telemetry?.stall.right ? 'roda direita' : null]
        .filter(Boolean)
        .join(' e ')
    : '';

  return (
    <section className="panel movement-panel" aria-labelledby="movement-title">
      <div className="panel__header">
        <div>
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

      {notice && (
        <p className={`notice notice--${notice.tone}`} role="status">
          {notice.tone === 'accent' ? (
            <RotateCw className="icon icon--sm" aria-hidden="true" />
          ) : (
            <LockKeyhole className="icon icon--sm" aria-hidden="true" />
          )}
          {notice.text}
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

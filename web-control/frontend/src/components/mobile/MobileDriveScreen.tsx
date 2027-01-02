import { Gauge, LockKeyhole, RotateCw, TriangleAlert } from 'lucide-react';
import type { CollisionRisk } from '../../hooks/useCollisionAlert';
import type { RobotControl } from '../../hooks/useRobotControl';
import { deriveMotorStep, type Readiness } from '../../lib/readiness';
import { DIRECTION_LABELS } from '../../lib/status';
import { DirectionPad } from '../controls/DirectionPad';
import { SpinControls } from '../controls/SpinControls';
import { VelocityControls } from '../controls/VelocityControls';
import { CollisionAlert } from '../feedback/CollisionAlert';
import { RobotPhoto } from '../robot/RobotPhoto';

interface Props {
  control: RobotControl;
  readiness: Readiness;
  collisionRisk: CollisionRisk | null;
  onOpenSettings: () => void;
  onOpenPreparation: () => void;
}

export function MobileDriveScreen({
  control,
  readiness,
  collisionRisk,
  onOpenSettings,
  onOpenPreparation,
}: Props) {
  const status = control.telemetry?.status ?? null;

  if (!readiness.ready) {
    return (
      <section className="mobile-screen mobile-screen--drive-gate" aria-labelledby="mobile-drive-gate-title">
        <div className="mobile-robot-banner mobile-robot-banner--compact" aria-label="Pioneer 3-AT">
          <RobotPhoto className="mobile-robot-banner__photo" />
        </div>

        <div className={`gate-card gate-card--${readiness.tone}`} role="status">
          <span className="gate-card__icon" aria-hidden="true">
            <LockKeyhole className="icon" />
          </span>
          <h2 id="mobile-drive-gate-title" className="gate-card__title">
            {readiness.title}
          </h2>
          <p className="gate-card__detail">{readiness.detail}</p>
          <button type="button" className="btn btn--primary" onClick={onOpenPreparation}>
            Ir para Preparação
          </button>
        </div>
      </section>
    );
  }

  const spinActive = Boolean(status?.spin.active);
  const activeDirection = control.pressedDirection ?? status?.active_direction ?? null;
  const motor = deriveMotorStep(control.connected, control.active, control.busy, control.telemetry);

  let motionLabel = 'Parado · pronto';
  let motionTone: 'ready' | 'active' | 'blocked' = 'ready';
  if (spinActive) {
    motionLabel = 'Giro autônomo em andamento';
    motionTone = 'active';
  } else if (activeDirection) {
    motionLabel = `Movimento ativo: ${DIRECTION_LABELS[activeDirection]}`;
    motionTone = 'active';
  } else if (!control.canMove) {
    motionLabel = 'Movimento bloqueado';
    motionTone = 'blocked';
  }

  return (
    <section className="mobile-screen mobile-screen--drive" aria-labelledby="mobile-drive-title">
      <div className="mobile-robot-banner mobile-robot-banner--compact" aria-label="Pioneer 3-AT">
        <RobotPhoto className="mobile-robot-banner__photo" />
      </div>

      <div className="mobile-screen__intro">
        <div>
          <h2 id="mobile-drive-title" className="mobile-screen__title">
            Pilotagem
          </h2>
          <p className="mobile-screen__note">Pressione e segure para mover. Solte para parar.</p>
        </div>
        <span className={`motion-status motion-status--${motionTone}`} role="status" aria-live="polite">
          {motionLabel}
        </span>
      </div>

      {collisionRisk && <CollisionAlert risk={collisionRisk} onOpenSettings={onOpenSettings} />}

      {motor.stallLabel && (
        <p className="notice notice--danger" role="alert">
          <TriangleAlert className="icon icon--sm" aria-hidden="true" />
          Travamento detectado: {motor.stallLabel}. Verifique obstáculos ou carga antes de continuar.
        </p>
      )}

      {spinActive ? (
        <p className="notice notice--accent" role="status">
          <RotateCw className="icon icon--sm" aria-hidden="true" />
          Giro de 360° em andamento. Use Parar ou Cancelar giro para interromper.
        </p>
      ) : (
        <p className="notice notice--neutral mobile-drive__ready-note" role="status">
          <Gauge className="icon icon--sm" aria-hidden="true" />
          Sistema pronto: driver ativo, controle liberado e motores habilitados.
        </p>
      )}

      <div className="card mobile-drive__card">
        <DirectionPad
          canMove={control.canMove}
          busy={control.busy}
          pressedDirection={control.pressedDirection}
          startHold={control.startHold}
          endHold={control.endHold}
          stop={control.stop}
        />
      </div>

      <div className="card mobile-drive__card">
        <h3 className="mobile-card__title">Velocidades</h3>
        <VelocityControls
          linearSpeed={control.linearSpeed}
          angularSpeed={control.angularSpeed}
          maxLinear={status?.limits.linear ?? null}
          maxAngular={status?.limits.angular ?? null}
          setLinearSpeed={control.setLinearSpeed}
          setAngularSpeed={control.setAngularSpeed}
        />
      </div>

      <div className="card mobile-drive__card">
        <SpinControls
          status={status}
          canMove={control.canMove}
          busy={control.busy}
          spinDirection={control.spinDirection}
          setSpinDirection={control.setSpinDirection}
          spin360={control.spin360}
          startSpin={control.startSpin}
          stop={control.stop}
          variant="mobile"
        />
      </div>
    </section>
  );
}

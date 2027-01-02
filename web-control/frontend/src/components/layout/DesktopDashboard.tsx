import type { CollisionRisk } from '../../hooks/useCollisionAlert';
import type { RobotControl } from '../../hooks/useRobotControl';
import type { Readiness } from '../../lib/readiness';
import type { TelemetryView } from '../../lib/telemetryView';
import { MovementPanel } from '../controls/MovementPanel';
import { PreparationCard } from '../preparation/PreparationCard';
import { RobotHero } from '../robot/RobotHero';
import { TelemetryPanel } from '../telemetry/TelemetryPanel';

interface Props {
  control: RobotControl;
  readiness: Readiness;
  view: TelemetryView;
  collisionRisk: CollisionRisk | null;
  alertThreshold: number | null;
  onOpenSettings: () => void;
}

export function DesktopDashboard({
  control,
  readiness,
  view,
  collisionRisk,
  alertThreshold,
  onOpenSettings,
}: Props) {
  const status = control.telemetry?.status ?? null;

  return (
    <div className="desktop-dashboard">
      <div className="desktop-dashboard__top">
        <div className="desktop-dashboard__prep">
          <PreparationCard control={control} variant="desktop" />
        </div>

        <RobotHero
          status={status}
          readiness={readiness}
          canMove={control.canMove}
          busy={control.busy}
          pressedDirection={control.pressedDirection}
          linearSpeed={control.linearSpeed}
          angularSpeed={control.angularSpeed}
          spinDirection={control.spinDirection}
          setSpinDirection={control.setSpinDirection}
          spin360={control.spin360}
          startSpin={control.startSpin}
          stop={control.stop}
        />

        <div className="desktop-dashboard__movement">
          <MovementPanel
            status={status}
            telemetry={control.telemetry}
            readiness={readiness}
            canMove={control.canMove}
            busy={control.busy}
            pressedDirection={control.pressedDirection}
            linearSpeed={control.linearSpeed}
            angularSpeed={control.angularSpeed}
            collisionRisk={collisionRisk}
            startHold={control.startHold}
            endHold={control.endHold}
            stop={control.stop}
            setLinearSpeed={control.setLinearSpeed}
            setAngularSpeed={control.setAngularSpeed}
            onOpenSettings={onOpenSettings}
          />
        </div>
      </div>

      <TelemetryPanel view={view} alertThreshold={alertThreshold} />
    </div>
  );
}

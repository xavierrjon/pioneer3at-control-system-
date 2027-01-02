import type { RobotControl } from '../../hooks/useRobotControl';
import type { Readiness } from '../../lib/readiness';
import { PreparationCard } from '../preparation/PreparationCard';
import { RobotPhoto } from '../robot/RobotPhoto';

interface Props {
  control: RobotControl;
  readiness: Readiness;
}

export function MobilePreparationScreen({ control, readiness }: Props) {
  return (
    <section className="mobile-screen mobile-screen--prep" aria-labelledby="mobile-prep-title">
      <div className="mobile-robot-banner" aria-label="Pioneer 3-AT">
        <RobotPhoto className="mobile-robot-banner__photo" />
      </div>

      <div className={`readiness-banner readiness-banner--${readiness.tone}`} role="status">
        <p className="readiness-banner__title">{readiness.title}</p>
        <p className="readiness-banner__detail">{readiness.detail}</p>
      </div>

      <PreparationCard control={control} variant="mobile" />
    </section>
  );
}

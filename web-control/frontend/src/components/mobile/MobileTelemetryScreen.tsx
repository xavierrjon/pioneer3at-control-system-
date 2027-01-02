import type { TelemetryView } from '../../lib/telemetryView';
import { SonarRadar } from '../telemetry/SonarRadar';
import { TelemetryCards } from '../telemetry/TelemetryCards';

interface Props {
  view: TelemetryView;
  alertThreshold: number | null;
}

export function MobileTelemetryScreen({ view, alertThreshold }: Props) {
  return (
    <section className="mobile-screen mobile-screen--telemetry" aria-labelledby="mobile-telemetry-title">
      <div className="mobile-screen__intro">
        <div>
          <h2 id="mobile-telemetry-title" className="mobile-screen__title">
            Telemetria
          </h2>
          <p className="mobile-screen__note">{view.panelNote}</p>
        </div>
      </div>

      <TelemetryCards view={view} variant="mobile" />

      <div className="panel mobile-sonar-panel">
        <SonarRadar
          sonarInfo={view.sonar.info}
          quality={view.sonar.quality}
          ageMs={view.sonar.ageMs}
          alertThreshold={alertThreshold}
          variant="mobile"
        />
      </div>
    </section>
  );
}

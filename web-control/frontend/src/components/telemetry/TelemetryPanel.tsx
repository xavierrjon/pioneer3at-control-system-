import type { TelemetryView } from '../../lib/telemetryView';
import { TelemetryCards } from './TelemetryCards';
import { SonarRadar } from './SonarRadar';

interface Props {
  view: TelemetryView;
  alertThreshold: number | null;
}

export function TelemetryPanel({ view, alertThreshold }: Props) {
  return (
    <section className="panel telemetry-panel" aria-labelledby="telemetry-title">
      <div className="panel__header">
        <div>
          <p className="panel__eyebrow">Monitoramento</p>
          <h2 id="telemetry-title" className="panel__title">
            Telemetria
          </h2>
          <p className="panel__note">{view.panelNote}</p>
        </div>
      </div>

      <div className="telemetry-layout">
        <div className="telemetry-layout__data">
          <TelemetryCards view={view} variant="desktop" />
        </div>
        <div className="telemetry-layout__sonar">
          <SonarRadar
            sonarInfo={view.sonar.info}
            quality={view.sonar.quality}
            ageMs={view.sonar.ageMs}
            alertThreshold={alertThreshold}
            variant="desktop"
          />
        </div>
      </div>
    </section>
  );
}

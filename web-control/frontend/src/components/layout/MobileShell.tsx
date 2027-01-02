import { useEffect, useRef, useState } from 'react';
import { Activity, Gamepad2, Wrench } from 'lucide-react';
import type { CollisionRisk } from '../../hooks/useCollisionAlert';
import type { RobotControl } from '../../hooks/useRobotControl';
import type { Readiness } from '../../lib/readiness';
import type { TelemetryView } from '../../lib/telemetryView';
import { MobileDriveScreen } from '../mobile/MobileDriveScreen';
import { MobilePreparationScreen } from '../mobile/MobilePreparationScreen';
import { MobileTelemetryScreen } from '../mobile/MobileTelemetryScreen';

type MobileScreen = 'prep' | 'drive' | 'telemetry';

interface Props {
  control: RobotControl;
  readiness: Readiness;
  view: TelemetryView;
  collisionRisk: CollisionRisk | null;
  alertThreshold: number | null;
  onOpenSettings: () => void;
}

const TABS: Array<{ id: MobileScreen; label: string; icon: typeof Wrench }> = [
  { id: 'prep', label: 'Preparação', icon: Wrench },
  { id: 'drive', label: 'Pilotagem', icon: Gamepad2 },
  { id: 'telemetry', label: 'Telemetria', icon: Activity },
];

export function MobileShell({
  control,
  readiness,
  view,
  collisionRisk,
  alertThreshold,
  onOpenSettings,
}: Props) {
  const [screen, setScreen] = useState<MobileScreen>('prep');
  const previousScreenRef = useRef<MobileScreen>(screen);
  const stop = control.stop;

  // Nunca permita pilotar sem todos os pré-requisitos reais de segurança.
  useEffect(() => {
    if (!readiness.ready && screen === 'drive') {
      setScreen('prep');
    }
  }, [readiness.ready, screen]);

  // Ao sair da pilotagem, solte qualquer comando retido e interrompa o giro.
  useEffect(() => {
    if (previousScreenRef.current === 'drive' && screen !== 'drive') {
      stop();
    }
    previousScreenRef.current = screen;
  }, [screen, stop]);

  return (
    <div className="mobile-shell">
      <nav className="mobile-tabs" aria-label="Seções do painel">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = screen === id;
          const disabled = id === 'drive' && !readiness.ready;
          return (
            <button
              key={id}
              type="button"
              className={`mobile-tab${active ? ' mobile-tab--active' : ''}`}
              aria-current={active ? 'page' : undefined}
              disabled={disabled}
              title={disabled ? 'Disponível após concluir a preparação' : undefined}
              onClick={() => setScreen(id)}
            >
              <Icon className="icon icon--sm" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mobile-content">
        {screen === 'prep' && (
          <MobilePreparationScreen control={control} readiness={readiness} />
        )}
        {screen === 'drive' && (
          <MobileDriveScreen
            control={control}
            readiness={readiness}
            collisionRisk={collisionRisk}
            onOpenSettings={onOpenSettings}
            onOpenPreparation={() => setScreen('prep')}
          />
        )}
        {screen === 'telemetry' && (
          <MobileTelemetryScreen view={view} alertThreshold={alertThreshold} />
        )}
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import { Settings } from 'lucide-react';
import logo from '../../../assets/ilustração-p3at.png';
import { HardwareBadge, type HardwareMode } from '../status/HardwareBadge';

interface Props {
  mode: HardwareMode;
  onOpenSettings: () => void;
  emergency?: ReactNode;
  subtitle?: string;
  telemetryAgeMs?: number | null;
  telemetryConnected?: boolean;
}

export function AppHeader({
  mode,
  onOpenSettings,
  emergency,
  subtitle = 'Estação de operação · ROS 2 / P2OS',
  telemetryAgeMs = null,
  telemetryConnected = false,
}: Props) {
  const telemetryLabel = !telemetryConnected
    ? 'Telemetria: aguardando'
    : telemetryAgeMs === null
      ? 'Telemetria: sem pacote'
      : telemetryAgeMs < 1500
        ? `Telemetria: ${Math.max(0, Math.round(telemetryAgeMs / 100) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`
        : `Telemetria: ${Math.round(telemetryAgeMs / 1000)} s`;
  return (
    <header className="app-header">
      <div className="brand">
        <img src={logo} alt="" className="brand__logo" aria-hidden="true" />
        <div className="brand__text">
          <div className="brand__line">
            <h1 className="brand__title">Pioneer 3-AT</h1>
            <HardwareBadge mode={mode} />
          </div>
          <p className="brand__subtitle">{subtitle}</p>
          <p className="brand__telemetry-age" aria-live="polite">{telemetryLabel}</p>
        </div>
      </div>

      <div className="app-header__actions">
        {emergency}
        <button
          type="button"
          className="btn btn--secondary btn--icon-mobile"
          onClick={onOpenSettings}
          aria-label="Abrir configurações"
        >
          <Settings className="icon" aria-hidden="true" />
          <span className="btn__label">Configurações</span>
        </button>
      </div>
    </header>
  );
}

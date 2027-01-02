import type { ReactNode } from 'react';
import { Settings } from 'lucide-react';
import logo from '../../../assets/ilustração-p3at.png';
import { HardwareBadge, type HardwareMode } from '../status/HardwareBadge';

interface Props {
  mode: HardwareMode;
  onOpenSettings: () => void;
  emergency?: ReactNode;
  subtitle?: string;
}

export function AppHeader({ mode, onOpenSettings, emergency, subtitle = 'Estação de operação · ROS 2 / P2OS' }: Props) {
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

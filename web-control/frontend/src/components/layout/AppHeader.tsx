import { Settings } from 'lucide-react';

interface Props {
  onOpenSettings: () => void;
}

export function AppHeader({ onOpenSettings }: Props) {
  return (
    <header className="app-header">
      <div className="brand">
        <h1 className="brand__title">Pioneer 3-AT</h1>
        <p className="brand__subtitle">Estação de controle · ROS 2 / P2OS</p>
      </div>
      <button
        type="button"
        className="btn btn--secondary btn--icon-mobile"
        onClick={onOpenSettings}
        aria-label="Abrir configurações"
      >
        <Settings className="icon" aria-hidden="true" />
        <span className="btn__label">Configurações</span>
      </button>
    </header>
  );
}

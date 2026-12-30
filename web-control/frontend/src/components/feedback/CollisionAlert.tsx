import { TriangleAlert } from 'lucide-react';
import type { CollisionRisk } from '../../hooks/useCollisionAlert';

interface Props {
  risk: CollisionRisk;
  onOpenSettings: () => void;
}

export function CollisionAlert({ risk, onOpenSettings }: Props) {
  const cm = Math.round(risk.distance * 100);
  return (
    <div className="alert alert--warn collision-alert" role="alert">
      <TriangleAlert className="icon alert__icon" aria-hidden="true" />
      <div className="alert__body">
        <p className="alert__title">Risco de colisão</p>
        <p className="alert__detail">
          Objeto a <strong>{cm} cm</strong> no sensor {risk.sensor}. Reduza a velocidade ou mude a direção.
        </p>
        <p className="alert__footnote">Alerta visual: o movimento não é interrompido automaticamente.</p>
      </div>
      <div className="alert__actions">
        <button type="button" className="btn btn--secondary btn--compact" onClick={onOpenSettings}>
          Ajustar alertas
        </button>
      </div>
    </div>
  );
}

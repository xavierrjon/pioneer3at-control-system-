import { Play, RotateCcw, RotateCw, Square } from 'lucide-react';
import type { Status } from '../../types/robot';
import { formatPercent } from '../../lib/format';
import { parseSpinOutcome } from '../../lib/spin';
import { StateIcon } from '../status/StateIcon';

interface Props {
  status: Status | null;
  canMove: boolean;
  busy: boolean;
  spinDirection: 'left' | 'right';
  setSpinDirection: (direction: 'left' | 'right') => void;
  spin360: () => void;
  startSpin: (direction: 'left' | 'right') => void;
  stop: () => void;
  variant?: 'desktop' | 'mobile';
}

export function SpinControls({
  status,
  canMove,
  busy,
  spinDirection,
  setSpinDirection,
  spin360,
  startSpin,
  stop,
  variant = 'desktop',
}: Props) {
  const spin = status?.spin;
  const active = Boolean(spin?.active);
  const progress = active ? Math.min(1, Math.max(0, spin?.progress ?? 0)) : 0;
  const outcome = parseSpinOutcome(spin?.last_result ?? null);
  const activeDirection = active ? spin?.direction ?? null : null;
  const directionLabel = activeDirection === 'right' ? 'direita' : activeDirection === 'left' ? 'esquerda' : null;
  const disabled = !canMove || busy || active;

  return (
    <div className={`spin-controls spin-controls--${variant}`}>
      <div className="spin-controls__head">
        <div>
          <h3 className="spin-controls__title">Giro de 360°</h3>
          <p className="spin-controls__note">Rotação autônoma medida pela odometria do Pioneer.</p>
        </div>
        <span className={`rotation-state rotation-state--${active ? 'active' : 'idle'}`}>
          <span className="rotation-state__dot" aria-hidden="true" />
          {active ? 'Em andamento' : 'Inativo'}
        </span>
      </div>

      <div
        className="spin-progress"
        role="progressbar"
        aria-label="Progresso do giro de 360 graus"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-valuetext={
          active
            ? `${formatPercent(progress)}, ${Math.round(progress * 360)} graus de 360`
            : outcome?.completed
              ? '360 graus concluídos'
              : 'Giro inativo'
        }
      >
        <div className="spin-progress__track" aria-hidden="true">
          <span className="spin-progress__fill" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="spin-progress__meta">
          <span className="spin-progress__value">
            {active
              ? `${formatPercent(progress)} · ${Math.round(progress * 360)}°`
              : outcome?.completed
                ? '360°'
                : '—'}
          </span>
          <span className="spin-progress__caption">
            {active
              ? `Girando para a ${directionLabel ?? 'direção selecionada'}`
              : outcome?.completed
                ? 'Último giro concluído'
                : 'Nenhum giro em andamento'}
          </span>
        </div>
      </div>

      {active ? (
        <div className="spin-controls__active">
          <p className="spin-controls__live" role="status">
            <RotateCw className="icon icon--sm" aria-hidden="true" />
            Giro autônomo em andamento{directionLabel ? ` para a ${directionLabel}` : ''}. Cancele para interromper
            imediatamente.
          </p>
          <button type="button" className="btn btn--secondary btn--full" onClick={stop}>
            <Square className="icon" aria-hidden="true" />
            Cancelar giro
          </button>
        </div>
      ) : variant === 'mobile' ? (
        <div className="spin-controls__mobile-actions">
          <button
            type="button"
            className="btn btn--secondary spin-controls__turn"
            onClick={() => startSpin('left')}
            disabled={disabled}
            aria-label="Girar 360 graus para a esquerda"
          >
            <RotateCcw className="icon" aria-hidden="true" />
            <span>360° esquerda</span>
          </button>
          <button
            type="button"
            className="btn btn--secondary spin-controls__turn"
            onClick={() => startSpin('right')}
            disabled={disabled}
            aria-label="Girar 360 graus para a direita"
          >
            <RotateCw className="icon" aria-hidden="true" />
            <span>360° direita</span>
          </button>
        </div>
      ) : (
        <div className="spin-controls__desktop-actions">
          <div className="segmented" role="group" aria-label="Sentido do giro">
            <button
              type="button"
              className="segmented__option"
              aria-pressed={spinDirection === 'left'}
              disabled={disabled}
              onClick={() => setSpinDirection('left')}
            >
              <RotateCcw className="icon icon--sm" aria-hidden="true" />
              Esquerda
            </button>
            <button
              type="button"
              className="segmented__option"
              aria-pressed={spinDirection === 'right'}
              disabled={disabled}
              onClick={() => setSpinDirection('right')}
            >
              <RotateCw className="icon icon--sm" aria-hidden="true" />
              Direita
            </button>
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={spin360}
            disabled={disabled}
          >
            <Play className="icon" aria-hidden="true" />
            Girar 360°
          </button>
        </div>
      )}

      {!active && outcome && (
        <div className={`rotation-result rotation-result--${outcome.tone}`} role="status">
          <span className="rotation-result__icon">
            <StateIcon glyph={outcome.glyph} />
          </span>
          <div>
            <p className="rotation-result__title">{outcome.title}</p>
            <p className="rotation-result__detail">{outcome.detail}</p>
          </div>
        </div>
      )}

    </div>
  );
}

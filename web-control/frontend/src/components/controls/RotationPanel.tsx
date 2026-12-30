import { Play, RotateCcw, RotateCw, Square } from 'lucide-react';
import type { Status } from '../../types/robot';
import { formatPercent, localizeDecimalText } from '../../lib/format';
import { StateIcon } from '../status/StateIcon';
import type { StatusGlyph, Tone } from '../../lib/status';

interface Props {
  status: Status | null;
  canMove: boolean;
  busy: boolean;
  spinDirection: 'left' | 'right';
  setSpinDirection: (direction: 'left' | 'right') => void;
  spin360: () => void;
  stop: () => void;
}

interface SpinOutcome {
  tone: Exclude<Tone, 'accent'>;
  glyph: StatusGlyph;
  title: string;
  detail: string;
  completed: boolean;
}

const CANCEL_REASONS: Record<string, string> = {
  'parada solicitada': 'Parada solicitada pelo operador.',
  'parada de emergência': 'Parada de emergência acionada.',
  'perda de conexão': 'Conexão com o operador perdida.',
  'perda das condições de segurança': 'Condições de segurança interrompidas.',
  'driver encerrando': 'Driver encerrado.',
  'comando de motores': 'Comando de motores recebido.',
  'odometria desatualizada': 'Odometria desatualizada.',
  'rotação não detectada': 'Rotação não detectada.',
};

function translateReason(reason: string): string {
  const clean = reason.trim();
  const example = clean.match(/^rotação não detectada \(.+\)$/);
  if (example) return 'Rotação não detectada. Verifique motores e obstáculos.';
  const translated = CANCEL_REASONS[clean];
  if (translated) return translated;
  return `${localizeDecimalText(clean)}.`;
}

function parseSpinOutcome(raw: string | null): SpinOutcome | null {
  if (!raw) return null;

  const completed = raw.match(/^concluído \((.+)\)$/);
  if (completed) {
    return {
      tone: 'ok',
      glyph: 'check',
      title: 'Giro concluído',
      detail: localizeDecimalText(completed[1]),
      completed: true,
    };
  }

  const failed = raw.match(/^falha: (.+)$/);
  if (failed) {
    return {
      tone: 'danger',
      glyph: 'error',
      title: 'Giro interrompido',
      detail: translateReason(failed[1]),
      completed: false,
    };
  }

  const cancelled = raw.match(/^cancelado: (.+)$/);
  if (cancelled) {
    const reason = cancelled[1].trim();
    const requested = reason === 'parada solicitada';
    return {
      tone: requested ? 'neutral' : 'warn',
      glyph: requested ? 'minus' : 'alert',
      title: 'Giro cancelado',
      detail: translateReason(reason),
      completed: false,
    };
  }

  return {
    tone: 'neutral',
    glyph: 'minus',
    title: 'Último giro',
    detail: localizeDecimalText(raw),
    completed: false,
  };
}

interface ArcProps {
  progress: number;
  active: boolean;
  completed: boolean;
}

const ARC_RADIUS = 50;
const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;

function RotationArc({ progress, active, completed }: ArcProps) {
  const hasReading = active || completed;
  const percent = hasReading ? Math.round(progress * 100) : 0;
  const degrees = hasReading ? Math.round(progress * 360) : 0;
  const tone = active ? 'active' : completed ? 'complete' : 'idle';
  const valueText = active
    ? `${percent} por cento, ${degrees} graus de 360`
    : completed
      ? '360 graus concluídos'
      : 'Giro inativo';

  return (
    <div
      className={`rotation-arc rotation-arc--${tone}`}
      role="progressbar"
      aria-label="Progresso do giro de 360 graus"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={valueText}
    >
      <svg className="rotation-arc__svg" viewBox="0 0 128 128" aria-hidden="true">
        <g className="rotation-arc__ticks">
          {Array.from({ length: 12 }, (_, index) => (
            <line key={index} x1="64" y1="4" x2="64" y2="8" transform={`rotate(${index * 30} 64 64)`} />
          ))}
        </g>
        <circle className="rotation-arc__track" cx="64" cy="64" r={ARC_RADIUS} />
        {hasReading && (
          <circle
            className="rotation-arc__value"
            cx="64"
            cy="64"
            r={ARC_RADIUS}
            strokeDasharray={ARC_CIRCUMFERENCE}
            strokeDashoffset={ARC_CIRCUMFERENCE * (1 - progress)}
            transform="rotate(-90 64 64)"
          />
        )}
      </svg>
      <div className="rotation-arc__readout">
        <span className="rotation-arc__percent">{hasReading ? formatPercent(progress) : '—'}</span>
        <span className="rotation-arc__degrees">{hasReading ? `${degrees}°` : 'Inativo'}</span>
      </div>
    </div>
  );
}

export function RotationPanel({
  status,
  canMove,
  busy,
  spinDirection,
  setSpinDirection,
  spin360,
  stop,
}: Props) {
  const spin = status?.spin;
  const active = Boolean(spin?.active);
  const outcome = parseSpinOutcome(spin?.last_result ?? null);
  const progress = active ? Math.min(1, Math.max(0, spin?.progress ?? 0)) : outcome?.completed ? 1 : 0;
  const activeDirection = active ? spin?.direction ?? null : null;
  const directionLabel = activeDirection === 'right' ? 'direita' : activeDirection === 'left' ? 'esquerda' : null;

  return (
    <section className="panel rotation-panel" aria-labelledby="rotation-title">
      <div className="panel__header">
        <div>
          <h2 id="rotation-title" className="panel__title">
            Giro de 360°
          </h2>
          <p className="panel__note">Rotação autônoma medida pela odometria do Pioneer.</p>
        </div>
        <span className={`rotation-state rotation-state--${active ? 'active' : 'idle'}`}>
          <span className="rotation-state__dot" aria-hidden="true" />
          {active ? 'Em andamento' : 'Inativo'}
        </span>
      </div>

      <div className="rotation-layout">
        <div className="rotation-controls">
          {active && (
            <p className="rotation-live" role="status">
              <RotateCw className="icon icon--sm" aria-hidden="true" />
              <span>
                Giro autônomo em andamento{directionLabel ? ` para a ${directionLabel}` : ''}. Use “Cancelar giro” para
                interromper.
              </span>
            </p>
          )}

          <div className="segmented" role="group" aria-label="Sentido do giro">
            <button
              type="button"
              className="segmented__option"
              aria-pressed={spinDirection === 'left'}
              disabled={active || busy}
              onClick={() => setSpinDirection('left')}
            >
              <RotateCcw className="icon icon--sm" aria-hidden="true" />
              Esquerda
            </button>
            <button
              type="button"
              className="segmented__option"
              aria-pressed={spinDirection === 'right'}
              disabled={active || busy}
              onClick={() => setSpinDirection('right')}
            >
              <RotateCw className="icon icon--sm" aria-hidden="true" />
              Direita
            </button>
          </div>

          {active ? (
            <button type="button" className="btn btn--secondary btn--full" onClick={stop}>
              <Square className="icon" aria-hidden="true" />
              Cancelar giro
            </button>
          ) : (
            <button type="button" className="btn btn--primary btn--full" onClick={spin360} disabled={!canMove || busy}>
              <Play className="icon" aria-hidden="true" />
              Girar 360°
            </button>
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

        <RotationArc progress={progress} active={active} completed={Boolean(outcome?.completed)} />
      </div>
    </section>
  );
}

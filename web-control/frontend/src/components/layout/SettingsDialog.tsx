import { useEffect, useRef, type CSSProperties } from 'react';
import { Unplug, X } from 'lucide-react';
import type { UiSettings } from '../../hooks/useUiSettings';
import { formatNumber } from '../../lib/format';

interface Props {
  open: boolean;
  settings: UiSettings;
  updateSettings: (patch: Partial<UiSettings>) => void;
  onClose: () => void;
  connected: boolean;
  onDisconnect: () => void;
}

const DISTANCE_MIN = 0.2;
const DISTANCE_MAX = 1.0;

export function SettingsDialog({ open, settings, updateSettings, onClose, connected, onDisconnect }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const getFocusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );

    getFocusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const distanceProgress =
    ((settings.collisionDistance - DISTANCE_MIN) / (DISTANCE_MAX - DISTANCE_MIN)) * 100;
  const distancePercent = Math.round(settings.collisionDistance * 100);

  const handleDisconnect = () => {
    onDisconnect();
    onClose();
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog__header">
          <h2 id="settings-title" className="dialog__title">
            Configurações
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar configurações">
            <X className="icon" aria-hidden="true" />
          </button>
        </div>

        <div className="dialog__body">
          <section className="dialog-section" aria-labelledby="collision-settings-title">
            <div className="setting-row">
              <div>
                <h3 id="collision-settings-title" className="setting-row__title">
                  Alertas de colisão
                </h3>
                <p className="setting-row__detail">Exibe um aviso quando um sonar detecta um objeto próximo.</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.collisionAlerts}
                aria-label="Ativar alertas de colisão"
                className="switch"
                onClick={() => updateSettings({ collisionAlerts: !settings.collisionAlerts })}
              >
                <span className="switch__thumb" />
              </button>
            </div>

            {settings.collisionAlerts && (
              <div className="dialog-range">
                <div className="speed-control__head">
                  <label htmlFor="collision-distance" className="speed-control__label">
                    Distância de alerta
                  </label>
                  <output htmlFor="collision-distance" className="speed-control__value">
                    {formatNumber(settings.collisionDistance, 2)} <span className="speed-control__unit">m</span>
                  </output>
                </div>
                <input
                  id="collision-distance"
                  type="range"
                  className="range"
                  min={DISTANCE_MIN}
                  max={DISTANCE_MAX}
                  step={0.05}
                  value={settings.collisionDistance}
                  aria-valuetext={`${distancePercent} centímetros`}
                  onChange={(event) => updateSettings({ collisionDistance: Number(event.target.value) })}
                  style={{ '--range-progress': `${distanceProgress}%` } as CSSProperties}
                />
                <div className="speed-control__scale">
                  <span>0,20 m</span>
                  <span>1,00 m</span>
                </div>
                <p className="setting-row__detail setting-row__detail--spaced">
                  Alerta apenas visual. O movimento não é interrompido automaticamente.
                </p>
              </div>
            )}
          </section>

          {connected && (
            <section className="dialog-section" aria-labelledby="session-settings-title">
              <h3 id="session-settings-title" className="setting-row__title">
                Sessão
              </h3>
              <p className="setting-row__detail">Preferências ficam salvas neste navegador.</p>
              <button type="button" className="btn btn--secondary btn--full dialog__disconnect" onClick={handleDisconnect}>
                <Unplug className="icon" aria-hidden="true" />
                Desconectar do servidor
              </button>
            </section>
          )}
        </div>

        <div className="dialog__footer">
          <button type="button" className="btn btn--primary btn--full" onClick={onClose}>
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}

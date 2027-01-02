import { CircleAlert, LockKeyhole, RefreshCw, X } from 'lucide-react';
import type { TelemetryMessage } from '../../types/robot';

interface Props {
  connected: boolean;
  active: boolean;
  reconnecting: boolean;
  error: string | null;
  clearError: () => void;
  telemetry: TelemetryMessage | null;
  busy: boolean;
  resume: () => void;
  claimControl: () => void;
}

export function AlertStack({
  connected,
  active,
  reconnecting,
  error,
  clearError,
  telemetry,
  busy,
  resume,
  claimControl,
}: Props) {
  const status = telemetry?.status ?? null;
  const showReconnecting = reconnecting && !connected;
  const showReadOnly = connected && telemetry !== null && !active;
  const showWatchdog = Boolean(connected && status?.watchdog_locked && !status.estop_active);
  const hasAlerts = showReconnecting || Boolean(error) || showReadOnly || showWatchdog;

  if (!hasAlerts) return null;

  const reason = status?.watchdog_reason ?? 'bloqueio de segurança';
  const canResume = Boolean(status?.driver_connected);

  return (
    <div className="alert-stack">
      {showReconnecting && (
        <div className="alert alert--warn" role="status">
          <RefreshCw className="icon alert__icon" aria-hidden="true" />
          <div className="alert__body">
            <p className="alert__title">Conexão com o backend interrompida</p>
            <p className="alert__detail">
              Reconectando automaticamente. O movimento é interrompido e exige retomada explícita após a reconexão.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert--danger" role="alert">
          <CircleAlert className="icon alert__icon" aria-hidden="true" />
          <div className="alert__body">
            <p className="alert__title">Não foi possível concluir a ação</p>
            <p className="alert__detail">{error}</p>
          </div>
          <div className="alert__actions">
            <button type="button" className="icon-btn" onClick={clearError} aria-label="Fechar aviso">
              <X className="icon" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {showReadOnly && (
        <div className="alert alert--warn" role="status">
          <LockKeyhole className="icon alert__icon" aria-hidden="true" />
          <div className="alert__body">
            <p className="alert__title">Painel em modo leitura</p>
            <p className="alert__detail">
              {status?.control_owner_present
                ? 'Outro dispositivo está com o controle ativo. A telemetria continua visível, mas os comandos estão bloqueados.'
                : 'Nenhum operador ativo no momento. Assuma o controle para enviar comandos com segurança.'}
            </p>
          </div>
          {!status?.control_owner_present && (
            <div className="alert__actions">
              <button type="button" className="btn btn--secondary btn--compact" onClick={claimControl} disabled={busy}>
                Assumir controle
              </button>
            </div>
          )}
        </div>
      )}

      {showWatchdog && (
        <div className="alert alert--danger" role="alert">
          <LockKeyhole className="icon alert__icon" aria-hidden="true" />
          <div className="alert__body">
            <p className="alert__title">Controle bloqueado</p>
            <p className="alert__detail">
              Movimento interrompido por {reason}.{' '}
              {canResume
                ? 'Retome o controle para liberar os comandos.'
                : 'Ligue o driver P2OS para poder retomar o controle.'}
            </p>
          </div>
          <div className="alert__actions">
            <button type="button" className="btn btn--secondary btn--compact" onClick={resume} disabled={busy || !canResume}>
              Retomar controle
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

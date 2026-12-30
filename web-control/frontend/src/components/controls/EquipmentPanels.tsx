import { CircleAlert, Power, PowerOff, TriangleAlert } from 'lucide-react';
import type { MotorStateInfo, StallInfo, Status } from '../../types/robot';
import { driverState, motorTelemetryState } from '../../lib/status';
import { StateIcon } from '../status/StateIcon';

interface DriverPanelProps {
  status: Status | null;
  connected: boolean;
  busy: boolean;
  startDriver: () => void;
  stopDriver: () => void;
}

export function DriverPanel({ status, connected, busy, startDriver, stopDriver }: DriverPanelProps) {
  const state = driverState(connected, status);
  const driverStateValue = status?.driver.state ?? 'stopped';
  const startDisabled =
    busy ||
    driverStateValue === 'connected' ||
    driverStateValue === 'starting' ||
    driverStateValue === 'stopping';
  const stopDisabled = busy || driverStateValue !== 'connected';

  return (
    <section className="panel panel--compact equipment" aria-labelledby="driver-panel-title">
      <div className="equipment__header">
        <h2 id="driver-panel-title" className="panel__title">
          Driver P2OS
        </h2>
        <span className={`state state--${state.tone}`}>
          <StateIcon glyph={state.glyph} />
          {state.label}
        </span>
      </div>

      {status?.driver.error && (
        <p className="equipment__error" role="alert">
          <CircleAlert className="icon icon--sm" aria-hidden="true" />
          <span>{status.driver.error}</span>
        </p>
      )}

      <div className="equipment__actions">
        <button type="button" className="btn btn--primary" onClick={startDriver} disabled={startDisabled}>
          <Power className="icon" aria-hidden="true" />
          Ligar driver
        </button>
        <button type="button" className="btn btn--secondary" onClick={stopDriver} disabled={stopDisabled}>
          <PowerOff className="icon" aria-hidden="true" />
          Desligar driver
        </button>
      </div>

      <p className="equipment__note">Iniciar o driver não habilita os motores.</p>
    </section>
  );
}

interface MotorPanelProps {
  status: Status | null;
  connected: boolean;
  busy: boolean;
  motorStateInfo: MotorStateInfo | null;
  stallInfo: StallInfo | null;
  enableMotors: () => void;
  disableMotors: () => void;
}

export function MotorPanel({
  status,
  connected,
  busy,
  motorStateInfo,
  stallInfo,
  enableMotors,
  disableMotors,
}: MotorPanelProps) {
  const state = motorTelemetryState(connected, status, motorStateInfo);
  const enabled = Boolean(status?.motor_enabled);
  const stallFresh = stallInfo?.quality === 'fresh';
  const stallLabel = stallFresh
    ? [stallInfo?.left ? 'roda esquerda' : null, stallInfo?.right ? 'roda direita' : null]
        .filter(Boolean)
        .join(' e ')
    : '';

  const enableDisabled = busy || enabled || !status?.driver_connected || Boolean(status?.estop_active);
  const disableDisabled = busy || !enabled;

  let hint: string | null = null;
  if (!enabled && !busy) {
    if (status?.estop_active) hint = 'Libere a emergência antes de habilitar os motores.';
    else if (!status?.driver_connected) hint = 'Ligue o driver P2OS para habilitar os motores.';
    else if (motorStateInfo?.quality === 'stale') {
      hint = 'Leitura de /motor_state desatualizada; aguarde a telemetria atual antes de habilitar.';
    }
  }

  return (
    <section className="panel panel--compact equipment" aria-labelledby="motor-panel-title">
      <div className="equipment__header">
        <h2 id="motor-panel-title" className="panel__title">
          Motores
        </h2>
        <span className={`state state--${state.tone}`}>
          <StateIcon glyph={state.glyph} />
          {state.label}
        </span>
      </div>

      {stallLabel && (
        <p className="equipment__stall" role="alert">
          <TriangleAlert className="icon icon--sm" aria-hidden="true" />
          <span>Travamento detectado: {stallLabel}.</span>
        </p>
      )}

      {!stallLabel && stallInfo?.quality === 'stale' && (
        <p className="equipment__note">Travamento: leitura de /motor_stall desatualizada.</p>
      )}

      <div className="equipment__actions">
        <button type="button" className="btn btn--primary" onClick={enableMotors} disabled={enableDisabled}>
          Habilitar motores
        </button>
        <button type="button" className="btn btn--secondary" onClick={disableMotors} disabled={disableDisabled}>
          Desabilitar motores
        </button>
      </div>

      {hint && <p className="equipment__note">{hint}</p>}
    </section>
  );
}

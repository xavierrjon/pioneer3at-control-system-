import type { TelemetryMessage, TelemetryQuality } from '../types/robot';
import {
  backendState,
  driverState,
  motorTelemetryState,
  rosState,
  type StateDisplay,
} from './status';

export interface Readiness {
  ready: boolean;
  code:
    | 'disconnected'
    | 'waiting'
    | 'estop'
    | 'watchdog'
    | 'readonly'
    | 'driver-starting'
    | 'driver-stopping'
    | 'driver-error'
    | 'ros-offline'
    | 'driver-offline'
    | 'driver-no-telemetry'
    | 'motors-stale'
    | 'motors-off'
    | 'ready';
  title: string;
  detail: string;
  tone: 'ok' | 'warn' | 'danger' | 'neutral';
}

export interface ReadinessInput {
  connected: boolean;
  active: boolean;
  reconnecting: boolean;
  error: string | null;
  telemetry: TelemetryMessage | null;
}

export function deriveReadiness({
  connected,
  active,
  reconnecting,
  error,
  telemetry,
}: ReadinessInput): Readiness {
  if (!connected) {
    if (reconnecting) {
      return {
        ready: false,
        code: 'disconnected',
        title: 'Reconectando',
        detail: 'Conexão com o backend interrompida. O movimento exige retomada após reconectar.',
        tone: 'warn',
      };
    }
    return {
      ready: false,
      code: 'disconnected',
      title: 'Erro de conexão',
      detail: error ?? 'Sem conexão com o backend de controle.',
      tone: 'danger',
    };
  }

  const status = telemetry?.status ?? null;
  if (!telemetry || !status) {
    return {
      ready: false,
      code: 'waiting',
      title: 'Aguardando estado',
      detail: 'Recebendo o primeiro pacote de estado do backend.',
      tone: 'neutral',
    };
  }

  if (status.estop_active) {
    return {
      ready: false,
      code: 'estop',
      title: 'Movimento bloqueado',
      detail: 'Parada de emergência ativa. Libere a emergência e habilite os motores para mover.',
      tone: 'danger',
    };
  }

  if (status.watchdog_locked) {
    const reason = status.watchdog_reason ? ` (${status.watchdog_reason})` : '';
    return {
      ready: false,
      code: 'watchdog',
      title: 'Movimento bloqueado',
      detail: `Controle bloqueado pelo watchdog${reason}. Retome o controle para liberar.`,
      tone: 'danger',
    };
  }

  if (!active) {
    return {
      ready: false,
      code: 'readonly',
      title: 'Movimento bloqueado',
      detail: 'Painel em modo leitura: outro dispositivo está com o controle ativo.',
      tone: 'warn',
    };
  }

  if (status.driver.state === 'starting') {
    return {
      ready: false,
      code: 'driver-starting',
      title: 'Movimento bloqueado',
      detail: 'Driver P2OS iniciando. Aguarde a confirmação da telemetria.',
      tone: 'warn',
    };
  }

  if (status.driver.state === 'stopping') {
    return {
      ready: false,
      code: 'driver-stopping',
      title: 'Movimento bloqueado',
      detail: 'Driver P2OS encerrando. O movimento permanece bloqueado.',
      tone: 'neutral',
    };
  }

  if (status.driver.state === 'error') {
    return {
      ready: false,
      code: 'driver-error',
      title: 'Erro de conexão',
      detail: status.driver.error ?? 'Driver P2OS com erro. Verifique a conexão e tente ligar novamente.',
      tone: 'danger',
    };
  }

  if (!status.ros_connected) {
    return {
      ready: false,
      code: 'ros-offline',
      title: 'Erro de conexão',
      detail: 'Ponte ROS 2 sem sinal. Verifique o ambiente ROS e o backend.',
      tone: 'danger',
    };
  }

  if (!status.driver_connected) {
    if (status.driver.state === 'connected') {
      return {
        ready: false,
        code: 'driver-no-telemetry',
        title: 'Erro de conexão',
        detail: 'Driver iniciado, mas sem telemetria do Pioneer. Verifique a porta serial e o robô.',
        tone: 'danger',
      };
    }
    return {
      ready: false,
      code: 'driver-offline',
      title: 'Driver desligado',
      detail: 'Ligue o driver P2OS para estabelecer a comunicação com o Pioneer.',
      tone: 'neutral',
    };
  }

  if (!status.motor_enabled) {
    const motorQuality = telemetry.motor_state?.quality;
    if (motorQuality === 'stale' || motorQuality === 'invalid') {
      return {
        ready: false,
        code: 'motors-stale',
        title: 'Movimento bloqueado',
        detail:
          motorQuality === 'stale'
            ? 'Telemetria de /motor_state desatualizada. Aguarde uma leitura atual.'
            : 'Telemetria de /motor_state inválida. Verifique o driver P2OS.',
        tone: 'warn',
      };
    }
    return {
      ready: false,
      code: 'motors-off',
      title: 'Movimento bloqueado',
      detail: 'Motores desabilitados. Habilite os motores para liberar o movimento.',
      tone: 'neutral',
    };
  }

  return {
    ready: true,
    code: 'ready',
    title: 'Pronto para mover',
    detail: 'Sistema conectado, driver ativo, controle liberado e motores habilitados.',
    tone: 'ok',
  };
}

export interface ConnectionStepState {
  backend: StateDisplay;
  ros: StateDisplay;
  done: boolean;
  pending: boolean;
  failed: boolean;
}

export function deriveConnectionStep({
  connected,
  active,
  reconnecting,
  error,
  telemetry,
}: ReadinessInput): ConnectionStepState {
  const status = telemetry?.status ?? null;
  let backend: StateDisplay = backendState(connected, active, reconnecting);
  if (!connected && !reconnecting && error) {
    backend = { label: 'Erro de conexão', tone: 'danger', glyph: 'error' };
  } else if (connected && !active) {
    backend = { label: 'Somente leitura', tone: 'warn', glyph: 'lock' };
  }
  const ros = rosState(connected, status);
  const done = connected && active && Boolean(status?.ros_connected);
  const pending = reconnecting || Boolean(connected && (!status || status.driver.state === 'starting'));
  const failed =
    (!connected && !reconnecting && Boolean(error)) ||
    (connected && Boolean(status) && !status?.ros_connected);
  return { backend, ros, done, pending, failed };
}

export interface DriverStepState {
  state: StateDisplay;
  checked: boolean;
  pending: boolean;
  canStart: boolean;
  canStop: boolean;
  error: string | null;
}

export function deriveDriverStep(
  connected: boolean,
  active: boolean,
  busy: boolean,
  telemetry: TelemetryMessage | null,
): DriverStepState {
  const status = telemetry?.status ?? null;
  const driverStateValue = status?.driver.state ?? 'stopped';
  const state = driverState(connected, status);
  const checked = Boolean(status?.driver.state === 'connected' && status.driver_connected);
  const pending = driverStateValue === 'starting' || driverStateValue === 'stopping';
  const canStart =
    connected &&
    active &&
    !busy &&
    driverStateValue !== 'connected' &&
    !pending;
  const canStop = connected && active && !busy && driverStateValue === 'connected';
  return {
    state,
    checked,
    pending,
    canStart,
    canStop,
    error: status?.driver.error ?? null,
  };
}

export interface ControlStepState {
  state: StateDisplay;
  done: boolean;
  blocked: boolean;
  canResume: boolean;
  hint: string | null;
}

export function deriveControlStep(
  connected: boolean,
  active: boolean,
  busy: boolean,
  telemetry: TelemetryMessage | null,
): ControlStepState {
  const status = connected ? telemetry?.status ?? null : null;
  if (!connected || !status) {
    return {
      state: { label: 'Aguardando', tone: 'neutral', glyph: 'minus' },
      done: false,
      blocked: false,
      canResume: false,
      hint: null,
    };
  }

  if (status.estop_active) {
    return {
      state: { label: 'Emergência ativa', tone: 'danger', glyph: 'lock' },
      done: false,
      blocked: true,
      canResume: false,
      hint: 'Libere a emergência na parada de emergência antes de retomar o controle.',
    };
  }

  if (status.watchdog_locked) {
    const canResume = Boolean(!busy && status.driver_connected);
    return {
      state: { label: 'Bloqueado · watchdog', tone: 'danger', glyph: 'lock' },
      done: false,
      blocked: true,
      canResume,
      hint: status.driver_connected
        ? status.watchdog_reason
          ? `Motivo: ${status.watchdog_reason}. Retome o controle para liberar os comandos.`
          : 'Retome o controle para liberar os comandos.'
        : 'Ligue o driver P2OS antes de retomar o controle.',
    };
  }

  if (!active) {
    return {
      state: { label: 'Somente leitura', tone: 'warn', glyph: 'lock' },
      done: false,
      blocked: true,
      canResume: false,
      hint: 'Outro dispositivo está com o controle ativo.',
    };
  }

  return {
    state: { label: 'Liberado', tone: 'ok', glyph: 'check' },
    done: true,
    blocked: false,
    canResume: false,
    hint: null,
  };
}

export interface MotorStepState {
  state: StateDisplay;
  checked: boolean;
  pending: boolean;
  canEnable: boolean;
  canDisable: boolean;
  hint: string | null;
  stallLabel: string;
  stallStale: boolean;
}

export function deriveMotorStep(
  connected: boolean,
  active: boolean,
  busy: boolean,
  telemetry: TelemetryMessage | null,
): MotorStepState {
  const status = connected ? telemetry?.status ?? null : null;
  const motorStateInfo = telemetry?.motor_state ?? null;
  const stallInfo = telemetry?.stall_info ?? null;
  const state = motorTelemetryState(connected, status, motorStateInfo);
  const checked = Boolean(status?.motor_enabled);
  const pending = Boolean(motorStateInfo?.quality === 'stale');

  const stallFresh = stallInfo?.quality === 'fresh';
  const stallLabel = stallFresh
    ? [stallInfo?.left ? 'roda esquerda' : null, stallInfo?.right ? 'roda direita' : null]
        .filter(Boolean)
        .join(' e ')
    : '';
  const stallStale = stallInfo?.quality === 'stale';

  let hint: string | null = null;
  if (!checked && !busy && connected && status) {
    if (!active) hint = 'Painel em modo leitura: outro dispositivo está com o controle ativo.';
    else if (status.estop_active) hint = 'Libere a emergência antes de habilitar os motores.';
    else if (!status.driver_connected) hint = 'Ligue o driver P2OS para habilitar os motores.';
    else if (motorStateInfo?.quality === 'stale') {
      hint = 'Leitura de /motor_state desatualizada; aguarde a telemetria atual antes de habilitar.';
    } else if (motorStateInfo?.quality === 'invalid') {
      hint = 'Leitura de /motor_state inválida; verifique o driver P2OS.';
    }
  }

  const canEnable = Boolean(
    connected &&
      active &&
      !busy &&
      status &&
      !status.motor_enabled &&
      status.driver_connected &&
      !status.estop_active &&
      status.driver.state === 'connected' &&
      motorStateInfo?.quality !== 'stale' &&
      motorStateInfo?.quality !== 'invalid',
  );
  const canDisable = Boolean(connected && active && !busy && status?.motor_enabled);

  return {
    state,
    checked,
    pending,
    canEnable,
    canDisable,
    hint,
    stallLabel,
    stallStale,
  };
}

export function qualityHint(quality: TelemetryQuality | undefined): string | null {
  if (quality === 'stale') return 'dados desatualizados';
  if (quality === 'invalid') return 'dados inválidos';
  if (quality === 'unavailable') return 'sem leitura';
  return null;
}

import type { Direction, DriverState, MotorStateInfo, Status } from '../types/robot';

export type Tone = 'ok' | 'warn' | 'danger' | 'neutral' | 'accent';
export type StatusGlyph = 'check' | 'alert' | 'error' | 'minus' | 'lock' | 'wait';

export interface StateDisplay {
  label: string;
  tone: Tone;
  glyph: StatusGlyph;
}

export const DIRECTION_LABELS: Record<Direction, string> = {
  forward: 'Frente',
  backward: 'Ré',
  left: 'Esquerda',
  right: 'Direita',
};

export const DIRECTION_NAMES: Record<Direction, string> = {
  forward: 'para frente',
  backward: 'para trás',
  left: 'para a esquerda',
  right: 'para a direita',
};

const DRIVER_STATE_LABELS: Record<DriverState, string> = {
  stopped: 'Desligado',
  starting: 'Iniciando',
  connected: 'Conectado',
  stopping: 'Encerrando',
  error: 'Erro',
};

export function driverStateLabel(state: DriverState): string {
  return DRIVER_STATE_LABELS[state];
}

export function backendState(connected: boolean, active: boolean, reconnecting: boolean): StateDisplay {
  if (connected) {
    return active
      ? { label: 'Conectado', tone: 'ok', glyph: 'check' }
      : { label: 'Somente leitura', tone: 'warn', glyph: 'lock' };
  }
  if (reconnecting) return { label: 'Reconectando', tone: 'warn', glyph: 'wait' };
  return { label: 'Offline', tone: 'neutral', glyph: 'minus' };
}

export function rosState(connected: boolean, status: Status | null): StateDisplay {
  if (!connected || !status) return { label: 'Aguardando', tone: 'neutral', glyph: 'minus' };
  return status.ros_connected
    ? { label: 'Ativo', tone: 'ok', glyph: 'check' }
    : { label: 'Sem sinal', tone: 'danger', glyph: 'error' };
}

export function driverState(connected: boolean, status: Status | null): StateDisplay {
  if (!connected || !status) return { label: 'Aguardando', tone: 'neutral', glyph: 'minus' };
  switch (status.driver.state) {
    case 'connected':
      return status.driver_connected
        ? { label: 'Conectado', tone: 'ok', glyph: 'check' }
        : { label: 'Erro de comunicação', tone: 'danger', glyph: 'alert' };
    case 'starting':
      return { label: 'Iniciando', tone: 'warn', glyph: 'wait' };
    case 'stopping':
      return { label: 'Encerrando', tone: 'warn', glyph: 'wait' };
    case 'error':
      return { label: 'Erro', tone: 'danger', glyph: 'error' };
    default:
      return { label: 'Desligado', tone: 'neutral', glyph: 'minus' };
  }
}

export function motorState(connected: boolean, status: Status | null): StateDisplay {
  if (!connected || !status) return { label: 'Aguardando', tone: 'neutral', glyph: 'minus' };
  if (status.motor_enabled) {
    if (status.estop_active) return { label: 'Habilitados · emergência', tone: 'danger', glyph: 'lock' };
    if (status.watchdog_locked) return { label: 'Habilitados · bloqueados', tone: 'warn', glyph: 'lock' };
    return { label: 'Habilitados', tone: 'ok', glyph: 'check' };
  }
  if (status.estop_active) return { label: 'Desabilitados · emergência', tone: 'danger', glyph: 'lock' };
  return { label: 'Desabilitados', tone: 'neutral', glyph: 'minus' };
}

export function motorTelemetryState(
  connected: boolean,
  status: Status | null,
  info: MotorStateInfo | null | undefined,
): StateDisplay {
  if (!connected || !status) return { label: 'Aguardando', tone: 'neutral', glyph: 'minus' };
  if (info) {
    if (info.quality === 'stale' || info.state === 'stale') {
      return { label: 'Telemetria desatualizada', tone: 'warn', glyph: 'wait' };
    }
    if (info.quality === 'invalid' || info.state === 'invalid') {
      return { label: 'Leitura inválida', tone: 'danger', glyph: 'alert' };
    }
    if (info.quality === 'unavailable' || info.state === 'unknown') {
      if (status.driver.state !== 'connected') {
        return { label: 'Desabilitados', tone: 'neutral', glyph: 'minus' };
      }
      return { label: 'Sem telemetria', tone: 'warn', glyph: 'wait' };
    }
    if (info.state === 'enabled') {
      if (status.estop_active) return { label: 'Habilitados · emergência', tone: 'danger', glyph: 'lock' };
      if (status.watchdog_locked) return { label: 'Habilitados · bloqueados', tone: 'warn', glyph: 'lock' };
      return { label: 'Habilitados', tone: 'ok', glyph: 'check' };
    }
    if (status.estop_active) return { label: 'Desabilitados · emergência', tone: 'danger', glyph: 'lock' };
    return { label: 'Desabilitados', tone: 'neutral', glyph: 'minus' };
  }
  return motorState(connected, status);
}

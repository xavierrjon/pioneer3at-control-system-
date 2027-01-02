import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../services/api';
import {
  DEFAULT_TELEMETRY_TIMEOUTS,
  unavailableBattery,
  unavailableMotorState,
  unavailableOdometry,
  unavailableSonarInfo,
  unavailableStallInfo,
} from '../lib/telemetry';
import type { Direction, ServerMessage, Status, TelemetryMessage } from '../types/robot';

const PIN_STORAGE_KEY = 'pioneer_control_pin';
const HOLD_REPEAT_MS = 50;
const STABLE_CONNECTION_MS = 5000;
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 5000;

function mergeStatus(previous: TelemetryMessage | null, status: Status): TelemetryMessage {
  if (!previous) {
    return {
      type: 'telemetry',
      simulation: status.simulation,
      status,
      battery_voltage: null,
      motor_enabled: status.motor_enabled,
      linear_velocity: 0,
      angular_velocity: 0,
      pose: { x: 0, y: 0, yaw: 0 },
      sonar: [],
      stall: { left: false, right: false, left_vel: 0, right_vel: 0 },
      driver_connected: status.driver_connected,
      ros_connected: status.ros_connected,
      timeouts: DEFAULT_TELEMETRY_TIMEOUTS,
      battery: unavailableBattery(),
      odometry: unavailableOdometry(),
      sonar_info: unavailableSonarInfo(),
      motor_state: status.motor_state ?? unavailableMotorState(),
      stall_info: unavailableStallInfo(),
    };
  }
  return {
    ...previous,
    status,
    simulation: status.simulation,
    motor_enabled: status.motor_enabled,
    driver_connected: status.driver_connected,
    ros_connected: status.ros_connected,
  };
}

export function useRobotControl() {
  const [pinInput, setPinInput] = useState('1234');
  const [pin, setPin] = useState('');
  const [connected, setConnected] = useState(false);
  const [active, setActive] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryMessage | null>(null);
  const [telemetryReceivedAt, setTelemetryReceivedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pressedDirection, setPressedDirection] = useState<Direction | null>(null);
  const [linearSpeed, setLinearSpeedState] = useState(0.15);
  const [angularSpeed, setAngularSpeedState] = useState(0.40);
  const [spinDirection, setSpinDirection] = useState<'left' | 'right'>('left');

  const wsRef = useRef<WebSocket | null>(null);
  const holdRef = useRef<Direction | null>(null);
  const holdPointerRef = useRef<number | null>(null);
  const repeatTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const shouldReconnectRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const openedAtRef = useRef(0);
  const pinRef = useRef('');
  const linearSpeedRef = useRef(linearSpeed);
  const angularSpeedRef = useRef(angularSpeed);
  const telemetryRef = useRef<TelemetryMessage | null>(null);
  const connectRef = useRef<(nextPin?: string) => void>(() => {});

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  const clearHoldTimer = useCallback(() => {
    if (repeatTimerRef.current !== null) {
      window.clearInterval(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
  }, []);

  const releaseHold = useCallback(
    (sendStop: boolean, pointerId?: number) => {
      // Ignore releases from a different pointer than the one currently holding
      // the command (multi-touch: lifting an older finger must not stop a new one).
      if (pointerId !== undefined && holdPointerRef.current !== pointerId) return;
      clearHoldTimer();
      const wasHeld = holdRef.current;
      holdRef.current = null;
      holdPointerRef.current = null;
      setPressedDirection(null);
      if (sendStop && wasHeld && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'stop' }));
      }
    },
    [clearHoldTimer],
  );

  const send = useCallback((payload: object): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError('Sem conexão com o backend');
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const emitMovement = useCallback(
    (direction: Direction) => {
      send({
        type: 'movement',
        direction,
        linear_speed: linearSpeedRef.current,
        angular_speed: angularSpeedRef.current,
      });
    },
    [send],
  );

  const openSocket = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    const ws = wsRef.current;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws/control?pin=${encodeURIComponent(pinRef.current)}`;
    const socket = new WebSocket(url);
    wsRef.current = socket;

    socket.onopen = () => {
      setConnected(true);
      setReconnecting(false);
      setError(null);
      openedAtRef.current = Date.now();
    };

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data as string) as ServerMessage;
        if (message.type === 'telemetry') {
          setTelemetry(message);
          setTelemetryReceivedAt(Date.now());
        } else if (message.type === 'connected') {
          setActive(message.active);
        } else if (message.type === 'ack') {
          if (message.action === 'claim_control') setActive(true);
        } else if (message.type === 'error') {
          setError(message.message);
        }
      } catch {
        setError('Mensagem inválida recebida do backend');
      }
    };

    socket.onclose = (event) => {
      setConnected(false);
      setActive(false);
      releaseHold(false);
      const wasStable = openedAtRef.current > 0 && Date.now() - openedAtRef.current >= STABLE_CONNECTION_MS;
      openedAtRef.current = 0;

      if (event.code === 1008) {
        shouldReconnectRef.current = false;
        setReconnecting(false);
        setPin('');
        sessionStorage.removeItem(PIN_STORAGE_KEY);
        setError(event.reason === 'PIN inválido' ? 'PIN inválido. Informe o PIN configurado no backend.' : 'Conexão rejeitada pelo backend (código 1008).');
        return;
      }
      if (!shouldReconnectRef.current) {
        setReconnecting(false);
        return;
      }

      void (async () => {
        // Older backends reject an invalid PIN before accept, so the browser only
        // reports 1006. Confirm via HTTP before scheduling another reconnect.
        if (event.code === 1006) {
          try {
            const check = await fetch('/api/status', { headers: { 'X-Control-Pin': pinRef.current } });
            if (check.status === 401 || check.status === 403) {
              shouldReconnectRef.current = false;
              setReconnecting(false);
              setPin('');
              sessionStorage.removeItem(PIN_STORAGE_KEY);
              setError('PIN inválido. Informe o PIN configurado no backend.');
              return;
            }
            if (check.status === 429) {
              shouldReconnectRef.current = false;
              setReconnecting(false);
              let detail = 'Muitas tentativas de PIN. Aguarde antes de tentar novamente.';
              try {
                const payload = (await check.json()) as { detail?: string };
                if (typeof payload.detail === 'string') detail = payload.detail;
              } catch {
                // keep default
              }
              setError(detail);
              return;
            }
          } catch {
            // Backend unreachable; keep retrying with backoff.
          }
        }
        if (!shouldReconnectRef.current || wsRef.current !== socket) return;
        if (wasStable) reconnectAttemptRef.current = 0;
        const attempt = reconnectAttemptRef.current++;
        const delay = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS);
        setReconnecting(true);
        reconnectTimerRef.current = window.setTimeout(openSocket, delay);
      })();
    };
  }, [releaseHold]);

  const connect = useCallback(
    (nextPin?: string) => {
      const value = (nextPin ?? pinInput).trim();
      if (!value) {
        setError('Informe o PIN de controle');
        return;
      }
      pinRef.current = value;
      setPin(value);
      setPinInput(value);
      sessionStorage.setItem(PIN_STORAGE_KEY, value);
      shouldReconnectRef.current = true;
      reconnectAttemptRef.current = 0;
      openedAtRef.current = 0;
      setReconnecting(false);
      openSocket();
    },
    [openSocket, pinInput],
  );

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  const disconnect = useCallback(() => {
    shouldReconnectRef.current = false;
    setReconnecting(false);
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    releaseHold(false);
    wsRef.current?.close();
    wsRef.current = null;
    sessionStorage.removeItem(PIN_STORAGE_KEY);
    setPin('');
    setConnected(false);
    setActive(false);
  }, [releaseHold]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pinFromUrl = params.get('pin')?.trim();
    if (pinFromUrl) {
      // Remove o PIN da barra de endereço depois de ler; ele fica salvo só nesta sessão.
      params.delete('pin');
      const remaining = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`);
    }
    const saved = sessionStorage.getItem(PIN_STORAGE_KEY);
    const initialPin = pinFromUrl || saved;
    if (initialPin) {
      setPinInput(initialPin);
      connectRef.current(initialPin);
    }
    return () => {
      shouldReconnectRef.current = false;
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      if (repeatTimerRef.current !== null) window.clearInterval(repeatTimerRef.current);
      wsRef.current?.close();
    };
  }, []);

  const maxLinearSpeed = telemetry?.status.limits.linear;
  const maxAngularSpeed = telemetry?.status.limits.angular;

  useEffect(() => {
    if (maxLinearSpeed !== undefined && Number.isFinite(maxLinearSpeed) && linearSpeedRef.current > maxLinearSpeed) {
      const clamped = Math.max(0.01, maxLinearSpeed);
      linearSpeedRef.current = clamped;
      setLinearSpeedState(clamped);
    }
    if (maxAngularSpeed !== undefined && Number.isFinite(maxAngularSpeed) && angularSpeedRef.current > maxAngularSpeed) {
      const clamped = Math.max(0.01, maxAngularSpeed);
      angularSpeedRef.current = clamped;
      setAngularSpeedState(clamped);
    }
  }, [maxLinearSpeed, maxAngularSpeed]);

  const setLinearSpeed = useCallback((value: number) => {
    const limit = telemetryRef.current?.status.limits.linear;
    const clamped = limit === undefined ? value : Math.min(value, limit);
    linearSpeedRef.current = clamped;
    setLinearSpeedState(clamped);
  }, []);

  const setAngularSpeed = useCallback((value: number) => {
    const limit = telemetryRef.current?.status.limits.angular;
    const clamped = limit === undefined ? value : Math.min(value, limit);
    angularSpeedRef.current = clamped;
    setAngularSpeedState(clamped);
  }, []);

  const refreshStatus = useCallback(async () => {
    const currentPin = pinRef.current;
    if (!currentPin) return;
    try {
      const status = await api.status(currentPin);
      setTelemetry((prev) => mergeStatus(prev, status));
    } catch {
      // WebSocket telemetry will refresh shortly.
    }
  }, []);

  const runAction = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        await refreshStatus();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Falha na comunicação com o backend');
      } finally {
        setBusy(false);
      }
    },
    [refreshStatus],
  );

  const canMove = Boolean(
    connected &&
      active &&
      telemetry?.status.ros_connected &&
      telemetry?.status.driver_connected &&
      telemetry?.status.motor_enabled &&
      !telemetry?.status.estop_active &&
      !telemetry?.status.watchdog_locked &&
      !telemetry?.status.spin.active,
  );

  const startHold = useCallback(
    (direction: Direction, pointerId?: number) => {
      if (!canMove || busy) return;
      if (holdRef.current === direction && holdPointerRef.current === (pointerId ?? null)) return;
      releaseHold(true);
      holdRef.current = direction;
      holdPointerRef.current = pointerId ?? null;
      setPressedDirection(direction);
      emitMovement(direction);
      clearHoldTimer();
      repeatTimerRef.current = window.setInterval(() => emitMovement(direction), HOLD_REPEAT_MS);
    },
    [busy, canMove, clearHoldTimer, emitMovement, releaseHold],
  );

  const endHold = useCallback((pointerId?: number) => releaseHold(true, pointerId), [releaseHold]);

  const stop = useCallback(() => {
    releaseHold(true);
    send({ type: 'stop' });
  }, [releaseHold, send]);

  useEffect(() => {
    const onPointerRelease = (event: PointerEvent) => endHold(event.pointerId);
    const onRelease = () => endHold();
    const onVisibility = () => {
      if (document.hidden) endHold();
    };
    window.addEventListener('pointerup', onPointerRelease);
    window.addEventListener('pointercancel', onPointerRelease);
    window.addEventListener('blur', onRelease);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerup', onPointerRelease);
      window.removeEventListener('pointercancel', onPointerRelease);
      window.removeEventListener('blur', onRelease);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [endHold]);

  const startSpin = useCallback(
    (direction: 'left' | 'right') => {
      if (!canMove || busy) return;
      setSpinDirection(direction);
      releaseHold(true);
      send({
        type: 'spin_360',
        direction,
        angular_speed: angularSpeedRef.current,
      });
    },
    [busy, canMove, releaseHold, send],
  );

  const spin360 = useCallback(() => startSpin(spinDirection), [spinDirection, startSpin]);

  const emergencyStop = useCallback(() => {
    releaseHold(true);
    // Prefer WS for the active operator; fallback to HTTP for safety.
    if (!send({ type: 'estop' })) {
      void runAction(() => api.estop(pinRef.current));
    }
  }, [releaseHold, runAction, send]);

  const resetEstop = useCallback(() => {
    if (send({ type: 'reset_estop' })) return;
    void runAction(() => api.resetEstop(pinRef.current));
  }, [runAction, send]);

  const resume = useCallback(() => {
    if (send({ type: 'resume' })) return;
    void runAction(() => api.resume(pinRef.current));
  }, [runAction, send]);

  const claimControl = useCallback(() => {
    send({ type: 'claim_control' });
  }, [send]);

  return {
    pin,
    pinInput,
    setPinInput,
    connect,
    disconnect,
    connected,
    active,
    reconnecting,
    telemetry,
    telemetryReceivedAt,
    error,
    clearError: () => setError(null),
    busy,
    canMove,
    pressedDirection,
    linearSpeed,
    setLinearSpeed,
    angularSpeed,
    setAngularSpeed,
    spinDirection,
    setSpinDirection,
    startHold,
    endHold,
    stop,
    spin360,
    startSpin,
    emergencyStop,
    resetEstop,
    resume,
    claimControl,
    startDriver: () => runAction(() => api.startDriver(pinRef.current)),
    stopDriver: () => runAction(() => api.stopDriver(pinRef.current)),
    enableMotors: () => runAction(() => api.enableMotors(pinRef.current)),
    disableMotors: () => runAction(() => api.disableMotors(pinRef.current)),
  };
}

export type RobotControl = ReturnType<typeof useRobotControl>;

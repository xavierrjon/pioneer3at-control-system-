import { CircleDashed, Cpu, FlaskConical } from 'lucide-react';
import type { TelemetryMessage } from '../../types/robot';
import {
  backendState,
  driverState,
  motorTelemetryState,
  rosState,
  type StateDisplay,
} from '../../lib/status';
import { StateIcon } from './StateIcon';

interface Props {
  connected: boolean;
  active: boolean;
  reconnecting: boolean;
  telemetry: TelemetryMessage | null;
}

interface Node {
  label: string;
  state: StateDisplay;
}

export function OperationalChain({ connected, active, reconnecting, telemetry }: Props) {
  const status = connected ? telemetry?.status ?? null : null;
  const mode = !connected
    ? 'unknown'
    : !status
      ? 'unknown'
      : status.simulation
        ? 'simulation'
        : 'hardware';

  const nodes: Node[] = [
    { label: 'Backend', state: backendState(connected, active, reconnecting) },
    { label: 'ROS 2', state: rosState(connected, status) },
    { label: 'Driver P2OS', state: driverState(connected, status) },
    { label: 'Motores', state: motorTelemetryState(connected, status, telemetry?.motor_state) },
  ];

  return (
    <section className="chain" aria-label="Cadeia de operação">
      <div className={`mode-strip mode-strip--${mode}`}>
        {mode === 'simulation' && (
          <>
            <FlaskConical className="icon icon--sm" aria-hidden="true" />
            <p>
              <strong>Modo simulação</strong>
              <span>Nenhum comando é enviado ao robô físico.</span>
            </p>
          </>
        )}
        {mode === 'hardware' && (
          <>
            <Cpu className="icon icon--sm" aria-hidden="true" />
            <p>
              <strong>Hardware real</strong>
              <span>Comandos enviados ao Pioneer 3-AT via ROS 2 / P2OS.</span>
            </p>
          </>
        )}
        {mode === 'unknown' && (
          <>
            <CircleDashed className="icon icon--sm" aria-hidden="true" />
            <p>
              <strong>Modo não confirmado</strong>
              <span>{reconnecting ? 'Reconectando ao backend.' : 'Conecte-se ao backend para confirmar.'}</span>
            </p>
          </>
        )}
      </div>

      <ol className="chain-nodes">
        {nodes.map((node, index) => (
          <li key={node.label} className={`chain-node chain-node--${node.state.tone}`}>
            <StateIcon glyph={node.state.glyph} className="icon icon--sm chain-node__icon" />
            <span className="chain-node__body">
              <span className="chain-node__label">{node.label}</span>
              <span className="chain-node__value">{node.state.label}</span>
            </span>
            {index < nodes.length - 1 && <span className="chain-node__connector" aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </section>
  );
}

import { CircleAlert, Power, PowerOff, RefreshCw, RotateCw, TriangleAlert } from 'lucide-react';
import type { RobotControl } from '../../hooks/useRobotControl';
import {
  deriveConnectionStep,
  deriveControlStep,
  deriveDriverStep,
  deriveMotorStep,
  type ReadinessInput,
} from '../../lib/readiness';
import { StateIcon } from '../status/StateIcon';
import { PowerSwitch } from './PowerSwitch';

interface Props {
  control: RobotControl;
  variant?: 'desktop' | 'mobile';
}

export function PreparationCard({ control, variant = 'desktop' }: Props) {
  const input: ReadinessInput = {
    connected: control.connected,
    active: control.active,
    reconnecting: control.reconnecting,
    error: control.error,
    telemetry: control.telemetry,
  };
  const connection = deriveConnectionStep(input);
  const driver = deriveDriverStep(control.connected, control.active, control.busy, control.telemetry);
  const controlStep = deriveControlStep(control.connected, control.active, control.busy, control.telemetry);
  const motor = deriveMotorStep(control.connected, control.active, control.busy, control.telemetry);
  const status = control.telemetry?.status ?? null;

  return (
    <section className={`panel prep-card prep-card--${variant}`} aria-labelledby="prep-title">
      <div className="panel__header">
        <div>
          <p className="panel__eyebrow">Checklist de partida</p>
          <h2 id="prep-title" className="panel__title">
            Preparar o robô
          </h2>
          <p className="panel__note">Siga as quatro etapas para liberar o movimento com segurança.</p>
        </div>
      </div>

      <ol className="prep-steps">
        <li className={`prep-step${connection.done ? ' prep-step--done' : ''}`}>
          <div className="prep-step__marker" aria-hidden="true">
            <span>1</span>
          </div>
          <div className="prep-step__body">
            <div className="prep-step__head">
              <div>
                <h3 className="prep-step__title">Conexão</h3>
                <p className="prep-step__subtitle">Backend e ponte ROS 2</p>
              </div>
              {connection.done ? (
                <span className="state state--ok">
                  <StateIcon glyph="check" />
                  Conectado
                </span>
              ) : connection.failed ? (
                <span className="state state--danger">
                  <StateIcon glyph="error" />
                  Verificar
                </span>
              ) : (
                <span className="state state--warn">
                  <StateIcon glyph="wait" />
                  {connection.pending ? 'Aguardando' : 'Pendente'}
                </span>
              )}
            </div>
            {!connection.done && (
              <div className="prep-step__states">
                <span className={`state state--${connection.backend.tone}`}>
                  <StateIcon glyph={connection.backend.glyph} />
                  Backend: {connection.backend.label}
                </span>
                <span className={`state state--${connection.ros.tone}`}>
                  <StateIcon glyph={connection.ros.glyph} />
                  ROS 2: {connection.ros.label}
                </span>
              </div>
            )}
          </div>
        </li>

        <li className={`prep-step${driver.checked ? ' prep-step--done' : ''}`}>
          <div className="prep-step__marker" aria-hidden="true">
            <span>2</span>
          </div>
          <div className="prep-step__body">
            <div className="prep-step__head">
              <div>
                <h3 className="prep-step__title">Driver P2OS</h3>
                <p className="prep-step__subtitle">Comunicação com o Pioneer</p>
              </div>
              <span className={`state state--${driver.state.tone}`}>
                <StateIcon glyph={driver.state.glyph} />
                {driver.state.label}
              </span>
            </div>

            {driver.error && (
              <p className="prep-step__error" role="alert">
                <CircleAlert className="icon icon--sm" aria-hidden="true" />
                {driver.error}
              </p>
            )}

            {variant === 'mobile' ? (
              <div className="prep-step__switch-row">
                <div>
                  <p className="prep-step__switch-label">Driver P2OS</p>
                  <p className="prep-step__switch-note">
                    Iniciar o driver não habilita os motores.
                  </p>
                </div>
                <PowerSwitch
                  checked={driver.checked}
                  disabled={driver.checked ? !driver.canStop : !driver.canStart}
                  busy={control.busy}
                  label={driver.checked ? 'Desligar driver P2OS' : 'Ligar driver P2OS'}
                  onChange={(next) => {
                    if (next) control.startDriver();
                    else control.stopDriver();
                  }}
                />
              </div>
            ) : (
              <div className="prep-step__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={control.startDriver}
                  disabled={!driver.canStart}
                  aria-label="Ligar driver P2OS"
                >
                  <Power className="icon" aria-hidden="true" />
                  {driver.pending ? 'Aguarde…' : 'Ligar driver'}
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={control.stopDriver}
                  disabled={!driver.canStop}
                  aria-label="Desligar driver P2OS"
                >
                  <PowerOff className="icon" aria-hidden="true" />
                  Desligar
                </button>
              </div>
            )}
            {variant === 'desktop' && <p className="prep-step__hint">Iniciar o driver não habilita os motores.</p>}
          </div>
        </li>

        <li className={`prep-step${controlStep.done ? ' prep-step--done' : ''}`}>
          <div className="prep-step__marker" aria-hidden="true">
            <span>3</span>
          </div>
          <div className="prep-step__body">
            <div className="prep-step__head">
              <div>
                <h3 className="prep-step__title">Controle</h3>
                <p className="prep-step__subtitle">Sessão exclusiva de operação</p>
              </div>
              <span className={`state state--${controlStep.state.tone}`}>
                <StateIcon glyph={controlStep.state.glyph} />
                {controlStep.state.label}
              </span>
            </div>

            {controlStep.blocked && (
              <p className={`prep-step__error prep-step__error--${controlStep.state.tone}`} role="status">
                {controlStep.state.tone === 'danger' ? (
                  <CircleAlert className="icon icon--sm" aria-hidden="true" />
                ) : (
                  <RotateCw className="icon icon--sm" aria-hidden="true" />
                )}
                {controlStep.hint}
              </p>
            )}

            {controlStep.canResume && (
              <div className="prep-step__actions">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={control.resume}
                  disabled={control.busy}
                >
                  <RefreshCw className="icon" aria-hidden="true" />
                  Retomar controle
                </button>
              </div>
            )}

            {controlStep.done && (
              <p className="prep-step__hint">
                {status?.simulation
                  ? 'Sessão liberada em modo simulação.'
                  : 'Sessão liberada para comandos deste dispositivo.'}
              </p>
            )}
          </div>
        </li>

        <li className={`prep-step${motor.checked ? ' prep-step--done' : ''}`}>
          <div className="prep-step__marker" aria-hidden="true">
            <span>4</span>
          </div>
          <div className="prep-step__body">
            <div className="prep-step__head">
              <div>
                <h3 className="prep-step__title">Motores</h3>
                <p className="prep-step__subtitle">Habilitação do acionamento</p>
              </div>
              <span className={`state state--${motor.state.tone}`}>
                <StateIcon glyph={motor.state.glyph} />
                {motor.state.label}
              </span>
            </div>

            {motor.stallLabel && (
              <p className="prep-step__error prep-step__error--danger" role="alert">
                <TriangleAlert className="icon icon--sm" aria-hidden="true" />
                Travamento detectado: {motor.stallLabel}.
              </p>
            )}
            {!motor.stallLabel && motor.stallStale && (
              <p className="prep-step__hint">Travamento: leitura de /motor_stall desatualizada.</p>
            )}
            {motor.hint && <p className="prep-step__hint">{motor.hint}</p>}

            {variant === 'mobile' ? (
              <div className="prep-step__switch-row">
                <div>
                  <p className="prep-step__switch-label">Motores</p>
                  <p className="prep-step__switch-note">Habilite apenas com a área livre.</p>
                </div>
                <PowerSwitch
                  checked={motor.checked}
                  disabled={motor.checked ? !motor.canDisable : !motor.canEnable}
                  busy={control.busy}
                  label={motor.checked ? 'Desabilitar motores' : 'Habilitar motores'}
                  onChange={(next) => {
                    if (next) control.enableMotors();
                    else control.disableMotors();
                  }}
                />
              </div>
            ) : (
              <div className="prep-step__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={control.enableMotors}
                  disabled={!motor.canEnable}
                  aria-label="Habilitar motores"
                >
                  Habilitar motores
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={control.disableMotors}
                  disabled={!motor.canDisable}
                  aria-label="Desabilitar motores"
                >
                  Desabilitar
                </button>
              </div>
            )}
          </div>
        </li>
      </ol>
    </section>
  );
}

import type { FormEvent } from 'react';
import { LogIn, ShieldCheck } from 'lucide-react';
import { RobotPhoto } from '../robot/RobotPhoto';

interface Props {
  pinInput: string;
  setPinInput: (value: string) => void;
  connect: () => void;
  reconnecting: boolean;
}

const START_STEPS = [
  {
    title: 'Conectar ao backend',
    detail: 'Informe o PIN de controle para assumir a sessão de operação.',
  },
  {
    title: 'Ligar o driver P2OS',
    detail: 'Inicia a comunicação com o Pioneer via ROS 2. Os motores continuam desabilitados.',
  },
  {
    title: 'Habilitar os motores',
    detail: 'Com a telemetria confirmada, libere o movimento e ajuste as velocidades.',
  },
];

export function ConnectionScreen({ pinInput, setPinInput, connect, reconnecting }: Props) {
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    connect();
  };

  return (
    <div className="connection-layout">
      <section className="card connection-card" aria-labelledby="connection-title">
        <div className="connection-card__intro">
          <span className="connection-card__icon" aria-hidden="true">
            <ShieldCheck className="icon" />
          </span>
          <div>
            <h2 id="connection-title" className="connection-card__title">
              Acessar a estação de controle
            </h2>
            <p className="connection-card__note">
              O PIN é definido no backend. A sessão fica salva apenas neste navegador.
            </p>
          </div>
        </div>

        <form className="connection-form" onSubmit={onSubmit}>
          <label className="field" htmlFor="control-pin">
            <span className="field__label">PIN de controle</span>
            <input
              id="control-pin"
              className="input input--pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pinInput}
              onChange={(event) => setPinInput(event.target.value)}
              placeholder="••••"
            />
          </label>
          <button type="submit" className="btn btn--primary connection-form__submit">
            <LogIn className="icon" aria-hidden="true" />
            {reconnecting ? 'Conectar agora' : 'Conectar'}
          </button>
        </form>
      </section>

      <section className="card connection-preview" aria-labelledby="start-sequence-title">
        <div className="connection-preview__art">
          <RobotPhoto />
        </div>
        <div className="connection-preview__body">
          <h2 id="start-sequence-title" className="card__title">
            Sequência de partida
          </h2>
          <ol className="start-sequence__list">
            {START_STEPS.map((step, index) => (
              <li key={step.title} className="start-sequence__step">
                <span className="start-sequence__index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <p className="start-sequence__title">{step.title}</p>
                  <p className="start-sequence__detail">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

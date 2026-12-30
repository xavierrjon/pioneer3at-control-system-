import type { FormEvent } from 'react';
import { LogIn } from 'lucide-react';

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
      <section className="panel connection-card" aria-labelledby="connection-title">
        <div className="panel__header">
          <div>
            <h2 id="connection-title" className="panel__title panel__title--lg">
              Conectar ao backend
            </h2>
            <p className="panel__note">O PIN é definido no backend. A sessão fica salva apenas neste navegador.</p>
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

      <aside className="panel start-sequence" aria-labelledby="start-sequence-title">
        <h2 id="start-sequence-title" className="panel__title">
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
      </aside>
    </div>
  );
}

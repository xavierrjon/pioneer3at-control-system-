import { LockKeyhole, OctagonX, UnlockKeyhole } from 'lucide-react';

interface Props {
  active: boolean;
  busy: boolean;
  emergencyStop: () => void;
  resetEstop: () => void;
}

export function EmergencyStation({ active, busy, emergencyStop, resetEstop }: Props) {
  if (active) {
    return (
      <section className="emergency emergency--active" aria-label="Parada de emergência">
        <div className="emergency__locked" role="alert">
          <LockKeyhole className="icon emergency__locked-icon" aria-hidden="true" />
          <div>
            <p className="emergency__locked-title">Emergência ativa</p>
            <p className="emergency__locked-detail">
              Movimento bloqueado. Os motores permanecem desabilitados após a liberação.
            </p>
          </div>
        </div>
        <button type="button" className="emergency__reset" onClick={resetEstop} disabled={busy}>
          <UnlockKeyhole className="icon" aria-hidden="true" />
          Liberar emergência
        </button>
      </section>
    );
  }

  return (
    <section className="emergency" aria-label="Parada de emergência">
      <button
        type="button"
        className="emergency__trigger"
        onClick={emergencyStop}
        disabled={busy}
        aria-label="Parada de emergência"
      >
        <OctagonX className="icon emergency__trigger-icon" aria-hidden="true" />
        <span className="emergency__trigger-body">
          <span className="emergency__trigger-title">Parada de emergência</span>
          <span className="emergency__trigger-note">Bloqueia comandos e desabilita os motores</span>
        </span>
      </button>
    </section>
  );
}

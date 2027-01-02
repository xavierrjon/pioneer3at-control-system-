import { LockKeyhole, OctagonX, UnlockKeyhole } from 'lucide-react';

interface Props {
  active: boolean;
  busy: boolean;
  emergencyStop: () => void;
  resetEstop: () => void;
  variant?: 'header' | 'mobile';
}

export function EmergencyStation({ active, busy, emergencyStop, resetEstop, variant = 'mobile' }: Props) {
  if (active) {
    return (
      <section className={`emergency emergency--active emergency--${variant}`} aria-label="Parada de emergência">
        <div className="emergency__locked" role="alert">
          <LockKeyhole className="icon emergency__locked-icon" aria-hidden="true" />
          <div className="emergency__locked-text">
            <p className="emergency__locked-title">Emergência ativa</p>
            <p className="emergency__locked-detail">
              {variant === 'mobile'
                ? 'Movimento bloqueado por software. Os motores permanecem desabilitados após liberar. O e-stop físico do robô tem prioridade.'
                : 'Movimento bloqueado por software · motores desabilitados · use o e-stop físico em risco real'}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn emergency__reset"
          onClick={resetEstop}
          disabled={busy}
          aria-label="Liberar emergência"
        >
          <UnlockKeyhole className="icon" aria-hidden="true" />
          <span>{variant === 'mobile' ? 'Liberar emergência' : 'Liberar'}</span>
        </button>
      </section>
    );
  }

  return (
    <button
      type="button"
      className={`emergency__trigger emergency__trigger--${variant}`}
      onClick={emergencyStop}
      disabled={busy}
      aria-label="Parada de emergência"
    >
      <OctagonX className="icon emergency__trigger-icon" aria-hidden="true" />
      <span className="emergency__trigger-body">
        <span className="emergency__trigger-title">Parada de emergência</span>
        {variant === 'mobile' && (
          <span className="emergency__trigger-note">Bloqueio por software; não substitui o e-stop físico do robô</span>
        )}
      </span>
    </button>
  );
}

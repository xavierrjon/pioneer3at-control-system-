import type { Tone } from './status';
import type { StatusGlyph } from './status';
import { localizeDecimalText } from './format';

export interface SpinOutcome {
  tone: Exclude<Tone, 'accent'>;
  glyph: StatusGlyph;
  title: string;
  detail: string;
  completed: boolean;
}

const CANCEL_REASONS: Record<string, string> = {
  'parada solicitada': 'Parada solicitada pelo operador.',
  'parada de emergência': 'Parada de emergência acionada.',
  'perda de conexão': 'Conexão com o operador perdida.',
  'perda das condições de segurança': 'Condições de segurança interrompidas.',
  'driver encerrando': 'Driver encerrado.',
  'comando de motores': 'Comando de motores recebido.',
  'odometria desatualizada': 'Odometria desatualizada.',
  'rotação não detectada': 'Rotação não detectada.',
};

export function translateSpinReason(reason: string): string {
  const clean = reason.trim();
  const example = clean.match(/^rotação não detectada \(.+\)$/);
  if (example) return 'Rotação não detectada. Verifique motores e obstáculos.';
  const translated = CANCEL_REASONS[clean];
  if (translated) return translated;
  return `${localizeDecimalText(clean)}.`;
}

export function parseSpinOutcome(raw: string | null): SpinOutcome | null {
  if (!raw) return null;

  const completed = raw.match(/^concluído \((.+)\)$/);
  if (completed) {
    return {
      tone: 'ok',
      glyph: 'check',
      title: 'Giro concluído',
      detail: localizeDecimalText(completed[1]),
      completed: true,
    };
  }

  const failed = raw.match(/^falha: (.+)$/);
  if (failed) {
    return {
      tone: 'danger',
      glyph: 'error',
      title: 'Giro interrompido',
      detail: translateSpinReason(failed[1]),
      completed: false,
    };
  }

  const cancelled = raw.match(/^cancelado: (.+)$/);
  if (cancelled) {
    const reason = cancelled[1].trim();
    const requested = reason === 'parada solicitada';
    return {
      tone: requested ? 'neutral' : 'warn',
      glyph: requested ? 'minus' : 'alert',
      title: requested ? 'Giro interrompido' : 'Giro cancelado',
      detail: translateSpinReason(reason),
      completed: false,
    };
  }

  return {
    tone: 'neutral',
    glyph: 'minus',
    title: 'Último giro',
    detail: localizeDecimalText(raw),
    completed: false,
  };
}

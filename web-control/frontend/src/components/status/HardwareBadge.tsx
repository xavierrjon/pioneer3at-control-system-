import { Cpu, FlaskConical, HelpCircle } from 'lucide-react';

export type HardwareMode = 'hardware' | 'simulation' | 'unknown';

interface Props {
  mode: HardwareMode;
}

export function HardwareBadge({ mode }: Props) {
  if (mode === 'simulation') {
    return (
      <span className="hardware-badge hardware-badge--simulation">
        <FlaskConical className="icon icon--sm" aria-hidden="true" />
        Simulação
      </span>
    );
  }
  if (mode === 'hardware') {
    return (
      <span className="hardware-badge hardware-badge--hardware">
        <Cpu className="icon icon--sm" aria-hidden="true" />
        Hardware real
      </span>
    );
  }
  return (
    <span className="hardware-badge hardware-badge--unknown">
      <HelpCircle className="icon icon--sm" aria-hidden="true" />
      Modo não confirmado
    </span>
  );
}

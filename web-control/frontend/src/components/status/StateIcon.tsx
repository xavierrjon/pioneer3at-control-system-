import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, CircleX, LockKeyhole } from 'lucide-react';
import type { StatusGlyph } from '../../lib/status';

const GLYPHS = {
  check: CircleCheck,
  alert: CircleAlert,
  error: CircleX,
  minus: CircleMinus,
  lock: LockKeyhole,
  wait: CircleDashed,
} satisfies Record<StatusGlyph, typeof CircleCheck>;

interface Props {
  glyph: StatusGlyph;
  className?: string;
}

export function StateIcon({ glyph, className = 'icon icon--sm' }: Props) {
  const Glyph = GLYPHS[glyph];
  return <Glyph className={className} aria-hidden="true" />;
}

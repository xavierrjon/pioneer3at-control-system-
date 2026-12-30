import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Square } from 'lucide-react';
import type { Direction } from '../../types/robot';
import { DIRECTION_LABELS } from '../../lib/status';

interface Props {
  canMove: boolean;
  busy: boolean;
  pressedDirection: Direction | null;
  startHold: (direction: Direction) => void;
  endHold: () => void;
  stop: () => void;
}

const DIRECTION_ICONS = {
  forward: ArrowUp,
  backward: ArrowDown,
  left: ArrowLeft,
  right: ArrowRight,
} satisfies Record<Direction, typeof ArrowUp>;

function isActivationKey(key: string): boolean {
  return key === ' ' || key === 'Enter';
}

export function DirectionPad({ canMove, busy, pressedDirection, startHold, endHold, stop }: Props) {
  const disabled = !canMove || busy;

  const keyProps = (direction: Direction) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      startHold(direction);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      endHold();
    },
    onPointerCancel: () => endHold(),
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!isActivationKey(event.key) || event.repeat) return;
      event.preventDefault();
      startHold(direction);
    },
    onKeyUp: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!isActivationKey(event.key)) return;
      event.preventDefault();
      endHold();
    },
    onBlur: () => {
      if (pressedDirection === direction) endHold();
    },
  });

  const renderKey = (direction: Direction) => {
    const Icon = DIRECTION_ICONS[direction];
    const active = pressedDirection === direction;
    return (
      <button
        type="button"
        className={`dpad__key${active ? ' dpad__key--active' : ''}`}
        disabled={disabled}
        aria-label={`Mover ${DIRECTION_LABELS[direction].toLowerCase()}`}
        {...keyProps(direction)}
      >
        <Icon className="icon dpad__icon" aria-hidden="true" />
        <span>{DIRECTION_LABELS[direction]}</span>
      </button>
    );
  };

  return (
    <div className="dpad" role="group" aria-label="Controles de direção. Pressione e segure para mover.">
      <span className="dpad__spacer" aria-hidden="true" />
      {renderKey('forward')}
      <span className="dpad__spacer" aria-hidden="true" />

      {renderKey('left')}
      <button type="button" className="dpad__stop" onClick={stop} aria-label="Parar movimento">
        <Square className="icon dpad__icon" aria-hidden="true" />
        <span>Parar</span>
      </button>
      {renderKey('right')}

      <span className="dpad__spacer" aria-hidden="true" />
      {renderKey('backward')}
      <span className="dpad__spacer" aria-hidden="true" />
    </div>
  );
}

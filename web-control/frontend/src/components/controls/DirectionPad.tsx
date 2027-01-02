import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Square } from 'lucide-react';
import type { Direction } from '../../types/robot';
import { DIRECTION_LABELS } from '../../lib/status';

interface Props {
  canMove: boolean;
  busy: boolean;
  pressedDirection: Direction | null;
  startHold: (direction: Direction, pointerId?: number) => void;
  endHold: (pointerId?: number) => void;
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
  const keyboardHoldRef = useRef<Direction | null>(null);

  const keyProps = (direction: Direction) => {
    const release = (pointerId?: number) => {
      endHold(pointerId);
    };

    return {
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        if (disabled) return;
        event.preventDefault();
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture is a best-effort enhancement; global listeners still release the hold.
        }
        startHold(direction, event.pointerId);
      },
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        try {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        } catch {
          // Ignore capture release failures.
        }
        release(event.pointerId);
      },
      onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => {
        release(event.pointerId);
      },
      onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => {
        release(event.pointerId);
      },
      onContextMenu: (event: MouseEvent<HTMLButtonElement>) => event.preventDefault(),
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
        if (disabled || !isActivationKey(event.key) || event.repeat) return;
        event.preventDefault();
        keyboardHoldRef.current = direction;
        startHold(direction);
      },
      onKeyUp: (event: KeyboardEvent<HTMLButtonElement>) => {
        if (!isActivationKey(event.key)) return;
        event.preventDefault();
        if (keyboardHoldRef.current === direction) {
          keyboardHoldRef.current = null;
          endHold();
        }
      },
      onBlur: () => {
        if (keyboardHoldRef.current === direction) {
          keyboardHoldRef.current = null;
          endHold();
        }
      },
    };
  };

  const renderKey = (direction: Direction) => {
    const Icon = DIRECTION_ICONS[direction];
    const active = pressedDirection === direction;
    return (
      <button
        type="button"
        className={`dpad__key dpad__key--${direction}${active ? ' dpad__key--active' : ''}`}
        disabled={disabled}
        aria-label={`Mover ${DIRECTION_LABELS[direction].toLowerCase()} (pressione e segure)`}
        aria-pressed={active}
        data-direction={direction}
        {...keyProps(direction)}
      >
        <Icon className="icon dpad__icon" aria-hidden="true" />
        <span className="dpad__label">{DIRECTION_LABELS[direction]}</span>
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

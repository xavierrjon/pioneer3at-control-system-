import { LoaderCircle } from 'lucide-react';

interface Props {
  checked: boolean;
  disabled?: boolean;
  busy?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}

export function PowerSwitch({ checked, disabled = false, busy = false, label, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled || busy}
      className={`switch power-switch${checked ? ' power-switch--on' : ''}${busy ? ' power-switch--busy' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch__thumb">{busy && <LoaderCircle className="icon power-switch__spinner" aria-hidden="true" />}</span>
    </button>
  );
}

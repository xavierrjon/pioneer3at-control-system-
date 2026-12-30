const formatters = new Map<number, Intl.NumberFormat>();

function formatterFor(digits: number): Intl.NumberFormat {
  let formatter = formatters.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      useGrouping: false,
    });
    formatters.set(digits, formatter);
  }
  return formatter;
}

export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  return formatterFor(digits).format(value);
}

export function formatSignedNumber(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatNumber(Math.abs(value), digits)}`;
}

export function formatUnit(value: number | null | undefined, digits: number, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${formatNumber(value, digits)} ${unit}`;
}

export function formatPercent(progress: number): string {
  if (!Number.isFinite(progress)) return '0%';
  return `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`;
}

export function normalizeDegrees(yaw: number): number {
  if (!Number.isFinite(yaw)) return 0;
  const degrees = (yaw * 180) / Math.PI;
  return ((degrees % 360) + 360) % 360;
}

export function localizeDecimalText(text: string): string {
  return text.replace(/(\d)\.(\d)/g, '$1,$2');
}

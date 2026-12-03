import type { CellValue, ValueFormat } from './chat';

export function formatValue(value: CellValue | undefined, format: ValueFormat): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'string') return value;
  switch (format) {
    case 'currency':
      return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case 'percent':
      return `${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
    case 'number':
      return value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    default:
      return String(value);
  }
}

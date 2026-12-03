import type { ColumnDef, DataRow } from '@bda/shared';

function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Neutralise spreadsheet formula injection when the CSV is opened in Excel/Sheets.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(columns: ColumnDef[], rows: DataRow[]): string {
  const header = columns.map((c) => escapeCsv(c.label)).join(',');
  const body = rows.map((row) => columns.map((c) => escapeCsv(row[c.key])).join(','));
  return [header, ...body].join('\n');
}

export function toJson(columns: ColumnDef[], rows: DataRow[]): string {
  return JSON.stringify(
    rows.map((row) => Object.fromEntries(columns.map((c) => [c.label, row[c.key] ?? null]))),
    null,
    2,
  );
}

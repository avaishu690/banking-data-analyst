import { describe, expect, it } from 'vitest';
import type { ColumnDef } from '@bda/shared';
import { toCsv, toJson } from './exporters';

const columns: ColumnDef[] = [
  { key: 'customer', label: 'Customer', type: 'string', format: 'text' },
  { key: 'total_value', label: 'Total value', type: 'number', format: 'currency' },
];

describe('exporters', () => {
  it('produces CSV with labels, quoting and formula-injection protection', () => {
    const csv = toCsv(columns, [
      { customer: 'Apex, Traders', total_value: 1200.5 },
      { customer: '=HYPERLINK("x")', total_value: -5 },
    ]);
    expect(csv.split('\n')).toEqual([
      'Customer,Total value',
      '"Apex, Traders",1200.5',
      `"'=HYPERLINK(""x"")",-5`,
    ]);
  });

  it('produces JSON keyed by column labels', () => {
    expect(JSON.parse(toJson(columns, [{ customer: 'A', total_value: 1 }]))).toEqual([{ Customer: 'A', 'Total value': 1 }]);
  });
});

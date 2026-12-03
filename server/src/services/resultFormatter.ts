import {
  formatValue,
  type ChartSpec,
  type ChatResult,
  type ColumnDef,
  type DataRow,
  type KpiValue,
  type VisualizationType,
} from '@bda/shared';
import { CATALOG, type DatasetDef } from '../catalog/semanticCatalog';
import type { PlanFilter, ValidatedPlan } from '../query/planSchema';
import type { CompiledQuery } from '../query/sqlCompiler';

const MAX_CHART_SERIES = 12;

export function formatResult(
  question: string,
  plan: ValidatedPlan,
  query: CompiledQuery,
  rows: DataRow[],
  planner: string,
): ChatResult {
  const dataset = CATALOG[plan.dataset];
  const columns: ColumnDef[] = [
    ...plan.dimensions.map((id) => ({ key: id, label: dataset.dimensions[id]!.label, type: 'string' as const, format: 'text' as const })),
    ...plan.metrics.map((id) => ({ key: id, label: dataset.metrics[id]!.label, type: 'number' as const, format: dataset.metrics[id]!.format })),
  ];
  const base = {
    question,
    planner,
    columns,
    rows,
    query: { dataset: dataset.id, sql: query.sql, params: query.params },
    truncated: !plan.explicitLimit && rows.length >= plan.limit,
  };

  if (rows.length === 0) {
    return { ...base, visualization: 'text', answer: `No records matched your question${filterSuffix(plan.filters, dataset)}.` };
  }

  if (plan.dimensions.length === 0) {
    const kpis: KpiValue[] = plan.metrics.map((id) => ({
      label: dataset.metrics[id]!.label,
      value: Number(rows[0]?.[id] ?? 0),
      format: dataset.metrics[id]!.format,
    }));
    const answer = kpis.map((k) => `${k.label} is ${formatValue(k.value, k.format)}`).join('; ');
    return { ...base, visualization: plan.visualization === 'table' ? 'table' : 'kpi', kpis, answer: `${answer}${filterSuffix(plan.filters, dataset)}.` };
  }

  const chart = buildChart(plan, dataset, rows);
  return {
    ...base,
    visualization: chooseVisualization(plan, dataset, chart),
    chart,
    answer: describeRows(plan, dataset, rows),
  };
}

function chooseVisualization(plan: ValidatedPlan, dataset: DatasetDef, chart: ChartSpec | undefined): VisualizationType {
  const hasTime = plan.dimensions.some((id) => dataset.dimensions[id]!.isTime);
  if (plan.visualization === 'text') return 'text';
  if (plan.visualization === 'table' || !chart) return 'table';
  if (plan.visualization === 'line' && hasTime) return 'line';
  if (plan.visualization === 'bar') return 'bar';
  return chart.type;
}

function buildChart(plan: ValidatedPlan, dataset: DatasetDef, rows: DataRow[]): ChartSpec | undefined {
  const timeDim = plan.dimensions.find((id) => dataset.dimensions[id]!.isTime);
  const xKey = timeDim ?? plan.dimensions[0]!;
  const seriesDim = plan.dimensions.find((id) => id !== xKey);
  const metric = plan.metrics[0]!;
  const type = timeDim ? 'line' : 'bar';
  const common = { type, xKey, xLabel: dataset.dimensions[xKey]!.label, format: dataset.metrics[metric]!.format } as const;

  if (!seriesDim) {
    return {
      ...common,
      series: plan.metrics.map((id) => ({ key: id, label: dataset.metrics[id]!.label })),
      data: rows,
    };
  }

  // Pivot long rows (x, series, value) into wide rows (x, s0, s1, ...). Keys are synthetic
  // because raw values may contain characters charting libraries treat as path separators.
  const seriesValues = [...new Set(rows.map((r) => String(r[seriesDim])))];
  if (seriesValues.length > MAX_CHART_SERIES) return undefined;
  const keyFor = new Map(seriesValues.map((v, i) => [v, `s${i}`]));
  const byX = new Map<string, DataRow>();
  for (const row of rows) {
    const x = String(row[xKey]);
    const target = byX.get(x) ?? { [xKey]: x };
    target[keyFor.get(String(row[seriesDim]))!] = row[metric] ?? null;
    byX.set(x, target);
  }
  return {
    ...common,
    series: seriesValues.map((v) => ({ key: keyFor.get(v)!, label: v })),
    data: [...byX.values()],
  };
}

function describeRows(plan: ValidatedPlan, dataset: DatasetDef, rows: DataRow[]): string {
  const metricId = plan.metrics[0]!;
  const metric = dataset.metrics[metricId]!;
  const fmt = (row: DataRow | undefined) => formatValue(row?.[metricId], metric.format);
  const suffix = filterSuffix(plan.filters, dataset);
  const timeDim = plan.dimensions.find((id) => dataset.dimensions[id]!.isTime);

  if (timeDim) {
    const periods = new Set(rows.map((r) => r[timeDim])).size;
    const otherDim = plan.dimensions.find((id) => id !== timeDim);
    if (otherDim) {
      const totals = new Map<string, number>();
      rows.forEach((r) => totals.set(String(r[otherDim]), (totals.get(String(r[otherDim])) ?? 0) + Number(r[metricId] ?? 0)));
      const breakdown = [...totals.entries()].sort((a, b) => b[1] - a[1]);
      const share =
        metric.format === 'percent'
          ? ''
          : ` Totals: ${breakdown.map(([k, v]) => `${k} ${formatValue(v, metric.format)}`).join(', ')}.`;
      return `${metric.label} by ${dataset.dimensions[otherDim]!.label.toLowerCase()} across ${periods} months${suffix}.${share}`;
    }
    const peak = rows.reduce((best, r) => (Number(r[metricId]) > Number(best[metricId]) ? r : best), rows[0]!);
    return `${metric.label} across ${periods} months${suffix}. Peak was ${peak[timeDim]} at ${fmt(peak)}.`;
  }

  const dimId = plan.dimensions[0]!;
  const dimLabel = dataset.dimensions[dimId]!.label.toLowerCase();
  const label = (r: DataRow) => String(r[dimId]);

  if (plan.dimensions.length === 1) {
    if (plan.explicitLimit) {
      const list = rows.map((r, i) => `${i + 1}. ${label(r)} (${fmt(r)})`).join(', ');
      return `${plan.sort?.direction === 'asc' ? 'Bottom' : 'Top'} ${rows.length} by ${metric.label.toLowerCase()}${suffix}: ${list}.`;
    }
    if (rows.length <= 4) {
      return `${metric.label} by ${dimLabel}${suffix}: ${rows.map((r) => `${label(r)} ${fmt(r)}`).join(', ')}.`;
    }
    const ascending = plan.sort?.direction === 'asc';
    const [first, second, third] = rows;
    const extremes = ascending ? 'lowest' : 'highest';
    const followers = [second, third].filter((r): r is DataRow => r !== undefined).map((r) => `${label(r)} (${fmt(r)})`);
    return `${label(first!)} ranks ${extremes} for ${metric.label.toLowerCase()} at ${fmt(first)}${suffix}${
      followers.length ? `, followed by ${followers.join(' and ')}` : ''
    }. ${rows.length} ${dimLabel} values shown.`;
  }

  return `${metric.label} by ${plan.dimensions.map((id) => dataset.dimensions[id]!.label.toLowerCase()).join(' and ')}${suffix}: ${rows.length} rows.`;
}

function filterSuffix(filters: PlanFilter[], dataset: DatasetDef): string {
  if (filters.length === 0) return '';
  const ops: Record<PlanFilter['op'], string> = { eq: '=', neq: '≠', in: 'in', gte: '≥', lte: '≤' };
  const parts = filters.map((f) => {
    const value = Array.isArray(f.value) ? f.value.join(', ') : String(f.value);
    return `${dataset.dimensions[f.field]!.label.toLowerCase()} ${ops[f.op]} ${value}`;
  });
  return ` (${parts.join('; ')})`;
}

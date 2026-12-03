export const QUESTION_MIN_LENGTH = 3;
export const QUESTION_MAX_LENGTH = 500;

export interface ChatRequest {
  question: string;
}

export type VisualizationType = 'text' | 'table' | 'kpi' | 'bar' | 'line';
export type ColumnType = 'string' | 'number';
export type ValueFormat = 'number' | 'currency' | 'percent' | 'text';

export type CellValue = string | number | null;
export type DataRow = Record<string, CellValue>;

export interface ColumnDef {
  key: string;
  label: string;
  type: ColumnType;
  format: ValueFormat;
}

export interface KpiValue {
  label: string;
  value: number;
  format: ValueFormat;
}

/** Chart-ready data: one row per x value, one numeric key per series. */
export interface ChartSpec {
  type: 'bar' | 'line';
  xKey: string;
  xLabel: string;
  series: { key: string; label: string }[];
  format: ValueFormat;
  data: DataRow[];
}

export interface ChatResult {
  question: string;
  answer: string;
  visualization: VisualizationType;
  columns: ColumnDef[];
  rows: DataRow[];
  kpis?: KpiValue[];
  chart?: ChartSpec;
  /** Executed query, exposed read-only for transparency. Never sent back to the server. */
  query: {
    dataset: string;
    sql: string;
    params: (string | number)[];
  };
  truncated: boolean;
  /** Planner that produced the query plan, e.g. "mock" or "llm:qwen/qwen3.7-flash". */
  planner: string;
  /** Shown to the user when the answer was produced in a degraded mode (e.g. AI fallback). */
  notice?: string;
}

export interface DatasetInfo {
  id: string;
  label: string;
  description: string;
  metrics: string[];
  dimensions: string[];
}

export interface DatasetsResponse {
  datasets: DatasetInfo[];
  exampleQuestions: string[];
  planner: string;
}

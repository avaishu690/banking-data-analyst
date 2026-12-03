import { useRef, useState } from 'react';
import type { ChatResult, VisualizationType } from '@bda/shared';
import { ChartView } from './ChartView';
import { CopyMenu } from './CopyMenu';
import { DataTable } from './DataTable';
import { KpiCards } from './KpiCards';

type View = Exclude<VisualizationType, 'text'>;

function availableViews(result: ChatResult): View[] {
  const views: View[] = [];
  if (result.kpis?.length) views.push('kpi');
  if (result.chart) views.push('bar');
  if (result.chart?.type === 'line') views.push('line');
  if (result.rows.length > 0) views.push('table');
  return views;
}

const VIEW_LABELS: Record<View, string> = { kpi: 'KPI', bar: 'Bar chart', line: 'Line chart', table: 'Table' };

export function ResultView({ result }: { result: ChatResult }) {
  const views = availableViews(result);
  const initial: View | null = result.visualization === 'text' ? null : result.visualization;
  const [view, setView] = useState<View | null>(initial && views.includes(initial) ? initial : (views[0] ?? null));
  const [showSql, setShowSql] = useState(false);
  const visualRef = useRef<HTMLDivElement>(null);

  return (
    <div className="result">
      {result.notice && <p className="notice">{result.notice}</p>}
      <p className="answer">{result.answer}</p>

      {views.length > 1 && (
        <div className="view-tabs" role="tablist">
          {views.map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
              {VIEW_LABELS[v]}
            </button>
          ))}
        </div>
      )}

      {view && (
        <div ref={visualRef} className="visual">
          {view === 'kpi' && result.kpis && <KpiCards kpis={result.kpis} />}
          {(view === 'bar' || view === 'line') && result.chart && <ChartView chart={result.chart} type={view} />}
          {view === 'table' && <DataTable columns={result.columns} rows={result.rows} />}
        </div>
      )}

      {result.truncated && <p className="note">Showing the first {result.rows.length} rows only.</p>}

      <CopyMenu result={result} visualRef={visualRef} hasVisual={view !== null} />

      <button type="button" className="link" onClick={() => setShowSql((s) => !s)}>
        {showSql ? 'Hide query' : 'Show generated query'}
      </button>
      {showSql && (
        <pre className="sql">
          {`-- planned by: ${result.planner}\n-- dataset: ${result.query.dataset}\n${result.query.sql}\n-- params: ${JSON.stringify(result.query.params)}`}
        </pre>
      )}
    </div>
  );
}

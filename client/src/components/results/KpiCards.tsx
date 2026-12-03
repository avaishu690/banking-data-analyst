import { formatValue, type KpiValue } from '@bda/shared';

export function KpiCards({ kpis }: { kpis: KpiValue[] }) {
  return (
    <div className="kpi-grid">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="kpi-card">
          <span className="kpi-label">{kpi.label}</span>
          <span className="kpi-value">{formatValue(kpi.value, kpi.format)}</span>
        </div>
      ))}
    </div>
  );
}

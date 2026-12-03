import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatValue, type ChartSpec } from '@bda/shared';

const PALETTE = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569', '#0d9488', '#9333ea'];

function compact(value: number, format: ChartSpec['format']): string {
  if (format === 'percent') return `${value}%`;
  const abs = Math.abs(value);
  const prefix = format === 'currency' ? '₹' : '';
  if (abs >= 1e7) return `${prefix}${(value / 1e7).toFixed(1)}Cr`;
  if (abs >= 1e5) return `${prefix}${(value / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `${prefix}${(value / 1e3).toFixed(1)}K`;
  return `${prefix}${value}`;
}

export function ChartView({ chart, type }: { chart: ChartSpec; type: 'bar' | 'line' }) {
  const showLegend = chart.series.length > 1;
  const longLabels = chart.data.some((d) => String(d[chart.xKey]).length > 12);
  const axis = (
    <>
      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
      <XAxis
        dataKey={chart.xKey}
        tick={{ fontSize: 12 }}
        interval={0}
        angle={longLabels ? -25 : 0}
        textAnchor={longLabels ? 'end' : 'middle'}
        height={longLabels ? 80 : 30}
      />
      <YAxis tick={{ fontSize: 12 }} tickFormatter={(v: number) => compact(v, chart.format)} width={70} />
      <Tooltip formatter={(v) => formatValue(typeof v === 'number' ? v : Number(v), chart.format)} />
      {showLegend && <Legend />}
    </>
  );

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height={320}>
        {type === 'line' ? (
          <LineChart data={chart.data} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
            {axis}
            {chart.series.map((s, i) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2} dot={false} />
            ))}
          </LineChart>
        ) : (
          <BarChart data={chart.data} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
            {axis}
            {chart.series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={PALETTE[i % PALETTE.length]} radius={[4, 4, 0, 0]} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

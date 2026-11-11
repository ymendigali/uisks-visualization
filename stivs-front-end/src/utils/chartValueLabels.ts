import type { Chart, Plugin, ScriptableContext } from 'chart.js';
import { formatNumber } from './metrics';

// Draws each bar's value above it; for stacked bars, one total above the whole stack.
// Zero values are skipped so empty years stay clean.
export const barValueLabels: Plugin<'bar'> = {
  id: 'barValueLabels',
  afterDatasetsDraw(chart: Chart<'bar'>) {
    const { ctx } = chart;
    const xScale = chart.options.scales?.x as { stacked?: boolean } | undefined;
    const visible = chart.data.datasets
      .map((_, index) => index)
      .filter((index) => chart.isDatasetVisible(index));
    if (!visible.length) return;

    ctx.save();
    ctx.font = '600 11px Inter, "Segoe UI", sans-serif';
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    if (xScale?.stacked) {
      const count = chart.data.labels?.length ?? 0;
      for (let i = 0; i < count; i += 1) {
        let total = 0;
        let top = Infinity;
        let x = 0;
        for (const index of visible) {
          total += Number(chart.data.datasets[index].data[i]) || 0;
          const bar = chart.getDatasetMeta(index).data[i];
          if (bar && bar.y < top) {
            top = bar.y;
            x = bar.x;
          }
        }
        if (total > 0 && Number.isFinite(top)) ctx.fillText(formatNumber(Math.round(total)), x, top - 4);
      }
    } else {
      for (const index of visible) {
        chart.getDatasetMeta(index).data.forEach((bar, i) => {
          const value = Number(chart.data.datasets[index].data[i]) || 0;
          if (value > 0) ctx.fillText(formatNumber(Math.round(value)), bar.x, bar.y - 4);
        });
      }
    }
    ctx.restore();
  },
};

// Vertical gradient fill for bars (lighter at the base, deeper at the top).
export const barGradient =
  (from: string, to: string) =>
  (context: ScriptableContext<'bar'>): CanvasGradient | string => {
    const { ctx, chartArea } = context.chart;
    if (!chartArea) return to;
    const gradient = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top);
    gradient.addColorStop(0, from);
    gradient.addColorStop(1, to);
    return gradient;
  };

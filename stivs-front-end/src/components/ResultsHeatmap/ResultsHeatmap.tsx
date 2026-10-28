import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicationsHeatmap } from '../../api/types';
import { formatNumber } from '../../utils/metrics';
import { translatePriority } from '../../utils/dataTranslations';
import './ResultsHeatmap.css';

export type HeatmapMetric = 'publications' | 'patents' | 'implementations';

const METRICS: HeatmapMetric[] = ['publications', 'patents', 'implementations'];

// Same blue ramp as the heat map on the home page, light to dark.
const RAMP = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e3a8a'];
const EMPTY_CELL = '#f1f5f9';

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

// Linear position on the ramp, interpolating between its stops.
const colorAt = (share: number): string => {
  const position = Math.min(Math.max(share, 0), 1) * (RAMP.length - 1);
  const index = Math.min(Math.floor(position), RAMP.length - 2);
  const local = position - index;
  const from = hexToRgb(RAMP[index]);
  const to = hexToRgb(RAMP[index + 1]);
  const channel = (i: number) => Math.round(from[i] + (to[i] - from[i]) * local);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
};

interface HoveredCell {
  year: number;
  priority: string;
  value: number;
  x: number;
  y: number;
  // Near the right edge the tooltip opens to the left of the cursor.
  flip: boolean;
}

interface ResultsHeatmapProps {
  data: PublicationsHeatmap | undefined;
}

// Year × priority grid of research results; the indicator is switched in place.
const ResultsHeatmap = ({ data }: ResultsHeatmapProps) => {
  const { t, i18n } = useTranslation();
  const [metric, setMetric] = useState<HeatmapMetric>('publications');
  const [hovered, setHovered] = useState<HoveredCell | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const metricLabel = (value: HeatmapMetric) => t(`publications_heatmap_metric_${value}`);

  const { values, max } = useMemo(() => {
    const map = new Map<string, number>();
    let maxValue = 0;
    for (const cell of data?.cells ?? []) {
      // Figures are spread across project years, so they can be fractional; cells show whole results.
      const value = Math.round(cell[metric]);
      map.set(`${cell.year}|${cell.priority}`, value);
      maxValue = Math.max(maxValue, value);
    }
    return { values: map, max: maxValue };
  }, [data?.cells, metric]);

  const years = data?.years ?? [];
  const priorities = data?.priorities ?? [];

  const handleHover = (event: React.MouseEvent<HTMLDivElement>, year: number, priority: string, value: number) => {
    const bounds = wrapperRef.current?.getBoundingClientRect();
    if (!bounds) {
      return;
    }
    const x = event.clientX - bounds.left;
    setHovered({ year, priority, value, x, y: event.clientY - bounds.top, flip: x > bounds.width - 340 });
  };

  return (
    <div className="results-heatmap">
      <div className="results-heatmap-switch" role="tablist" aria-label={t('publications_heatmap_switch_label')}>
        {METRICS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={metric === value}
            className={`results-heatmap-switch-button${metric === value ? ' is-active' : ''}`}
            onClick={() => setMetric(value)}
          >
            {metricLabel(value)}
          </button>
        ))}
      </div>

      {years.length === 0 || priorities.length === 0 ? (
        <div className="results-heatmap-empty">{t('publications_heatmap_no_data')}</div>
      ) : (
        <div className="results-heatmap-wrapper" ref={wrapperRef} onMouseLeave={() => setHovered(null)}>
          <div
            className="results-heatmap-grid"
            style={{ gridTemplateColumns: `minmax(120px, 220px) repeat(${years.length}, minmax(56px, 1fr))` }}
          >
            <div className="results-heatmap-corner" />
            {years.map((year) => (
              <div key={year} className="results-heatmap-year">
                {year}
              </div>
            ))}
            {priorities.map(({ priority, short }) => {
              const fullName = translatePriority(priority, i18n.language);
              return (
                <div key={priority} className="results-heatmap-row">
                  <div className="results-heatmap-priority" title={fullName}>
                    {short || fullName}
                  </div>
                  {years.map((year) => {
                    const value = values.get(`${year}|${priority}`) ?? 0;
                    const share = max > 0 ? value / max : 0;
                    const isActive = hovered?.year === year && hovered.priority === priority;
                    return (
                      <div
                        key={year}
                        className={`results-heatmap-cell${share > 0.55 ? ' is-dark' : ''}${isActive ? ' is-active' : ''}`}
                        style={{ backgroundColor: value > 0 ? colorAt(share) : EMPTY_CELL }}
                        onMouseMove={(event) => handleHover(event, year, priority, value)}
                      >
                        {value > 0 ? formatNumber(value) : ''}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {hovered && (
            <div
              className={`results-heatmap-tooltip${hovered.flip ? ' is-flipped' : ''}`}
              role="tooltip"
              style={{ left: hovered.x, top: hovered.y }}
            >
              <div>
                <span>{t('publications_heatmap_tooltip_year')}:</span> {hovered.year}
              </div>
              <div>
                <span>{t('publications_heatmap_tooltip_priority')}:</span>{' '}
                {translatePriority(hovered.priority, i18n.language)}
              </div>
              <div>
                <span>{t('publications_heatmap_tooltip_metric')}:</span> {metricLabel(metric)}
              </div>
              <div>
                <span>{t('publications_heatmap_tooltip_count')}:</span> <strong>{formatNumber(hovered.value)}</strong>
              </div>
            </div>
          )}
        </div>
      )}

      {max > 0 && (
        <div className="results-heatmap-legend">
          <span>0</span>
          <span
            className="results-heatmap-legend-bar"
            style={{ background: `linear-gradient(90deg, ${RAMP.join(', ')})` }}
            aria-hidden="true"
          />
          <span>{formatNumber(max)}</span>
        </div>
      )}
    </div>
  );
};

export default ResultsHeatmap;

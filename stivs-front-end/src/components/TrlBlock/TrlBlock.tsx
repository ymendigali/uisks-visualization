import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar } from 'react-chartjs-2';
import type { ChartOptions, Plugin } from 'chart.js';
import { Info } from 'lucide-react';
import { publicationsApi } from '../../api/services';
import type { PublicationsAnalyticsQuery, PublicationsTrl } from '../../api/types';
import { formatNumber } from '../../utils/metrics';
import { barValueLabels } from '../../utils/chartValueLabels';
import DownloadableChart from '../Access/DownloadableChart';
import './TrlBlock.css';

type Mode = 'count' | 'share';
type Group = 'low' | 'mid' | 'high';

const GROUPS: Array<{ id: Group; label: string; color: string; text: string }> = [
  { id: 'low', label: 'TRL 1–3', color: '#86b6ef', text: '#0f2a52' },
  { id: 'mid', label: 'TRL 4–6', color: '#2f80e0', text: '#ffffff' },
  { id: 'high', label: 'TRL 7–9', color: '#0d3a8c', text: '#ffffff' },
];

type YearRow = PublicationsTrl['items'][number] & { total: number };

const share = (row: YearRow, group: Group) => (row.total > 0 ? (row[group] / row.total) * 100 : 0);

// In "Доля, %" mode each segment gets its percentage written inside it.
const segmentPercentLabels: Plugin<'bar'> = {
  id: 'trlSegmentPercents',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    ctx.save();
    ctx.font = '700 11px Inter, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    chart.data.datasets.forEach((dataset, datasetIndex) => {
      if (!chart.isDatasetVisible(datasetIndex)) return;
      chart.getDatasetMeta(datasetIndex).data.forEach((bar, index) => {
        const value = Number(dataset.data[index]) || 0;
        const { y, base } = bar.getProps(['y', 'base'], true) as { y: number; base: number };
        if (value < 4 || Math.abs(base - y) < 14) return;
        ctx.fillStyle = GROUPS[datasetIndex]?.text ?? '#0f172a';
        ctx.fillText(`${Math.round(value)}%`, bar.x, (y + base) / 2);
      });
    });
    ctx.restore();
  },
};

interface TrlBlockProps {
  query: PublicationsAnalyticsQuery;
}

// "Технологическая готовность проектов (TRL)": projects by start year in three TRL groups,
// as counts or as a structure normalised to 100%. Follows the page filters.
const TrlBlock: React.FC<TrlBlockProps> = ({ query }) => {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<Mode>('count');
  const [data, setData] = useState<PublicationsTrl | null>(null);
  const [failed, setFailed] = useState(false);
  const queryKey = JSON.stringify(query);

  useEffect(() => {
    const controller = new AbortController();
    publicationsApi
      .trl(JSON.parse(queryKey) as PublicationsAnalyticsQuery, controller.signal)
      .then((payload) => {
        setData(payload);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [queryKey]);

  const rows: YearRow[] = useMemo(
    () => (data?.items ?? []).map((item) => ({ ...item, total: item.low + item.mid + item.high })).filter((row) => row.total > 0),
    [data],
  );

  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const peak = rows.reduce<YearRow | null>((best, row) => (!best || row.total > best.total ? row : best), null);
  const first = rows[0] ?? null;
  const percent = (value: number) => `${Math.round(value)}%`;

  // Value of a group in the peak year and in the first year, in the current mode.
  const groupKpi = (group: Group) => {
    if (!peak) return null;
    const pick = (row: YearRow) => (mode === 'count' ? row[group] : share(row, group));
    const current = pick(peak);
    const previous = first && first.year !== peak.year ? pick(first) : null;
    const format = (value: number) => (mode === 'count' ? formatNumber(value) : percent(value));
    const direction = previous === null ? null : Math.round(current) > Math.round(previous) ? 'up' : Math.round(current) < Math.round(previous) ? 'down' : 'same';
    return {
      value: format(current),
      delta:
        previous === null
          ? null
          : t('trl_kpi_since', { value: format(previous), year: first?.year, arrow: direction === 'up' ? '▲' : direction === 'down' ? '▼' : '=' }),
      direction,
    };
  };

  const high = groupKpi('high');
  const low = groupKpi('low');

  const chartData = useMemo(
    () => ({
      labels: rows.map((row) => String(row.year)),
      datasets: GROUPS.map((group) => ({
        label: group.label,
        data: rows.map((row) => (mode === 'count' ? row[group.id] : share(row, group.id))),
        backgroundColor: group.color,
        borderColor: '#ffffff',
        borderWidth: { top: 2, right: 0, bottom: 0, left: 0 },
        borderSkipped: false,
        maxBarThickness: 64,
      })),
    }),
    [rows, mode],
  );

  const options = useMemo<ChartOptions<'bar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: mode === 'count' ? 18 : 4 } },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, color: '#334155', font: { size: 12 } },
        },
        tooltip: {
          backgroundColor: '#0f172a',
          padding: 10,
          callbacks: {
            label: (context) => {
              const row = rows[context.dataIndex];
              const group = GROUPS[context.datasetIndex];
              if (!row || !group) return '';
              return mode === 'count'
                ? `${group.label}: ${formatNumber(row[group.id])}`
                : `${group.label}: ${percent(share(row, group.id))} (${formatNumber(row[group.id])})`;
            },
            footer: (items) => {
              const row = rows[items[0]?.dataIndex ?? -1];
              return row ? t('trl_tooltip_total', { value: formatNumber(row.total) }) : '';
            },
          },
        },
      },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { color: '#64748b' } },
        y: {
          stacked: true,
          beginAtZero: true,
          max: mode === 'share' ? 100 : undefined,
          border: { display: false },
          grid: { color: 'rgba(226,232,240,0.8)' },
          ticks: {
            color: '#94a3b8',
            callback: (value) => (mode === 'share' ? `${value}%` : formatNumber(Number(value))),
          },
        },
      },
    }),
    [mode, rows, t],
  );

  return (
    <article className="publications-chart-card chart-span-2 trl-block">
      <header className="trl-header">
        <div>
          <h3>{t('trl_title')}</h3>
          <p>{t('trl_subtitle')}</p>
        </div>
        <div className="trl-switch" role="group" aria-label={t('trl_mode_label')}>
          {(['count', 'share'] as Mode[]).map((item) => (
            <button
              key={item}
              type="button"
              className={mode === item ? 'is-active' : undefined}
              aria-pressed={mode === item}
              onClick={() => setMode(item)}
            >
              {t(`trl_mode_${item}`)}
            </button>
          ))}
        </div>
      </header>

      {failed ? (
        <div className="publications-chart-empty">{t('publications_no_source_data')}</div>
      ) : !data ? (
        <div className="publications-chart-empty">{t('publications_priority_loading')}</div>
      ) : rows.length === 0 ? (
        <div className="publications-chart-empty">{t('trl_no_data')}</div>
      ) : (
        <>
          <dl className="trl-kpis">
            <div>
              <dt>{t('trl_kpi_total')}</dt>
              <dd>{formatNumber(total)}</dd>
              {data.unknown > 0 && <small>{t('trl_kpi_unknown', { value: formatNumber(data.unknown) })}</small>}
            </div>
            <div>
              <dt>{t(mode === 'count' ? 'trl_kpi_high_count' : 'trl_kpi_high_share', { year: peak?.year })}</dt>
              <dd>{high?.value}</dd>
              {high?.delta && <small className={`trl-delta is-${high.direction}`}>{high.delta}</small>}
            </div>
            <div>
              <dt>{t(mode === 'count' ? 'trl_kpi_low_count' : 'trl_kpi_low_share', { year: peak?.year })}</dt>
              <dd>{low?.value}</dd>
              {low?.delta && <small className="trl-delta is-neutral">{low.delta}</small>}
            </div>
            <div>
              <dt>{t('trl_kpi_peak')}</dt>
              <dd>{peak?.year}</dd>
            </div>
          </dl>

          <p className="trl-note">
            <Info size={16} aria-hidden="true" />
            <span>
              <strong>{t(`trl_mode_${mode}`)}:</strong> {t(`trl_note_${mode}`)}
            </span>
          </p>

          <div className="chart-body trl-chart">
            <DownloadableChart dataset="publications-trl">
              <Bar
                key={`${mode}-${i18n.language}`}
                data={chartData}
                options={options}
                plugins={mode === 'count' ? [barValueLabels] : [segmentPercentLabels]}
              />
            </DownloadableChart>
          </div>
        </>
      )}
    </article>
  );
};

export default TrlBlock;

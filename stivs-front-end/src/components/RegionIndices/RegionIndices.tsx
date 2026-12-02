import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Scatter } from 'react-chartjs-2';
import type { ActiveElement, Chart, ChartEvent, ChartOptions, Plugin, ScatterDataPoint } from 'chart.js';
import { Info } from 'lucide-react';
import { publicationsApi } from '../../api/services';
import type { OrganizationPublicationRegion, OrganizationPublicationsReport } from '../../api/types';
import { regionsData } from '../Home/regionsData';
import { formatNumber } from '../../utils/metrics';
import {
  computeRegionIndices,
  INDEX_KEYS,
  INDICATORS,
  type IndexKey,
  type IndicatorDef,
  type RegionIndexRow,
} from '../../utils/regionIndices';
import './RegionIndices.css';

type Lang = 'ru' | 'kk' | 'en';

const toLang = (language: string): Lang => {
  const code = language.slice(0, 2);
  return code === 'kk' || code === 'en' ? code : 'ru';
};

const TYPE_COLORS = { city: '#f97316', region: '#1d4ed8' } as const;
const REGION_TYPES = new Map(regionsData.map((region) => [region.name, region.type]));

const FORMULAS: Record<IndexKey, string> = {
  activity: 'z(A1) + z(A2)',
  influence: 'z(B1) + z(B2) + z(B3)',
  stability: 'z(C1⁻¹) + z(C2) + z(D3)',
};

const formatDecimal = (value: number, lang: Lang, digits = 2) => {
  const text = value.toFixed(digits);
  return lang === 'en' ? text : text.replace('.', ',');
};

const formatSigned = (value: number, lang: Lang) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatDecimal(Math.abs(value), lang)}`;

const regionName = (region: OrganizationPublicationRegion, lang: Lang) =>
  lang === 'kk' ? region.regionKk : lang === 'en' ? region.regionEn : region.region; // Russian: the map's name ("Улытауская область"), not the file's ("Область Улытау")

// Short label for the chart: "Карагандинская область" -> "Карагандинская обл.", "г. Алматы" -> "Алматы".
const shortName = (name: string) =>
  name
    .replace(/^(г\.|город)\s+/i, '')
    .replace(/\s+(қаласы|city)$/i, '')
    .replace(/\s+область$/i, ' обл.')
    .replace(/\s+облысы$/i, ' обл.')
    .replace(/\s+region$/i, '');

interface IndexPoint extends ScatterDataPoint {
  row: RegionIndexRow;
  radius: number;
}

interface RegionIndicesProps {
  // Region selected on the page map (canonical name, e.g. "Город Алматы"), or null for the whole country.
  selectedRegion: string | null;
  onSelectRegion: (region: string | null) => void;
}

// «Индексы активности, влияния и устойчивости»: standardized (z-score) indices per region from the
// «Организации Публикации цитир» data, on a scatter (X — activity, Y — influence, size — stability).
const RegionIndices: React.FC<RegionIndicesProps> = ({ selectedRegion, onSelectRegion }) => {
  const { t, i18n } = useTranslation();
  const lang = toLang(i18n.language);
  const [report, setReport] = useState<OrganizationPublicationsReport | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    publicationsApi
      .organizations(controller.signal)
      .then(setReport)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const result = useMemo(() => computeRegionIndices(report?.regions ?? []), [report]);
  const { rows, available } = result;
  const selectedRow = rows.find((row) => row.region.region === selectedRegion) ?? null;
  const missing = INDICATORS.filter((def) => !available.has(def.key)).map((def) => def.key);
  const hasStability = rows.some((row) => row.indices.stability !== null);

  const decimal = (value: number, digits = 2) => formatDecimal(value, lang, digits);
  const signed = (value: number) => formatSigned(value, lang);
  const formatIndicator = (def: IndicatorDef, value: number | null) => {
    if (value === null) return '—';
    if (def.format === 'percent') return `${decimal(value * 100, 1)}%`;
    if (def.format === 'decimal') return decimal(value);
    return formatNumber(Math.round(value));
  };

  // Ranks and the largest absolute value of each index, for the cards' bars.
  const stats = useMemo(() => {
    const byIndex = {} as Record<IndexKey, { ranked: RegionIndexRow[]; maxAbs: number }>;
    INDEX_KEYS.forEach((index) => {
      const ranked = rows.filter((row) => row.indices[index] !== null).sort((a, b) => b.indices[index]! - a.indices[index]!);
      byIndex[index] = { ranked, maxAbs: Math.max(1, ...ranked.map((row) => Math.abs(row.indices[index]!))) };
    });
    return byIndex;
  }, [rows]);

  const points = useMemo(() => {
    const values = rows.map((row) => row.indices.stability).filter((value): value is number => value !== null);
    const min = Math.min(...values);
    const range = Math.max(...values) - min || 1;
    const toPoint = (row: RegionIndexRow): IndexPoint => ({
      x: row.indices.activity ?? 0,
      y: row.indices.influence ?? 0,
      row,
      radius: row.indices.stability === null ? 9 : 6 + ((row.indices.stability - min) / range) * 16,
    });
    return {
      city: rows.filter((row) => REGION_TYPES.get(row.region.region) === 'city').map(toPoint),
      region: rows.filter((row) => REGION_TYPES.get(row.region.region) !== 'city').map(toPoint),
    };
  }, [rows]);

  const chartData = useMemo(
    () => ({
      datasets: (['city', 'region'] as const).map((type) => ({
        label: t(`rindex_type_${type}`),
        data: points[type],
        backgroundColor: points[type].map((point) =>
          !selectedRegion || point.row.region.region === selectedRegion ? `${TYPE_COLORS[type]}cc` : `${TYPE_COLORS[type]}33`,
        ),
        borderColor: points[type].map((point) => (point.row.region.region === selectedRegion ? '#0f172a' : '#ffffff')),
        borderWidth: points[type].map((point) => (point.row.region.region === selectedRegion ? 2.5 : 1.5)),
        pointRadius: points[type].map((point) => point.radius),
        pointHoverRadius: points[type].map((point) => point.radius + 2),
      })),
    }),
    [points, selectedRegion, t],
  );

  // Dashed axes through 0 (the average region), quadrant captions and names of the selected
  // region and of the regions far from the average.
  const guides = useMemo<Plugin<'scatter'>>(
    () => ({
      id: 'regionIndexGuides',
      beforeDatasetsDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        const x0 = scales.x.getPixelForValue(0);
        const y0 = scales.y.getPixelForValue(0);
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(x0, chartArea.top);
        ctx.lineTo(x0, chartArea.bottom);
        ctx.moveTo(chartArea.left, y0);
        ctx.lineTo(chartArea.right, y0);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '600 12px Inter, "Segoe UI", sans-serif';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.textBaseline = 'top';
        ctx.textAlign = 'right';
        ctx.fillText(t('metrics_quadrant_leaders'), chartArea.right - 8, chartArea.top + 8);
        ctx.textAlign = 'left';
        ctx.fillText(t('metrics_quadrant_growth'), chartArea.left + 8, chartArea.top + 8);
        ctx.textBaseline = 'bottom';
        ctx.fillText(t('metrics_quadrant_laggards'), chartArea.left + 8, chartArea.bottom - 8);
        ctx.textAlign = 'right';
        ctx.fillText(t('metrics_quadrant_risk'), chartArea.right - 8, chartArea.bottom - 8);
        ctx.restore();
      },
      afterDatasetsDraw(chart) {
        const { ctx, chartArea } = chart;
        type Box = { left: number; right: number; top: number; bottom: number };
        const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        // Every bubble is an obstacle; labels are placed one by one (selected region first,
        // then the farthest from the average) and skipped when neither side is free.
        const candidates: Array<{ x: number; y: number; point: IndexPoint; selected: boolean }> = [];
        const taken: Box[] = [];
        chart.data.datasets.forEach((dataset, datasetIndex) => {
          chart.getDatasetMeta(datasetIndex).data.forEach((element, index) => {
            const point = dataset.data[index] as IndexPoint;
            const r = point.radius;
            taken.push({ left: element.x - r, right: element.x + r, top: element.y - r, bottom: element.y + r });
            const selected = point.row.region.region === selectedRegion;
            const isCity = REGION_TYPES.get(point.row.region.region) === 'city';
            if (selected || isCity || Math.hypot(point.x ?? 0, point.y ?? 0) >= 1.2) candidates.push({ x: element.x, y: element.y, point, selected });
          });
        });
        candidates.sort(
          (a, b) =>
            Number(b.selected) - Number(a.selected) ||
            Math.hypot(b.point.x ?? 0, b.point.y ?? 0) - Math.hypot(a.point.x ?? 0, a.point.y ?? 0),
        );
        ctx.save();
        ctx.textBaseline = 'middle';
        candidates.forEach(({ x, y, point, selected }) => {
          ctx.font = `${selected ? 700 : 600} 11px Inter, "Segoe UI", sans-serif`;
          const label = shortName(regionName(point.row.region, lang));
          const width = ctx.measureText(label).width;
          const gap = point.radius + 4;
          const sides = [
            { align: 'left' as const, box: { left: x + gap, right: x + gap + width, top: y - 7, bottom: y + 7 } },
            { align: 'right' as const, box: { left: x - gap - width, right: x - gap, top: y - 7, bottom: y + 7 } },
          ].filter(({ box }) => box.left >= chartArea.left && box.right <= chartArea.right);
          // The gap keeps a label clear of its own bubble, so every taken box is a real obstacle.
          const free = sides.find(({ box }) => !taken.some((other) => overlaps(box, other)));
          const side = free ?? (selected ? sides[0] : undefined);
          if (!side) return;
          taken.push(side.box);
          ctx.fillStyle = selected ? '#0f172a' : '#475569';
          ctx.textAlign = side.align;
          ctx.fillText(label, side.align === 'left' ? side.box.left : side.box.right, y);
        });
        ctx.restore();
      },
    }),
    [lang, selectedRegion, t],
  );

  const options = useMemo<ChartOptions<'scatter'>>(() => {
    const pad = (values: number[]) => {
      const min = Math.min(0, ...values);
      const max = Math.max(0, ...values);
      const margin = (max - min) * 0.12 || 1;
      // Whole-number bounds, so the axis has no stray "4,5" / "−3,5" end ticks.
      return { min: Math.floor(min - margin), max: Math.ceil(max + margin) };
    };
    const xBounds = pad(rows.map((row) => row.indices.activity ?? 0));
    const yBounds = pad(rows.map((row) => row.indices.influence ?? 0));
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 300 },
      onHover: (event: ChartEvent, elements: ActiveElement[]) => {
        const target = event.native?.target as HTMLElement | undefined;
        if (target) target.style.cursor = elements.length ? 'pointer' : 'default';
      },
      onClick: (_event: ChartEvent, elements: ActiveElement[], chart: Chart) => {
        const element = elements[0];
        if (!element) return;
        const point = chart.data.datasets[element.datasetIndex]?.data[element.index] as IndexPoint | undefined;
        if (!point) return;
        const name = point.row.region.region;
        onSelectRegion(name === selectedRegion ? null : name);
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, color: '#334155', font: { size: 12 } },
        },
        tooltip: {
          backgroundColor: '#0f172a',
          padding: 10,
          callbacks: {
            title: (items) => {
              const point = items[0]?.raw as IndexPoint | undefined;
              return point ? regionName(point.row.region, lang) : '';
            },
            label: (context) => {
              const { row } = context.raw as IndexPoint;
              return INDEX_KEYS.map(
                (index) =>
                  `${t(`metrics_index_${index}`)}: ${row.indices[index] === null ? t('rindex_no_data') : formatSigned(row.indices[index]!, lang)}`,
              );
            },
            afterLabel: (context) => {
              const { row } = context.raw as IndexPoint;
              return `${t('rindex_ind_A1')}: ${formatNumber(row.region.articles)}`;
            },
          },
        },
      },
      scales: {
        x: {
          ...xBounds,
          title: { display: true, text: t('rindex_axis_x'), color: '#334155', font: { weight: 600 } },
          grid: { color: 'rgba(226,232,240,0.7)' },
          ticks: { color: '#64748b' },
        },
        y: {
          ...yBounds,
          title: { display: true, text: t('rindex_axis_y'), color: '#334155', font: { weight: 600 } },
          grid: { color: 'rgba(226,232,240,0.7)' },
          ticks: { color: '#64748b' },
        },
      },
    };
  }, [rows, lang, selectedRegion, onSelectRegion, t]);

  // Inputs shown in the side panel: the selected region's values, or the country's ones.
  const inputValue = (def: IndicatorDef): number | null => {
    if (selectedRow) return selectedRow.indicators[def.key];
    if (!report) return null;
    if (def.key === 'A1') return report.totals.articles;
    if (def.key === 'A2') return report.totals.organizations ? report.totals.articles / report.totals.organizations : null;
    if (def.key === 'B1') return report.totals.articles ? report.totals.citations / report.totals.articles : null;
    // Country mean h-index = region means weighted by their number of authors; active authors add up.
    // C1 (a region's top-10 share) has no meaningful country value.
    const withAuthors = report.regions.filter((region) => region.authorsInBase && region.meanHIndex != null);
    const authorCount = withAuthors.reduce((sum, region) => sum + region.authorsInBase!, 0);
    if (def.key === 'B3' && authorCount) {
      return withAuthors.reduce((sum, region) => sum + region.meanHIndex! * region.authorsInBase!, 0) / authorCount;
    }
    if (def.key === 'C2' && report.regions.some((region) => region.activeAuthors != null)) {
      return report.regions.reduce((sum, region) => sum + (region.activeAuthors ?? 0), 0);
    }
    return null;
  };

  const header = (
    <header className="rindex-header">
      <div>
        <p className="rindex-kicker">{t('metrics_index_hint')}</p>
        <h3>{t('metrics_index_title')}</h3>
        {report && <p className="rindex-subtitle">{t('rindex_subtitle', { period: report.period, count: rows.length })}</p>}
      </div>
    </header>
  );

  if (failed || !report) {
    return (
      <section className="rindex">
        {header}
        <div className="rindex-empty">{t(failed ? 'rindex_error' : 'rindex_loading')}</div>
      </section>
    );
  }

  return (
    <section className="rindex">
      {header}

      <div className="rindex-body">
        <div className="rindex-chart-wrap">
          <div className="rindex-chart">
            <Scatter data={chartData} options={options} plugins={[guides]} />
          </div>
          <p className="rindex-size-hint">{t(hasStability ? 'rindex_size_hint' : 'rindex_size_pending')}</p>
        </div>

        <aside className="rindex-side">
          <div className="rindex-scope">
            <strong>{selectedRow ? regionName(selectedRow.region, lang) : t('rindex_all_regions')}</strong>
            {selectedRow ? (
              <button type="button" onClick={() => onSelectRegion(null)}>
                {t('rindex_show_all')}
              </button>
            ) : (
              <span>{t('rindex_pick_hint')}</span>
            )}
          </div>

          <div className="rindex-cards">
            {INDEX_KEYS.map((index) => {
              const { ranked, maxAbs } = stats[index];
              const leader = ranked[0] ?? null;
              const row = selectedRow ?? leader;
              const value = row?.indices[index] ?? null;
              const rank = selectedRow ? ranked.indexOf(selectedRow) + 1 : 1;
              const width = value === null ? 0 : (Math.abs(value) / maxAbs) * 50;
              return (
                <article key={index} className="rindex-card">
                  <div className="rindex-card-top">
                    <span className="rindex-card-label" title={t(`metrics_index_${index}_description`)}>
                      {t(`metrics_index_${index}`)}
                    </span>
                    <code>{FORMULAS[index]}</code>
                  </div>
                  {value === null ? (
                    <p className="rindex-card-missing">{t('rindex_no_data')}</p>
                  ) : (
                    <>
                      <div className="rindex-card-value">
                        <strong className={value >= 0 ? 'is-up' : 'is-down'}>{signed(value)}</strong>
                        <span>
                          {selectedRow
                            ? t('rindex_rank', { rank, count: ranked.length })
                            : `${t('rindex_leader')}: ${shortName(regionName(leader!.region, lang))}`}
                        </span>
                      </div>
                      <div className="rindex-bar" aria-hidden="true">
                        <span
                          className={value >= 0 ? 'is-up' : 'is-down'}
                          style={value >= 0 ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }}
                        />
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>

          <div className="rindex-inputs">
            <h4>
              {t('rindex_inputs_title')}
              <span>{selectedRow ? shortName(regionName(selectedRow.region, lang)) : t('rindex_inputs_country')}</span>
            </h4>
            <ul>
              {INDICATORS.map((def) => {
                const isAvailable = available.has(def.key);
                const value = inputValue(def);
                const c1Flag = def.key === 'C1' && value !== null ? (value > 0.6 ? 'risk' : value < 0.3 ? 'ok' : null) : null;
                return (
                  <li key={def.key} className={isAvailable ? undefined : 'is-missing'}>
                    <code>{def.key}</code>
                    <span className="rindex-input-name">{t(`rindex_ind_${def.key}`, { n: report.activeMinArticles ?? 3 })}</span>
                    {isAvailable || value !== null ? (
                      <span className="rindex-input-value">
                        {formatIndicator(def, value)}
                        {c1Flag && <em className={`rindex-flag is-${c1Flag}`}>{t(`rindex_c1_${c1Flag}`)}</em>}
                      </span>
                    ) : (
                      <span className="rindex-input-pending">{t('rindex_no_data')}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>

      <div className="rindex-notes">
        {missing.length > 0 && (
          <p className="rindex-note is-warning">
            <Info size={16} aria-hidden="true" />
            <span>{t('rindex_pending_note', { list: missing.join(', ') })}</span>
          </p>
        )}
        <p className="rindex-note">
          <Info size={16} aria-hidden="true" />
          <span>{t('rindex_method_note')}</span>
        </p>
      </div>
    </section>
  );
};

export default RegionIndices;

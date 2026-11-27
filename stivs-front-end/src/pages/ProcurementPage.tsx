import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Copy,
  Info,
  Landmark,
  Maximize2,
  Minimize2,
  Minus,
  PieChart,
  Plus,
  RotateCcw,
  Settings,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import KazakhstanMap from '../components/Home/KazakhstanMap';
import { regionsData } from '../components/Home/regionsData';
import PeriodRangeFilter from '../components/PeriodRangeFilter/PeriodRangeFilter';
import Select from '../components/Select/Select';
import HeatMapLegend from '../components/HeatMapLegend/HeatMapLegend';
import { buildHeatClasses } from '../utils/heatClasses';
import { formatNumber } from '../utils/metrics';
import { translatePriority } from '../utils/dataTranslations';
import {
  PROCUREMENT_IS_DEMO,
  PROCUREMENT_RECORDS,
  PROCUREMENT_YEAR_RANGE,
  type ProcurementRecord,
} from '../data/procurementDemo';
import './ProcurementPage.css';

type Metric = 'contests' | 'equipment' | 'suppliers' | 'customers';

const METRICS: Array<{ id: Metric; Icon: typeof Trophy }> = [
  { id: 'contests', Icon: Trophy },
  { id: 'equipment', Icon: Settings },
  { id: 'suppliers', Icon: Users },
  { id: 'customers', Icon: Landmark },
];

type FilterKey = 'financingForm' | 'priority' | 'contest' | 'applicant' | 'projectStatus' | 'customer' | 'contestStatus';

const FILTER_KEYS: FilterKey[] = ['financingForm', 'priority', 'contest', 'applicant', 'projectStatus', 'customer', 'contestStatus'];

type Filters = Record<FilterKey, string> & { startYear: number; endYear: number };

const DEFAULT_FILTERS: Filters = {
  startYear: PROCUREMENT_YEAR_RANGE.min,
  endYear: PROCUREMENT_YEAR_RANGE.max,
  financingForm: 'all',
  priority: 'all',
  contest: 'all',
  applicant: 'all',
  projectStatus: 'all',
  customer: 'all',
  contestStatus: 'all',
};

const ZOOM_STEPS = [1, 1.25, 1.5, 1.75, 2, 2.5];

// Each tab has its own colour ramp (light → dark); the map, value pills and legend all use it.
const METRIC_RAMPS: Record<Metric, string[]> = {
  contests: ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e3a8a'],
  equipment: ['#ccfbf1', '#5eead4', '#14b8a6', '#0f766e', '#134e4a'],
  suppliers: ['#ede9fe', '#c4b5fd', '#a78bfa', '#7c3aed', '#4c1d95'],
  customers: ['#ffedd5', '#fdba74', '#fb923c', '#ea580c', '#9a3412'],
};
const ZERO_FILL = '#eef2f7';

interface RegionTotals {
  amount: number;
  contests: number;
  equipment: number;
  suppliers: Set<string>;
  customers: Set<string>;
}

const emptyTotals = (): RegionTotals => ({ amount: 0, contests: 0, equipment: 0, suppliers: new Set(), customers: new Set() });

const addRecord = (totals: RegionTotals, record: ProcurementRecord) => {
  totals.amount += record.amount;
  totals.contests += 1;
  totals.equipment += record.equipmentUnits;
  totals.suppliers.add(record.supplier);
  totals.customers.add(record.applicant);
};

const metricValue = (totals: RegionTotals, metric: Metric) => {
  switch (metric) {
    case 'contests':
      return totals.contests;
    case 'equipment':
      return totals.equipment;
    case 'suppliers':
      return totals.suppliers.size;
    case 'customers':
      return totals.customers.size;
  }
};

const uniqueSorted = (values: string[]) => Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, 'ru'));

const ProcurementPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [metric, setMetric] = useState<Metric>('contests');
  const [selectedRegionId, setSelectedRegionId] = useState<string>('national');
  const [zoomIndex, setZoomIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const mapPanelRef = useRef<HTMLElement>(null);

  // "428,8 млрд ₸" / "12,4 млн ₸".
  const formatAmount = useCallback(
    (value: number) => {
      const [divider, unit] = value >= 1e9 ? [1e9, t('procurement_unit_bn')] : [1e6, t('procurement_unit_mn')];
      const number = (value / divider).toFixed(1);
      return `${i18n.language.startsWith('en') ? number : number.replace('.', ',')} ${unit}`;
    },
    [i18n.language, t],
  );

  const options = useMemo(() => {
    const result = {} as Record<FilterKey, string[]>;
    for (const key of FILTER_KEYS) {
      result[key] = uniqueSorted(PROCUREMENT_RECORDS.map((record) => record[key]));
    }
    return result;
  }, []);

  const filtered = useMemo(
    () =>
      PROCUREMENT_RECORDS.filter(
        (record) =>
          record.year >= filters.startYear &&
          record.year <= filters.endYear &&
          FILTER_KEYS.every((key) => filters[key] === 'all' || record[key] === filters[key]),
      ),
    [filters],
  );

  const { national, byRegion } = useMemo(() => {
    const nationalTotals = emptyTotals();
    const regionTotals = new Map<string, RegionTotals>();
    for (const record of filtered) {
      addRecord(nationalTotals, record);
      const current = regionTotals.get(record.regionId) ?? emptyTotals();
      addRecord(current, record);
      regionTotals.set(record.regionId, current);
    }
    return { national: nationalTotals, byRegion: regionTotals };
  }, [filtered]);

  const ranking = useMemo(() => {
    const rows = regionsData.map((region) => {
      const totals = byRegion.get(region.id) ?? emptyTotals();
      return { id: region.id, name: region.name, value: metricValue(totals, metric), amount: totals.amount };
    });
    rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'ru'));
    const max = Math.max(1, ...rows.map((row) => row.value));
    return rows.map((row) => ({ ...row, width: (row.value / max) * 100 }));
  }, [byRegion, metric]);

  const regionName = useCallback(
    (regionId: string) => regionsData.find((region) => region.id === regionId)?.name ?? regionId,
    [],
  );

  // Pill over each region: the metric value, and the region's short name (full name for cities).
  const getRegionBadge = useCallback(
    (regionId: string) => {
      const region = regionsData.find((item) => item.id === regionId);
      if (!region) return undefined;
      const totals = byRegion.get(regionId) ?? emptyTotals();
      const label = region.type === 'city' ? region.name.replace(/^Город\s+/, '') : region.shortName;
      return { value: formatNumber(metricValue(totals, metric)), label };
    },
    [byRegion, metric],
  );

  // Quantile colour classes over the regions' values for the current tab and filters.
  const heatClasses = useMemo(
    () => buildHeatClasses(ranking.map((row) => row.value), METRIC_RAMPS[metric]),
    [ranking, metric],
  );

  const getRegionFill = useCallback(
    (regionId: string) => {
      const value = metricValue(byRegion.get(regionId) ?? emptyTotals(), metric);
      if (!heatClasses || value <= 0) return ZERO_FILL;
      return METRIC_RAMPS[metric][heatClasses.classOf(value)];
    },
    [byRegion, heatClasses, metric],
  );

  const getRegionTooltip = useCallback(
    (regionId: string) => {
      const totals = byRegion.get(regionId) ?? emptyTotals();
      return `${regionName(regionId)}: ${t(`procurement_metric_${metric}`)} — ${formatNumber(metricValue(totals, metric))}`;
    },
    [byRegion, metric, regionName, t],
  );

  const handleRegionSelect = useCallback((regionId: string) => {
    setSelectedRegionId((current) => (current === regionId ? 'national' : regionId));
  }, []);

  const selectedTotals = selectedRegionId !== 'national' ? byRegion.get(selectedRegionId) ?? emptyTotals() : null;
  const selectedShare = selectedTotals && national.amount > 0 ? (selectedTotals.amount / national.amount) * 100 : 0;

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === mapPanelRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void mapPanelRef.current?.requestFullscreen?.();
    }
  };

  const setFilter = (key: FilterKey, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  const filterLabel = (key: FilterKey, value: string) => (key === 'priority' ? translatePriority(value, i18n.language) : value);

  const renderFilter = (key: FilterKey, wide = false) => (
    <label key={key} className={wide ? 'proc-filter proc-filter--wide' : 'proc-filter'} htmlFor={`proc-${key}`}>
      <span className="proc-filter-name">{t(`procurement_filter_${key}`)}</span>
      <Select id={`proc-${key}`} value={filters[key]} onChange={(event) => setFilter(key, event.target.value)}>
        <option value="all">{t(`procurement_filter_${key}_all`)}</option>
        {options[key].map((value) => (
          <option key={value} value={value}>
            {filterLabel(key, value)}
          </option>
        ))}
      </Select>
    </label>
  );

  const zoom = ZOOM_STEPS[zoomIndex];
  const metricLabel = t(`procurement_metric_${metric}`);

  return (
    <div className="proc-page">
      <section className="proc-filters-card">
        <h1>{t('procurement_page_title')}</h1>
        {PROCUREMENT_IS_DEMO && (
          <p className="proc-demo-note" role="note">
            <Info size={16} aria-hidden="true" />
            {t('procurement_demo_banner')}
          </p>
        )}
        <div className="proc-filters-grid">
          <div className="proc-filter proc-filter--period">
            <span className="proc-period-head">
              <span className="proc-filter-name">{t('procurement_filter_period')}</span>
              <strong>
                {filters.startYear === filters.endYear ? filters.startYear : `${filters.startYear} – ${filters.endYear}`}
              </strong>
            </span>
            <PeriodRangeFilter
              idPrefix="procurement-period"
              min={PROCUREMENT_YEAR_RANGE.min}
              max={PROCUREMENT_YEAR_RANGE.max}
              startYear={filters.startYear}
              endYear={filters.endYear}
              onChange={(startYear, endYear) => setFilters((prev) => ({ ...prev, startYear, endYear }))}
            />
          </div>
          {renderFilter('financingForm')}
          {renderFilter('priority')}
          {renderFilter('contest')}
          {renderFilter('applicant')}
          {renderFilter('projectStatus')}
        </div>
        <div className="proc-filters-row">
          {renderFilter('customer', true)}
          {renderFilter('contestStatus', true)}
          <button
            type="button"
            className="proc-reset"
            onClick={() => {
              setFilters(DEFAULT_FILTERS);
              setSelectedRegionId('national');
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
            {t('procurement_reset')}
          </button>
        </div>
      </section>

      <div className="proc-main">
        <section
          ref={mapPanelRef}
          className={isFullscreen ? 'proc-map-card is-fullscreen' : 'proc-map-card'}
          style={{ '--proc-accent': METRIC_RAMPS[metric][3], '--proc-accent-dark': METRIC_RAMPS[metric][4] } as React.CSSProperties}
        >
          <div className="proc-map-toolbar">
            <button
              type="button"
              className="proc-icon-button"
              onClick={toggleFullscreen}
              aria-label={t(isFullscreen ? 'procurement_collapse' : 'procurement_expand')}
              title={t(isFullscreen ? 'procurement_collapse' : 'procurement_expand')}
            >
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
            <div className="proc-tabs" role="group" aria-label={t('procurement_metric_switch')}>
              {METRICS.map(({ id, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={metric === id ? 'proc-tab is-active' : 'proc-tab'}
                  aria-pressed={metric === id}
                  onClick={() => setMetric(id)}
                >
                  <Icon size={17} aria-hidden="true" />
                  {t(`procurement_tab_${id}`)}
                </button>
              ))}
            </div>
            <div className="proc-zoom">
              <button
                type="button"
                className="proc-icon-button"
                onClick={() => setZoomIndex((index) => Math.min(index + 1, ZOOM_STEPS.length - 1))}
                disabled={zoomIndex === ZOOM_STEPS.length - 1}
                aria-label={t('procurement_zoom_in')}
                title={t('procurement_zoom_in')}
              >
                <Plus size={18} />
              </button>
              <button
                type="button"
                className="proc-icon-button"
                onClick={() => setZoomIndex((index) => Math.max(index - 1, 0))}
                disabled={zoomIndex === 0}
                aria-label={t('procurement_zoom_out')}
                title={t('procurement_zoom_out')}
              >
                <Minus size={18} />
              </button>
            </div>
          </div>

          <div className="proc-map-viewport">
            <div className="proc-map-canvas" style={{ width: `${zoom * 100}%` }}>
              <KazakhstanMap
                selectedRegionId={selectedRegionId}
                onRegionSelect={handleRegionSelect}
                getRegionFill={getRegionFill}
                getRegionTooltip={getRegionTooltip}
                getRegionBadge={getRegionBadge}
                showLabels={false}
                showCityLabels={false}
              />
            </div>
            <HeatMapLegend
              className="proc-legend"
              title={t(`procurement_legend_${metric}`)}
              classes={heatClasses}
              format={(value) => formatNumber(value)}
              emptyLabel={t('procurement_empty')}
              zeroStep={{ color: ZERO_FILL, label: t('procurement_legend_zero') }}
            />

          </div>

          {selectedTotals ? (
            <aside className="proc-region-card" aria-live="polite">
              <h2>{regionName(selectedRegionId)}</h2>
              <dl>
                <div>
                  <dt>
                    <Wallet size={20} aria-hidden="true" />
                    <span>
                      {t('procurement_total_amount')}
                      <small>{t('procurement_by_region')}</small>
                    </span>
                  </dt>
                  <dd>{formatAmount(selectedTotals.amount)}</dd>
                </div>
                <div>
                  <dt>
                    <Copy size={20} aria-hidden="true" />
                    <span>
                      {t('procurement_count')}
                      <small>{metricLabel}</small>
                    </span>
                  </dt>
                  <dd>{formatNumber(metricValue(selectedTotals, metric))}</dd>
                </div>
                <div>
                  <dt>
                    <PieChart size={20} aria-hidden="true" />
                    <span>
                      {t('procurement_region_share')}
                      <small>{t('procurement_region_share_hint')}</small>
                    </span>
                  </dt>
                  <dd>{selectedShare.toFixed(1).replace('.', i18n.language.startsWith('en') ? '.' : ',')}%</dd>
                </div>
              </dl>
            </aside>
          ) : (
            <p className="proc-map-hint">{t('procurement_map_hint')}</p>
          )}
        </section>

        <aside className="proc-side-card">
          <h2>{t('procurement_national_title')}</h2>
          <div className="proc-national">
            <div>
              <span className="proc-national-icon">
                <Wallet size={22} aria-hidden="true" />
              </span>
              <span>
                <small>{t('procurement_total_amount')}</small>
                <strong>{formatAmount(national.amount)}</strong>
              </span>
            </div>
            <div>
              <span className="proc-national-icon">
                <Copy size={22} aria-hidden="true" />
              </span>
              <span>
                <small>{t('procurement_count')}</small>
                <strong>{formatNumber(metricValue(national, metric))}</strong>
                <em className="proc-national-sub">{metricLabel}</em>
              </span>
            </div>
          </div>

          <h3>{t('procurement_regions_title')}</h3>
          {filtered.length === 0 ? (
            <p className="proc-empty">{t('procurement_empty')}</p>
          ) : (
            <ol className="proc-ranking">
              {ranking.map((row, index) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={row.id === selectedRegionId ? 'proc-rank-row is-selected' : 'proc-rank-row'}
                    onClick={() => handleRegionSelect(row.id)}
                    aria-pressed={row.id === selectedRegionId}
                  >
                    <span className="proc-rank-index">{index + 1}</span>
                    <span className="proc-rank-name">
                      {row.name}
                      <span className="proc-rank-bar" aria-hidden="true">
                        <span style={{ width: `${row.width}%` }} />
                      </span>
                    </span>
                    <span className="proc-rank-value">{formatNumber(row.value)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  );
};

export default ProcurementPage;

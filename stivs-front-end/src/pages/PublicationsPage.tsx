import React, { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { CircleHelp, Download, FlaskConical, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Bar } from 'react-chartjs-2';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  LineController,
  PointElement,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import KazakhstanMap from '../components/Home/KazakhstanMap';
import HeatMapLegend from '../components/HeatMapLegend/HeatMapLegend';
import { buildHeatClasses, HEAT_MAP_RAMP } from '../utils/heatClasses';
import { mapRegionToId, publicationsApi } from '../api/services';
import { useLocalRegionSelection } from '../hooks/useLocalRegionSelection';
import type { RegionId } from '../context/RegionContext';
import { formatNumber } from '../utils/metrics';
import './PublicationsPage.css';
import type {
  FilterOptionCountString,
  PublicationsAnalyticsQuery,
  PublicationsDistributions,
  PublicationsSummary,
} from '../api/types';
import { usePublicationsAnalytics } from '../hooks/usePublicationsAnalytics';
import { translatePriority } from '../utils/dataTranslations';
import PageLoader from '../components/PageLoader/PageLoader';
import DownloadableChart from '../components/Access/DownloadableChart';
import MultiSelect from '../components/MultiSelect/MultiSelect';
import PeriodRangeFilter from '../components/PeriodRangeFilter/PeriodRangeFilter';
import AnimatedValue from '../components/AnimatedValue/AnimatedValue';
import { useAccess } from '../context/AccessContext';
import { exportPdfReport } from '../utils/exportPdfReport';
import { fromMultiValues, toMultiValues } from '../utils/multiValue';
import Select from '../components/Select/Select';
import { barGradient, barValueLabels } from '../utils/chartValueLabels';
import { shortenOrgName } from '../utils/orgNames';
import OrganizationPublications from '../components/OrganizationPublications/OrganizationPublications';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  PointElement,
  LineElement,
  LineController,
);

// Used until /analytics-filters reports the actual range of project periods.
// No CiteScore percentiles or WoS quartiles in any loaded source yet; empty cards read
// as a bug, so they stay hidden until that data is imported.
const SHOW_CITESCORE_AND_QUARTILES = false;

const DEFAULT_YEAR_RANGE = { min: 2023, max: 2028 } as const;

// One tooltip look for all bar charts on the page.
const CHART_TOOLTIP = {
  backgroundColor: '#0f172a',
  padding: 10,
  cornerRadius: 10,
  titleFont: { size: 12, weight: 'bold' as const },
  bodyFont: { size: 12 },
  footerFont: { size: 12, weight: 'bold' as const },
  boxPadding: 4,
  usePointStyle: true,
};

// Indicators the region heat map can be coloured by.
type RegionMetric = 'publications' | 'patents' | 'implementations';
const REGION_METRICS: RegionMetric[] = ['publications', 'patents', 'implementations'];

interface FilterState {
  startYear: number | null;
  endYear: number | null;
  irn: string;
  financingType: string;
  priority: string;
  contest: string;
  applicant: string;
  customer: string;
  mrnti: string;
  status: string;
}

const defaultFilters: FilterState = {
  startYear: null,
  endYear: null,
  irn: 'all',
  financingType: 'all',
  priority: 'all',
  contest: 'all',
  applicant: 'all',
  customer: 'all',
  mrnti: 'all',
  status: 'all',
};

const emptySummary: PublicationsSummary = {
  total: 0,
  domestic: 0,
  foreign: 0,
  scopus: 0,
  wos: 0,
  patents: 0,
  implementations: 0,
  projects: 0,
};

type CSSVars = CSSProperties & { '--accent'?: string };

const getHighlightCards = (t: (key: string) => string, stats: PublicationsSummary) => [
  { id: 'total', label: t('publications_card_total'), value: formatNumber(stats.total), accent: '#1d4ed8' },
  { id: 'domestic', label: t('publications_card_domestic'), value: formatNumber(stats.domestic), accent: '#16a34a' },
  { id: 'foreign', label: t('publications_card_foreign'), value: formatNumber(stats.foreign), accent: '#7c3aed' },
  { id: 'scopus', label: t('publications_card_scopus'), value: formatNumber(stats.scopus), accent: '#4338ca' },
  { id: 'wos', label: t('publications_card_wos'), value: formatNumber(stats.wos), accent: '#0ea5e9' },
  { id: 'patents', label: t('publications_card_patents'), value: formatNumber(stats.patents), accent: '#ea580c' },
  {
    id: 'implementations',
    label: t('publications_card_implementations'),
    value: formatNumber(stats.implementations),
    accent: '#db2777',
  },
  { id: 'projects', label: t('publications_card_projects'), value: formatNumber(stats.projects), accent: '#059669' },
];

const toSelectOptions = (
  options: FilterOptionCountString[] | undefined,
  formatLabel: (value: string) => string = (value) => value,
) => (options ?? []).map((option) => ({ value: option.value, label: formatLabel(option.value) }));

const filterSelect = (
  id: string,
  label: string,
  value: string,
  options: Array<{ value: string; label: string }>,
  onChange: (next: string) => void,
  availableCount?: number,
) => (
  <label className="publications-filter-item" htmlFor={id} key={id}>
    <span>
      <span className="publications-filter-name" title={label}>{label}</span>
      {availableCount !== undefined ? (
        <small className="publications-filter-badge">доступно {availableCount}</small>
      ) : null}
    </span>
    <Select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </Select>
  </label>
);

// Multi-select filter; the value is the selection joined by "||" ('all' when empty).
// A div, not a wrapping <label>: clicks inside the open list must not re-toggle the trigger.
const filterMultiSelect = (
  id: string,
  label: string,
  value: string,
  allLabel: string,
  options: Array<{ value: string; label: string }>,
  onChange: (next: string) => void,
) => (
  <div className="publications-filter-item" key={id}>
    <span>
      <label htmlFor={id} className="publications-filter-name" title={label}>{label}</label>
      <small className="publications-filter-badge">доступно {options.length}</small>
    </span>
    <MultiSelect
      id={id}
      className="publications-multi-trigger"
      values={toMultiValues(value)}
      onChange={(values) => onChange(fromMultiValues(values))}
      allLabel={allLabel}
      options={options}
    />
  </div>
);

const percentOf = (part: number, total: number) =>
  total > 0 ? `${((part / total) * 100).toFixed(1).replace('.', ',')}%` : '0%';

// The year with the largest value, for the "peak" figure in chart headers.
const peakOf = <T extends { year: number }>(items: T[], value: (item: T) => number) =>
  items.reduce<T | null>((best, item) => (best === null || value(item) > value(best) ? item : best), null);

const PublicationsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { selectedRegion, selectedRegionId, setSelectedRegionId, regions } = useLocalRegionSelection();
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  // Priority chart labels: abbreviations by default, full official names on demand.
  const [regionMetric, setRegionMetric] = useState<RegionMetric>('publications');
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const { level, can } = useAccess();
  const exportHint = level === 'PREVIEW' ? t('export_hint_login') : t('export_hint_verified');

  const [yearBounds, setYearBounds] = useState<{ min: number; max: number }>(DEFAULT_YEAR_RANGE);
  const startYear = filters.startYear ?? yearBounds.min;
  const endYear = filters.endYear ?? yearBounds.max;

  const analyticsQuery = useMemo<PublicationsAnalyticsQuery>(() => {
    const pick = (value: string) => (value === 'all' ? undefined : value);
    const isFullRange = startYear <= yearBounds.min && endYear >= yearBounds.max;
    return {
      region: selectedRegionId !== 'national' ? selectedRegion?.name : undefined,
      yearFrom: isFullRange ? undefined : startYear,
      yearTo: isFullRange ? undefined : endYear,
      irn: pick(filters.irn),
      financingType: pick(filters.financingType),
      priority: pick(filters.priority),
      contest: pick(filters.contest),
      applicant: pick(filters.applicant),
      customer: pick(filters.customer),
      mrnti: pick(filters.mrnti),
      status: pick(filters.status),
    };
  }, [filters, selectedRegion?.name, selectedRegionId, startYear, endYear, yearBounds]);

  const { filterOptions, data, isLoading, hasLoaded, loadError } = usePublicationsAnalytics(analyticsQuery);

  useEffect(() => {
    const min = filterOptions?.yearRange.min;
    const max = filterOptions?.yearRange.max;
    if (min && max && min < max) {
      setYearBounds({ min, max });
    }
  }, [filterOptions?.yearRange.min, filterOptions?.yearRange.max]);

  const irnOptions = useMemo(() => toSelectOptions(filterOptions?.irn), [filterOptions?.irn]);
  const financingTypeOptions = useMemo(() => toSelectOptions(filterOptions?.financingType), [filterOptions?.financingType]);
  const priorityOptions = useMemo(
    () => toSelectOptions(filterOptions?.priority, (value) => translatePriority(value, i18n.language)),
    [filterOptions?.priority, i18n.language],
  );
  const contestOptions = useMemo(() => toSelectOptions(filterOptions?.contest), [filterOptions?.contest]);
  const applicantOptions = useMemo(() => toSelectOptions(filterOptions?.applicant), [filterOptions?.applicant]);
  const customerOptions = useMemo(() => toSelectOptions(filterOptions?.customer), [filterOptions?.customer]);
  const mrntiOptions = useMemo(() => toSelectOptions(filterOptions?.mrnti), [filterOptions?.mrnti]);
  const statusOptions = useMemo(() => toSelectOptions(filterOptions?.status), [filterOptions?.status]);

  const handleSelectChange = (key: keyof FilterState, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetFilters = () => {
    setFilters(defaultFilters);
    setSelectedRegionId('national');
  };
  const handleMapSelect = useCallback(
    (regionId: string) => {
      const typedId = regionId as RegionId;
      const nextRegionId = selectedRegionId === typedId ? 'national' : typedId;
      setSelectedRegionId(nextRegionId);
    },
    [selectedRegionId, setSelectedRegionId],
  );


  // Value of the selected indicator per map region; several backend spellings can map to one region.
  const regionValues = useMemo(() => {
    const values = new Map<string, number>();
    for (const item of data?.regions ?? []) {
      const regionId = mapRegionToId(item.region);
      if (regionId !== 'national') {
        values.set(regionId, (values.get(regionId) ?? 0) + item[regionMetric]);
      }
    }
    return values;
  }, [data?.regions, regionMetric]);
  const regionHeatClasses = useMemo(() => buildHeatClasses(regionValues.values()), [regionValues]);
  const regionMetricLabel = (metric: RegionMetric) => t(`publications_heatmap_metric_${metric}`);

  const getRegionFill = (regionId: string): string | undefined => {
    const value = regionValues.get(regionId);
    return value && regionHeatClasses ? HEAT_MAP_RAMP[regionHeatClasses.classOf(value)] : undefined;
  };

  const getRegionTooltip = (regionId: string): string | undefined => {
    const region = regions.find((item) => item.id === regionId);
    if (!region) {
      return undefined;
    }
    const value = regionValues.get(regionId) ?? 0;
    return `${region.name}: ${value > 0 ? `${regionMetricLabel(regionMetric)} — ${formatNumber(value)}` : t('home_heatmap_no_data')}`;
  };

  const summary = data?.summary ?? emptySummary;
  const timeseries = useMemo(() => data?.timeseries ?? [], [data?.timeseries]);
  const timeseriesLabels = useMemo(() => timeseries.map((item) => String(item.year)), [timeseries]);

  const publicationDynamicsData = useMemo(
    () => ({
      labels: timeseriesLabels,
      datasets: [
        {
          label: t('publications_chart_domestic'),
          data: timeseries.map((item) => item.domestic),
          backgroundColor: '#1d4ed8',
          hoverBackgroundColor: '#1e40af',
          // Only the top of the stack is rounded.
          borderRadius: { topLeft: 0, topRight: 0, bottomLeft: 6, bottomRight: 6 },
          borderSkipped: false,
          maxBarThickness: 64,
          stack: 'publications',
        },
        {
          label: t('publications_chart_foreign'),
          data: timeseries.map((item) => item.foreign),
          backgroundColor: '#93c5fd',
          hoverBackgroundColor: '#60a5fa',
          borderRadius: { topLeft: 8, topRight: 8, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          maxBarThickness: 64,
          stack: 'publications',
        },
      ],
    }),
    [t, timeseries, timeseriesLabels],
  );

  const publicationDynamicsOptions = useMemo<ChartOptions<'bar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      // Hovering anywhere over a year shows both series and their sum for that year.
      interaction: { mode: 'index', intersect: false },
      // Room for the totals drawn above the bars.
      layout: { padding: { top: 20 } },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'rectRounded', font: { size: 11 } },
        },
        tooltip: {
          ...CHART_TOOLTIP,
          callbacks: {
            label: (context) => `${context.dataset.label}: ${formatNumber(Math.round(Number(context.raw)))}`,
            footer: (items) =>
              `${t('publications_chart_total')}: ${formatNumber(Math.round(items.reduce((sum, item) => sum + Number(item.raw), 0)))}`,
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: { font: { size: 11 } },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          border: { display: false },
          grid: { color: 'rgba(226,232,240,0.7)' },
          ticks: {
            maxTicksLimit: 5,
            color: '#94a3b8',
            font: { size: 11 },
            callback: (value) => formatNumber(Number(value)),
          },
        },
      },
    }),
    [t],
  );

  // The priority block has its own year and metric controls on top of the page filters.
  const [priorityYear, setPriorityYear] = useState<string>('all');
  const [priorityMetric, setPriorityMetric] = useState<RegionMetric>('publications');
  const [priorityYearData, setPriorityYearData] = useState<PublicationsDistributions['priorities'] | null>(null);
  const [priorityYearLoading, setPriorityYearLoading] = useState(false);

  const priorityYearOptions = useMemo(() => {
    const years: Array<{ value: string; label: string }> = [];
    for (let year = endYear; year >= startYear; year -= 1) years.push({ value: String(year), label: String(year) });
    return years;
  }, [startYear, endYear]);

  // A year outside the page's period is dropped back to "all years".
  useEffect(() => {
    if (priorityYear !== 'all' && (Number(priorityYear) < startYear || Number(priorityYear) > endYear)) {
      setPriorityYear('all');
    }
  }, [priorityYear, startYear, endYear]);

  const priorityQueryKey = priorityYear === 'all' ? null : JSON.stringify({ ...analyticsQuery, yearFrom: Number(priorityYear), yearTo: Number(priorityYear) });

  useEffect(() => {
    if (!priorityQueryKey) {
      setPriorityYearData(null);
      return;
    }
    const controller = new AbortController();
    setPriorityYearLoading(true);
    publicationsApi
      .distributions(JSON.parse(priorityQueryKey) as PublicationsAnalyticsQuery, controller.signal)
      .then((payload) => {
        setPriorityYearData(payload.priorities);
        setPriorityYearLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPriorityYearData([]);
        setPriorityYearLoading(false);
      });
    return () => controller.abort();
  }, [priorityQueryKey]);

  const prioritySource = priorityYear === 'all' ? data?.distributions.priorities : priorityYearData;

  const priorityPerformance = useMemo(
    () =>
      (prioritySource ?? [])
        .map((item) => {
          const fullName = translatePriority(item.priority, i18n.language);
          const value = priorityMetric === 'publications' ? item.value : item[priorityMetric];
          return { label: fullName, short: item.short || fullName, value: Number(value) || 0 };
        })
        .filter((item) => item.value > 0),
    [prioritySource, priorityMetric, i18n.language],
  );

  // Ranked bars for ~17–19 priorities: categories are named in full beside each bar
  // (no truncated canvas labels); shade encodes magnitude on one blue ramp, darker = more.
  // Steps start at 250 so the lightest bar still reads against the white card.
  const priorityRows = useMemo(() => {
    // 5 steps (validated: monotone, visibly separated, light end 2.06:1 on white).
    const ramp = ['#86b6ef', '#3987e5', '#256abf', '#184f95', '#0d366b'];
    const total = priorityPerformance.reduce((sum, item) => sum + item.value, 0);
    const max = Math.max(1, ...priorityPerformance.map((item) => item.value));
    return [...priorityPerformance]
      .sort((a, b) => b.value - a.value)
      .map((item) => ({
        ...item,
        share: total > 0 ? (item.value / total) * 100 : 0,
        width: (item.value / max) * 100,
        color: ramp[Math.round((item.value / max) * (ramp.length - 1))],
      }));
  }, [priorityPerformance]);

  // The report holds what the page shows for the current filters: totals and results per priority.
  const handleExportReport = async () => {
    if (isExporting || !data) {
      return;
    }
    setIsExporting(true);
    setExportError(null);
    try {
      const appliedFilterCount = Object.entries(filters).filter(
        ([key, value]) => key !== 'startYear' && key !== 'endYear' && value !== 'all',
      ).length;
      await exportPdfReport({
        title: 'Отчёт по результативности',
        fileNamePrefix: 'results-report',
        subtitleLines: [
          `Регион: ${selectedRegion?.name ?? t('republic_kazakhstan')}`,
          `Период: ${startYear}–${endYear}`,
          `Дополнительных фильтров: ${appliedFilterCount}`,
          `Проектов: ${formatNumber(summary.projects)}; публикаций: ${formatNumber(summary.total)} (отечественных ${formatNumber(summary.domestic)}, зарубежных ${formatNumber(summary.foreign)}; Scopus ${formatNumber(summary.scopus)}, WoS ${formatNumber(summary.wos)}); патентов: ${formatNumber(summary.patents)}; внедрений: ${formatNumber(summary.implementations)}`,
          `Сформировано: ${new Date().toLocaleString('ru-RU')}`,
        ],
        columns: [
          { key: 'short', label: 'Сокр.' },
          { key: 'priority', label: 'Приоритетное направление' },
          { key: 'publications', label: 'Публикации' },
          { key: 'patents', label: 'Патенты' },
          { key: 'implementations', label: 'Внедрения' },
        ],
        rows: data.distributions.priorities.map((item) => [
          item.short,
          translatePriority(item.priority, i18n.language),
          formatNumber(item.value),
          formatNumber(item.patents),
          formatNumber(item.implementations),
        ]),
      });
    } catch (error) {
      setExportError('Не удалось сформировать отчёт');
      console.error('Не удалось сформировать отчёт по результативности', error);
    } finally {
      setIsExporting(false);
    }
  };

  const yearlyBarOptions = useMemo<ChartOptions<'bar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 20 } },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'rectRounded', font: { size: 11 } },
        },
        tooltip: {
          ...CHART_TOOLTIP,
          callbacks: {
            label: (context) => `${context.dataset.label}: ${formatNumber(Math.round(Number(context.raw)))}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 11 } } },
        y: {
          beginAtZero: true,
          border: { display: false },
          grid: { color: 'rgba(226,232,240,0.7)' },
          ticks: { maxTicksLimit: 5, color: '#94a3b8', font: { size: 11 }, callback: (value) => formatNumber(Number(value)) },
        },
      },
    }),
    [],
  );

  // A single series needs no legend: the card title names it.
  const singleSeriesBarOptions = useMemo<ChartOptions<'bar'>>(
    () => ({ ...yearlyBarOptions, plugins: { ...yearlyBarOptions.plugins, legend: { display: false } } }),
    [yearlyBarOptions],
  );

  const implementationChartData = useMemo(
    () => ({
      labels: timeseriesLabels,
      datasets: [
        {
          label: t('publications_chart_implementations_projects'),
          data: timeseries.map((item) => item.implementations),
          backgroundColor: barGradient('#7dd3fc', '#0284c7'),
          hoverBackgroundColor: '#0369a1',
          borderRadius: 8,
          borderSkipped: false,
          maxBarThickness: 56,
        },
      ],
    }),
    [t, timeseries, timeseriesLabels],
  );

  const patentsChartData = useMemo(
    () => ({
      labels: timeseriesLabels,
      datasets: [
        {
          label: t('publications_chart_patents_label'),
          data: timeseries.map((item) => item.patents),
          backgroundColor: '#4f46e5',
          borderRadius: 6,
          borderSkipped: false,
          maxBarThickness: 30,
        },
        {
          label: t('publications_chart_deployments'),
          data: timeseries.map((item) => item.implementations),
          backgroundColor: '#38bdf8',
          borderRadius: 6,
          borderSkipped: false,
          maxBarThickness: 30,
        },
      ],
    }),
    [t, timeseries, timeseriesLabels],
  );

  const highlightCards = useMemo(() => getHighlightCards(t, summary), [t, summary]);
  const topApplicants = useMemo(
    () => (data?.distributions.topApplicants ?? []).map((item) => ({ id: item.name, ...item })),
    [data?.distributions.topApplicants],
  );
  const totalApplicantPublications = topApplicants.reduce((sum, applicant) => sum + applicant.value, 0);
  const maxApplicantPublications = topApplicants.reduce((max, applicant) => Math.max(max, applicant.value), 0);
  const publicationsPeak = peakOf(timeseries, (item) => item.domestic + item.foreign);
  const implementationsPeak = peakOf(timeseries, (item) => item.implementations);
  const isDataPending = !hasLoaded && isLoading;
  const isRefreshing = hasLoaded && isLoading;
  return (
    <div className="publications-page">
      <header className="publications-page-header">
        <div>
          <h1>{t('publications_page_heading')}</h1>
          <p>
            {t('publications_page_description')}
            <span className="publications-total-chip">Всего: {formatNumber(summary.total)}</span>
          </p>
          {loadError && <p>{loadError}</p>}
        </div>
        <div className="publications-header-actions">
          <button
            type="button"
            className="publications-export-button"
            onClick={handleExportReport}
            disabled={isExporting || !data || !can('export_pdf')}
            title={can('export_pdf') ? undefined : exportHint}
          >
            <Download size={18} />
            {isExporting ? t('button_export_report_pending') : t('publications_export_button')}
          </button>
          {!can('export_pdf') && <span className="access-export-hint">{exportHint}</span>}
          {exportError && <span className="access-export-error" role="alert">{exportError}</span>}
        </div>
      </header>

      <div className="publications-module-banner" role="status" aria-live="polite">
        <FlaskConical size={16} aria-hidden="true" />
        модуль находится на стадии интеграции и тестирования
      </div>

      {isRefreshing && <PageLoader className="page-loader--inline" message="Обновление данных..." />}

      {isDataPending ? (
        <PageLoader />
      ) : (
      <>
      <section className="publications-map-and-filter">
        <article className="publications-filters-panel">
          <header>
            <h2>
              <SlidersHorizontal size={18} aria-hidden="true" />
              {t('publications_filters_title')}
            </h2>
          </header>

          <section className="publications-filter-group" aria-label={t('publications_filters_years_aria')}>
            <div className="publications-filter-title">{t('publications_filters_years_title')}</div>
            <PeriodRangeFilter
              idPrefix="publications-period"
              min={yearBounds.min}
              max={yearBounds.max}
              startYear={startYear}
              endYear={endYear}
              onChange={(nextStart, nextEnd) => setFilters((prev) => ({ ...prev, startYear: nextStart, endYear: nextEnd }))}
            />
          </section>

          <div className="publications-filter-grid">
            {filterSelect(
              'filter-irn',
              t('projects_label_irn'),
              filters.irn,
              [{ value: 'all', label: t('projects_filter_irn') }, ...irnOptions],
              (value) => handleSelectChange('irn', value),
              irnOptions.length,
            )}
            {filterSelect(
              'filter-financing',
              t('pub_filter_financing_type'),
              filters.financingType,
              [{ value: 'all', label: t('fin_all_types') }, ...financingTypeOptions],
              (value) => handleSelectChange('financingType', value),
              financingTypeOptions.length,
            )}
            {filterMultiSelect(
              'filter-priority',
              t('pub_filter_priority_direction'),
              filters.priority,
              t('pub_priority_all'),
              priorityOptions,
              (value) => handleSelectChange('priority', value),
            )}
            {filterMultiSelect(
              'filter-contest',
              t('pub_filter_contest_name'),
              filters.contest,
              t('pub_contests_all'),
              contestOptions,
              (value) => handleSelectChange('contest', value),
            )}
            {filterMultiSelect(
              'filter-applicant',
              t('pub_filter_applicant'),
              filters.applicant,
              t('pub_applicants_all'),
              applicantOptions,
              (value) => handleSelectChange('applicant', value),
            )}
            {filterSelect(
              'filter-customer',
              t('pub_filter_customer'),
              filters.customer,
              [{ value: 'all', label: t('pub_customers_all') }, ...customerOptions],
              (value) => handleSelectChange('customer', value),
              customerOptions.length,
            )}
            {filterMultiSelect(
              'filter-mrnti',
              t('pub_filter_mrnti'),
              filters.mrnti,
              t('fin_all_types'),
              mrntiOptions,
              (value) => handleSelectChange('mrnti', value),
            )}
            {filterSelect(
              'filter-status',
              t('pub_filter_status'),
              filters.status,
              [{ value: 'all', label: t('pub_status_all') }, ...statusOptions],
              (value) => handleSelectChange('status', value),
              statusOptions.length,
            )}
            <label className="publications-filter-item" htmlFor="filter-region">
              <span>
                <span className="publications-filter-name">{t('pub_filter_region')}</span>
                <small className="publications-filter-badge">доступно {regions.length}</small>
              </span>
              <Select
                id="filter-region"
                value={selectedRegionId}
                onChange={(event) => setSelectedRegionId(event.target.value as RegionId)}
              >
                <option value="national">{t('pub_region_all')}</option>
                {regions.map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.name}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          <div className="publications-filter-actions">
            <button type="button" onClick={handleResetFilters}>{t('pub_button_reset_filters')}</button>
          </div>
        </article>

        <div className="publications-main-column">
          {/* Map and totals share one height; filters run alongside on the left. */}
          <div className="publications-map-stats">
            <article className="publications-map-panel">
              <header>
                <div>
                  <p>{t('publications_map_title')}</p>
                  <h2>{selectedRegion?.name ?? t('republic_kazakhstan')}</h2>
                  <small>{t('publications_map_hint')}</small>
                </div>
                <div className="publications-map-switch" role="group" aria-label={t('publications_heatmap_switch_label')}>
                  {REGION_METRICS.map((metric) => (
                    <button
                      key={metric}
                      type="button"
                      className={regionMetric === metric ? 'is-active' : undefined}
                      aria-pressed={regionMetric === metric}
                      onClick={() => setRegionMetric(metric)}
                    >
                      {regionMetricLabel(metric)}
                    </button>
                  ))}
                </div>
              </header>
              <div className="publications-map-wrapper">
                <KazakhstanMap
                  selectedRegionId={selectedRegionId}
                  onRegionSelect={handleMapSelect}
                  getRegionFill={getRegionFill}
                  getRegionTooltip={getRegionTooltip}
                  // Region abbreviations are not shown; the round city markers stay.
                  showLabels={false}
                  showCityLabels={false}
                />
              </div>
              <HeatMapLegend
                title={t('home_heatmap_legend', { metric: regionMetricLabel(regionMetric) })}
                classes={regionHeatClasses}
                format={(value) => formatNumber(value)}
                emptyLabel={t('home_heatmap_no_data')}
              />
            </article>

            <aside className="publications-stats-side" aria-label={t('publications_stats_aria')}>
              {highlightCards.map((card) => (
                <article
                  key={card.id}
                  className="publications-stat-card"
                  style={{ '--accent': card.accent } as CSSVars}
                >
                  <span>{card.label}</span>
                  <strong><AnimatedValue value={card.value} /></strong>
                </article>
              ))}
            </aside>
          </div>
          <section className="publications-chart-grid">
            <article className={`publications-chart-card ${SHOW_CITESCORE_AND_QUARTILES ? 'chart-span-2' : 'chart-span-full'}`}>
              <header>
                <h3>{t('publications_chart_dynamics')}</h3>
                <p>{t('publications_chart_dynamics_subtitle')}</p>
              </header>
              <dl className="chart-kpis">
                <div>
                  <dt>{t('publications_chart_total')}</dt>
                  <dd>{formatNumber(summary.total)}</dd>
                </div>
                <div>
                  <dt><i style={{ background: '#1d4ed8' }} />{t('publications_chart_domestic')}</dt>
                  <dd>{formatNumber(summary.domestic)} <small>{percentOf(summary.domestic, summary.total)}</small></dd>
                </div>
                <div>
                  <dt><i style={{ background: '#93c5fd' }} />{t('publications_chart_foreign')}</dt>
                  <dd>{formatNumber(summary.foreign)} <small>{percentOf(summary.foreign, summary.total)}</small></dd>
                </div>
                {publicationsPeak && (
                  <div>
                    <dt>{t('publications_kpi_peak')}</dt>
                    <dd>{publicationsPeak.year}</dd>
                  </div>
                )}
              </dl>
              <div className="chart-body chart-body--compact">
                <DownloadableChart dataset="publications-dynamics">
                  <Bar data={publicationDynamicsData} options={publicationDynamicsOptions} plugins={[barValueLabels]} />
                </DownloadableChart>
              </div>
            </article>

            {SHOW_CITESCORE_AND_QUARTILES && (
              <>
              <article className="publications-chart-card">
                <header>
                  <h3>
                    {t('publications_chart_scopus')}
                    <span className="publications-inline-help publications-inline-help--align-right">
                      <button
                        type="button"
                        className="publications-inline-help-button"
                        aria-label={t('publications_chart_scopus_help_aria')}
                      >
                        <CircleHelp size={14} />
                      </button>
                      <span className="publications-inline-help-tooltip" role="tooltip">
                        <p>{t('publications_chart_scopus_help_p1')}</p>
                        <p>{t('publications_chart_scopus_help_p2')}</p>
                        <p>{t('publications_chart_scopus_help_p3')}</p>
                      </span>
                    </span>
                  </h3>
                </header>
                <div className="chart-body">
                  <div className="publications-chart-empty">{t('publications_no_source_data')}</div>
                </div>
              </article>

              <article className="publications-chart-card">
                <header>
                  <h3>
                    {t('publications_chart_wos')}
                    <span className="publications-inline-help publications-inline-help--align-right">
                      <button
                        type="button"
                        className="publications-inline-help-button"
                        aria-label={t('publications_chart_wos_help_aria')}
                      >
                        <CircleHelp size={14} />
                      </button>
                      <span className="publications-inline-help-tooltip" role="tooltip">
                        <p>{t('publications_chart_wos_help_p1')}</p>
                        <p>{t('publications_chart_wos_help_p2')}</p>
                        <ul>
                          <li>{t('publications_chart_wos_help_li1')}</li>
                          <li>{t('publications_chart_wos_help_li2')}</li>
                        </ul>
                        <p>{t('publications_chart_wos_help_p3')}</p>
                      </span>
                    </span>
                  </h3>
                </header>
                <div className="chart-body">
                  <div className="publications-chart-empty">{t('publications_no_source_data')}</div>
                </div>
              </article>
              </>
            )}
          </section>

          <section className="publications-chart-grid">
            <article className="publications-chart-card chart-span-2">
              <header>
                <h3>{t('publications_chart_priority_subtitle')}</h3>
                <p>{t('publications_chart_priority_hint')}</p>
              </header>
              <div className="priority-controls">
                <label className="priority-year">
                  <span>{t('publications_priority_year')}</span>
                  <Select
                    id="priority-year"
                    value={priorityYear}
                    onChange={(event) => setPriorityYear(event.target.value)}
                  >
                    <option value="all">{t('publications_priority_all_years')}</option>
                    {priorityYearOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="publications-map-switch priority-switch" role="group" aria-label={t('publications_heatmap_switch_label')}>
                  {REGION_METRICS.map((metric) => (
                    <button
                      key={metric}
                      type="button"
                      className={priorityMetric === metric ? 'is-active' : undefined}
                      aria-pressed={priorityMetric === metric}
                      onClick={() => setPriorityMetric(metric)}
                    >
                      {regionMetricLabel(metric)}
                    </button>
                  ))}
                </div>
              </div>
              {priorityYearLoading ? (
                <div className="publications-chart-empty">{t('publications_priority_loading')}</div>
              ) : priorityRows.length === 0 ? (
                <div className="publications-chart-empty">{t('publications_no_source_data')}</div>
              ) : (
                <ol className="priority-rows">
                  {priorityRows.map((row, index) => (
                    <li key={row.label} className="priority-row">
                      <span className="priority-rank">{index + 1}</span>
                      <span className="priority-name" tabIndex={0} aria-label={row.label}>
                        <span className="priority-name-text">{row.short}</span>
                        <span className="priority-name-tooltip" role="tooltip">
                          {row.label}
                        </span>
                      </span>
                      <span className="priority-bar" aria-hidden="true">
                        <span style={{ width: `${row.width}%`, background: row.color }} />
                      </span>
                      <span className="priority-value">
                        <strong>{formatNumber(row.value)}</strong>
                        <small>{row.share.toFixed(1)}%</small>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </article>

            <article className="publications-chart-card chart-span-2">
              <header>
                <h3>
                  {t('publications_chart_implementation')}
                  <span className="publications-inline-help publications-inline-help--align-right">
                    <button
                      type="button"
                      className="publications-inline-help-button"
                      aria-label={t('publications_chart_implementation_help_aria')}
                    >
                      <CircleHelp size={14} />
                    </button>
                    <span className="publications-inline-help-tooltip" role="tooltip">
                      <p><strong>{t('publications_chart_implementation_help_title')}</strong></p>
                      <p>{t('publications_chart_implementation_help_p1')}</p>
                      <p>{t('publications_chart_implementation_help_p2')}</p>
                    </span>
                  </span>
                </h3>
              </header>
              <dl className="chart-kpis">
                <div>
                  <dt>{t('publications_chart_total')}</dt>
                  <dd>{formatNumber(summary.implementations)}</dd>
                </div>
                {implementationsPeak && implementationsPeak.implementations > 0 && (
                  <div>
                    <dt>{t('publications_kpi_peak')}</dt>
                    <dd>
                      {implementationsPeak.year} <small>{formatNumber(Math.round(implementationsPeak.implementations))}</small>
                    </dd>
                  </div>
                )}
              </dl>
              <div className="chart-body">
                <DownloadableChart dataset="publications-implementations">
                  <Bar data={implementationChartData} options={singleSeriesBarOptions} plugins={[barValueLabels]} />
                </DownloadableChart>
              </div>
            </article>
          </section>

          <section className="publications-chart-grid">
            <article className="publications-chart-card chart-span-2">
              <header>
                <h3>{t('publications_chart_applicants')}</h3>
              </header>
              <div className="top-applicants-list">
                {topApplicants.map((applicant, index) => {
                  // Bars are relative to the leader, so the gaps between places are easy to compare.
                  const width = maxApplicantPublications > 0 ? (applicant.value / maxApplicantPublications) * 100 : 0;
                  return (
                    <div key={applicant.id} className="top-applicant-row" title={applicant.name}>
                      <span className={`top-applicant-rank${index < 3 ? ` is-top-${index + 1}` : ''}`}>{index + 1}</span>
                      <div className="top-applicant-body">
                        <div className="top-applicant-head">
                          <strong>{shortenOrgName(applicant.name)}</strong>
                          <span>
                            {formatNumber(applicant.value)}
                            <small>{percentOf(applicant.value, totalApplicantPublications)}</small>
                          </span>
                        </div>
                        <div className="top-applicant-bar">
                          <span style={{ width: `${width}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="top-applicant-total">
                  <span>{t('publications_top_applicants_total')}</span>
                  <strong>{formatNumber(totalApplicantPublications)}</strong>
                </div>
              </div>
            </article>

            <article className="publications-chart-card chart-span-2">
              <header>
                <h3>{t('publications_chart_patents')}</h3>
                <p>{t('publications_chart_patents_subtitle')}</p>
              </header>
              <div className="chart-body">
                <DownloadableChart dataset="publications-patents">
                  <Bar data={patentsChartData} options={yearlyBarOptions} plugins={[barValueLabels]} />
                </DownloadableChart>
              </div>
            </article>
          </section>

          <OrganizationPublications
            selectedRegion={selectedRegionId !== 'national' ? selectedRegion?.name ?? null : null}
            onSelectRegion={(name) =>
              setSelectedRegionId((regions.find((region) => region.name === name)?.id ?? 'national') as RegionId)
            }
          />
        </div>
      </section>
      </>
      )}
    </div>
  );
};

export default PublicationsPage;

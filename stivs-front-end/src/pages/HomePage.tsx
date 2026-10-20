import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, Users2, FileText, DollarSign } from 'lucide-react';
import { Link } from 'react-router-dom';
import KazakhstanMap from '../components/Home/KazakhstanMap';
import { regionsData } from '../components/Home/regionsData';
import { useRegionContext } from '../context/RegionContext';
import type { RegionId } from '../context/RegionContext';
import { calculateNationalMetrics, formatNumber } from '../utils/metrics';
import './HomePage.css';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { dashboardApi, mapRegionToId } from '../api/services';
import type { DashboardFilterOptions, DashboardRegionSummary, DashboardSummary } from '../api/types';
import PageLoader from '../components/PageLoader/PageLoader';
import PreviewNotice from '../components/Access/PreviewNotice';
import { useAccess } from '../context/AccessContext';
import { translatePriority } from '../utils/dataTranslations';

// Indicators the home heat map can be colored by (spec: four switchable indicators).
type HeatMetric = 'projects' | 'publications' | 'employees' | 'finances';

const HEAT_METRICS: HeatMetric[] = ['projects', 'publications', 'employees', 'finances'];

// Sequential ramp, light → dark for low → high values.
const HEAT_MAP_RAMP = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e3a8a'];

const regionMetricValue = (item: DashboardRegionSummary, metric: HeatMetric): number => {
  switch (metric) {
    case 'projects':
      return item.projects;
    case 'publications':
      return item.publications;
    case 'employees':
      return item.employees;
    case 'finances':
      return item.budget;
  }
};

const HomePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { selectedRegionId, selectedRegion, setSelectedRegionId } = useRegionContext();
  const { can } = useAccess();
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [dashboardFilters, setDashboardFilters] = useState<DashboardFilterOptions>({
    priority: [],
    applicant: [],
    period: [],
  });
  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const [isFiltersLoading, setIsFiltersLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [selectedPriority, setSelectedPriority] = useState<string>('');
  const [selectedOrganization, setSelectedOrganization] = useState<string>('');
  const [regionBreakdown, setRegionBreakdown] = useState<DashboardRegionSummary[]>([]);
  const [heatMetric, setHeatMetric] = useState<HeatMetric>('projects');

  useEffect(() => {
    const loadDashboardFilters = async () => {
      setIsFiltersLoading(true);
      try {
        const filters = await dashboardApi.filters();
        setDashboardFilters(filters);
      } catch {
        setDashboardFilters({ priority: [], applicant: [], period: [] });
      } finally {
        setIsFiltersLoading(false);
      }
    };

    void loadDashboardFilters();
  }, []);

  const normalizedNoFilterValues = useMemo(() => {
    const normalizeFilterValue = (value: string) => value.trim().toLowerCase();

    return new Set([
      '',
      normalizeFilterValue(t('filter_select_direction')),
      normalizeFilterValue(t('filter_select_organization')),
      normalizeFilterValue('Все направления'),
      normalizeFilterValue('Выбор организации'),
      normalizeFilterValue('All directions'),
      normalizeFilterValue('Choose organization'),
    ]);
  }, [t]);

  const normalizeDashboardFilterValue = (value: string) => value.trim().toLowerCase();

  const asDashboardFilterParam = (value: string): string | undefined => {
    if (!value) {
      return undefined;
    }

    return normalizedNoFilterValues.has(normalizeDashboardFilterValue(value)) ? undefined : value;
  };

  useEffect(() => {
    const loadDashboardSummary = async () => {
      setIsDashboardLoading(true);
      setDashboardError(null);
      try {
        const [periodStart, periodEnd] = selectedPeriod ? selectedPeriod.split('-').map(Number) : [];
        const summary = await dashboardApi.summary({
          priority: asDashboardFilterParam(selectedPriority),
          organization: asDashboardFilterParam(selectedOrganization),
          region: selectedRegion?.name ?? 'all',
          startYear: Number.isFinite(periodStart) ? periodStart : undefined,
          endYear: Number.isFinite(periodEnd) ? periodEnd : undefined,
        });
        setDashboardSummary(summary);
      } catch (error) {
        const message = error instanceof ApiError ? error.message : 'Не удалось загрузить сводку главной страницы.';
        setDashboardError(message);
        setDashboardSummary(null);
      } finally {
        setIsDashboardLoading(false);
      }
    };

    void loadDashboardSummary();
  }, [selectedOrganization, selectedPriority, selectedRegion?.name, selectedPeriod]);

  useEffect(() => {
    const loadRegionBreakdown = async () => {
      try {
        const [periodStart, periodEnd] = selectedPeriod ? selectedPeriod.split('-').map(Number) : [];
        const summary = await dashboardApi.summary({
          priority: asDashboardFilterParam(selectedPriority),
          organization: asDashboardFilterParam(selectedOrganization),
          region: 'all',
          startYear: Number.isFinite(periodStart) ? periodStart : undefined,
          endYear: Number.isFinite(periodEnd) ? periodEnd : undefined,
        });
        setRegionBreakdown(summary.byRegion);
      } catch {
        setRegionBreakdown([]);
      }
    };

    void loadRegionBreakdown();
  }, [selectedOrganization, selectedPriority, selectedPeriod]);

  // Value of the selected indicator per map region (all regions, other filters applied).
  // Several backend spellings can map to one region, so values are summed.
  const regionValues = useMemo(() => {
    const values = new Map<string, number>();
    for (const item of regionBreakdown) {
      const regionId = mapRegionToId(item.region);
      if (regionId !== 'national') {
        values.set(regionId, (values.get(regionId) ?? 0) + regionMetricValue(item, heatMetric));
      }
    }
    return values;
  }, [heatMetric, regionBreakdown]);

  // Quantile classes: values are very skewed (Almaty and Astana ≫ the rest), a linear scale
  // would paint almost every region the same.
  const heatClasses = useMemo(() => {
    const values = [...regionValues.values()].filter((value) => value > 0).sort((a, b) => a - b);
    if (values.length === 0) {
      return null;
    }
    const breaks = [1, 2, 3, 4].map((k) => values[Math.floor((k * values.length) / HEAT_MAP_RAMP.length)]);
    const classOf = (value: number) => breaks.filter((limit) => value >= limit).length;
    // Legend steps: only the classes some region falls into, with their actual min–max
    // (with few regions several classes are empty or collapse into one value).
    const steps = HEAT_MAP_RAMP.map((color, index) => {
      const inClass = values.filter((value) => classOf(value) === index);
      return inClass.length ? { color, from: inClass[0], to: inClass[inClass.length - 1] } : null;
    }).filter((step): step is { color: string; from: number; to: number } => step !== null);
    return { classOf, steps };
  }, [regionValues]);

  // Finances are in billions: small regional sums (0.04) need two decimals to not show as 0.
  const formatHeatNumber = (value: number): string =>
    heatMetric === 'finances'
      ? formatNumber(value, { maximumFractionDigits: value < 1 ? 2 : 1 })
      : formatNumber(value);

  const formatHeatValue = (value: number): string =>
    heatMetric === 'finances' ? `${formatHeatNumber(value)} ${t('unit_mlrd_tg')}` : formatHeatNumber(value);

  const getRegionFill = (regionId: string): string | undefined => {
    const value = regionValues.get(regionId);
    if (!value || !heatClasses) {
      return undefined;
    }
    return HEAT_MAP_RAMP[heatClasses.classOf(value)];
  };

  const getRegionTooltip = (regionId: string): string | undefined => {
    const region = regionsData.find((item) => item.id === regionId);
    if (!region) {
      return undefined;
    }

    const value = regionValues.get(regionId) ?? 0;
    return `${region.name}: ${value > 0 ? formatHeatValue(value) : t('home_heatmap_no_data')}`;
  };

  const nationalMetrics = useMemo(() => calculateNationalMetrics(), []);
  const metrics = useMemo(() => {
    if (!dashboardSummary) {
      return selectedRegion?.stats ?? nationalMetrics;
    }

    return {
      projects: dashboardSummary.projects,
      publications: dashboardSummary.publications,
      people: dashboardSummary.people,
      finances: dashboardSummary.finances,
    };
  }, [dashboardSummary, nationalMetrics, selectedRegion?.stats]);

  const handleRegionSelect = (regionId: string) => {
    const nextRegionId: RegionId = selectedRegionId === regionId ? 'national' : (regionId as RegionId);
    setSelectedRegionId(nextRegionId);
  };

  // Until the dashboard summary arrives, metrics fall back to the map's demo figures;
  // show a placeholder instead so those never pass for real data.
  const pendingValue = dashboardError ? '—' : '…';

  const summaryCards = useMemo(() => {
    const cards = [
      {
        title: t('card_projects_title'),
        path: '/projects',
        icon: <Cpu size={40} />,
        value: formatNumber(metrics.projects.total),
        unit: t('unit_projects'),
        details: [
          { label: t('card_projects_grants'), value: formatNumber(metrics.projects.grants) },
          { label: t('card_projects_programs'), value: formatNumber(metrics.projects.programs) },
          { label: t('card_projects_contracts'), value: formatNumber(metrics.projects.contracts) },
          { label: t('card_projects_commercialization'), value: formatNumber(metrics.projects.commercialization) },
          {
            label: t('card_projects_trl_high'),
            value: metrics.projects.avgDuration.toFixed(1),
          },
        ],
      },
      {
        title: t('card_publications_title'),
        path: '/publications',
        icon: <FileText size={40} />,
        value: formatNumber(metrics.publications.total),
        unit: t('unit_publications'),
        details: [
          { label: t('card_publications_scopus'), value: formatNumber(metrics.publications.journals) },
          { label: t('card_publications_patents'), value: formatNumber(metrics.publications.conferences) },
          { label: t('card_publications_acts'), value: formatNumber(metrics.publications.books) },
          { label: t('card_publications_monographs'), value: formatNumber(metrics.publications.other) },
          { label: t('card_publications_security_docs'), value: formatNumber(metrics.publications.securityDocuments ?? 0) },
          { label: t('card_publications_implementations'), value: formatNumber(metrics.publications.implementations ?? 0) },
        ],
      },
      {
        title: t('card_employees_title'),
        path: '/employees',
        icon: <Users2 size={40} />,
        value: formatNumber(metrics.people.total),
        unit: t('unit_people'),
        details: [
          { label: t('card_employees_doctors'), value: formatNumber(metrics.people.docents) },
          { label: t('card_employees_candidates'), value: formatNumber(metrics.people.professors) },
          { label: t('card_employees_masters'), value: formatNumber(metrics.people.associateProfessors) },
          {
            label: t('card_employees_gender_split'),
            value: `${metrics.people.femaleSharePercent.toFixed(0)}% / ${metrics.people.maleSharePercent.toFixed(0)}%`,
          },
        ],
      },
      {
        title: t('card_finances_title'),
        path: '/finances',
        icon: <DollarSign size={40} />,
        value: formatNumber(metrics.finances.total, { maximumFractionDigits: 1 }),
        unit: t('unit_mlrd_tg'),
        details: [
          {
            label: t('card_finances_total_current_year'),
            value: `${formatNumber(metrics.finances.lastYear, { maximumFractionDigits: 1 })} ${t('unit_mlrd_tg')}`,
          },
          {
            label: t('card_finances_avg_per_project'),
            value: `${formatNumber(metrics.finances.avgExpense, { maximumFractionDigits: 0 })} ${t('unit_thousand_tg')}`,
          },
          {
            label: t('card_finances_cofinancing_amount'),
            value: `${formatNumber(metrics.finances.budgetUsage, { maximumFractionDigits: 1 })}%`,
          },
          {
            label: t('card_finances_regional_programs'),
            value: formatNumber(metrics.finances.regionalPrograms),
          },
        ],
      },
    ];
    if (dashboardSummary) {
      return cards;
    }
    return cards.map((card) => ({
      ...card,
      value: pendingValue,
      details: card.details.map((detail) => ({ ...detail, value: pendingValue })),
    }));
  }, [dashboardSummary, metrics, pendingValue, t]);

  const handleRegionChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedRegionId(event.target.value as RegionId);
  };

  const handlePeriodChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedPeriod(event.target.value);
  };

  const handlePriorityChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedPriority(event.target.value);
  };

  const handleOrganizationChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedOrganization(event.target.value);
  };

  const heatMetricLabels: Record<HeatMetric, string> = {
    projects: t('projects_page_title'),
    publications: t('card_publications_title'),
    employees: t('employees_page_title'),
    finances: t('finances_page_title'),
  };

  const heatMetricTotals: Record<HeatMetric, string> = {
    projects: formatNumber(metrics.projects.total),
    publications: formatNumber(metrics.publications.total),
    employees: formatNumber(metrics.people.total),
    finances: `${formatNumber(metrics.finances.total, { maximumFractionDigits: 1 })} ${t('unit_mlrd_tg')}`,
  };

  const mapHighlightItems = HEAT_METRICS.map((metric) => ({
    metric,
    label: heatMetricLabels[metric],
    value: heatMetricTotals[metric],
  }));
  const mapHighlights = dashboardSummary
    ? mapHighlightItems
    : mapHighlightItems.map((item) => ({ ...item, value: pendingValue }));

  return (
    <div className="home-page" data-testid="home-page">
      <section className="map-section">
        <div className="map-container">
          <section className="home-filter-bar" aria-label={t('map_overview_title')}>
            <div className="home-filter-group">
              <label htmlFor="home-filter-region">{t('map_overview_title')}</label>
              <select
                id="home-filter-region"
                className="home-filter-select"
                value={selectedRegionId}
                onChange={handleRegionChange}
              >
                <option value="national">{t('republic_kazakhstan')}</option>
                {regionsData.map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="home-filter-group">
              <label htmlFor="home-filter-organization">{t('filter_select_organization')}</label>
              <select
                id="home-filter-organization"
                className="home-filter-select"
                value={selectedOrganization}
                onChange={handleOrganizationChange}
                disabled={isFiltersLoading}
              >
                <option value="">{t('filter_select_organization')}</option>
                {dashboardFilters.applicant.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="home-filter-group">
              <label htmlFor="home-filter-priority" title={t('filter_select_priority')}>
                {t('filter_select_priority')}
              </label>
              <select
                id="home-filter-priority"
                className="home-filter-select"
                value={selectedPriority}
                onChange={handlePriorityChange}
                disabled={isFiltersLoading}
              >
                <option value="">{t('filter_all_priorities')}</option>
                {dashboardFilters.priority.map((option) => (
                  <option key={`priority-${option.value}`} value={option.value}>
                    {translatePriority(option.value, i18n.language) || option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="home-filter-group">
              <label htmlFor="home-filter-year">{t('filter_year_range')}</label>
              <select
                id="home-filter-year"
                className="home-filter-select"
                value={selectedPeriod}
                onChange={handlePeriodChange}
                disabled={isFiltersLoading}
              >
                <option value="">{t('filter_all_periods')}</option>
                {dashboardFilters.period.map((option) => (
                  <option key={`period-${option.value}`} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <div className="map-panel">
            <KazakhstanMap
              selectedRegionId={selectedRegionId}
              onRegionSelect={handleRegionSelect}
              getRegionFill={getRegionFill}
              getRegionTooltip={getRegionTooltip}
              showLabels={false}
              showCityLabels={false}
            />

            <aside className="map-info">
              <span className="map-tag">
                {selectedRegion ? t('map_tag_selected') : t('map_tag_national')}
              </span>
              <h2>{selectedRegion?.name ?? t('republic_kazakhstan')}</h2>
              <p className="map-info-subtitle">
                {t('map_subtitle')}
              </p>
              {dashboardError && <p className="map-info-subtitle">{dashboardError}</p>}

              {/* The indicators switch the heat map in place instead of leading to other sections. */}
              <div className="map-info-grid" role="group" aria-label={t('home_heatmap_switch_label')}>
                {mapHighlights.map((item) => (
                  <button
                    key={item.metric}
                    type="button"
                    className={`map-info-item${heatMetric === item.metric ? ' is-active' : ''}`}
                    aria-pressed={heatMetric === item.metric}
                    onClick={() => setHeatMetric(item.metric)}
                  >
                    <span className="map-info-item-label">{item.label}</span>
                    <span className="map-info-item-value">{item.value}</span>
                  </button>
                ))}
              </div>

              <div className="map-heat-legend">
                <span className="map-heat-legend-title">
                  {t('home_heatmap_legend', { metric: heatMetricLabels[heatMetric] })}
                  {heatMetric === 'finances' ? `, ${t('unit_mlrd_tg')}` : ''}
                </span>
                {heatClasses ? (
                  <div className="map-heat-legend-scale">
                    {heatClasses.steps.map((step) => (
                      <div key={step.color} className="map-heat-legend-step">
                        <span className="map-heat-legend-swatch" style={{ background: step.color }} />
                        <span>
                          {step.from === step.to
                            ? formatHeatNumber(step.from)
                            : `${formatHeatNumber(step.from)}–${formatHeatNumber(step.to)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="map-heat-legend-empty">{t('home_heatmap_no_data')}</span>
                )}
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Preview (spec §4): only the top three blocks — filters, map and the summary. */}
      {!can('view_full') ? (
        <div className="home-preview-notice">
          <PreviewNotice lead="Подробная статистика по проектам, публикациям, сотрудникам и финансам доступна после входа." />
        </div>
      ) : (
        <section className="stats-section" aria-label={t('stats_section_title')}>
          {isDashboardLoading ? (
            <PageLoader />
          ) : (
          <div className="stats-grid">
            {summaryCards.map((stat) => (
              <Link key={stat.title} to={stat.path} className="stat-card">
                <div className="stat-icon" aria-hidden="true">
                  {stat.icon}
                </div>
                <div className="stat-content">
                  <h3>{stat.title}</h3>
                  <div className="stat-main">
                    <span className="stat-value">{stat.value}</span>
                    <span className="stat-unit">{stat.unit}</span>
                  </div>
                  <div className="stat-items">
                    {stat.details.map((detail) => (
                      <div key={detail.label} className="stat-item">
                        <span className="stat-item-value">{detail.value}</span>
                        <span className="stat-item-label">{detail.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </Link>
            ))}
          </div>
          )}
        </section>
      )}
    </div>
  );
};

export default HomePage;
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useLocalRegionSelection } from '../hooks/useLocalRegionSelection';
import type { RegionId } from '../context/RegionContext';
import KazakhstanMap from '../components/Home/KazakhstanMap';
import { calculateNationalMetrics, formatNumber } from '../utils/metrics';
import { DollarSign, RotateCcw, TrendingUp } from 'lucide-react';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  Tooltip,
  type ChartOptions,
  LineController,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import './FinancesPage.css';
import { useTranslation } from 'react-i18next';
import { useFinanceSummary } from '../hooks/useFinanceSummary';
import { financesApi, mapRegionToId } from '../api/services';
import { translatePriority } from '../utils/dataTranslations';
import type { FinanceFilterMeta, FinanceFilterOptions, FinanceSummary } from '../api/types';
import PageLoader from '../components/PageLoader/PageLoader';
import DownloadableChart from '../components/Access/DownloadableChart';
import ChartDownloadButton from '../components/Access/ChartDownloadButton';
import { renderTableImage } from '../utils/tableImage';
import SearchableSelect from '../components/SearchableSelect/SearchableSelect';
import MultiSelect from '../components/MultiSelect/MultiSelect';
import { joinMultiValue } from '../utils/multiValue';
import PeriodRangeFilter from '../components/PeriodRangeFilter/PeriodRangeFilter';
import AnimatedValue from '../components/AnimatedValue/AnimatedValue';
import Select from '../components/Select/Select';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  LineController,
);

type FinancingType = string;
type CofinancingType = 'all' | 'contract' | 'actual';
type ExpenseCategory = 'salary' | 'travel' | 'support' | 'materials' | 'rent' | 'other';
type CustomerType = 'all' | 'ministry' | 'state-companies' | 'private';
type ProjectStatus = 'all' | 'active' | 'completed' | 'suspended';

interface FilterState {
  irn: string;
  startYear: number;
  endYear: number;
  financingType: FinancingType;
  cofinancing: CofinancingType;
  expense: ExpenseCategory;
  // Multi-select filters: an empty list means "all".
  priority: string[];
  competition: string[];
  applicant: string[];
  customer: CustomerType;
  status: ProjectStatus;
}

interface ChartFilterState {
  expenses: ExpenseCategory[];
  financingTypes: FinancingType[];
}

// Helper function to generate options with translations
const getFinancesOptions = (t: (key: string) => string) => ({
  irn: [
    { value: 'all', label: t('finances_option_all_irn') },
    { value: 'irn-001', label: 'IRN 001' },
    { value: 'irn-057', label: 'IRN 057' },
    { value: 'irn-112', label: 'IRN 112' },
    { value: 'irn-204', label: 'IRN 204' },
  ],
  financingType: [
    { value: 'all', label: t('finances_option_all_financing_types') },
    { value: 'Грантовое финансирование', label: t('finances_financing_gf') },
    { value: 'Программно-целевое финансирование', label: t('finances_financing_pcf') },
    { value: 'Коммерциализация', label: t('finances_financing_commercial') },
  ],
  cofinancing: [
    { value: 'all', label: t('finances_option_all_cofinancing') },
    { value: 'contract', label: t('finances_cofinancing_contract') },
    { value: 'actual', label: t('finances_cofinancing_actual') },
  ],
  expense: [
    { value: 'salary', label: t('finances_expense_salary') },
    { value: 'travel', label: t('finances_expense_travel') },
    { value: 'support', label: t('finances_expense_support') },
    { value: 'materials', label: t('finances_expense_materials') },
    { value: 'rent', label: t('finances_expense_rent') },
    { value: 'other', label: t('finances_expense_other') },
  ],
  priority: [
    { value: 'all', label: t('finances_option_all_priorities') },
  ],
  competition: [
    { value: 'all', label: t('finances_option_all_competitions') },
    { value: 'innovation', label: t('finances_competition_innovation') },
    { value: 'grant2025', label: t('finances_competition_grant2025') },
    { value: 'pilot', label: t('finances_competition_pilot') },
  ],
  applicant: [
    { value: 'all', label: t('finances_option_all_applicants') },
    { value: 'universities', label: t('finances_applicant_universities') },
    { value: 'companies', label: t('finances_applicant_companies') },
    { value: 'research', label: t('finances_applicant_research') },
  ],
  customer: [
    { value: 'all', label: t('finances_option_all_customers') },
    { value: 'ministry', label: t('finances_customer_ministry') },
    { value: 'state-companies', label: t('finances_customer_state_companies') },
    { value: 'private', label: t('finances_customer_private') },
  ],
  status: [
    { value: 'all', label: t('finances_option_all_statuses') },
    { value: 'active', label: t('finances_status_active') },
    { value: 'completed', label: t('finances_status_completed') },
    { value: 'suspended', label: t('finances_status_suspended') },
  ],
});

const EXPENSE_DEFAULTS: ExpenseCategory[] = ['salary', 'travel', 'support', 'materials', 'rent', 'other'];

const FINANCING_TYPE_DEFAULTS: FinancingType[] = [
  'Грантовое финансирование',
  'Программно-целевое финансирование',
  'Коммерциализация',
];

const FINANCES_PERIOD_RANGE = { min: 2020, max: 2040 } as const;

const DEFAULT_CHART_FILTERS: ChartFilterState = {
  expenses: [...EXPENSE_DEFAULTS],
  financingTypes: [...FINANCING_TYPE_DEFAULTS],
};

const COFINANCING_YEAR_LABELS = ['2020', '2021', '2022', '2023', '2024'];

const EXPENSE_ACTIVE_COLORS = ['#2563eb', '#0ea5e9', '#14b8a6', '#f97316', '#f59e0b', '#a855f7'];

const FINANCING_TYPE_COLORS = ['#1d4ed8', '#7c3aed', '#0ea5e9'];

// Doughnut highlight: the active slice moves out, the others fade (hex alpha suffix).
const SLICE_ACTIVE_OFFSET = 12;
const toSliceColor = (color: string, activeKey: string | null, key: string): string =>
  activeKey !== null && activeKey !== key ? `${color}40` : color;

// Filters whose dropdowns are cross-linked: each one only offers values that still have data
// under the other selections, and a selection that loses all data is reset to 'all'.
const FACETED_FILTERS = ['financingType', 'priority', 'competition', 'applicant', 'customer', 'status'] as const;
type FacetedFilterKey = (typeof FACETED_FILTERS)[number];

const FACETED_FILTER_LABEL_KEYS: Record<FacetedFilterKey, string> = {
  financingType: 'finances_filter_financing_type',
  priority: 'finances_filter_priority',
  competition: 'finances_filter_competition',
  applicant: 'finances_filter_applicant',
  customer: 'finances_filter_customer',
  status: 'finances_filter_status',
};

// Matches the backend: the financing type by substring (the option "Коммерциализация" stands for
// the stored "Коммерциализация РННТД"), every other filter exactly.
const facetCount = (
  facet: Array<{ value: string; count: number }> | undefined,
  value: string,
  key: FacetedFilterKey,
): number => {
  const target = value.trim().toLowerCase();
  if (!facet || !target) {
    return 0;
  }
  return facet.reduce((sum, item) => {
    const source = item.value.trim().toLowerCase();
    const matches = key === 'financingType'
      ? Boolean(source) && (source.includes(target) || target.includes(source))
      : source === target;
    return matches ? sum + item.count : sum;
  }, 0);
};

// Selected values of a faceted filter: multi-select filters hold a list, the others one value or 'all'.
const selectedValuesOf = (value: string | string[]): string[] =>
  Array.isArray(value) ? value : value === 'all' ? [] : [value];

const clampValue = (value: number, min: number, max: number): number => {
  return Math.min(max, Math.max(min, value));
};

const applyRealFinances = (
  baseFinances: ReturnType<typeof calculateNationalMetrics>['finances'],
  summary: FinanceSummary | null,
) => {
  if (!summary) {
    return baseFinances;
  }

  const totalBudgetBln = Number((summary.totalBudget / 1_000_000_000).toFixed(2));
  const totalSpentBln = Number((summary.totalSpent / 1_000_000_000).toFixed(2));
  const budgetUsage =
    totalBudgetBln > 0 ? Number(((totalSpentBln / totalBudgetBln) * 100).toFixed(1)) : baseFinances.budgetUsage;

  return {
    ...baseFinances,
    total: totalBudgetBln,
    lastYear: totalSpentBln,
    avgExpense: totalSpentBln,
    budgetUsage,
  };
};

// Filters on page load; "Сбросить фильтры" returns to these (period clamped to the data range).
const DEFAULT_FILTERS: FilterState = {
  irn: 'all',
  startYear: 2026,
  endYear: 2034,
  financingType: 'all',
  cofinancing: 'all',
  expense: 'salary',
  priority: [],
  competition: [],
  applicant: [],
  customer: 'all',
  status: 'all',
};

// Choropleth for approved amounts. The map sits on a dark blue card, so magnitude reads as
// brightness (more = lighter). Validated as an ordinal ramp against #1d3787: monotone,
// visible step gaps, faintest class still 3.6:1 against the card.
const FINANCE_MAP_RAMP = ['#5598e7', '#7aaeee', '#9ec5f4', '#c3dbf8', '#e8f1fd'];

const FinancesPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { selectedRegion, selectedRegionId, setSelectedRegionId, regions, isNational } =
    useLocalRegionSelection();

  const regionLabel = selectedRegion?.name ?? t('republic_kazakhstan');
  const currencyUnitShort = t('unit_bln_kzt_symbol');
  
  // Generate translated options
  const defaultFinancesOptions = useMemo(() => getFinancesOptions(t), [t]);

  const [apiFilterOptions, setApiFilterOptions] = useState<FinanceFilterOptions | null>(null);
  const [apiFilterMeta, setApiFilterMeta] = useState<FinanceFilterMeta | null>(null);
  // The query the current meta was computed for: auto-resets only act on an up-to-date answer.
  const [apiFilterMetaQuery, setApiFilterMetaQuery] = useState<object | null>(null);
  const [resetFilterKeys, setResetFilterKeys] = useState<FacetedFilterKey[]>([]);
  
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);

  const resolveOptionLabel = useCallback(
    (value: string, options: Array<{ value: string; label: string }>) =>
      options.find((option) => option.value === value)?.label ?? value,
    [],
  );

  const toOptions = useCallback(
    (
      values: string[] | undefined,
      fallbackOptions: Array<{ value: string; label: string }>,
      includeAllOption = false,
    ) => {
      if (!values?.length) {
        return fallbackOptions;
      }

      const mapped = values.map((value) => ({
        value,
        label: resolveOptionLabel(value, fallbackOptions),
      }));

      if (includeAllOption && !mapped.some((option) => option.value === 'all')) {
        const fallbackAll = fallbackOptions.find((option) => option.value === 'all');
        if (fallbackAll) {
          return [fallbackAll, ...mapped];
        }
      }

      return mapped;
    },
    [resolveOptionLabel],
  );

  // Always keeps the canonical fallback options (e.g. the three financing forms) available,
  // appending any additional real values returned by the API that aren't in the fallback list.
  const toMergedOptions = useCallback(
    (values: string[] | undefined, fallbackOptions: Array<{ value: string; label: string }>) => {
      const fallbackAll = fallbackOptions.find((option) => option.value === 'all');
      const fallbackRest = fallbackOptions.filter((option) => option.value !== 'all');
      // Backend values can be longer spellings of a predefined option ("Коммерциализация РННТД"
      // vs "Коммерциализация"); the backend matches filters by substring, so treat them as one.
      const isCovered = (value: string) => {
        const normalizedValue = value.trim().toLowerCase();
        return fallbackRest.some((option) => {
          const normalizedOption = option.value.trim().toLowerCase();
          return normalizedValue.includes(normalizedOption) || normalizedOption.includes(normalizedValue);
        });
      };
      const extra = (values ?? [])
        .filter((value) => !isCovered(value))
        .map((value) => ({ value, label: value }));

      const merged = [...fallbackRest, ...extra];
      return fallbackAll ? [fallbackAll, ...merged] : merged;
    },
    [],
  );

  const financesOptions = useMemo(
    () => ({
      irn: toOptions(apiFilterOptions?.irn, defaultFinancesOptions.irn, true),
      financingType: toMergedOptions(apiFilterOptions?.financingType, defaultFinancesOptions.financingType),
      cofinancing: toOptions(apiFilterOptions?.cofinancing, defaultFinancesOptions.cofinancing, true),
      expense: toOptions(apiFilterOptions?.expense, defaultFinancesOptions.expense),
      priority: toOptions(apiFilterOptions?.priority, defaultFinancesOptions.priority, true),
      competition: toOptions(apiFilterOptions?.competition, defaultFinancesOptions.competition, true),
      applicant: toOptions(apiFilterOptions?.applicant, defaultFinancesOptions.applicant, true),
      customer: toOptions(apiFilterOptions?.customer, defaultFinancesOptions.customer, true),
      status: toMergedOptions(apiFilterOptions?.status, defaultFinancesOptions.status),
    }),
    [apiFilterOptions, defaultFinancesOptions, toOptions, toMergedOptions],
  );

  // Dropdown options narrowed to values that have data under the other selected filters.
  // The current selection stays listed until the auto-reset below replaces it.
  const facetedOptions = useMemo(() => {
    const narrow = (key: FacetedFilterKey) => {
      const options = financesOptions[key];
      const facet = apiFilterMeta?.[key];
      if (!facet) {
        return options;
      }
      return options.filter(
        (option) =>
          option.value === 'all' ||
          selectedValuesOf(filters[key]).includes(option.value) ||
          facetCount(facet, option.value, key) > 0,
      );
    };
    return Object.fromEntries(FACETED_FILTERS.map((key) => [key, narrow(key)])) as Record<
      FacetedFilterKey,
      Array<{ value: string; label: string }>
    >;
  }, [apiFilterMeta, filters, financesOptions]);

  const FINANCING_TYPE_OPTIONS = facetedOptions.financingType;
  const PRIORITY_OPTIONS = facetedOptions.priority;
  const COMPETITION_OPTIONS = facetedOptions.competition;
  const APPLICANT_OPTIONS = facetedOptions.applicant;
  const CUSTOMER_OPTIONS = facetedOptions.customer;
  const STATUS_OPTIONS = facetedOptions.status;
  const EXPENSE_OPTIONS = financesOptions.expense;

  const periodRange = useMemo(
    () => ({
      // Bounds come from the unfiltered /filters payload: filters-meta depends on the selected
      // period itself, so using it here would collapse the slider to 0—0 on empty results.
      min: apiFilterOptions?.minYear || FINANCES_PERIOD_RANGE.min,
      max: apiFilterOptions?.maxYear || FINANCES_PERIOD_RANGE.max,
    }),
    [apiFilterOptions?.maxYear, apiFilterOptions?.minYear],
  );

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      startYear: clampValue(prev.startYear, periodRange.min, periodRange.max),
      endYear: clampValue(prev.endYear, periodRange.min, periodRange.max),
    }));
  }, [periodRange.max, periodRange.min]);

  useEffect(() => {
    const controller = new AbortController();

    const loadFilters = async () => {
      try {
        const payload = await financesApi.filters();
        if (!controller.signal.aborted) {
          setApiFilterOptions(payload);
        }
      } catch {
        if (!controller.signal.aborted) {
          setApiFilterOptions(null);
        }
      }
    };

    void loadFilters();

    return () => {
      controller.abort();
    };
  }, []);

  const toQueryValue = useCallback((value: string) => (value === 'all' ? undefined : value), []);

  const financeQuery = useMemo(
    () => ({
      startYear: filters.startYear,
      endYear: filters.endYear,
      region: selectedRegion?.name ?? 'all',
      irn: toQueryValue(filters.irn),
      financingType: toQueryValue(filters.financingType),
      cofinancing: toQueryValue(filters.cofinancing),
      priority: joinMultiValue(filters.priority),
      competition: joinMultiValue(filters.competition),
      applicant: joinMultiValue(filters.applicant),
      customer: toQueryValue(filters.customer),
      status: toQueryValue(filters.status),
    }),
    [
      filters.applicant,
      filters.cofinancing,
      filters.competition,
      filters.customer,
      filters.endYear,
      filters.financingType,
      filters.irn,
      filters.priority,
      filters.startYear,
      filters.status,
      selectedRegion?.name,
      toQueryValue,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();

    const loadFiltersMeta = async () => {
      try {
        const payload = await financesApi.filtersMeta(financeQuery, controller.signal);
        if (!controller.signal.aborted) {
          setApiFilterMeta(payload);
          setApiFilterMetaQuery(financeQuery);
        }
      } catch {
        if (!controller.signal.aborted) {
          setApiFilterMeta(null);
          setApiFilterMetaQuery(null);
        }
      }
    };

    void loadFiltersMeta();

    return () => {
      controller.abort();
    };
  }, [financeQuery]);

  const isFilterMetaCurrent = apiFilterMeta !== null && apiFilterMetaQuery === financeQuery;

  // A selection left without data by a change elsewhere (period, region, another filter) is dropped:
  // a single-value filter goes back to 'all', a multi-select loses the values without data. One
  // filter per round: after a refetch the others may become valid again, so only as few selections
  // as needed are dropped.
  useEffect(() => {
    if (!isFilterMetaCurrent || !apiFilterMeta) {
      return;
    }
    const hasData = (key: FacetedFilterKey, value: string) => facetCount(apiFilterMeta[key], value, key) > 0;
    const stale = FACETED_FILTERS.find((key) =>
      selectedValuesOf(filters[key]).some((value) => !hasData(key, value)),
    );
    if (!stale) {
      return;
    }
    setFilters((prev) => {
      const current = prev[stale];
      return {
        ...prev,
        [stale]: Array.isArray(current) ? current.filter((value) => hasData(stale, value)) : 'all',
      };
    });
    setResetFilterKeys((prev) => (prev.includes(stale) ? prev : [...prev, stale]));
  }, [apiFilterMeta, filters, isFilterMetaCurrent]);

  const hasNoData = isFilterMetaCurrent && apiFilterMeta?.total === 0;

  // Regions with data under the other filters (the selected one is always kept).
  const availableRegions = useMemo(() => {
    if (!apiFilterMeta?.region) {
      return regions;
    }
    const ids = new Set(
      apiFilterMeta.region.filter((item) => item.count > 0).map((item) => mapRegionToId(item.value)),
    );
    return regions.filter((region) => region.id === selectedRegionId || ids.has(region.id));
  }, [apiFilterMeta, regions, selectedRegionId]);

  const { apiSummary, isSummaryLoading, summaryError } = useFinanceSummary(financeQuery);

  const nationalFinanceQuery = useMemo(() => ({ ...financeQuery, region: 'all' }), [financeQuery]);
  const { apiSummary: nationalApiSummary } = useFinanceSummary(nationalFinanceQuery);

  // Approved amount per map region (all regions, other filters applied), split into
  // quintile classes: amounts are very skewed (Almaty ≫ the rest), a linear scale would
  // paint almost every region the same.
  const regionAmounts = useMemo(() => {
    const amounts = new Map<string, number>();
    for (const item of nationalApiSummary?.byRegion ?? []) {
      const regionId = mapRegionToId(item.region);
      if (regionId !== 'national') {
        amounts.set(regionId, (amounts.get(regionId) ?? 0) + item.amount);
      }
    }
    return amounts;
  }, [nationalApiSummary]);

  const mapClasses = useMemo(() => {
    const values = [...regionAmounts.values()].sort((a, b) => a - b);
    if (values.length === 0) {
      return null;
    }
    const breaks = [1, 2, 3, 4].map((k) => values[Math.floor((k * values.length) / FINANCE_MAP_RAMP.length)]);
    const bounds = [values[0], ...breaks, values[values.length - 1]];
    return { breaks, bounds };
  }, [regionAmounts]);

  const getRegionFill = useCallback(
    (regionId: string) => {
      const amount = regionAmounts.get(regionId);
      if (amount === undefined || !mapClasses) {
        return undefined;
      }
      return FINANCE_MAP_RAMP[mapClasses.breaks.filter((limit) => amount >= limit).length];
    },
    [mapClasses, regionAmounts],
  );

  const formatBillions = (amount: number) => formatNumber(amount / 1_000_000_000, { maximumFractionDigits: 1 });

  const getRegionTooltip = useCallback(
    (regionId: string) => {
      const name = regions.find((region) => region.id === regionId)?.name;
      const amount = regionAmounts.get(regionId);
      if (!name) {
        return undefined;
      }
      return amount === undefined
        ? name
        : `${name}: ${formatNumber(amount / 1_000_000_000, { maximumFractionDigits: 1 })} ${t('unit_mlrd_tg')}`;
    },
    [regionAmounts, regions, t],
  );

  const nationalMetrics = useMemo(() => {
    const base = calculateNationalMetrics();
    return { ...base, finances: applyRealFinances(base.finances, nationalApiSummary) };
  }, [nationalApiSummary]);

  const metrics = useMemo(() => {
    const base = selectedRegion?.stats ?? calculateNationalMetrics();
    return { ...base, finances: applyRealFinances(base.finances, apiSummary) };
  }, [selectedRegion, apiSummary]);

  const [chartFilters, setChartFilters] = useState<ChartFilterState>({
    expenses: [],
    financingTypes: [],
  });
  const [isExpenseDrawerOpen, setExpenseDrawerOpen] = useState(false);
  const [isFinancingDrawerOpen, setFinancingDrawerOpen] = useState(false);
  // Slice under the cursor (on the chart or its list row), highlighted in both.
  const [activeExpenseKey, setActiveExpenseKey] = useState<string | null>(null);
  const [activeFinancingKey, setActiveFinancingKey] = useState<string | null>(null);

  const handleChartFilterAdd = useCallback(<K extends keyof ChartFilterState>(key: K, value: ChartFilterState[K][number]) => {
    setChartFilters((prev) => {
      const current = prev[key] as Array<ChartFilterState[K][number]>;
      if (current.includes(value)) {
        return prev;
      }

      return {
        ...prev,
        [key]: [...current, value],
      } as ChartFilterState;
    });
  }, []);

  const handleChartFilterRemove = useCallback(<K extends keyof ChartFilterState>(key: K, value: ChartFilterState[K][number]) => {
    setChartFilters((prev) => {
      const current = prev[key] as Array<ChartFilterState[K][number]>;
      const filtered = current.filter((item) => item !== value);
      return {
        ...prev,
        [key]: filtered,
      } as ChartFilterState;
    });
  }, []);

  const adjustedMetrics = metrics;

  const cofinancingChartData = useMemo(() => {
    const base = Math.max(adjustedMetrics.finances.total * 0.18, 1);
    const contractMultipliers = [0.72, 0.78, 0.86, 0.93, 1];
    const contractData = COFINANCING_YEAR_LABELS.map((_, index) =>
      Number((base * contractMultipliers[index]).toFixed(1)),
    );

    const factModifier = filters.cofinancing === 'actual' ? 1.06 : 0.98;
    const actualData = contractData.map((value, index) => {
      const drift = 0.9 + index * 0.035;
      return Number((value * drift * factModifier).toFixed(1));
    });

    // Both series are always shown (the indicator picker was removed).
    const datasets = [
      {
        label: t('finances_cofinancing_contract'),
        data: contractData,
        backgroundColor: '#cbd5f5',
        borderRadius: 12,
        barThickness: 18,
        borderSkipped: false,
      },
      {
        label: t('finances_cofinancing_actual'),
        data: actualData,
        backgroundColor: '#2563eb',
        borderRadius: 12,
        barThickness: 18,
        borderSkipped: false,
      },
    ];

    return {
      labels: COFINANCING_YEAR_LABELS,
      datasets,
    };
  }, [adjustedMetrics.finances.total, filters.cofinancing, t]);

  const cofinancingChartOptions = useMemo<ChartOptions<'bar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          align: 'center',
          labels: {
            color: '#0f172a',
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 18,
          },
        },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { weight: 600 },
          bodyFont: { weight: 500 },
          callbacks: {
            label: (context) => {
              const label = context.dataset.label ?? '';
              const value = context.raw as number;
              return `${label}: ${formatNumber(value, { maximumFractionDigits: 1 })} ${currencyUnitShort}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: '#475569',
            font: { weight: 600 },
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(148, 163, 184, 0.2)', drawBorder: false },
          ticks: {
            color: '#475569',
            callback: (value) => `${Number(value).toFixed(0)} ${currencyUnitShort}`,
          },
        },
      },
    }),
    [currencyUnitShort],
  );

  const approvalChartData = useMemo(() => {
    const base = Math.max(adjustedMetrics.finances.lastYear * 0.8, 1);
    const effectivePeriod = Math.round((filters.startYear + filters.endYear) / 2);
    const progress = clampValue((effectivePeriod - 2020) / 20, 0.2, 1.2);
    const multipliers = [0.84, 0.9, 0.98, 1.06, 1.12 * progress];

    const timeline = COFINANCING_YEAR_LABELS.map((_, index) =>
      Number((base * (multipliers[index] ?? 1)).toFixed(1)),
    );

    return {
      labels: COFINANCING_YEAR_LABELS,
      datasets: [
        {
          label: t('finances_chart_approval'),
          data: timeline,
          backgroundColor: '#0ea5e9',
          hoverBackgroundColor: '#0369a1',
          borderRadius: 10,
          maxBarThickness: 32,
        },
      ],
    };
  }, [adjustedMetrics.finances.lastYear, filters.endYear, filters.startYear, t]);

  const approvalChartOptions = useMemo<ChartOptions<'bar'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { weight: 600 },
          bodyFont: { weight: 500 },
          callbacks: {
            label: (context) => {
              const value = context.raw as number;
              return `${formatNumber(value, { maximumFractionDigits: 1 })} ${currencyUnitShort}`;
            },
          },
        },
      },
      scales: {
        x: {
          border: { display: false },
          grid: { display: false },
          ticks: { color: '#475569' },
        },
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(148, 163, 184, 0.2)', drawBorder: false },
          ticks: {
            color: '#94a3b8',
            callback: (value) => `${value} ${currencyUnitShort}`,
          },
        },
      },
    }),
    [currencyUnitShort],
  );

  const expenseBreakdown = useMemo(() => {
    const amountByCategory = new Map((apiSummary?.byCategory ?? []).map((item) => [item.category, item.amount]));
    const totalAmount = Array.from(amountByCategory.values()).reduce((acc, amount) => acc + amount, 0);

    return financesOptions.expense.map((option, index) => {
      const amount = amountByCategory.get(option.value) ?? 0;
      const share = totalAmount > 0 ? amount / totalAmount : 0;
      return {
        key: option.value as ExpenseCategory,
        label: option.label,
        value: Number((amount / 1_000_000_000).toFixed(1)),
        percentage: Number((share * 100).toFixed(1)),
        color: EXPENSE_ACTIVE_COLORS[index],
      };
    });
  }, [apiSummary, financesOptions]);

  const selectedExpenseFilters = chartFilters.expenses;
  const activeExpenseFilters = selectedExpenseFilters.length
    ? selectedExpenseFilters
    : DEFAULT_CHART_FILTERS.expenses;

  const filteredExpenses = useMemo(
    () => expenseBreakdown.filter((item: { key: ExpenseCategory; label: string; value: number; percentage: number; color: string }) => activeExpenseFilters.includes(item.key)),
    [expenseBreakdown, activeExpenseFilters],
  );

  const selectedExpenseTotal = useMemo(
    () => filteredExpenses.reduce((acc: number, item: { key: ExpenseCategory; label: string; value: number; percentage: number; color: string }) => acc + item.value, 0),
    [filteredExpenses],
  );

  const selectedExpenseLabel = useMemo(() => {
    if (!selectedExpenseFilters.length) {
      return t('filter_all_categories');
    }
    if (filteredExpenses.length === 1) {
      return filteredExpenses[0]?.label ?? '';
    }
    return t('finances_selected_count', { count: filteredExpenses.length });
  }, [filteredExpenses, selectedExpenseFilters.length, t]);

  const expenseChartData = useMemo(() => {
    return {
      labels: filteredExpenses.map((item: { key: ExpenseCategory; label: string; value: number; percentage: number; color: string }) => item.label),
      datasets: [
        {
          data: filteredExpenses.map((item: { key: ExpenseCategory; label: string; value: number; percentage: number; color: string }) => item.value),
          backgroundColor: filteredExpenses.map((item: { key: ExpenseCategory; label: string; value: number; percentage: number; color: string }) => {
            const colorIndex = financesOptions.expense.findIndex((option) => option.value === item.key);
            return toSliceColor(EXPENSE_ACTIVE_COLORS[colorIndex] ?? '#2563eb', activeExpenseKey, item.key);
          }),
          offset: filteredExpenses.map((item) => (item.key === activeExpenseKey ? SLICE_ACTIVE_OFFSET : 0)),
          hoverOffset: SLICE_ACTIVE_OFFSET,
          hoverBackgroundColor: filteredExpenses.map((item: { key: ExpenseCategory; label: string; value: number; percentage: number; color: string }) => {
            const colorIndex = financesOptions.expense.findIndex((option) => option.value === item.key);
            return EXPENSE_ACTIVE_COLORS[colorIndex] ?? '#1d4ed8';
          }),
          borderWidth: 0,
        },
      ],
    };
  }, [activeExpenseKey, filteredExpenses, financesOptions]);

  const remainingExpenseOptions = useMemo(
    () => financesOptions.expense.filter((option) => !selectedExpenseFilters.includes(option.value as ExpenseCategory)),
    [selectedExpenseFilters, financesOptions],
  );

  const expenseChartOptions = useMemo<ChartOptions<'doughnut'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      layout: { padding: SLICE_ACTIVE_OFFSET },
      onHover: (_event, elements) => {
        setActiveExpenseKey(elements.length ? (filteredExpenses[elements[0].index]?.key ?? null) : null);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { weight: 600 },
          bodyFont: { weight: 500 },
          callbacks: {
            label: (context) => {
              const value = context.raw as number;
              const label = context.label ?? '';
              return `${label}: ${formatNumber(value, { maximumFractionDigits: 1 })} ${currencyUnitShort}`;
            },
          },
        },
      },
    }),
    [currencyUnitShort, filteredExpenses],
  );

  const realFinancingTypeOptions = useMemo(
    () => financesOptions.financingType.filter((option) => option.value !== 'all'),
    [financesOptions],
  );

  const financingTypeBreakdown = useMemo(() => {
    // The facet lists every type available under the other filters; the summary total covers only
    // the selected type, so the other types count as zero then.
    const countOf = (value: string) =>
      filters.financingType === 'all' || value === filters.financingType
        ? facetCount(apiFilterMeta?.financingType, value, 'financingType')
        : 0;
    const totalCount = realFinancingTypeOptions.reduce((acc, option) => acc + countOf(option.value), 0);

    return realFinancingTypeOptions.map((option, index) => {
      const count = countOf(option.value);
      const share = totalCount > 0 ? count / totalCount : 0;
      const value = Number((adjustedMetrics.finances.total * share).toFixed(1));
      return {
        key: option.value as FinancingType,
        label: option.label,
        value,
        percentage: Number((share * 100).toFixed(1)),
        color: FINANCING_TYPE_COLORS[index % FINANCING_TYPE_COLORS.length],
      };
    });
  }, [adjustedMetrics.finances.total, apiFilterMeta, filters.financingType, realFinancingTypeOptions]);

  const selectedFinancingTypeFilters = chartFilters.financingTypes;
  const activeFinancingTypeFilters = selectedFinancingTypeFilters.length
    ? selectedFinancingTypeFilters
    : realFinancingTypeOptions.map((option) => option.value);

  const filteredFinancingTypes = useMemo(
    () => financingTypeBreakdown.filter((item: { key: FinancingType; label: string; value: number; percentage: number; color: string }) => activeFinancingTypeFilters.includes(item.key)),
    [financingTypeBreakdown, activeFinancingTypeFilters],
  );

  const selectedFinancingTypeTotal = useMemo(
    () => filteredFinancingTypes.reduce((acc: number, item: { key: FinancingType; label: string; value: number; percentage: number; color: string }) => acc + item.value, 0),
    [filteredFinancingTypes],
  );

  const selectedFinancingLabel = useMemo(() => {
    if (!selectedFinancingTypeFilters.length) {
      return t('fin_all_types');
    }
    if (filteredFinancingTypes.length === 1) {
      return filteredFinancingTypes[0]?.label ?? '';
    }
    return t('finances_selected_count', { count: filteredFinancingTypes.length });
  }, [filteredFinancingTypes, selectedFinancingTypeFilters.length, t]);

  const financingTypeChartData = useMemo(() => {
    return {
      labels: filteredFinancingTypes.map((item: { key: FinancingType; label: string; value: number; percentage: number; color: string }) => item.label),
      datasets: [
        {
          data: filteredFinancingTypes.map((item: { key: FinancingType; label: string; value: number; percentage: number; color: string }) => item.value),
          backgroundColor: filteredFinancingTypes.map((item: { key: FinancingType; label: string; value: number; percentage: number; color: string }) => {
            const colorIndex = financesOptions.financingType.findIndex((option) => option.value === item.key);
            return toSliceColor(FINANCING_TYPE_COLORS[colorIndex] ?? '#2563eb', activeFinancingKey, item.key);
          }),
          offset: filteredFinancingTypes.map((item) => (item.key === activeFinancingKey ? SLICE_ACTIVE_OFFSET : 0)),
          hoverOffset: SLICE_ACTIVE_OFFSET,
          hoverBackgroundColor: filteredFinancingTypes.map((item: { key: FinancingType; label: string; value: number; percentage: number; color: string }) => {
            const colorIndex = financesOptions.financingType.findIndex((option) => option.value === item.key);
            return FINANCING_TYPE_COLORS[colorIndex] ?? '#1d4ed8';
          }),
          borderWidth: 0,
        },
      ],
    };
  }, [activeFinancingKey, filteredFinancingTypes, financesOptions]);

  const remainingFinancingTypeOptions = useMemo(
    () => realFinancingTypeOptions.filter((option) => !selectedFinancingTypeFilters.includes(option.value as FinancingType)),
    [selectedFinancingTypeFilters, realFinancingTypeOptions],
  );

  const financingTypeChartOptions = useMemo<ChartOptions<'doughnut'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      layout: { padding: SLICE_ACTIVE_OFFSET },
      onHover: (_event, elements) => {
        setActiveFinancingKey(elements.length ? (filteredFinancingTypes[elements[0].index]?.key ?? null) : null);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { weight: 600 },
          bodyFont: { weight: 500 },
          callbacks: {
            label: (context) => {
              const value = context.raw as number;
              const label = context.label ?? '';
              return `${label}: ${formatNumber(value, { maximumFractionDigits: 1 })} ${currencyUnitShort}`;
            },
          },
        },
      },
    }),
    [currencyUnitShort, filteredFinancingTypes],
  );

  const activeExpense = filteredExpenses.find((item) => item.key === activeExpenseKey) ?? null;
  const activeFinancing = filteredFinancingTypes.find((item) => item.key === activeFinancingKey) ?? null;

  const topRegions = useMemo(
    () =>
      regions
        .map((region) => {
          const total = region.stats.finances.total;
          const lastYear = region.stats.finances.lastYear;
          const trend = lastYear > 0 ? ((total - lastYear) / lastYear) * 100 : 0;
          return {
            id: region.id,
            name: region.name,
            total,
            lastYear,
            trend,
          };
        })
        .sort((a, b) => b.total - a.total)
        .slice(0, 6),
    [regions],
  );

  const comparisonRows = useMemo(() => {
    if (!selectedRegion) {
      return [];
    }

    const regionGrants = apiSummary?.grantsCount ?? 0;
    const nationalGrants = nationalApiSummary?.grantsCount ?? 0;
    const regionPrograms = apiSummary?.programsCount ?? 0;
    const nationalPrograms = nationalApiSummary?.programsCount ?? 0;
    const regionCofinancing = (apiSummary?.cofinancingTotal ?? 0) / 1_000_000_000;
    const nationalCofinancing = (nationalApiSummary?.cofinancingTotal ?? 0) / 1_000_000_000;

    const shareOf = (regionValue: number, nationalValue: number) =>
      nationalValue > 0 ? (regionValue / nationalValue) * 100 : 0;

    return [
      {
        label: t('comparison_grants_count'),
        regionValue: `${formatNumber(regionGrants)}`,
        nationalValue: `${formatNumber(nationalGrants)}`,
        delta: t('finances_share_value', { value: shareOf(regionGrants, nationalGrants).toFixed(1) }),
      },
      {
        label: t('comparison_programs_count'),
        regionValue: `${formatNumber(regionPrograms)}`,
        nationalValue: `${formatNumber(nationalPrograms)}`,
        delta: t('finances_share_value', { value: shareOf(regionPrograms, nationalPrograms).toFixed(1) }),
      },
      {
        label: t('comparison_total_approved'),
        regionValue: `${formatNumber(adjustedMetrics.finances.total, { maximumFractionDigits: 1 })}`,
        nationalValue: `${formatNumber(nationalMetrics.finances.total, { maximumFractionDigits: 1 })}`,
        delta: t('finances_share_value', {
          value: shareOf(adjustedMetrics.finances.total, nationalMetrics.finances.total).toFixed(1),
        }),
      },
      {
        label: t('comparison_cofinancing_total'),
        regionValue: `${formatNumber(regionCofinancing, { maximumFractionDigits: 2 })}`,
        nationalValue: `${formatNumber(nationalCofinancing, { maximumFractionDigits: 2 })}`,
        delta: t('finances_share_value', {
          value: shareOf(regionCofinancing, nationalCofinancing).toFixed(1),
        }),
      },
    ];
  }, [adjustedMetrics, apiSummary, nationalApiSummary, nationalMetrics, selectedRegion, t]);

  const highlightCards = [
    {
      title: t('card_total_financing'),
      value: `${formatNumber(adjustedMetrics.finances.total, { maximumFractionDigits: 1 })} ${currencyUnitShort}`,
      icon: DollarSign,
      iconBg: 'rgba(59, 130, 246, 0.15)',
      iconColor: '#2563eb',
      accent: 'rgba(59, 130, 246, 0.35)',
    },
    {
      title: t('card_current_year_financing'),
      value: `${formatNumber(adjustedMetrics.finances.lastYear, { maximumFractionDigits: 1 })} ${currencyUnitShort}`,
      icon: TrendingUp,
      iconBg: 'rgba(16, 185, 129, 0.15)',
      iconColor: '#059669',
      accent: 'rgba(16, 185, 129, 0.28)',
    },
  ];

  const handleRegionChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedRegionId(event.target.value as RegionId);
  };

  const handleFinancingTypeSelect = useCallback(
    (value: FinancingType) => {
      setFilters((prev) => ({ ...prev, financingType: value }));
    },
    [setFilters],
  );

  const handleFinancingTypeChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      handleFinancingTypeSelect(event.target.value as FinancingType);
    },
    [handleFinancingTypeSelect],
  );

  const handlePriorityChange = useCallback((values: string[]) => {
    setFilters((prev) => ({ ...prev, priority: values }));
  }, []);

  const handleCompetitionChange = useCallback((values: string[]) => {
    setFilters((prev) => ({ ...prev, competition: values }));
  }, []);

  const handleApplicantChange = useCallback((values: string[]) => {
    setFilters((prev) => ({ ...prev, applicant: values }));
  }, []);

  const handleCustomerChange = useCallback((value: string) => {
    setFilters((prev) => ({ ...prev, customer: value as CustomerType }));
  }, []);

  const handleStatusChange = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value as ProjectStatus;
    setFilters((prev) => ({ ...prev, status: value }));
  }, []);

  const handleExpenseChartSelect = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const value = event.target.value as ExpenseCategory;
      if (!value) {
        return;
      }
      handleChartFilterAdd('expenses', value);
      event.currentTarget.value = '';
    },
    [handleChartFilterAdd],
  );

  const handleFinancingTypeChartSelect = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const value = event.target.value as FinancingType;
      if (!value) {
        return;
      }
      handleChartFilterAdd('financingTypes', value);
      event.currentTarget.value = '';
    },
    [handleChartFilterAdd],
  );

  const removeExpenseChip = useCallback(
    (value: ExpenseCategory) => {
      handleChartFilterRemove('expenses', value);
    },
    [handleChartFilterRemove],
  );

  const removeFinancingChip = useCallback(
    (value: FinancingType) => {
      handleChartFilterRemove('financingTypes', value);
    },
    [handleChartFilterRemove],
  );

  const handleResetFilters = useCallback(() => {
    setFilters({
      ...DEFAULT_FILTERS,
      startYear: clampValue(DEFAULT_FILTERS.startYear, periodRange.min, periodRange.max),
      endYear: clampValue(DEFAULT_FILTERS.endYear, periodRange.min, periodRange.max),
    });
    setSelectedRegionId('national');
    setResetFilterKeys([]);
  }, [periodRange.max, periodRange.min, setSelectedRegionId]);

  const handleMapSelect = useCallback(
    (regionId: string) => {
      const typedId = regionId as RegionId;
      const nextRegionId = selectedRegionId === typedId ? 'national' : typedId;
      setSelectedRegionId(nextRegionId);
    },
    [selectedRegionId, setSelectedRegionId],
  );

  return (
    <div className="finances-page">
      <header className="finances-header">
        <div>
          <h1>{t('finances_page_heading')}</h1>
          <p>
            {t('finances_page_description', { region: regionLabel })}
          </p>
          {summaryError && <p>{summaryError}</p>}
        </div>
        <div className="finances-controls">
          <label className="sr-only" htmlFor="finances-region-select">
            {t('finances_select_region_label')}
          </label>
          <Select
            id="finances-region-select"
            value={selectedRegionId}
            onChange={handleRegionChange}
            className="finances-region-select"
          >
            <option value="national">{t('finances_region_all_label')}</option>
            {availableRegions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}
              </option>
            ))}
          </Select>
        </div>
      </header>

      <section className="finances-filter-bar" aria-label={t('finances_filters_aria_label')}>
        <div className="finances-filter-group finances-filter-group--range">
          <div className="finances-filter-label">
            <label htmlFor="filter-period">{t('filter_year_range')}</label>
            <span className="finances-filter-value">{filters.startYear} — {filters.endYear}</span>
          </div>
          <PeriodRangeFilter
            idPrefix="finances-period"
            min={periodRange.min}
            max={periodRange.max}
            startYear={filters.startYear}
            endYear={filters.endYear}
            onChange={(startYear, endYear) => setFilters((prev) => ({ ...prev, startYear, endYear }))}
          />
        </div>

        <div className="finances-filter-group">
          <label htmlFor="filter-type">{t('finances_filter_financing_type')}</label>
          <Select
            id="filter-type"
            className="finances-filter-select"
            value={filters.financingType}
            onChange={handleFinancingTypeChange}
          >
            {FINANCING_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="finances-filter-group">
          <label htmlFor="filter-priority">{t('finances_filter_priority')}</label>
          <MultiSelect
            id="filter-priority"
            className="finances-filter-select"
            values={filters.priority}
            onChange={handlePriorityChange}
            allLabel={PRIORITY_OPTIONS.find((option) => option.value === 'all')?.label ?? ''}
            options={PRIORITY_OPTIONS.filter((option) => option.value !== 'all').map((option) => ({
              value: option.value,
              label: translatePriority(option.value, i18n.language),
            }))}
          />
        </div>

        <div className="finances-filter-group">
          <label htmlFor="filter-competition">{t('finances_filter_competition')}</label>
          <MultiSelect
            id="filter-competition"
            className="finances-filter-select"
            values={filters.competition}
            onChange={handleCompetitionChange}
            allLabel={COMPETITION_OPTIONS.find((option) => option.value === 'all')?.label ?? ''}
            options={COMPETITION_OPTIONS.filter((option) => option.value !== 'all')}
            searchable
          />
        </div>

        <div className="finances-filter-group">
          <label htmlFor="filter-applicant">{t('finances_filter_applicant')}</label>
          <MultiSelect
            id="filter-applicant"
            className="finances-filter-select"
            values={filters.applicant}
            onChange={handleApplicantChange}
            allLabel={APPLICANT_OPTIONS.find((option) => option.value === 'all')?.label ?? ''}
            options={APPLICANT_OPTIONS.filter((option) => option.value !== 'all')}
            searchable
          />
        </div>

        <div className="finances-filter-group">
          <label htmlFor="filter-customer">{t('finances_filter_customer')}</label>
          <SearchableSelect
            id="filter-customer"
            value={filters.customer}
            onChange={handleCustomerChange}
            allLabel={CUSTOMER_OPTIONS.find((option) => option.value === 'all')?.label ?? ''}
            placeholder={CUSTOMER_OPTIONS.find((option) => option.value === 'all')?.label}
            options={CUSTOMER_OPTIONS.filter((option) => option.value !== 'all')}
          />
        </div>

        <div className="finances-filter-group">
          <label htmlFor="filter-status">{t('finances_filter_status')}</label>
          <Select
            id="filter-status"
            className="finances-filter-select"
            value={filters.status}
            onChange={handleStatusChange}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="finances-filter-actions">
          <button type="button" className="finances-reset-button" onClick={handleResetFilters}>
            <RotateCcw size={16} />
            {t('projects_button_reset_filters')}
          </button>
        </div>
      </section>

      {resetFilterKeys.length > 0 && (
        <div className="finances-filter-notice" role="status">
          <span>
            {t('finances_filters_reset_notice', {
              filters: resetFilterKeys.map((key) => t(FACETED_FILTER_LABEL_KEYS[key])).join(', '),
            })}
          </span>
          <button
            type="button"
            aria-label={t('finances_notice_close')}
            onClick={() => setResetFilterKeys([])}
          >
            ×
          </button>
        </div>
      )}

      {isSummaryLoading && <PageLoader />}

      {!isSummaryLoading && hasNoData && (
        <div className="finances-no-data" role="status">
          <strong>{t('finances_no_data')}</strong>
          <span>{t('finances_no_data_hint')}</span>
          <button type="button" className="finances-reset-button" onClick={handleResetFilters}>
            <RotateCcw size={16} />
            {t('projects_button_reset_filters')}
          </button>
        </div>
      )}

      {!isSummaryLoading && !hasNoData && (
      <>
      <section className="finances-visuals" aria-label={t('finances_visuals_aria_label')}>
        <div className="finances-top-row">
          <article className="finances-map-card">
            <header className="finances-map-header">
              <div>
                <span className="finances-map-tag">{t('finances_map_tag_title')}</span>
                <h2>{regionLabel}</h2>
              </div>
              <span className="finances-map-hint">{t('finances_map_hint')}</span>
            </header>

            <div className="finances-map-frame">
              <KazakhstanMap
                selectedRegionId={selectedRegionId}
                onRegionSelect={handleMapSelect}
                getRegionFill={getRegionFill}
                getRegionTooltip={getRegionTooltip}
              />
            </div>
            {mapClasses && (
              <div className="finances-map-legend" aria-label={t('finances_map_legend_title')}>
                <span className="finances-map-legend-title">{t('finances_map_legend_title')}</span>
                <div className="finances-map-legend-scale">
                  {FINANCE_MAP_RAMP.map((color, index) => (
                    <div key={color} className="finances-map-legend-step">
                      <span className="finances-map-legend-swatch" style={{ background: color }} />
                      <span>
                        {formatBillions(mapClasses.bounds[index])}–{formatBillions(mapClasses.bounds[index + 1])}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </article>

          <article
            className="finances-chart-card finances-chart-card--primary finances-chart-card--expense"
            aria-label={t('finances_expense_distribution_aria')}
          >
            <header className="finances-chart-header">
              <h2>{t('finances_expense_distribution_title')}</h2>
            </header>
            <div className="finances-chip-select-row">
              <Select
                id="expenses-chart-filter"
                className="finances-chip-select"
                value=""
                onChange={handleExpenseChartSelect}
                disabled={remainingExpenseOptions.length === 0}
              >
                <option value="" disabled>
                  {remainingExpenseOptions.length ? t('fin_select_category') : t('fin_all_added_category')}
                </option>
                {remainingExpenseOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="finances-chip-list" aria-live="polite">
              {selectedExpenseFilters.length ? (
                selectedExpenseFilters.map((value) => {
                  const option = EXPENSE_OPTIONS.find((item: { value: string; label: string }) => item.value === value);
                  return (
                    <span key={value} className="finances-chip-pill">
                      {option?.label ?? value}
                      <button
                        type="button"
                        className="finances-chip-remove"
                          aria-label={t('finances_remove_category_aria', { label: option?.label ?? value })}
                        onClick={() => removeExpenseChip(value)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })
              ) : (
                  <span className="finances-chip-placeholder">{t('finances_categories_placeholder')}</span>
              )}
            </div>
            <div className="finances-distribution-content">
              <div className="finances-doughnut-wrapper finances-doughnut-wrapper--wide">
                <DownloadableChart dataset="finances-expenses">
                  <Doughnut data={expenseChartData} options={expenseChartOptions} updateMode="resize" />
                </DownloadableChart>
                <div className="finances-doughnut-center">
                  <span className="value">
                    {formatNumber(activeExpense?.value ?? selectedExpenseTotal, { maximumFractionDigits: 1 })}
                  </span>
                  <span className="label">{currencyUnitShort}</span>
                  <span className="sub-label">
                    {activeExpense ? `${activeExpense.label} · ${activeExpense.percentage.toFixed(1)}%` : selectedExpenseLabel}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="finances-drawer-toggle"
                onClick={() => setExpenseDrawerOpen((prev) => !prev)}
                aria-expanded={isExpenseDrawerOpen}
                aria-controls="expense-breakdown"
              >
                {isExpenseDrawerOpen ? t('fin_hide_details') : t('fin_show_details')}
                <span aria-hidden="true">{isExpenseDrawerOpen ? '-' : '+'}</span>
              </button>
              <div
                id="expense-breakdown"
                className={`finances-breakdown-drawer${isExpenseDrawerOpen ? ' is-open' : ''}`}
              >
                <div
                  className="finances-breakdown-scroll"
                  role="region"
                  aria-label={t('finances_expense_details_aria')}
                  tabIndex={0}
                >
                  <ul className="finances-breakdown-list">
                    {filteredExpenses.map((item) => (
                      <li
                        key={item.key}
                        className={filters.expense === item.key || activeExpenseKey === item.key ? 'active' : undefined}
                        onMouseEnter={() => setActiveExpenseKey(item.key)}
                        onMouseLeave={() => setActiveExpenseKey(null)}
                      >
                        <span
                          className="finances-breakdown-dot"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <div className="finances-breakdown-text">
                          <span className="finances-breakdown-value">
                            {formatNumber(item.value, { maximumFractionDigits: 1 })} {currencyUnitShort}
                          </span>
                          <span className="finances-breakdown-label">{item.label}</span>
                        </div>
                        <span className="finances-breakdown-percentage">{item.percentage.toFixed(1)}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </article>

          <article
            className="finances-chart-card finances-chart-card--compact finances-chart-card--donut"
            aria-label={t('finances_type_distribution_aria')}
          >
            <header className="finances-chart-header">
              <h2>{t('finances_type_distribution_title')}</h2>
            </header>
            <div className="finances-chip-select-row">
              <Select
                id="financing-type-chart-filter"
                className="finances-chip-select"
                aria-label={t('finances_add_type_label')}
                value=""
                onChange={handleFinancingTypeChartSelect}
                disabled={remainingFinancingTypeOptions.length === 0}
              >
                <option value="" disabled>
                  {remainingFinancingTypeOptions.length ? t('fin_select_type') : t('fin_all_added_type')}
                </option>
                {remainingFinancingTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="finances-chip-list" aria-live="polite">
              {selectedFinancingTypeFilters.length ? (
                selectedFinancingTypeFilters.map((value) => {
                  const option = FINANCING_TYPE_OPTIONS.find((item: { value: string; label: string }) => item.value === value);
                  return (
                    <span key={value} className="finances-chip-pill">
                      {option?.label ?? value}
                      <button
                        type="button"
                        className="finances-chip-remove"
                          aria-label={t('finances_remove_type_aria', { label: option?.label ?? value })}
                        onClick={() => removeFinancingChip(value)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })
              ) : (
                  <span className="finances-chip-placeholder">{t('finances_types_placeholder')}</span>
              )}
            </div>
            <div className="finances-distribution-content">
              <div className="finances-doughnut-wrapper finances-doughnut-wrapper--wide">
                <Doughnut
                  data={financingTypeChartData}
                  options={financingTypeChartOptions}
                  updateMode="resize"
                />
                <div className="finances-doughnut-center">
                  <span className="value">
                    {formatNumber(activeFinancing?.value ?? selectedFinancingTypeTotal, { maximumFractionDigits: 1 })}
                  </span>
                  <span className="label">{currencyUnitShort}</span>
                  <span className="sub-label">
                    {activeFinancing ? `${activeFinancing.label} · ${activeFinancing.percentage.toFixed(1)}%` : selectedFinancingLabel}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="finances-drawer-toggle"
                onClick={() => setFinancingDrawerOpen((prev) => !prev)}
                aria-expanded={isFinancingDrawerOpen}
                aria-controls="financing-breakdown"
              >
                {isFinancingDrawerOpen ? t('fin_hide_details') : t('fin_show_details')}
                <span aria-hidden="true">{isFinancingDrawerOpen ? '-' : '+'}</span>
              </button>
              <div
                id="financing-breakdown"
                className={`finances-breakdown-drawer${isFinancingDrawerOpen ? ' is-open' : ''}`}
              >
                <div
                  className="finances-breakdown-scroll"
                  role="region"
                  aria-label={t('finances_type_details_aria')}
                  tabIndex={0}
                >
                  <ul className="finances-breakdown-list finances-breakdown-list--inline">
                    {filteredFinancingTypes.map((item) => (
                      <li
                        key={item.key}
                        className={filters.financingType === item.key || activeFinancingKey === item.key ? 'active' : undefined}
                        onMouseEnter={() => setActiveFinancingKey(item.key)}
                        onMouseLeave={() => setActiveFinancingKey(null)}
                      >
                        <span
                          className="finances-breakdown-dot"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <span className="finances-breakdown-label">{item.label}</span>
                        <span className="finances-breakdown-value">
                          {formatNumber(item.value, { maximumFractionDigits: 1 })} {currencyUnitShort}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </article>
        </div>

        <div className="finances-line-column">
          <article
            className="finances-chart-card finances-chart-card--primary"
            aria-label={t('finances_cofinancing_card_title')}
          >
            <header className="finances-chart-header">
              <h2>{t('finances_cofinancing_card_title')}</h2>
            </header>
            <div className="finances-chart">
              <DownloadableChart dataset="finances-cofinancing">
                <Bar data={cofinancingChartData} options={cofinancingChartOptions} updateMode="resize" />
              </DownloadableChart>
            </div>
          </article>

          <article
            className="finances-chart-card finances-chart-card--compact finances-chart-card--approval"
            aria-label={t('finances_chart_approval')}
          >
            <header className="finances-chart-header">
              <h2>{t('finances_chart_approval')}</h2>
              <span>{t('finances_chart_in_bln')}</span>
            </header>
            <div className="finances-chart finances-chart--mini">
              <DownloadableChart dataset="finances-approved">
                <Bar data={approvalChartData} options={approvalChartOptions} updateMode="resize" />
              </DownloadableChart>
            </div>
          </article>
        </div>
      </section>

      <section className="finances-highlight" aria-label={t('finances_highlight_aria')}>
        {highlightCards.map((card) => {
          const Icon = card.icon;
          return (
            <article
              key={card.title}
              className="finances-highlight-card"
              style={{ '--highlight-accent': card.accent } as CSSProperties}
            >
              <span className="finances-highlight-icon" style={{ backgroundColor: card.iconBg, color: card.iconColor }}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <div className="finances-highlight-content">
                <span className="finances-highlight-label">{card.title}</span>
                <span className="finances-highlight-value"><AnimatedValue value={card.value} /></span>
              </div>
            </article>
          );
        })}
      </section>

      <div className="finances-grid">
        <section className="finances-top" aria-label={t('finances_leaders_aria')}>
          <header className="finances-panel-header">
            <h2>{t('finances_leaders_title')}</h2>
            <div className="finances-panel-actions">
              <span>{t('finances_leaders_subtitle')}</span>
              <ChartDownloadButton
                dataset="finances-leaders"
                renderCanvas={() =>
                  renderTableImage({
                    title: t('finances_leaders_title'),
                    subtitle: t('finances_leaders_subtitle'),
                    columns: [
                      t('table_header_region'),
                      t('table_header_financing'),
                      t('table_header_previous_year'),
                      t('table_header_trend'),
                    ],
                    rows: topRegions.map((region) => [
                      region.name,
                      formatNumber(region.total, { maximumFractionDigits: 1 }),
                      formatNumber(region.lastYear, { maximumFractionDigits: 1 }),
                      `${region.trend >= 0 ? '▲' : '▼'} ${formatNumber(Math.abs(region.trend), { maximumFractionDigits: 1 })}%`,
                    ]),
                  })
                }
              />
            </div>
          </header>
          <table>
            <thead>
              <tr>
                <th>{t('table_header_region')}</th>
                <th>{t('table_header_financing')}</th>
                <th>{t('table_header_previous_year')}</th>
                <th>{t('table_header_trend')}</th>
              </tr>
            </thead>
            <tbody>
              {topRegions.map((region) => (
                <tr key={region.id} className={region.id === selectedRegionId ? 'active-row' : undefined}>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => setSelectedRegionId(region.id as RegionId)}
                    >
                      {region.name}
                    </button>
                  </td>
                  <td>{formatNumber(region.total, { maximumFractionDigits: 1 })}</td>
                  <td>{formatNumber(region.lastYear, { maximumFractionDigits: 1 })}</td>
                  <td>
                    <span
                      className={
                        region.trend >= 0
                          ? 'finances-trend finances-trend--up'
                          : 'finances-trend finances-trend--down'
                      }
                    >
                      {region.trend >= 0 ? '▲' : '▼'} {formatNumber(Math.abs(region.trend), { maximumFractionDigits: 1 })}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="finances-comparison" aria-label={t('finances_comparison_aria')}>
          <header className="finances-panel-header">
            <h2>{t('comparison_national_level')}</h2>
            {!isNational && (
              <div className="finances-panel-actions">
                <span>{selectedRegion?.name}</span>
                <ChartDownloadButton
                  dataset="finances-national-comparison"
                  renderCanvas={() =>
                    renderTableImage({
                      title: t('comparison_national_level'),
                      subtitle: selectedRegion?.name,
                      columns: [
                        t('table_header_indicator'),
                        selectedRegion?.shortName ?? t('table_header_region_short'),
                        t('table_header_republic'),
                        t('table_header_share_delta'),
                      ],
                      rows: comparisonRows.map((row) => [row.label, row.regionValue, row.nationalValue, row.delta]),
                    })
                  }
                />
              </div>
            )}
          </header>
          {isNational ? (
            <p className="finances-placeholder">
              {t('comparison_placeholder')}
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>{t('table_header_indicator')}</th>
                  <th>{selectedRegion?.shortName ?? t('table_header_region_short')}</th>
                  <th>{t('table_header_republic')}</th>
                  <th>{t('table_header_share_delta')}</th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{row.regionValue}</td>
                    <td>{row.nationalValue}</td>
                    <td>{row.delta}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      </>
      )}
    </div>
  );
};

export default FinancesPage;

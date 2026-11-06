import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Search, ArrowUpDown, SlidersHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLocalRegionSelection } from '../hooks/useLocalRegionSelection';
import type { RegionId } from '../context/RegionContext';
import './EmployeesPage.css';
import { useTranslation } from 'react-i18next';
import { employeesApi, mapRegionToId, resolveRegionLabel } from '../api/services';
import type { BackendEmployee } from '../api/types';
import { H_INDEX_RANGE_BY_GROUP, useEmployeesData } from '../hooks/useEmployeesData';
import MultiSelect from '../components/MultiSelect/MultiSelect';
import { fromMultiValues, toMultiValues } from '../utils/multiValue';
import PageLoader from '../components/PageLoader/PageLoader';
import PreviewNotice from '../components/Access/PreviewNotice';
import { useAccess } from '../context/AccessContext';
import { ApiError } from '../api/client';
import Pagination from '../components/Pagination/Pagination';
import DualScroll from '../components/DualScroll/DualScroll';
import { exportPdfReport } from '../utils/exportPdfReport';
import { translateDegree, translateGender } from '../utils/dataTranslations';
import Select from '../components/Select/Select';

// --- 1. Типы данных и мок-данные ---
// Значения этих полей приходят с backend как произвольные строки (реальные данные из БД),
// поэтому типы — строки, а не фиксированные наборы вариантов.
export type AffiliateType = string;
export type GenderType = string;
export type CitizenshipType = string;
export type DegreeType = string;
export type HIndexGroup = '0-1' | '2-5' | '6-10' | '10+' | 'all';
export type MRNTIType = string;
export type ClassifierType = string;

interface Employee {
  id: string;
  name: string;
  position: string;
  department: string;
  regionId: RegionId;
  regionLabel?: string;
  hireDate: string;
  email: string;
  birthYear: number;
  affiliateType: AffiliateType;
  // НОВЫЕ ПОЛЯ
  gender: GenderType;
  degree: DegreeType;
  citizenship: CitizenshipType;
  projectRole: string; // Роль в проекте (напр., "Руководитель", "Исполнитель")
  hIndex: number;
  mrntiCode: MRNTIType;
  classifier: ClassifierType;
  scopusAuthorId: string; // Author ID в Scopus
  hIndexScopus?: number;
  researcherIdWos: string; // Researcher ID Web of Science
}

// --- 2. Определение значений фильтров и типов ---
const currentYear = new Date().getFullYear();
// Устанавливаем минимальные и максимальные границы для фильтра возраста (20 - 80)
const MIN_AGE_LIMIT = 20; 
const MAX_AGE_LIMIT = 80;
const PAGE_LIMIT = 20;


interface EmployeeFilters {
  searchTerm: string;
  position: string;
  department: string;
  minAge: number;
  maxAge: number;
  affiliateType: AffiliateType;
  // НОВЫЕ ФИЛЬТРЫ
  gender: GenderType | 'all';
  degree: DegreeType | 'all';
  citizenship: CitizenshipType | 'all';
  projectRole: string;
  hIndexGroup: HIndexGroup | 'all';
  // Three MRNTI levels, each multi-select ("02", "02.15", "02.15.21" joined by "||").
  mrnti: MRNTIType;
  mrnti2: MRNTIType;
  mrnti3: MRNTIType;
  classifier: ClassifierType;
  regionId: RegionId | 'all';
  // Whole-list order from the backend; applied immediately, kept with the other filters.
  sort: EmployeeSort;
}

type EmployeeSort = 'hindex_desc' | 'hindex_asc' | 'name_asc' | 'name_desc';

interface SortState {
  key: keyof Employee | '';
  direction: 'asc' | 'desc' | '';
}

type EmployeeColumnKey =
  | 'name'
  | 'position'
  | 'degree'
  | 'scopusAuthorId'
  | 'hIndexScopus'
  | 'researcherIdWos'
  | 'hIndex'
  | 'region'
  | 'age';

interface EmployeeColumnDefinition {
  key: EmployeeColumnKey;
  label: string;
  sortKey?: keyof Employee | 'age';
}

const employeeColumnDefinitions: EmployeeColumnDefinition[] = [
  { key: 'name', label: 'ФИО', sortKey: 'name' },
  { key: 'position', label: 'Ученое звание', sortKey: 'position' },
  { key: 'degree', label: 'Ученая степень', sortKey: 'degree' },
  { key: 'scopusAuthorId', label: 'AUTHOR ID В SCOPUS' },
  { key: 'hIndexScopus', label: 'H-индекс Scopus', sortKey: 'hIndexScopus' },
  { key: 'researcherIdWos', label: 'RESEARCHER ID WEB OF SCIENCE' },
  { key: 'hIndex', label: 'H-индекс WoS', sortKey: 'hIndex' },
  { key: 'region', label: 'Регион' },
  { key: 'age', label: 'Возраст', sortKey: 'age' },
];

const EMPLOYEE_COLUMN_MIN_WIDTH = 220;

const defaultVisibleEmployeeColumns: Record<EmployeeColumnKey, boolean> = employeeColumnDefinitions.reduce(
  (acc, column) => ({
    ...acc,
    [column.key]: true,
  }),
  {} as Record<EmployeeColumnKey, boolean>,
);

const initiallyHiddenColumns: EmployeeColumnKey[] = ['position', 'age'];

const initialVisibleEmployeeColumns: Record<EmployeeColumnKey, boolean> = {
  ...defaultVisibleEmployeeColumns,
  ...initiallyHiddenColumns.reduce(
    (acc, key) => ({ ...acc, [key]: false }),
    {} as Record<EmployeeColumnKey, boolean>,
  ),
};

const createInitialFilters = (): EmployeeFilters => ({
  searchTerm: '',
  position: 'all',
  department: 'all',
  minAge: MIN_AGE_LIMIT,
  maxAge: MAX_AGE_LIMIT,
  affiliateType: 'all',
  gender: 'all',
  degree: 'all',
  citizenship: 'all',
  projectRole: 'all',
  hIndexGroup: 'all',
  mrnti: 'all',
  mrnti2: 'all',
  mrnti3: 'all',
  classifier: 'all',
  regionId: 'all',
  sort: 'hindex_desc',
});

// Session-scoped (cleared when the tab closes) so filters survive Список → Профиль → Список.
const EMPLOYEES_STATE_KEY = 'employees-page-state';

interface SavedEmployeesState {
  filters: EmployeeFilters;
  appliedFilters: EmployeeFilters;
  currentPage: number;
}

const loadSavedEmployeesState = (): SavedEmployeesState | null => {
  try {
    const raw = sessionStorage.getItem(EMPLOYEES_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedEmployeesState>;
    // Merge over defaults so state saved by an older version (missing fields) still loads.
    return {
      filters: { ...createInitialFilters(), ...parsed.filters },
      appliedFilters: { ...createInitialFilters(), ...parsed.appliedFilters },
      currentPage: Number.isFinite(parsed.currentPage) && (parsed.currentPage ?? 0) > 0 ? Number(parsed.currentPage) : 1,
    };
  } catch {
    return null;
  }
};

const saveEmployeesState = (state: SavedEmployeesState) => {
  try {
    sessionStorage.setItem(EMPLOYEES_STATE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable (private mode, quota) — filters just won't persist */
  }
};

const asStringMetric = (value: unknown, fallback = 'all'): string => (typeof value === 'string' && value ? value : fallback);

const toEmployee = (item: BackendEmployee): Employee => {
  const metrics = item.metrics ?? {};
  const hIndexRaw = metrics.hIndex;
  const hIndex = typeof hIndexRaw === 'number' ? hIndexRaw : Number(hIndexRaw ?? 0);
  const researcherIdWosRaw = metrics.researcherIdWos;
  const researcherIdWos = typeof researcherIdWosRaw === 'string' ? researcherIdWosRaw : '';
  const scopusRaw = metrics.scopusAuthorId;
  const scopusAuthorId = typeof scopusRaw === 'string' ? scopusRaw : '';
  const hIndexScopusRaw = metrics.hIndexScopus;
  // Absent when the source has no Scopus H-index; never fall back to the WoS value.
  const hIndexScopus = typeof hIndexScopusRaw === 'number' ? hIndexScopusRaw : undefined;
  const ageRaw = metrics.age;
  const age = typeof ageRaw === 'number' ? ageRaw : Number(ageRaw ?? 0);
  const birthYear = age > 0 ? currentYear - age : 1990;

  return {
    id: item.id,
    name: item.name,
    position: item.position,
    department: item.department || '—',
    regionId: mapRegionToId(item.region) as RegionId,
    regionLabel: resolveRegionLabel(item.region),
    hireDate: new Date().toISOString().slice(0, 10),
    email: item.email,
    birthYear,
    affiliateType: asStringMetric(metrics.affiliateType),
    gender: asStringMetric(metrics.gender),
    degree: asStringMetric(metrics.academicDegree, 'none'),
    citizenship: asStringMetric(metrics.citizenship),
    projectRole: asStringMetric(metrics.projectRole),
    hIndex: Number.isFinite(hIndex) ? hIndex : 0,
    hIndexScopus,
    mrntiCode: asStringMetric(metrics.mrnti),
    classifier: asStringMetric(metrics.classifier),
    scopusAuthorId: scopusAuthorId || '-',
    researcherIdWos: researcherIdWos || '-',
  };
};

// --- 3. Компонент страницы ---
const EmployeesPage: React.FC = () => {
  const { selectedRegionId, regions } = useLocalRegionSelection();
  const { t, i18n } = useTranslation();
  const [currentPage, setCurrentPage] = useState(() => loadSavedEmployeesState()?.currentPage ?? 1);
  
  const [filters, setFilters] = useState<EmployeeFilters>(() => loadSavedEmployeesState()?.filters ?? createInitialFilters());
  const [appliedFilters, setAppliedFilters] = useState<EmployeeFilters>(
    () => loadSavedEmployeesState()?.appliedFilters ?? createInitialFilters(),
  );

  // Keep filters (citizenship and the rest) and the page while the user opens a profile and comes back.
  useEffect(() => {
    saveEmployeesState({ filters, appliedFilters, currentPage });
  }, [filters, appliedFilters, currentPage]);
  
  // No client-side sort by default: the backend lists employees with a Scopus H-index first.
  const [sort, setSort] = useState<SortState>({ key: '', direction: '' });
  const [visibleColumns, setVisibleColumns] = useState<Record<EmployeeColumnKey, boolean>>(() => ({
    ...initialVisibleEmployeeColumns,
  }));
  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const { level, can } = useAccess();
  const exportHint = level === 'PREVIEW' ? 'Войдите в систему, чтобы выгружать отчёты' : 'Экспорт доступен верифицированным юридическим лицам';
  const columnPickerRef = useRef<HTMLDivElement | null>(null);

  const regionNameById = useMemo(() => {
    const map: Record<string, string> = {};
    regions.forEach((region) => {
      map[region.id] = region.name;
    });
    return map;
  }, [regions]);

  const {
    employeesData,
    isLoading,
    hasLoaded,
    loadError,
    employeeFilters,
    employeeFiltersMeta,
    pageMeta,
  } = useEmployeesData({
    filters: appliedFilters,
    selectedRegionId,
    regionNameById,
    currentPage,
    pageLimit: PAGE_LIMIT,
    fallbackItems: [],
    mapItem: toEmployee,
  });

  const activeColumns = useMemo(
    () => employeeColumnDefinitions.filter((column) => visibleColumns[column.key]),
    [visibleColumns],
  );

  const allPositions = useMemo(
    () =>
      employeeFilters?.position.length
        ? employeeFilters.position
        : Array.from(new Set(employeesData.map((employee) => employee.position))).sort(),
    [employeeFilters?.position, employeesData],
  );

  const allDegrees = useMemo(
    () => (employeeFilters?.degree.length ? employeeFilters.degree : ['doctor', 'candidate', 'phd', 'master', 'none']),
    [employeeFilters?.degree],
  );
  const allGenders = useMemo(
    () => (employeeFilters?.gender.length ? employeeFilters.gender : ['male', 'female']),
    [employeeFilters?.gender],
  );
  const allAffiliateTypes = useMemo(
    () => (employeeFilters?.affiliateType.length ? employeeFilters.affiliateType : ['staff', 'external']),
    [employeeFilters?.affiliateType],
  );
  const allCitizenships = useMemo(
    () => (employeeFilters?.citizenship.length ? employeeFilters.citizenship : ['resident', 'non-resident']),
    [employeeFilters?.citizenship],
  );
  const allHIndexGroups = useMemo(
    () => (employeeFilters?.hIndexGroup.length ? employeeFilters.hIndexGroup : ['0-1', '2-5', '6-10', '10+']),
    [employeeFilters?.hIndexGroup],
  );
  // Lower MRNTI levels list only the codes under the chosen higher-level ones.
  const mrntiLevel1 = toMultiValues(filters.mrnti);
  const mrntiLevel2 = toMultiValues(filters.mrnti2);
  const mrntiLevel3 = toMultiValues(filters.mrnti3);
  const mrntiLevelOptions = useMemo(() => {
    const levels = employeeFilters?.mrntiLevels;
    const level1Set = new Set(toMultiValues(filters.mrnti));
    const level2Set = new Set(toMultiValues(filters.mrnti2));
    return {
      level1: levels?.level1 ?? [],
      level2: (levels?.level2 ?? []).filter((option) => level1Set.has(option.parent ?? '')),
      level3: (levels?.level3 ?? []).filter((option) => level2Set.has(option.parent ?? '')),
    };
  }, [employeeFilters?.mrntiLevels, filters.mrnti, filters.mrnti2]);
  const degreeCountByValue = useMemo(
    () => new Map((employeeFiltersMeta?.degree ?? []).map((item) => [item.value, item.count])),
    [employeeFiltersMeta?.degree],
  );
  const projectRoleCountByValue = useMemo(
    () => new Map((employeeFiltersMeta?.projectRole ?? []).map((item) => [item.value, item.count])),
    [employeeFiltersMeta?.projectRole],
  );
  // Gender is a pair of checkboxes, both checked by default ("all"); at least one stays checked.
  const genderOptionsMaleFirst = useMemo(
    () => [...allGenders].sort((a, b) => Number(/жен|female/i.test(a)) - Number(/жен|female/i.test(b))),
    [allGenders],
  );
  const handleGenderToggle = (option: string) => {
    setFilters((prev) => {
      if (prev.gender === 'all') {
        const remaining = genderOptionsMaleFirst.filter((item) => item !== option);
        return remaining.length === 1 ? { ...prev, gender: remaining[0] as GenderType } : prev;
      }
      return prev.gender === option ? prev : { ...prev, gender: 'all' };
    });
  };
  const genderCountByValue = useMemo(
    () => new Map((employeeFiltersMeta?.gender ?? []).map((item) => [item.value, item.count])),
    [employeeFiltersMeta?.gender],
  );
  const affiliateCountByValue = useMemo(
    () => new Map((employeeFiltersMeta?.affiliateType ?? []).map((item) => [item.value, item.count])),
    [employeeFiltersMeta?.affiliateType],
  );
  const citizenshipCountByValue = useMemo(
    () => new Map((employeeFiltersMeta?.citizenship ?? []).map((item) => [item.value, item.count])),
    [employeeFiltersMeta?.citizenship],
  );
  // hIndexGroupCountByValue: использовался только в скрытом блоке "Метрики" (см. ниже), временно не нужен.
  const mrntiCountByValue = useMemo(
    () => new Map((employeeFiltersMeta?.mrntiLevels ?? []).map((item) => [item.value, item.count])),
    [employeeFiltersMeta?.mrntiLevels],
  );
  const toMrntiOptions = (options: Array<{ value: string; label: string }>) =>
    options.map((option) => ({
      value: option.value,
      label: option.label + (mrntiCountByValue.has(option.value) ? ` (${mrntiCountByValue.get(option.value)})` : ''),
    }));

  // Stored values are "руководитель" / "исполнитель"; the lead role is listed first.
  const allProjectRoles = useMemo(
    () => [...(employeeFilters?.projectRole.length
      ? employeeFilters.projectRole
      : Array.from(new Set(employeesData.map((employee) => employee.projectRole))))]
      .sort((a, b) => Number(/исполн/i.test(a)) - Number(/исполн/i.test(b))),
    [employeeFilters?.projectRole, employeesData],
  );
  const projectRoleLabel = (role: string): string => {
    if (/руковод/i.test(role)) return t('project_role_lead');
    if (/исполн/i.test(role)) return t('project_role_member');
    return role;
  };

  const employeesAvailableCounts = useMemo(
    () => ({
      gender: allGenders.length,
      affiliate: allAffiliateTypes.length,
      citizenship: allCitizenships.length,
      region: regions.length,
      degree: allDegrees.length,
      position: allPositions.length,
      projectRole: allProjectRoles.length,
      mrnti: mrntiLevelOptions.level1.length,
      mrnti2: mrntiLevelOptions.level2.length,
      mrnti3: mrntiLevelOptions.level3.length,
      classifier: 3,
      hIndex: allHIndexGroups.length,
    }),
    [
      allAffiliateTypes.length,
      allCitizenships.length,
      allDegrees.length,
      allGenders.length,
      allHIndexGroups.length,
      mrntiLevelOptions,
      allPositions.length,
      allProjectRoles.length,
      regions.length,
    ],
  );

  // Clamp only once data is loaded: before that totalPages is a placeholder (1) and would
  // throw a restored page (e.g. 2 after returning from a profile) back to page 1.
  useEffect(() => {
    if (hasLoaded && !isLoading && pageMeta.totalPages > 0 && currentPage > pageMeta.totalPages) {
      setCurrentPage(pageMeta.totalPages);
    }
  }, [currentPage, hasLoaded, isLoading, pageMeta.totalPages]);

  // Универсальный обработчик для текстовых и селектов
  const handleFilterChange = (name: keyof EmployeeFilters, value: string | AffiliateType | GenderType | CitizenshipType | DegreeType | HIndexGroup) => {
    setFilters(prev => ({ ...prev, [name]: value }));
  };
  
  // Unchecking a higher MRNTI level drops the lower-level codes under it.
  const handleMrntiChange = (level: 1 | 2 | 3, values: string[]) => {
    setFilters((prev) => {
      const level1 = level === 1 ? values : toMultiValues(prev.mrnti);
      const level2 = (level === 2 ? values : toMultiValues(prev.mrnti2)).filter((code) =>
        level1.some((parent) => code.startsWith(`${parent}.`)),
      );
      const level3 = (level === 3 ? values : toMultiValues(prev.mrnti3)).filter((code) =>
        level2.some((parent) => code.startsWith(`${parent}.`)),
      );
      return {
        ...prev,
        mrnti: fromMultiValues(level1),
        mrnti2: fromMultiValues(level2),
        mrnti3: fromMultiValues(level3),
      };
    });
  };

  // Page goes back to 1 only on explicit apply/reset, never on mount, so a page restored
  // after returning from a profile is kept.
  const resetFilters = () => {
    const initial = createInitialFilters();
    setFilters(initial);
    setAppliedFilters(initial);
    setCurrentPage(1);
  };

  const applyFilters = () => {
    setAppliedFilters(filters);
    setCurrentPage(1);
  };
  
  // handleAgeChange: использовался только в скрытом блоке "Метрики" (см. ниже), временно не нужен.

  // Функция для изменения сортировки при клике на заголовок таблицы
  const handleServerSortChange = (sort: EmployeeSort) => {
    setFilters((prev) => ({ ...prev, sort }));
    setAppliedFilters((prev) => ({ ...prev, sort }));
    setSort({ key: '', direction: '' });
    setCurrentPage(1);
  };

  // ФИО and H-index Scopus sort the whole list on the backend; other columns sort the current page.
  const serverSortState = (columnKey: string): 'asc' | 'desc' | undefined => {
    const current = appliedFilters.sort;
    if (columnKey === 'name') return current === 'name_asc' ? 'asc' : current === 'name_desc' ? 'desc' : undefined;
    if (columnKey === 'hIndexScopus') return current === 'hindex_asc' ? 'asc' : current === 'hindex_desc' ? 'desc' : undefined;
    return undefined;
  };

  const handleSortChange = (key: keyof Employee | 'age') => {
      if (key === 'name') {
        handleServerSortChange(appliedFilters.sort === 'name_asc' ? 'name_desc' : 'name_asc');
        return;
      }
      if (key === 'hIndexScopus') {
        handleServerSortChange(appliedFilters.sort === 'hindex_desc' ? 'hindex_asc' : 'hindex_desc');
        return;
      }
      // Для возраста используем 'birthYear', но в обратном порядке сортировки
      const sortKey = key === 'age' ? 'birthYear' : key as keyof Employee;

      setSort(prev => {
          let direction: SortState['direction'] = 'asc';
          if (prev.key === sortKey) {
              direction = prev.direction === 'asc' ? 'desc' : 'asc';
          }
          
          // Чтобы сортировка была по возрастанию возраста, нужно asc по возрасту = desc по birthYear
          if (key === 'age') {
             direction = (prev.key === sortKey && prev.direction === 'desc') ? 'asc' : 'desc';
          }
          
          return { key: sortKey, direction };
      });
  };

  const toggleColumn = (columnKey: EmployeeColumnKey) => {
    setVisibleColumns((prev) => {
      const visibleCount = Object.values(prev).filter(Boolean).length;
      const nextValue = !prev[columnKey];
      if (!nextValue && visibleCount === 1) {
        return prev;
      }
      return { ...prev, [columnKey]: nextValue };
    });
  };

  useEffect(() => {
    if (!isColumnPickerOpen) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (columnPickerRef.current && !columnPickerRef.current.contains(event.target as Node)) {
        setIsColumnPickerOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isColumnPickerOpen]);

  const renderTruncatedText = (value: string, className = 'employee-cell-ellipsis') => (
    <span className={className} title={value}>
      {value}
    </span>
  );

  const renderEmployeeCell = (columnKey: EmployeeColumnKey, employee: Employee): React.ReactNode => {
    switch (columnKey) {
      case 'name': {
        const genderShort =
          employee.gender === 'Мужчина' ? t('gender_short_male') : employee.gender === 'Женщина' ? t('gender_short_female') : '';
        const fullName = genderShort ? `${employee.name} (${genderShort})` : employee.name;
        return (
          <Link
            to={`/employees/profile/${employee.id}`}
            state={{ employee }}
            className="employee-cell-link employee-cell-ellipsis"
            title={fullName}
          >
            {fullName}
          </Link>
        );
      }
      case 'position':
        return renderTruncatedText(employee.position);
      case 'degree':
        return renderTruncatedText(employee.degree === 'none' ? '-' : translateDegree(employee.degree, i18n.language));
      case 'scopusAuthorId':
        return renderTruncatedText(employee.scopusAuthorId);
      case 'hIndexScopus':
        return employee.hIndexScopus ?? '-';
      case 'researcherIdWos':
        if (!employee.researcherIdWos || employee.researcherIdWos === '-') {
          return '-';
        }
        return (
          <a
            href={employee.researcherIdWos}
            target="_blank"
            rel="noopener noreferrer"
            className="employee-cell-link employee-cell-ellipsis"
            title={employee.researcherIdWos}
          >
            {employee.researcherIdWos}
          </a>
        );
      case 'hIndex':
        return employee.hIndex;
      case 'region':
        return renderTruncatedText(
          regionNameById[employee.regionId] ?? employee.regionLabel ?? t('not_available_short'),
        );
      case 'age':
        return currentYear - employee.birthYear;
      default:
        return null;
    }
  };

  const getEmployeeCellText = (columnKey: EmployeeColumnKey, employee: Employee): string => {
    switch (columnKey) {
      case 'name': {
        const genderShort =
          employee.gender === 'Мужчина' ? t('gender_short_male') : employee.gender === 'Женщина' ? t('gender_short_female') : '';
        return genderShort ? `${employee.name} (${genderShort})` : employee.name;
      }
      case 'position':
        return employee.position;
      case 'degree':
        return employee.degree === 'none' ? '-' : translateDegree(employee.degree, i18n.language);
      case 'scopusAuthorId':
        return employee.scopusAuthorId;
      case 'hIndexScopus':
        return employee.hIndexScopus !== undefined ? String(employee.hIndexScopus) : '-';
      case 'researcherIdWos':
        return employee.researcherIdWos || '-';
      case 'hIndex':
        return String(employee.hIndex);
      case 'region':
        return regionNameById[employee.regionId] ?? employee.regionLabel ?? t('not_available_short');
      case 'age':
        return String(currentYear - employee.birthYear);
      default:
        return '';
    }
  };


  // --- ЛОГИКА СОРТИРОВКИ ---
  // Фильтрация (регион, подразделение, пол, гражданство, роль, степень, МРНТИ, возраст и т.д.)
  // выполняется на backend через appliedFilters — см. useEmployeesData. Здесь она не дублируется,
  // чтобы не расходиться с backend-данными.
  const filteredEmployees = useMemo(() => {
    let list = employeesData;

    // Сортировка
    if (sort.key && sort.direction) {
      list = [...list].sort((a, b) => {
        const aValue = a[sort.key as keyof Employee];
        const bValue = b[sort.key as keyof Employee];
        
        let comparison = 0;

        // Обработка числовых (hIndex, birthYear); неизвестное значение (undefined) — ниже нуля
        if (typeof aValue === 'number' || typeof bValue === 'number') {
          comparison = (typeof aValue === 'number' ? aValue : -1) - (typeof bValue === 'number' ? bValue : -1);
        } 
        // Обработка строковых (имя, должность, дата)
        else if (aValue && bValue) {
          comparison = String(aValue).localeCompare(String(bValue));
        }

        return sort.direction === 'asc' ? comparison : -comparison;
      });
    }

    return list;
  }, [sort, employeesData]);

  const handleExportReport = async () => {
    if (isExporting) {
      return;
    }

    setIsExporting(true);
    setExportError(null);
    try {
      const selectedRegionName =
        appliedFilters.regionId === 'all'
          ? (selectedRegionId === 'national' ? undefined : (regionNameById[selectedRegionId] ?? undefined))
          : (regionNameById[appliedFilters.regionId] ?? undefined);
      const hIndexRange = H_INDEX_RANGE_BY_GROUP[appliedFilters.hIndexGroup];
      // The backend enforces the bulk-export limit and rights; the whole filtered set is requested.
      const exportLimit = Math.max(pageMeta.total, 1);

      const response = await employeesApi.list({
        page: 1,
        limit: exportLimit,
        export: 'pdf',
        searchTerm: appliedFilters.searchTerm || undefined,
        region: selectedRegionName,
        position: appliedFilters.position === 'all' ? undefined : appliedFilters.position,
        department: appliedFilters.department === 'all' ? undefined : appliedFilters.department,
        minAge: appliedFilters.minAge,
        maxAge: appliedFilters.maxAge,
        affiliateType: appliedFilters.affiliateType === 'all' ? undefined : appliedFilters.affiliateType,
        gender: appliedFilters.gender === 'all' ? undefined : appliedFilters.gender,
        degree: appliedFilters.degree === 'all' ? undefined : appliedFilters.degree,
        citizenship: appliedFilters.citizenship === 'all' ? undefined : appliedFilters.citizenship,
        projectRole: appliedFilters.projectRole === 'all' ? undefined : appliedFilters.projectRole,
        hIndexGroup: appliedFilters.hIndexGroup === 'all' ? undefined : appliedFilters.hIndexGroup,
        mrnti: appliedFilters.mrnti === 'all' ? undefined : appliedFilters.mrnti,
        mrnti2: appliedFilters.mrnti2 === 'all' ? undefined : appliedFilters.mrnti2,
        mrnti3: appliedFilters.mrnti3 === 'all' ? undefined : appliedFilters.mrnti3,
        classifier: appliedFilters.classifier === 'all' ? undefined : appliedFilters.classifier,
        minHIndex: hIndexRange.min,
        maxHIndex: hIndexRange.max,
        q: appliedFilters.searchTerm || undefined,
      });

      const exportedEmployees = response.items.map(toEmployee);
      const regionLabel = selectedRegionName ?? t('filter_option_all_regions');

      await exportPdfReport({
        title: 'Отчёт по сотрудникам',
        fileNamePrefix: 'employees-report',
        subtitleLines: [
          `Регион: ${regionLabel}`,
          `Найдено сотрудников: ${response.meta.total}`,
          `Сформировано: ${new Date().toLocaleString('ru-RU')}`,
        ],
        columns: activeColumns.map((column) => ({ key: column.key, label: column.label })),
        rows: exportedEmployees.map((employee) => activeColumns.map((column) => getEmployeeCellText(column.key, employee))),
      });
    } catch (error) {
      setExportError(error instanceof ApiError ? error.message : 'Не удалось сформировать отчёт');
      console.error('Не удалось сформировать отчёт по сотрудникам', error);
    } finally {
      setIsExporting(false);
    }
  };
  
  // const totalEmployeesCount = filteredEmployees.length;
  const totalPages = Math.max(pageMeta.totalPages, 1);
  const isDataPending = !hasLoaded && isLoading;
  const isRefreshing = hasLoaded && isLoading;
  const tableSkeletonRows = 6;

  return (
    <div className="employees-page">
      <header className="employees-header">
        <div>
          <h1>{t('employees_page_title')}</h1>
          <p>
            {t('projects_found_count')}{pageMeta.total}
          </p>
          {loadError && <p>{loadError}</p>}
        </div>
        <div className="employees-header-actions">
          <button
            type="button"
            className="employees-header-button"
            onClick={handleExportReport}
            disabled={isExporting || !can('export_pdf')}
            title={can('export_pdf') ? undefined : exportHint}
          >
            <Download size={18} />
            {isExporting ? t('button_export_report_pending') : t('button_export_report')}
          </button>
          {!can('export_pdf') && <span className="access-export-hint">{exportHint}</span>}
          {exportError && <span className="access-export-error" role="alert">{exportError}</span>}
        </div>
      </header>

      <div className="employees-search-line">
        <div className="employees-search-toolbar">
          <div className="employees-search">
            <Search size={18} />
            <input
              type="text"
              placeholder={t('search_placeholder_employees')}
              value={filters.searchTerm}
              onChange={(e) => handleFilterChange('searchTerm', e.target.value)}
            />
          </div>
          <button
            type="button"
            className="employees-primary-button"
            onClick={applyFilters}
          >
            Поиск
          </button>
          <div className="employees-column-picker" ref={columnPickerRef}>
            <button
              type="button"
              className="employees-column-button"
              onClick={() => setIsColumnPickerOpen((prev) => !prev)}
            >
              <SlidersHorizontal size={18} />
              {t('button_customize_columns')}
            </button>
            {isColumnPickerOpen && (
              <div className="employees-column-list">
                {employeeColumnDefinitions
                  .filter((column) => visibleColumns[column.key])
                  .map((column) => (
                    <label key={column.key} className="employees-column-option">
                      <input
                        type="checkbox"
                        checked={visibleColumns[column.key]}
                        onChange={() => toggleColumn(column.key)}
                      />
                      {column.label}
                    </label>
                  ))}
                {Object.values(visibleColumns).some((isVisible) => !isVisible) && (
                  <button
                    type="button"
                    className="employees-column-reset"
                    onClick={() => setVisibleColumns({ ...defaultVisibleEmployeeColumns })}
                  >
                    Показать все столбцы
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {isDataPending ? (
        <PageLoader />
      ) : (
      <div className="employees-content">
        <aside className="employees-sidebar">
          <div className="employees-filter-block">
            <div className="employees-filter-title">{t('filter_section_general')}</div>
            <div className="employees-filters-grid">
              <div className="employees-filter-item">
                <label htmlFor="gender-filter">
                  {t('filter_label_gender')}
                  <span className="employees-filter-badge">доступно {employeesAvailableCounts.gender}</span>
                </label>
                <div className="employees-checkbox-group" id="gender-filter" role="group">
                  {genderOptionsMaleFirst.map((genderOption) => {
                    const isChecked = filters.gender === 'all' || filters.gender === genderOption;
                    return (
                      <label key={genderOption} className="employees-checkbox">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleGenderToggle(genderOption)}
                        />
                        <span>
                          {translateGender(genderOption, i18n.language)}
                          {genderCountByValue.get(genderOption) !== undefined ? ` (${genderCountByValue.get(genderOption)})` : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="employees-filter-item">
                <label htmlFor="affiliate-filter">
                  {t('filter_label_affiliate')}
                  <span className="employees-filter-badge">доступно {employeesAvailableCounts.affiliate}</span>
                </label>
                <MultiSelect
                  id="affiliate-filter"
                  className="employees-multi-trigger"
                  values={toMultiValues(filters.affiliateType)}
                  onChange={(values) => handleFilterChange('affiliateType', fromMultiValues(values))}
                  allLabel={t('filter_option_all')}
                  searchable
                  options={allAffiliateTypes.map((affiliateOption) => ({
                    value: affiliateOption,
                    label:
                      (affiliateOption === 'staff'
                        ? t('affiliate_staff')
                        : affiliateOption === 'external'
                          ? t('affiliate_external')
                          : affiliateOption) +
                      (affiliateCountByValue.get(affiliateOption) !== undefined
                        ? ` (${affiliateCountByValue.get(affiliateOption)})`
                        : ''),
                  }))}
                />
              </div>

              <div className="employees-filter-item">
                <label htmlFor="citizenship-filter">
                  {t('filter_label_citizenship')}
                  <span className="employees-filter-badge">доступно {employeesAvailableCounts.citizenship}</span>
                </label>
                <Select
                  id="citizenship-filter"
                  value={filters.citizenship}
                  onChange={(e) => handleFilterChange('citizenship', e.target.value as CitizenshipType)}
                >
                  <option value="all">{t('filter_option_not_selected')}</option>
                  {allCitizenships.map((citizenshipOption) => (
                    <option key={citizenshipOption} value={citizenshipOption}>
                      {citizenshipOption === 'resident'
                        ? t('citizenship_resident')
                        : citizenshipOption === 'non-resident'
                          ? t('citizenship_nonresident')
                          : citizenshipOption}
                      {citizenshipCountByValue.get(citizenshipOption) !== undefined ? ` (${citizenshipCountByValue.get(citizenshipOption)})` : ''}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="employees-filter-item">
                <label htmlFor="regionId">
                  {t('employee_col_region')}
                  <span className="employees-filter-badge">доступно {employeesAvailableCounts.region}</span>
                </label>
                <Select
                  id="regionId"
                  value={filters.regionId}
                  onChange={(e) => handleFilterChange('regionId', e.target.value as RegionId | 'all')}
                >
                  <option value="all">{t('filter_option_all_regions')}</option>
                  {regions.map((region) => (
                    <option key={region.id} value={region.id}>
                      {region.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          <div className="employees-filter-block">
            <div className="employees-filter-title">{t('filter_section_activity')}</div>
            <div className="employees-filters-grid">
              <div className="employees-filter-item">
                <label htmlFor="degree-filter">
                  {t('filter_label_degree')}
                  <span className="employees-filter-badge">доступно {employeesAvailableCounts.degree}</span>
                </label>
                <Select
                  id="degree-filter"
                  value={filters.degree}
                  onChange={(e) => handleFilterChange('degree', e.target.value as DegreeType)}
                >
                  <option value="all">{t('filter_option_all_degrees')}</option>
                  {allDegrees.map((degreeOption) => (
                    <option key={degreeOption} value={degreeOption}>
                      {degreeOption === 'none' ? degreeOption : translateDegree(degreeOption, i18n.language)}
                      {degreeCountByValue.get(degreeOption) !== undefined ? ` (${degreeCountByValue.get(degreeOption)})` : ''}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="employees-filter-item">
                <label htmlFor="project-role-filter">
                  {t('filter_label_project_role')}
                  <span className="employees-filter-badge">доступно {employeesAvailableCounts.projectRole}</span>
                </label>
                <Select
                  id="project-role-filter"
                  value={filters.projectRole}
                  onChange={(e) => handleFilterChange('projectRole', e.target.value)}
                >
                  <option value="all">{t('filter_option_all_roles')}</option>
                  {allProjectRoles.map((role) => (
                    <option key={role} value={role}>
                      {projectRoleLabel(role)}
                      {projectRoleCountByValue.get(role) !== undefined ? ` (${projectRoleCountByValue.get(role)})` : ''}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          <div className="employees-filter-block">

            <div className="employees-filter-title">{t('filter_section_research_codes')}</div>
            <div className="employees-filters-grid">
              <div className="employees-filter-item">

                <label htmlFor="mrnti">
                  {t('filter_label_mrnti_level1')}
                  <span className="employees-filter-badge">доступно {employeesAvailableCounts.mrnti}</span>
                </label>
                <MultiSelect
                  id="mrnti"
                  className="employees-multi-trigger"
                  values={mrntiLevel1}
                  onChange={(values) => handleMrntiChange(1, values)}
                  allLabel={t('filter_option_all_codes')}
                  options={toMrntiOptions(mrntiLevelOptions.level1)}
                />
              </div>
              <div className="employees-filter-item">
                <label htmlFor="mrnti2">
                  {t('filter_label_mrnti_level2')}
                  {mrntiLevel1.length > 0 && (
                    <span className="employees-filter-badge">доступно {employeesAvailableCounts.mrnti2}</span>
                  )}
                </label>
                <MultiSelect
                  id="mrnti2"
                  className="employees-multi-trigger"
                  values={mrntiLevel2}
                  onChange={(values) => handleMrntiChange(2, values)}
                  allLabel={mrntiLevel1.length > 0 ? t('filter_option_all_codes') : t('filter_mrnti_pick_parent')}
                  options={toMrntiOptions(mrntiLevelOptions.level2)}
                  disabled={mrntiLevel1.length === 0}
                  searchable
                />
              </div>
              <div className="employees-filter-item">
                <label htmlFor="mrnti3">
                  {t('filter_label_mrnti_level3')}
                  {mrntiLevel2.length > 0 && (
                    <span className="employees-filter-badge">доступно {employeesAvailableCounts.mrnti3}</span>
                  )}
                </label>
                <MultiSelect
                  id="mrnti3"
                  className="employees-multi-trigger"
                  values={mrntiLevel3}
                  onChange={(values) => handleMrntiChange(3, values)}
                  allLabel={mrntiLevel2.length > 0 ? t('filter_option_all_codes') : t('filter_mrnti_pick_parent')}
                  options={toMrntiOptions(mrntiLevelOptions.level3)}
                  disabled={mrntiLevel2.length === 0}
                  searchable
                />
              </div>
            </div>
          </div>

         {/* Блок "Метрики" (возраст, индекс Хирша) временно скрыт по просьбе — логика и стейт фильтров сохранены, не удалены.
         <div className="employees-filter-block">

            <div className="employees-filter-title">{t('filter_section_metrics')}</div>
            <div className="employees-filter-item employees-filter-item--vertical">

              <label>{t('filter_label_age_years')}</label>
              <div className="employees-age-range">
                <input
                  type="number"
                  min={MIN_AGE_LIMIT}
                  max={MAX_AGE_LIMIT}
                  value={filters.minAge.toString()}
                  onChange={(e) => handleAgeChange('minAge', e.target.value)}
                />
                <span>—</span>
                <input
                  type="number"
                  min={MIN_AGE_LIMIT}
                  max={MAX_AGE_LIMIT}
                  value={filters.maxAge.toString()}
                  onChange={(e) => handleAgeChange('maxAge', e.target.value)}
                />
              </div>
            </div>

            <div className="employees-filter-item">

              <label htmlFor="h-index-filter">
                {t('filter_label_hindex')}
                <span className="employees-filter-badge">доступно {employeesAvailableCounts.hIndex}</span>
              </label>
              <Select
                id="h-index-filter"
                value={filters.hIndexGroup}
                onChange={(e) => handleFilterChange('hIndexGroup', e.target.value as HIndexGroup)}
              >
                <option value="all">{t('filter_option_all_values')}</option>
                {allHIndexGroups.map((hIndexGroupOption) => (
                  <option key={hIndexGroupOption} value={hIndexGroupOption}>
                    {hIndexGroupOption === '10+' ? t('hindex_10_plus') : hIndexGroupOption.replace('-', ' - ')}
                    {hIndexGroupCountByValue.get(hIndexGroupOption) !== undefined ? ` (${hIndexGroupCountByValue.get(hIndexGroupOption)})` : ''}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          */}

          <div className="employees-filter-actions">
            <button type="button" className="employees-primary-button" onClick={applyFilters}>
              Применить
            </button>

            <button type="button" className="employees-header-button employees-reset-button" onClick={resetFilters}>
              {t('button_reset_filters')}
            </button>
          </div>
        </aside>
<main className="employees-main">
          <section className="employees-table-section">
            {!can('view_full') && <PreviewNotice total={pageMeta.total} />}
            <div className="employees-sort-bar">
              <label htmlFor="employees-sort">{t('employees_sort_label')}</label>
              <Select
                id="employees-sort"
                value={appliedFilters.sort}
                onChange={(event) => handleServerSortChange(event.target.value as EmployeeSort)}
              >
                <option value="hindex_desc">{t('employees_sort_hindex_desc')}</option>
                <option value="hindex_asc">{t('employees_sort_hindex_asc')}</option>
                <option value="name_asc">{t('employees_sort_name_asc')}</option>
                <option value="name_desc">{t('employees_sort_name_desc')}</option>
              </Select>
            </div>
            <DualScroll className="employee-table-container">
              <table className="employee-table" style={{ minWidth: activeColumns.length * EMPLOYEE_COLUMN_MIN_WIDTH }}>
                <thead>
                  <tr>
                    {activeColumns.map((column) => {
                      if (column.sortKey) {
                        const isAgeColumn = column.sortKey === 'age';
                        const sortKey = isAgeColumn ? 'birthYear' : column.sortKey;
                        const headerState =
                          column.key === 'name' || column.key === 'hIndexScopus'
                            ? serverSortState(column.key)
                            : sort.key === sortKey ? sort.direction : undefined;
                        return (
                          <th
                            key={column.key}
                            onClick={() =>
                              handleSortChange((isAgeColumn ? 'age' : column.sortKey) as keyof Employee | 'age')
                            }
                            className={`employee-th employee-th--${column.key}${headerState ? ` ${headerState}` : ''}`}
                          >
                            {column.label}
                            <ArrowUpDown size={14} />
                          </th>
                        );
                      }

                      return (
                        <th key={column.key} className={`employee-th employee-th--${column.key}`}>
                          {column.label}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {isRefreshing
                    ? Array.from({ length: tableSkeletonRows }).map((_, rowIndex) => (
                        <tr key={`employees-skeleton-${rowIndex}`} className="employees-skeleton-row">
                          {activeColumns.map((column) => (
                            <td
                              key={`employees-skeleton-${rowIndex}-${column.key}`}
                              className={`employee-cell employee-cell--${column.key}`}
                            >
                              <span className="employees-skeleton-cell" aria-hidden="true" />
                            </td>
                          ))}
                        </tr>
                      ))
                    : filteredEmployees.map((employee) => (
                        <tr key={employee.id}>
                          {activeColumns.map((column) => (
                            <td
                              key={`${employee.id}-${column.key}`}
                              className={`employee-cell employee-cell--${column.key}`}
                            >
                              {renderEmployeeCell(column.key, employee)}
                            </td>
                          ))}
                        </tr>
                      ))}
                </tbody>
              </table>

              {!isRefreshing && filteredEmployees.length === 0 && (
                <div className="no-results">{t('employees_not_found')}</div>
              )}
            </DualScroll>
            <p className="employees-summary">
              {t('show_employees_summary')}{filteredEmployees.length} {t('from_total_summary')}{pageMeta.total}
            </p>
            <Pagination
              page={pageMeta.page}
              totalPages={totalPages}
              onChange={setCurrentPage}
              disabled={isLoading}
            />
          </section>
        </main>
      </div>
      )}
    </div>
  );
};

export default EmployeesPage;
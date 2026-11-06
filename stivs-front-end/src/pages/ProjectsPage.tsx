import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Search, ArrowUpDown, SlidersHorizontal, ChevronDown } from 'lucide-react';
import { useLocalRegionSelection } from '../hooks/useLocalRegionSelection';
import type { RegionId } from '../context/RegionContext';
import { useTranslation } from 'react-i18next';
import './ProjectsPage.css';
import { mapRegionToId, projectsApi } from '../api/services';
import type { BackendProject } from '../api/types';
import { useProjectsData } from '../hooks/useProjectsData';
import PageLoader from '../components/PageLoader/PageLoader';
import PreviewNotice from '../components/Access/PreviewNotice';
import { useAccess } from '../context/AccessContext';
import { ApiError } from '../api/client';
import Pagination from '../components/Pagination/Pagination';
import PeriodRangeFilter from '../components/PeriodRangeFilter/PeriodRangeFilter';
import MultiSelect from '../components/MultiSelect/MultiSelect';
import { fromMultiValues, toMultiValues } from '../utils/multiValue';
import DualScroll from '../components/DualScroll/DualScroll';
import { exportPdfReport } from '../utils/exportPdfReport';
import { translatePriority, translateProjectTitle } from '../utils/dataTranslations';
import Select from '../components/Select/Select';

type ProjectStatus = 'active' | 'completed' | 'suspended' | 'draft';
type TrlLevel = 3 | 4 | 5 | 6 | 7 | 8 | 9;
// Whole-list sort done by the backend (the "Сортировка" select, as on the Employees page).
type ProjectSort = 'amount_desc' | 'amount_asc' | 'title_asc' | 'title_desc' | 'year_desc' | 'year_asc';
const PROJECT_SORTS: ProjectSort[] = ['amount_desc', 'amount_asc', 'title_asc', 'title_desc', 'year_desc', 'year_asc'];
type DropdownFilterKey = 'irn' | 'financingType' | 'applicant' | 'customer' | 'mrnti';

interface Project {
	id: string;
	irn: string;
	title: string;
	excelData?: Record<string, unknown>;
	applicant: string;
	supervisor: string;
	priority: string;
	contest: string;
	financingType: string;
	financingTotal: number;
	regionId: RegionId;
	customer: string;
	mrnti: string;
	status: ProjectStatus;
	trl: TrlLevel;
	startYear: number;
	endYear: number;
}

const YEAR_RANGE = { min: 2022, max: 2028 } as const;
const PAGE_LIMIT = 20;
const DEFAULT_FILTERS: FilterState = {
	search: '',
	startYear: YEAR_RANGE.min,
	endYear: YEAR_RANGE.max,
	irn: 'all',
	financingType: 'all',
	priority: 'all',
	contest: 'all',
	applicant: 'all',
	customer: 'all',
	mrnti: 'all',
	status: 'all',
	trl: 'all',
	keywords: '',
	sort: 'amount_desc',
};

type ColumnKey =
	| 'irn'
	| 'title'
	| 'applicant'
	| 'priority'
	| 'financingType'
	| 'financingTotal'
	| 'region'
	| 'status'
	| 'period';

interface ColumnDefinition {
	key: ColumnKey;
	label: string;
	sortKey?: keyof Project;
}

interface OptionItem {
	value: string;
	label: string;
}

interface SearchableSelectProps {
	id: string;
	label: string;
	placeholder: string;
	options: OptionItem[];
	value: string;
	isOpen: boolean;
	searchValue: string;
	onToggle: () => void;
	onSelect: (value: string) => void;
	onSearchChange: (value: string) => void;
	setRef: (node: HTMLDivElement | null) => void;
}

const dropdownKeys: DropdownFilterKey[] = ['irn', 'financingType', 'applicant', 'customer', 'mrnti'];

const SearchableSelect: React.FC<SearchableSelectProps> = ({
	id,
	label,
	placeholder,
	options,
	value,
	isOpen,
	searchValue,
	onToggle,
	onSelect,
	onSearchChange,
	setRef,
}) => {
	const normalizedSearch = searchValue.trim().toLowerCase();
	const filteredOptions = useMemo(() => {
		if (!isOpen) {
			return [] as OptionItem[];
		}

		const matched = normalizedSearch.length === 0
			? options
			: options.filter((option) => option.label.toLowerCase().includes(normalizedSearch));

		const maxVisible = normalizedSearch.length === 0 ? 250 : 500;
		return matched.slice(0, maxVisible);
	}, [isOpen, normalizedSearch, options]);
	const isTrimmed = isOpen && normalizedSearch.length === 0 && options.length > filteredOptions.length;
	const activeOption = options.find((option) => option.value === value);
	const selectClassName = `projects-select${isOpen ? ' projects-select--open' : ''}`;
	const valueClassName = `projects-select-value${value === 'all' ? ' projects-select-value--placeholder' : ''}`;

	return (
		<div className={selectClassName} ref={setRef}>
			<button
				type="button"
				className="projects-select-trigger"
				onClick={onToggle}
				aria-haspopup="listbox"
				aria-expanded={isOpen}
				id={id}
			>
				<span className={valueClassName}>{activeOption?.label ?? placeholder}</span>
				<ChevronDown size={16} />
			</button>
				{isOpen && (
					<div className="projects-select-dropdown" role="listbox" aria-labelledby={id}>
					<div className="projects-select-search">
						<Search size={14} />
						<input
							type="text"
							value={searchValue}
							onChange={(event) => onSearchChange(event.target.value)}
							placeholder={`Поиск по ${label.toLowerCase()}`}
						/>
					</div>
					<ul className="projects-select-options">
						{filteredOptions.length === 0 ? (
							<li className="projects-select-empty">Ничего не найдено</li>
						) : (
							filteredOptions.map((option) => (
								<li key={option.value}>
									<button
										type="button"
										className={`projects-select-option${option.value === value ? ' projects-select-option--active' : ''}`}
										onClick={() => onSelect(option.value)}
									>
										{option.label}
									</button>
								</li>
							))
						)}
						{isTrimmed && (
							<li className="projects-select-empty">Показаны первые {filteredOptions.length} значений. Уточните поиск.</li>
						)}
					</ul>
				</div>
			)}
		</div>
	);
};

// Priority, contest, applicant and MRNTI are multi-select: their values are joined by "||".
interface FilterState {
	search: string;
	startYear: number;
	endYear: number;
	irn: string;
	financingType: string;
	priority: string;
	contest: string;
	applicant: string;
	customer: string;
	mrnti: string;
	status: string;
	trl: TrlLevel | 'all';
	keywords: string;
	sort: ProjectSort;
}

interface SortState {
	key: keyof Project | '';
	direction: 'asc' | 'desc' | '';
}

const formatCurrency = (value: number): string =>
	new Intl.NumberFormat('ru-RU', {
		style: 'currency',
		currency: 'KZT',
		maximumFractionDigits: 0,
	}).format(value);

const toProjectStatus = (value: string): ProjectStatus => {
	if (value === 'active') {
		return 'active';
	}
	if (value === 'completed') {
		return 'completed';
	}
	if (value === 'suspended') {
		return 'suspended';
	}
	return 'draft';
};

const toProject = (item: BackendProject): Project => {
	const startYear =
		item.startYear ?? (item.startDate ? new Date(item.startDate).getFullYear() : YEAR_RANGE.min);
	const endYear = item.endYear ?? (item.endDate ? new Date(item.endDate).getFullYear() : YEAR_RANGE.max);

	return {
		id: item.id,
		irn: item.id.toUpperCase(),
		title: item.title,
		excelData: item.excelData,
		applicant: item.lead || '—',
		supervisor: item.lead || '—',
		priority: item.priority || '—',
		contest: item.contest || '—',
		financingType: item.financingType || '—',
		financingTotal: item.budget,
		regionId: mapRegionToId(item.region) as RegionId,
		customer: item.customer || '—',
		mrnti: item.mrnti || '—',
		status: toProjectStatus(item.status),
		trl: (item.trl && item.trl >= 3 && item.trl <= 9 ? item.trl : 4) as TrlLevel,
		startYear: Number.isFinite(startYear) ? startYear : YEAR_RANGE.min,
		endYear: Number.isFinite(endYear) ? endYear : YEAR_RANGE.max,
	};
};

const ProjectsPage: React.FC = () => {
	const { t, i18n } = useTranslation();
	const { selectedRegionId, setSelectedRegionId, regions } = useLocalRegionSelection();
	
	// Динамические переводы
	const priorityLabels = useMemo<Record<string, string>>(
		() => ({
			health: t('projects_priority_health'),
			economy: t('projects_priority_economy'),
			ecology: t('projects_priority_ecology'),
			energy: t('projects_priority_energy'),
			transport: t('projects_priority_transport'),
			ai: t('projects_priority_ai'),
		}),
		[t],
	);

	const financingLabels = useMemo<Record<string, string>>(
		() => ({
			grant: t('projects_financing_grant'),
			program: t('projects_financing_program'),
			contract: t('projects_financing_contract'),
		}),
		[t],
	);

	// Данные из БД приходят как "Грантовое финансирование" / "Программно-целевое финансирование" —
	// в фильтре и таблице показываем короткую форму (Грантовое / Программно-целевое / Коммерциализация РННТД).
	const formatFinancingType = (value: string): string => {
		if (financingLabels[value]) {
			return financingLabels[value];
		}
		return value.replace(/\s*финансирование\s*$/i, '').trim() || value;
	};

	const statusLabels = useMemo<Record<string, string>>(
		() => ({
			active: t('projects_status_active'),
			completed: t('projects_status_completed'),
			suspended: t('projects_status_suspended'),
			draft: t('projects_status_draft'),
		}),
		[t],
	);
	
	const columnLabels = useMemo(
		() => ({
			irn: t('projects_column_irn'),
			title: t('projects_column_title'),
			applicant: t('projects_column_applicant'),
			priority: t('projects_column_priority'),
			financingType: t('projects_column_financing_type'),
			financingTotal: t('projects_column_amount'),
			region: t('projects_column_region'),
			status: t('projects_column_status'),
			period: t('projects_column_period'),
		}),
		[t],
	);
	
	const columnDefinitionsLocal: ColumnDefinition[] = useMemo(
		() => [
			{ key: 'irn', label: columnLabels.irn, sortKey: 'irn' },
			{ key: 'title', label: columnLabels.title, sortKey: 'title' },
			{ key: 'applicant', label: columnLabels.applicant, sortKey: 'applicant' },
			{ key: 'priority', label: columnLabels.priority },
			{ key: 'financingType', label: columnLabels.financingType },
			{ key: 'financingTotal', label: columnLabels.financingTotal, sortKey: 'financingTotal' },
			{ key: 'region', label: columnLabels.region },
			{ key: 'period', label: columnLabels.period },
		],
		[columnLabels],
	);
	
	const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
	const [appliedFilters, setAppliedFilters] = useState<FilterState>(DEFAULT_FILTERS);
	const [sort, setSort] = useState<SortState>({ key: '', direction: '' });
	const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>(() =>
		columnDefinitionsLocal.reduce(
			(acc, column) => ({
				...acc,
				[column.key]: true,
			}),
			{} as Record<ColumnKey, boolean>,
		),
	);
	const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false);
	const [isExporting, setIsExporting] = useState(false);
	const [exportError, setExportError] = useState<string | null>(null);
	const { level, can } = useAccess();
	const exportHint = level === 'PREVIEW' ? 'Войдите в систему, чтобы выгружать отчёты' : 'Экспорт доступен верифицированным юридическим лицам';
	const [currentPage, setCurrentPage] = useState(1);
	const columnPickerRef = useRef<HTMLDivElement | null>(null);
	const [openDropdown, setOpenDropdown] = useState<DropdownFilterKey | null>(null);
	const [dropdownSearch, setDropdownSearch] = useState<Record<DropdownFilterKey, string>>(() =>
		dropdownKeys.reduce((acc, key) => {
			acc[key] = '';
			return acc;
		}, {} as Record<DropdownFilterKey, string>),
	);
	const dropdownRefs = useRef<Partial<Record<DropdownFilterKey, HTMLDivElement | null>>>({});
	const regionNameById = useMemo(() => {
		const map: Record<string, string> = {};
		regions.forEach((region) => {
			map[region.id] = region.name;
		});
		return map;
	}, [regions]);

	const {
		projectsData,
		isLoading,
		hasLoaded,
		loadError,
		projectFilters,
		projectFiltersMeta,
		pageMeta,
	} = useProjectsData({
		filters: appliedFilters,
		debouncedSearch: appliedFilters.search,
		selectedRegionId,
		regionNameById,
		currentPage,
		pageLimit: PAGE_LIMIT,
		fallbackItems: [],
		mapItem: toProject,
	});

	const irnOptions = useMemo(
		() => ['all', ...(projectFilters?.irn.length ? projectFilters.irn : [...new Set(projectsData.map((item) => item.irn))])],
		[projectFilters?.irn, projectsData],
	);
	const financingTypeOptions = useMemo(
		() => ['all', ...(projectFilters?.financingType.length ? projectFilters.financingType : ['grant', 'program', 'contract'])],
		[projectFilters?.financingType],
	);
	const priorityOptions = useMemo(
		() => ['all', ...(projectFilters?.priority.length ? projectFilters.priority : Object.keys(priorityLabels))],
		[priorityLabels, projectFilters?.priority],
	);
	const contestOptions = useMemo(
		() => ['all', ...(projectFilters?.contest.length ? projectFilters.contest : [...new Set(projectsData.map((item) => item.contest))])],
		[projectFilters?.contest, projectsData],
	);
	const applicantOptions = useMemo(
		() => ['all', ...(projectFilters?.applicant.length ? projectFilters.applicant : [...new Set(projectsData.map((item) => item.applicant))])],
		[projectFilters?.applicant, projectsData],
	);
	const customerOptions = useMemo(
		() => ['all', ...(projectFilters?.customer.length ? projectFilters.customer : [...new Set(projectsData.map((item) => item.customer))])],
		[projectFilters?.customer, projectsData],
	);
	const mrntiOptions = useMemo(
		() => ['all', ...(projectFilters?.mrnti.length ? projectFilters.mrnti : [...new Set(projectsData.map((item) => item.mrnti))])],
		[projectFilters?.mrnti, projectsData],
	);
	const statusOptions = useMemo(() => {
		const backendStatuses = projectFilters?.status.length ? projectFilters.status : Object.keys(statusLabels);
		return ['all', ...new Set(backendStatuses)];
	}, [projectFilters?.status, statusLabels]);
	const hasRealTrlData = Boolean(projectFilters?.trl.length);
	const trlOptions = useMemo<(TrlLevel | 'all')[]>(() => {
		if (projectFilters?.trl.length) {
			const parsed = projectFilters.trl
				.map((value) => Number(String(value).replace(/[^\d]/g, '')))
				.filter((value) => value >= 3 && value <= 9) as TrlLevel[];
			return ['all', ...new Set(parsed)];
		}
		return ['all'];
	}, [projectFilters?.trl]);
	const dropdownOptions = useMemo<Record<DropdownFilterKey, OptionItem[]>>(() => {
		const toCountMap = (countList?: Array<{ value: string; count: number }>): Map<string, number> =>
			new Map((countList ?? []).map((item) => [item.value, item.count]));

		const irnCountMap = toCountMap(projectFiltersMeta?.irn);
		const applicantCountMap = toCountMap(projectFiltersMeta?.applicant);
		const mrntiCountMap = toCountMap(projectFiltersMeta?.mrnti);
		const financingTypeCountMap = toCountMap(projectFiltersMeta?.financingType);

		const withCount = (value: string, label: string, countMap?: Map<string, number>): string => {
			const count = countMap?.get(value);
			return count !== undefined ? `${label} (${count})` : label;
		};

		const buildOptions = (
			options: string[],
			allLabel: string,
			countMap?: Map<string, number>,
			labelResolver: (value: string) => string = (value) => value,
		): OptionItem[] =>
			options.map((value) => ({
				value,
				label: value === 'all' ? allLabel : withCount(value, labelResolver(value), countMap),
			}));

		return {
			irn: buildOptions(irnOptions, t('projects_filter_irn'), irnCountMap),
			applicant: buildOptions(applicantOptions, t('projects_filter_applicant'), applicantCountMap),
			customer: buildOptions(customerOptions, t('projects_filter_customer')),
			mrnti: buildOptions(mrntiOptions, t('projects_filter_mrnti'), mrntiCountMap),
			financingType: buildOptions(
				financingTypeOptions,
				t('projects_filter_financing_type'),
				financingTypeCountMap,
				formatFinancingType,
			),
		};
	}, [applicantOptions, customerOptions, financingLabels, financingTypeOptions, irnOptions, mrntiOptions, projectFiltersMeta, t]);
	const projectAvailableCounts = useMemo(
		() => ({
			region: regions.length,
			irn: Math.max(irnOptions.length - 1, 0),
			financingType: Math.max(dropdownOptions.financingType.length - 1, 0),
			priority: Math.max(priorityOptions.length - 1, 0),
			contest: Math.max(contestOptions.length - 1, 0),
			applicant: Math.max(applicantOptions.length - 1, 0),
			customer: Math.max(customerOptions.length - 1, 0),
			mrnti: Math.max(mrntiOptions.length - 1, 0),
			status: Math.max(statusOptions.length - 1, 0),
			trl: trlOptions.filter((option) => option !== 'all').length,
		}),
		[
			regions.length,
			irnOptions.length,
			dropdownOptions.financingType.length,
			priorityOptions.length,
			contestOptions.length,
			applicantOptions.length,
			customerOptions.length,
			mrntiOptions.length,
			statusOptions.length,
			trlOptions,
		],
	);

	const activeColumns = useMemo(
		() => columnDefinitionsLocal.filter((column) => visibleColumns[column.key]),
		[visibleColumns, columnDefinitionsLocal],
	);

	const handleServerSortChange = (sortValue: ProjectSort) => {
		setFilters((prev) => ({ ...prev, sort: sortValue }));
		setAppliedFilters((prev) => ({ ...prev, sort: sortValue }));
		setSort({ key: '', direction: '' });
		setCurrentPage(1);
	};

	// Title and amount sort the whole list on the backend; other columns sort the current page.
	const serverSortColumns: Partial<Record<keyof Project, ['asc' | 'desc', ProjectSort, ProjectSort]>> = {
		title: ['asc', 'title_asc', 'title_desc'],
		financingTotal: ['desc', 'amount_desc', 'amount_asc'],
	};

	const serverSortState = (key: keyof Project): 'asc' | 'desc' | undefined => {
		const entry = serverSortColumns[key];
		if (!entry || sort.key) {
			return undefined;
		}
		const [, first, second] = entry;
		if (appliedFilters.sort === first) {
			return first.endsWith('asc') ? 'asc' : 'desc';
		}
		if (appliedFilters.sort === second) {
			return second.endsWith('asc') ? 'asc' : 'desc';
		}
		return undefined;
	};

	const handleSort = (key: keyof Project) => {
		const serverEntry = serverSortColumns[key];
		if (serverEntry) {
			const [, first, second] = serverEntry;
			handleServerSortChange(appliedFilters.sort === first ? second : first);
			return;
		}
		setSort((prev) => {
			if (prev.key === key) {
				const direction = prev.direction === 'asc' ? 'desc' : 'asc';
				return { key, direction };
			}
			return { key, direction: 'asc' };
		});
	};

	const toggleColumn = (columnKey: ColumnKey) => {
		setVisibleColumns((prev) => {
			const currentlyVisible = Object.values(prev).filter(Boolean).length;
			const nextValue = !prev[columnKey];
			if (!nextValue && currentlyVisible === 1) {
				return prev;
			}
			return { ...prev, [columnKey]: nextValue };
		});
	};

	useEffect(() => {
		if (!isColumnPickerOpen) {
			return;
		}

		const handleClick = (event: MouseEvent) => {
			if (columnPickerRef.current && !columnPickerRef.current.contains(event.target as Node)) {
				setIsColumnPickerOpen(false);
			}
		};

		document.addEventListener('mousedown', handleClick);
		return () => document.removeEventListener('mousedown', handleClick);
	}, [isColumnPickerOpen]);

	useEffect(() => {
		setCurrentPage(1);
	}, [appliedFilters, selectedRegionId]);

	useEffect(() => {
		if (pageMeta.totalPages > 0 && currentPage > pageMeta.totalPages) {
			setCurrentPage(pageMeta.totalPages);
		}
	}, [currentPage, pageMeta.totalPages]);

	useEffect(() => {
		if (!openDropdown) {
			return;
		}

		const handleClickOutside = (event: MouseEvent) => {
			const dropdownNode = dropdownRefs.current[openDropdown];
			if (dropdownNode && !dropdownNode.contains(event.target as Node)) {
				setOpenDropdown(null);
			}
		};

		document.addEventListener('mousedown', handleClickOutside);
		return () => document.removeEventListener('mousedown', handleClickOutside);
	}, [openDropdown]);

	useEffect(() => {
		const handleEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				setOpenDropdown(null);
			}
		};

		window.addEventListener('keydown', handleEscape);
		return () => window.removeEventListener('keydown', handleEscape);
	}, []);

	const renderCompactText = (value: string, className = 'projects-cell-ellipsis') => (
		<span className={className} title={value}>
			{value}
		</span>
	);

	const renderCellContent = (columnKey: ColumnKey, project: Project): React.ReactNode => {
		switch (columnKey) {
			case 'irn':
				return renderCompactText(project.irn);
			case 'title':
				return renderCompactText(translateProjectTitle(project.title, project.excelData, i18n.language));
			case 'applicant':
				return renderCompactText(project.applicant);
			case 'priority':
				return renderCompactText(translatePriority(project.priority, i18n.language));
			case 'financingType':
				return renderCompactText(formatFinancingType(project.financingType));
			case 'financingTotal':
				return formatCurrency(project.financingTotal);
			case 'region':
				return renderCompactText(regionNameById[project.regionId] ?? '—');
			case 'status':
				return renderCompactText(statusLabels[project.status] ?? project.status);
			case 'period':
				return `${project.startYear}-${project.endYear}`;
			default:
				return null;
		}
	};

	const getCellText = (columnKey: ColumnKey, project: Project): string => {
		switch (columnKey) {
			case 'irn':
				return project.irn;
			case 'title':
				return translateProjectTitle(project.title, project.excelData, i18n.language);
			case 'applicant':
				return project.applicant;
			case 'priority':
				return translatePriority(project.priority, i18n.language);
			case 'financingType':
				return formatFinancingType(project.financingType);
			case 'financingTotal':
				return formatCurrency(project.financingTotal);
			case 'region':
				return regionNameById[project.regionId] ?? '—';
			case 'status':
				return statusLabels[project.status] ?? project.status;
			case 'period':
				return `${project.startYear}-${project.endYear}`;
			default:
				return '';
		}
	};

	const handleExportReport = async () => {
		if (isExporting) {
			return;
		}

		setIsExporting(true);
		setExportError(null);
		try {
			// The backend enforces the bulk-export limit and rights; the whole filtered set is requested.
			const exportLimit = Math.max(pageMeta.total, 1);
			const response = await projectsApi.list({
				irn: appliedFilters.irn === 'all' ? undefined : appliedFilters.irn,
				q: appliedFilters.search || undefined,
				region: selectedRegionId === 'national' ? undefined : (regionNameById[selectedRegionId] ?? undefined),
				financingType: appliedFilters.financingType === 'all' ? undefined : appliedFilters.financingType,
				priority: appliedFilters.priority === 'all' ? undefined : appliedFilters.priority,
				applicant: appliedFilters.applicant === 'all' ? undefined : appliedFilters.applicant,
				status: appliedFilters.status === 'all' ? undefined : appliedFilters.status,
				contest: appliedFilters.contest === 'all' ? undefined : appliedFilters.contest,
				customer: appliedFilters.customer === 'all' ? undefined : appliedFilters.customer,
				mrnti: appliedFilters.mrnti === 'all' ? undefined : appliedFilters.mrnti,
				trl: appliedFilters.trl === 'all' ? undefined : appliedFilters.trl,
				startYear: appliedFilters.startYear,
				endYear: appliedFilters.endYear,
				keywords: appliedFilters.keywords.trim() || undefined,
				sort: appliedFilters.sort,
				page: 1,
				limit: exportLimit,
				export: 'pdf',
			});

			const exportedProjects = response.items.map(toProject);
			const regionLabel =
				selectedRegionId === 'national'
					? t('projects_filter_region_all')
					: (regionNameById[selectedRegionId] ?? t('projects_filter_region_all'));

			await exportPdfReport({
				title: 'Отчёт по проектам',
				fileNamePrefix: 'projects-report',
				subtitleLines: [
					`Регион: ${regionLabel}`,
					`Период: ${appliedFilters.startYear}–${appliedFilters.endYear}`,
					`Найдено проектов: ${response.meta.total}`,
					`Сформировано: ${new Date().toLocaleString('ru-RU')}`,
				],
				columns: activeColumns.map((column) => ({ key: column.key, label: column.label })),
				rows: exportedProjects.map((project) => activeColumns.map((column) => getCellText(column.key, project))),
			});
		} catch (error) {
			setExportError(error instanceof ApiError ? error.message : 'Не удалось сформировать отчёт');
			console.error('Не удалось сформировать отчёт по проектам', error);
		} finally {
			setIsExporting(false);
		}
	};

	// The period applies right away (like Scopus), without the sidebar "Применить" button.
	const handlePeriodApply = (startYear: number, endYear: number) => {
		setFilters((prev) => ({ ...prev, startYear, endYear }));
		setAppliedFilters((prev) => ({ ...prev, startYear, endYear }));
	};

	const handleFilterChange = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
		setFilters((prev) => ({ ...prev, [key]: value }));
	};

	const setDropdownRef = (key: DropdownFilterKey, node: HTMLDivElement | null) => {
		if (node) {
			dropdownRefs.current[key] = node;
		} else {
			delete dropdownRefs.current[key];
		}
	};

	const handleDropdownToggle = (key: DropdownFilterKey) => {
		setOpenDropdown((prev) => {
			const next = prev === key ? null : key;
			if (next) {
				setDropdownSearch((prevSearch) => ({ ...prevSearch, [key]: '' }));
			}
			return next;
		});
	};

	const handleDropdownSelect = (key: DropdownFilterKey, value: string) => {
		switch (key) {
			case 'financingType':
				handleFilterChange('financingType', value as FilterState['financingType']);
				break;
			case 'irn':
				handleFilterChange('irn', value);
				break;
			case 'applicant':
				handleFilterChange('applicant', value);
				break;
			case 'customer':
				handleFilterChange('customer', value);
				break;
			case 'mrnti':
			default:
				handleFilterChange('mrnti', value);
				break;
		}
		setOpenDropdown(null);
	};

	const handleDropdownSearchChange = (key: DropdownFilterKey, value: string) => {
		setDropdownSearch((prev) => ({ ...prev, [key]: value }));
	};

	const resetFilters = () => {
		setFilters(DEFAULT_FILTERS);
		setAppliedFilters(DEFAULT_FILTERS);
		setSelectedRegionId('national');
	};

	const applyFilters = () => {
		setAppliedFilters(filters);
		setCurrentPage(1);
	};

	const visibleProjects = useMemo(() => {
		let list = [...projectsData];

		if (sort.key && sort.direction) {
			const key = sort.key;
			list = [...list].sort((a, b) => {
				const aValue = a[key];
				const bValue = b[key];

				if (typeof aValue === 'number' && typeof bValue === 'number') {
					return sort.direction === 'asc' ? aValue - bValue : bValue - aValue;
				}

				return sort.direction === 'asc'
					? String(aValue).localeCompare(String(bValue))
					: String(bValue).localeCompare(String(aValue));
			});
		}

		return list;
	}, [sort, projectsData]);

	const totalPages = Math.max(pageMeta.totalPages, 1);
	const isDataPending = !hasLoaded && isLoading;
	const isRefreshing = hasLoaded && isLoading;
	const tableSkeletonRows = 6;

	return (
		<div className="projects-page">
			<header className="projects-header">
				<div>
					<h1>{t('projects_page_header')}</h1>
					<p>{t('projects_found_count')}{pageMeta.total}</p>
					{loadError && <p className="projects-load-error">{loadError}</p>}
				</div>
				<div className="projects-header-actions">
				<button
					type="button"
					className="projects-header-button"
					onClick={handleExportReport}
					disabled={isExporting || !can('export_pdf')}
					title={can('export_pdf') ? undefined : exportHint}
				>
					<Download size={18} />
					{isExporting ? t('projects_export_report_pending') : t('projects_export_report')}
				</button>
				{!can('export_pdf') && <span className="access-export-hint">{exportHint}</span>}
				{exportError && <span className="access-export-error" role="alert">{exportError}</span>}
				</div>
			</header>

			<div className="projects-search-line">
				<div className="projects-search-toolbar">
				<div className="projects-search">
					<Search size={18} />
					<input
						type="text"
						placeholder={t('projects_search_placeholder')}
						value={filters.search}
							onChange={(event) => handleFilterChange('search', event.target.value)}
						/>
					</div>
					<button type="button" className="projects-primary-button" onClick={applyFilters}>
						Поиск
					</button>
					<div className="projects-column-picker" ref={columnPickerRef}>
					<button
						type="button"
						className="projects-column-button"
						onClick={() => setIsColumnPickerOpen((prev) => !prev)}
					>
						<SlidersHorizontal size={16} />
						<span>{t('projects_customize_columns')}</span>
					</button>
					{isColumnPickerOpen && (
						<div className="projects-column-list">
							{columnDefinitionsLocal.map((column) => (
									<label key={column.key} className="projects-column-option">
										<input
											type="checkbox"
											checked={visibleColumns[column.key]}
											onChange={() => toggleColumn(column.key)}
										/>
										<span>{column.label}</span>
									</label>
								))}
							</div>
						)}
					</div>
				</div>
			</div>

			{isDataPending ? (
				<PageLoader />
			) : (
			<div className="projects-content">
				<aside className="projects-sidebar">
					<div className="projects-filter-block">
						<div className="projects-filter-title">{t('projects_filter_region_title')}</div>
						<div className="projects-filter-item">
							<Select
								id="projects-region"
								value={selectedRegionId}
								onChange={(event) => setSelectedRegionId(event.target.value as RegionId)}
							>
								<option value="national">{t('projects_filter_region_label')}</option>
								{regions.map((region) => (
									<option key={region.id} value={region.id}>
										{region.name}
									</option>
								))}
							</Select>
						</div>
					</div>

					<div className="projects-filter-block">
						<div className="projects-filter-title">{t('projects_filter_period_title')}</div>
						<PeriodRangeFilter
							idPrefix="projects-period"
							min={YEAR_RANGE.min}
							max={YEAR_RANGE.max}
							startYear={appliedFilters.startYear}
							endYear={appliedFilters.endYear}
							onChange={handlePeriodApply}
						/>
					</div>

					<div className="projects-filter-block">
						<div className="projects-filter-title">{t('projects_filter_filters_title')}</div>
						<div className="projects-filters-grid">
							<div className="projects-filter-item">
								<label htmlFor="filter-keywords">{t('projects_label_keywords')}</label>
								<input
									id="filter-keywords"
									type="text"
									value={filters.keywords}
									placeholder={t('projects_placeholder_keywords')}
									title={t('projects_keywords_hint')}
									onChange={(event) => handleFilterChange('keywords', event.target.value)}
									onKeyDown={(event) => {
										if (event.key === 'Enter') {
											applyFilters();
										}
									}}
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-irn">
									{t('projects_label_irn')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.irn}</span>
								</label>
								<SearchableSelect
									id="filter-irn"
									label={t('projects_label_irn')}
									placeholder={t('projects_placeholder_irn')}
									options={dropdownOptions.irn}
									value={filters.irn}
									isOpen={openDropdown === 'irn'}
									searchValue={dropdownSearch.irn}
									onToggle={() => handleDropdownToggle('irn')}
									onSelect={(value) => handleDropdownSelect('irn', value)}
									onSearchChange={(value) => handleDropdownSearchChange('irn', value)}
									setRef={(node) => setDropdownRef('irn', node)}
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-financing">
									{t('projects_label_financing_type')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.financingType}</span>
								</label>
								<SearchableSelect
									id="filter-financing"
									label={t('projects_label_financing_type')}
									placeholder={t('projects_placeholder_financing_type')}
									options={dropdownOptions.financingType}
									value={filters.financingType}
									isOpen={openDropdown === 'financingType'}
									searchValue={dropdownSearch.financingType}
									onToggle={() => handleDropdownToggle('financingType')}
									onSelect={(value) => handleDropdownSelect('financingType', value)}
									onSearchChange={(value) => handleDropdownSearchChange('financingType', value)}
									setRef={(node) => setDropdownRef('financingType', node)}
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-priority">
									{t('projects_label_priority')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.priority}</span>
								</label>
								<MultiSelect
									id="filter-priority"
									className="projects-select-trigger"
									values={toMultiValues(filters.priority)}
									onChange={(values) => handleFilterChange('priority', fromMultiValues(values))}
									allLabel={t('projects_option_all_priorities')}
									options={priorityOptions
										.filter((priority) => priority !== 'all')
										.map((priority) => ({ value: priority, label: translatePriority(priority, i18n.language) }))}
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-contest">
									{t('projects_label_contest')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.contest}</span>
								</label>
								<MultiSelect
									id="filter-contest"
									className="projects-select-trigger"
									values={toMultiValues(filters.contest)}
									onChange={(values) => handleFilterChange('contest', fromMultiValues(values))}
									allLabel={t('projects_option_all_contests')}
									options={contestOptions
										.filter((option) => option !== 'all')
										.map((option) => ({ value: option, label: option }))}
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-applicant">
									{t('projects_label_applicant')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.applicant}</span>
								</label>
								<MultiSelect
									id="filter-applicant"
									className="projects-select-trigger"
									values={toMultiValues(filters.applicant)}
									onChange={(values) => handleFilterChange('applicant', fromMultiValues(values))}
									allLabel={t('projects_filter_applicant')}
									options={dropdownOptions.applicant.filter((option) => option.value !== 'all')}
									searchable
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-customer">
									{t('projects_label_customer')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.customer}</span>
								</label>
								<SearchableSelect
									id="filter-customer"
									label={t('projects_label_customer')}
									placeholder={t('projects_placeholder_customer')}
									options={dropdownOptions.customer}
									value={filters.customer}
									isOpen={openDropdown === 'customer'}
									searchValue={dropdownSearch.customer}
									onToggle={() => handleDropdownToggle('customer')}
									onSelect={(value) => handleDropdownSelect('customer', value)}
									onSearchChange={(value) => handleDropdownSearchChange('customer', value)}
									setRef={(node) => setDropdownRef('customer', node)}
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-mrnti">
									{t('projects_label_mrnti')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.mrnti}</span>
								</label>
								<MultiSelect
									id="filter-mrnti"
									className="projects-select-trigger"
									values={toMultiValues(filters.mrnti)}
									onChange={(values) => handleFilterChange('mrnti', fromMultiValues(values))}
									allLabel={t('projects_filter_mrnti')}
									options={dropdownOptions.mrnti.filter((option) => option.value !== 'all')}
									searchable
								/>
							</div>

							<div className="projects-filter-item">
								<label htmlFor="filter-status">
									{t('projects_label_status')}
									<span className="projects-filter-badge">доступно {projectAvailableCounts.status}</span>
								</label>
								<Select
									id="filter-status"
									value={filters.status}
									onChange={(event) => handleFilterChange('status', event.target.value)}
								>
									{statusOptions.map((status) => (
										<option key={status} value={status}>
											{status === 'all' ? t('projects_option_all_statuses') : (statusLabels[status] ?? status)}
										</option>
									))}
								</Select>
							</div>

							{hasRealTrlData && (
								<div className="projects-filter-item">
									<label htmlFor="filter-trl">
										{t('projects_label_trl')}
										<span className="projects-filter-badge">доступно {projectAvailableCounts.trl}</span>
									</label>
									<Select
										id="filter-trl"
										value={filters.trl}
										onChange={(event) => {
											const value = event.target.value === 'all'
												? 'all'
												: (Number(event.target.value) as TrlLevel);
											handleFilterChange('trl', value);
										}}
									>
										{trlOptions.map((option) => (
											<option key={option} value={option}>
												{option === 'all' ? t('projects_option_all_trl') : `TRL ${option}`}
											</option>
										))}
									</Select>
								</div>
							)}
						</div>
					</div>

				<div className="projects-filter-actions">
					<button type="button" className="projects-primary-button" onClick={applyFilters}>
						Применить
					</button>
					<button type="button" className="projects-header-button projects-reset-button" onClick={resetFilters}>
						{t('projects_button_reset_filters')}
					</button>
				</div>
				</aside>

				<main className="projects-main">
					<section className="projects-table-section">
						{!can('view_full') && <PreviewNotice total={pageMeta.total} />}
						<div className="projects-sort-bar">
							<label htmlFor="projects-sort">{t('projects_sort_label')}</label>
							<Select
								id="projects-sort"
								value={appliedFilters.sort}
								onChange={(event) => handleServerSortChange(event.target.value as ProjectSort)}
							>
								{PROJECT_SORTS.map((option) => (
									<option key={option} value={option}>
										{t(`projects_sort_${option}`)}
									</option>
								))}
							</Select>
						</div>
						<DualScroll className="projects-table-wrapper">
							<table className="projects-table">
								<thead>
									<tr>
										{activeColumns.map((column) => {
											if (column.sortKey) {
												const headerState =
													serverSortColumns[column.sortKey] !== undefined
														? serverSortState(column.sortKey)
														: sort.key === column.sortKey ? sort.direction : undefined;
												return (
													<th
														key={column.key}
														onClick={() => handleSort(column.sortKey!)}
														className={`${headerState ?? ''} projects-col projects-col--${column.key}`.trim()}
													>
														{column.label}
														<ArrowUpDown size={14} />
													</th>
												);
											}
											return (
												<th key={column.key} className={`projects-col projects-col--${column.key}`}>
													{column.label}
												</th>
											);
										})}
									</tr>
								</thead>
								<tbody>
									{isRefreshing
										? Array.from({ length: tableSkeletonRows }).map((_, rowIndex) => (
											<tr key={`projects-skeleton-${rowIndex}`} className="projects-skeleton-row">
												{activeColumns.map((column) => (
													<td
														key={`projects-skeleton-${rowIndex}-${column.key}`}
														className={`projects-cell projects-cell--${column.key}`}
													>
														<span className="projects-skeleton-cell" aria-hidden="true" />
													</td>
												))}
											</tr>
										))
										: visibleProjects.map((project) => (
											<tr key={project.id}>
												{activeColumns.map((column) => (
													<td
														key={`${project.id}-${column.key}`}
														className={`projects-cell projects-cell--${column.key}`}
													>
														{renderCellContent(column.key, project)}
													</td>
												))}
											</tr>
										))}
								</tbody>
							</table>
							{!isRefreshing && visibleProjects.length === 0 && (
								<div className="no-results">{t('projects_not_found')}</div>
							)}
						</DualScroll>
						<p className="projects-summary">
							{t('projects_shown')} {visibleProjects.length} {t('projects_from_total')} {pageMeta.total}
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

export default ProjectsPage;

import { EmployeeRepository, ProjectRepository, ProjectResultRepository } from "../../ports/CatalogRepositories";
import { DashboardSummary } from "../../../domain/dashboard/DashboardSummary";
import { MAX_LIMIT } from "../../ports/Pagination";
import { CATALOG_CACHE_TTL_MS, TtlCache } from "../../../shared/cache/ttlCache";
import { splitMultiValue } from "../../../shared/filters/multiValue";

type DashboardSummaryFilters = {
  region?: string;
  startYear?: number;
  endYear?: number;
  // Several exact periods ("2022-2024||2024-2026"); takes precedence over startYear/endYear.
  periods?: string;
  // Year range from the period slider: projects running at any time within it.
  yearFrom?: number;
  yearTo?: number;
  // Priority and organization accept several values joined by "||" (any of them matches).
  priority?: string;
  organization?: string;
};

type PeriodRange = { startYear: number; endYear: number };

type DashboardFilterOptions = {
  priority: string[];
  organization: string[];
  region: string[];
  period: string[];
};

const normalize = (value: string): string => value.trim().toLowerCase();

const normalizeRegion = (value: string): string =>
  normalize(value)
    // "Мангыстауская" and "Мангистауская" are both used for the same region.
    .replace(/ё/g, "е")
    .replace(/ы/g, "и")
    .replace(/[.,]/g, " ")
    .replace(/(^|\s)(город|г|область|обл)(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const isAllRegionValue = (value?: string): boolean => {
  const normalized = normalizeRegion(String(value ?? ""));
  if (!normalized) {
    return true;
  }

  return ["all", "any", "все", "все регионы", "все регионы рк", "любой", "-"].includes(normalized);
};

const isNoFilterValue = (value?: string): boolean => {
  const normalized = normalize(String(value ?? ""));
  if (!normalized) {
    return true;
  }

  return [
    "all",
    "any",
    "все",
    "все направления",
    "все приоритеты",
    "all directions",
    "all priorities",
    "все организации",
    "all organizations",
    "выбор организации",
    "приоритетные направления развития науки",
    "-",
    "null",
    "undefined"
  ].includes(normalized);
};

const matchesSingleTextFilter = (source: string, filter: string): boolean => {
  const left = normalize(source);
  const right = normalize(filter);
  if (!left || !right) {
    return false;
  }

  return left.includes(right) || right.includes(left);
};

// Matches when the source fits any of the selected values ("a||b").
const matchesTextFilter = (source: string, filter?: string): boolean => {
  const values = splitMultiValue(filter).filter((value) => !isNoFilterValue(value));
  if (values.length === 0) {
    return true;
  }

  return values.some((value) => matchesSingleTextFilter(source, value));
};

const matchesRegion = (itemRegion: string, filterRegion?: string): boolean => {
  if (isAllRegionValue(filterRegion)) {
    return true;
  }

  const left = normalizeRegion(itemRegion);
  const right = normalizeRegion(filterRegion ?? "");
  if (!left || !right) {
    return false;
  }

  // Exact match after normalization: a substring match lets "Алматы" also catch
  // "Алматинская обл." (and folding ы→и makes that overlap worse).
  return left === right;
};

const toStringValue = (value: unknown): string => String(value ?? "").trim();

const toNumber = (value: unknown): number => {
  const normalized = toStringValue(value)
    .replace(/\s/g, "")
    .replace(/[^\d,.-]/g, "")
    .replace(/,(?=\d{1,2}$)/, ".")
    .replace(/,/g, "");

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toRecord = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
};

const pickExcelString = (excelData: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const exact = toStringValue(excelData[key]);
    if (exact) {
      return exact;
    }

    const target = normalize(key);
    const fuzzy = Object.entries(excelData).find(([candidate, value]) => {
      const text = toStringValue(value);
      if (!text) {
        return false;
      }
      const normalizedCandidate = normalize(candidate);
      return normalizedCandidate.includes(target) || target.includes(normalizedCandidate);
    });

    if (fuzzy) {
      return toStringValue(fuzzy[1]);
    }
  }

  return "";
};

const pickExcelNumber = (excelData: Record<string, unknown>, keys: string[]): number => {
  const value = pickExcelString(excelData, keys);
  return value ? toNumber(value) : 0;
};

const parseYear = (value: string | null | undefined): number | null => {
  const raw = toStringValue(value);
  const match = raw.match(/(19|20)\d{2}/);
  if (!match) {
    return null;
  }

  const year = Number(match[0]);
  return Number.isFinite(year) ? year : null;
};

const parseYearRangeFromPeriod = (period: string): { startYear: number | null; endYear: number | null } => {
  const years = (toStringValue(period).match(/(19|20)\d{2}/g) ?? [])
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item));

  if (years.length === 0) {
    return { startYear: null, endYear: null };
  }
  if (years.length === 1) {
    return { startYear: years[0], endYear: years[0] };
  }

  return {
    startYear: Math.min(...years),
    endYear: Math.max(...years)
  };
};

const formatPeriod = (startYear: number, endYear: number): string => `${startYear}-${endYear}`;

// The selected periods: the "periods" list, else the single startYear–endYear pair.
const toPeriodRanges = (filters: DashboardSummaryFilters): PeriodRange[] => {
  const listed = splitMultiValue(filters.periods)
    .map((value) => parseYearRangeFromPeriod(value))
    .filter((range): range is PeriodRange => Boolean(range.startYear && range.endYear));
  if (listed.length > 0) {
    return listed;
  }
  return filters.startYear && filters.endYear ? [{ startYear: filters.startYear, endYear: filters.endYear }] : [];
};

// A project matches a period only when its implementation period is exactly that one.
const findMatchingPeriod = (
  startYear: number | null,
  endYear: number | null,
  ranges: PeriodRange[]
): PeriodRange | undefined =>
  ranges.find((range) => startYear === range.startYear && endYear === range.endYear);

const detectFinancingType = (tags: string[], fallback?: string): "grant" | "program" | "contract" | "other" => {
  const source = `${tags.join(" ")} ${fallback ?? ""}`.toLowerCase();
  if (/grant|грант|gf/.test(source)) {
    return "grant";
  }
  if (/program|програм|pcf|пцф/.test(source)) {
    return "program";
  }
  if (/contract|договор|коммерц/.test(source)) {
    return "contract";
  }
  return "other";
};

// A single project row has an obviously corrupted "Количество Патентов" value (4195937,
// next highest real value is 9) coming from a source-Excel data entry error. Any per-project
// count above this is discarded so that one bad cell doesn't wreck the aggregate.
const MAX_PLAUSIBLE_PROJECT_COUNT = 200;

const pickExcelCount = (excelData: Record<string, unknown>, keys: string[]): number => {
  const value = pickExcelNumber(excelData, keys);
  return value <= MAX_PLAUSIBLE_PROJECT_COUNT ? value : 0;
};

type AcademicDegreeLevel = "doctor" | "candidate" | "master" | "other";

const classifyAcademicDegree = (rawDegree: string): AcademicDegreeLevel => {
  const withoutDoctoralStudents = rawDegree.toLowerCase().replace(/докторант\w*|phd[\s-]?student/gi, "");

  if (/доктор|ph\.?\s*d\.?\b|d\.?\s?sc\b|doctor\s+of|д\.\s?[а-яё]{1,4}\.?\s?н\.?/i.test(withoutDoctoralStudents)) {
    return "doctor";
  }
  if (/кандидат|ғылымдарының\s*кандидаты|candidate\s+of|к\.\s?[а-яё]{1,4}\.?\s?н\.?/i.test(withoutDoctoralStudents)) {
    return "candidate";
  }
  if (/магистр|master('|')?s?\b/i.test(withoutDoctoralStudents)) {
    return "master";
  }
  return "other";
};

const sortUniqueStrings = (values: Iterable<string>): string[] =>
  Array.from(new Set(Array.from(values).map((value) => toStringValue(value)).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, "ru")
  );

const getProjectPriority = (projectPriority: string | undefined, excelData: Record<string, unknown>): string =>
  projectPriority || pickExcelString(excelData, ["Приоритет", "Приоритетное научное направление", "Приоритетное направление"]);

const getProjectOrganization = (projectLead: string, excelData: Record<string, unknown>): string =>
  pickExcelString(excelData, [
    "Организация заявителя",
    "Полное наименование организации заявителя",
    "Наименование организации",
    "Организация",
    "Заявитель"
  ]) || projectLead;

export class DashboardService {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly employeeRepository: EmployeeRepository,
    private readonly projectResultRepository: ProjectResultRepository
  ) {}

  async getFilters(): Promise<DashboardFilterOptions> {
    const projects = await this.listAllProjects();

    const priorities = new Set<string>();
    const organizations = new Set<string>();
    const regions = new Set<string>();
    const periods = new Map<string, { startYear: number; endYear: number }>();

    for (const project of projects) {
      const excelData = toRecord(project.excelData);

      const priority = getProjectPriority(project.priority, excelData);
      if (priority && !isNoFilterValue(priority)) {
        priorities.add(priority);
      }

      const organization = getProjectOrganization(project.lead, excelData);
      if (organization && !isNoFilterValue(organization)) {
        organizations.add(organization);
      }

      const region = project.region || pickExcelString(excelData, ["Регион заявителя", "Регион", "Город заявителя"]);
      if (region && !isAllRegionValue(region)) {
        regions.add(region);
      }

      const periodRange = parseYearRangeFromPeriod(pickExcelString(excelData, ["Период реализации"]));
      const startYear = project.startYear ?? parseYear(project.startDate) ?? periodRange.startYear;
      const endYear = project.endYear ?? parseYear(project.endDate) ?? periodRange.endYear ?? startYear;

      if (startYear && endYear && endYear >= startYear) {
        periods.set(formatPeriod(startYear, endYear), { startYear, endYear });
      }
    }

    return {
      priority: sortUniqueStrings(priorities),
      organization: sortUniqueStrings(organizations),
      region: sortUniqueStrings(regions),
      period: Array.from(periods.values())
        .sort((a, b) => a.startYear - b.startYear || a.endYear - b.endYear)
        .map(({ startYear, endYear }) => formatPeriod(startYear, endYear))
    };
  }

  // Summaries are cached per filter set: they aggregate whole tables, and the data only
  // changes on Excel imports.
  private readonly summaryCache = new TtlCache<DashboardSummary>(CATALOG_CACHE_TTL_MS);

  getSummary(filters: DashboardSummaryFilters = {}): Promise<DashboardSummary> {
    const key = JSON.stringify([
      filters.region ?? "",
      toPeriodRanges(filters),
      filters.yearFrom ?? "",
      filters.yearTo ?? "",
      filters.priority ?? "",
      filters.organization ?? ""
    ]);
    return this.summaryCache.get(key, () => this.computeSummary(filters));
  }

  private async computeSummary(filters: DashboardSummaryFilters = {}): Promise<DashboardSummary> {
    const { region, priority, organization } = filters;
    const periodRanges = toPeriodRanges(filters);

    const allProjects = (await this.listAllProjects()).filter((item) =>
      matchesRegion(item.region, region)
    );

    const projects = allProjects.filter((project) => {
      const excelData = toRecord(project.excelData);

      const projectPriority = getProjectPriority(project.priority, excelData);
      if (!matchesTextFilter(projectPriority, priority)) {
        return false;
      }

      const projectOrganization = getProjectOrganization(project.lead, excelData);

      if (!matchesTextFilter(projectOrganization, organization)) {
        return false;
      }

      const periodRange = parseYearRangeFromPeriod(pickExcelString(excelData, ["Период реализации"]));
      const startYear = project.startYear ?? parseYear(project.startDate) ?? periodRange.startYear;
      const endYear = project.endYear ?? parseYear(project.endDate) ?? periodRange.endYear ?? startYear;
      if (filters.yearFrom !== undefined || filters.yearTo !== undefined) {
        if (!startYear || !endYear) {
          return false;
        }
        if ((filters.yearFrom !== undefined && endYear < filters.yearFrom) || (filters.yearTo !== undefined && startYear > filters.yearTo)) {
          return false;
        }
      }
      return periodRanges.length === 0 || findMatchingPeriod(startYear, endYear, periodRanges) !== undefined;
    });

    const budgetsByYearKeys = [
      "Одобренная сумма на 1 год",
      "Одобренная сумма на 2 год",
      "Одобренная сумма на 3 год",
      "Одобренная сумма на 4 год",
      "Одобренная сумма на 5 год"
    ];

    let grants = 0;
    let programs = 0;
    let contracts = 0;
    let totalPublications = 0;
    let journals = 0;
    let conferences = 0;
    let books = 0;
    let securityDocuments = 0;
    let implementations = 0;
    let totalBudgetRaw = 0;
    let selectedYearBudgetRaw = 0;
    let durationSumYears = 0;
    let durationCount = 0;

    // Publications, patents and implementations come from the project results registry
    // (same source as the Publications page), matched to projects by IRN.
    const resultsByIrn = new Map(
      (await this.projectResultRepository.listAll()).map((result) => [normalize(result.irn), result])
    );

    const byRegionMap = new Map<
      string,
      { projects: number; employees: number; publications: number; budgetRaw: number; grants: number; programs: number }
    >();

    for (const project of projects) {
      const excelData = toRecord(project.excelData);
      const financingFallback = pickExcelString(excelData, ["Тип финансирования", "Тип конкурса", "GF/PCF/PK"]);
      const financingType = detectFinancingType(project.tags, project.financingType || financingFallback);

      if (financingType === "grant") {
        grants += 1;
      } else if (financingType === "program") {
        programs += 1;
      } else if (financingType === "contract") {
        contracts += 1;
      }

      const result = resultsByIrn.get(normalize(project.id));
      const projectTotalPublications = result ? result.domesticPublications + result.foreignPublications : 0;
      totalPublications += projectTotalPublications;
      journals += result ? result.scopusPublications + result.wosPublications : 0;
      securityDocuments += result?.patents ?? 0;
      implementations += result?.implementations ?? 0;

      // Books are not part of the results registry; only older project imports carry them.
      books += pickExcelCount(excelData, ["Количество книг"]);

      const budgetRaw = Math.max(project.budget, 0);
      totalBudgetRaw += budgetRaw;

      const periodRange = parseYearRangeFromPeriod(pickExcelString(excelData, ["Период реализации"]));
      const startYear = project.startYear ?? parseYear(project.startDate) ?? periodRange.startYear;
      const endYear = project.endYear ?? parseYear(project.endDate) ?? periodRange.endYear ?? startYear;

      if (startYear && endYear && endYear >= startYear) {
        durationSumYears += endYear - startYear + 1;
        durationCount += 1;
      }

      const matchedPeriod = findMatchingPeriod(startYear, endYear, periodRanges);
      if (matchedPeriod) {
        const yearsInPeriod = matchedPeriod.endYear - matchedPeriod.startYear + 1;
        for (let index = 0; index < yearsInPeriod && index < budgetsByYearKeys.length; index += 1) {
          selectedYearBudgetRaw += pickExcelNumber(excelData, [budgetsByYearKeys[index]]);
        }
      }

      const regionKey = project.region || pickExcelString(excelData, ["Регион заявителя", "Регион", "Город заявителя"]) || "—";
      const regionBucket = byRegionMap.get(regionKey) ?? {
        projects: 0,
        employees: 0,
        publications: 0,
        budgetRaw: 0,
        grants: 0,
        programs: 0
      };

      regionBucket.projects += 1;
      regionBucket.publications += projectTotalPublications;
      regionBucket.budgetRaw += budgetRaw;
      if (financingType === "grant") {
        regionBucket.grants += 1;
      } else if (financingType === "program") {
        regionBucket.programs += 1;
      }
      byRegionMap.set(regionKey, regionBucket);
    }

    if (periodRanges.length === 0) {
      selectedYearBudgetRaw = projects.reduce((sum, project) => sum + Math.max(project.spent, 0), 0);
    }

    if (selectedYearBudgetRaw <= 0) {
      selectedYearBudgetRaw = totalBudgetRaw * 0.65;
    }

    const commercialization = Math.max(projects.length - grants - programs - contracts, 0);
    conferences = Math.max(totalPublications - journals - books, 0);
    const other = Math.max(totalPublications - journals - conferences - books, 0);

    const regionEmployees = await this.listAllEmployees(isAllRegionValue(region) ? undefined : region);
    const employees = {
      items: regionEmployees.filter((employee) => matchesTextFilter(employee.department, organization))
    };

    // Employees are counted per region on their own: regions with staff but no matching projects
    // still get a bucket, so the home heat map shows them.
    const projectRegionNames = Array.from(byRegionMap.keys());
    for (const employee of employees.items) {
      const regionKey =
        projectRegionNames.find((regionName) => matchesRegion(employee.region, regionName)) ?? (employee.region || "—");
      const regionBucket = byRegionMap.get(regionKey) ?? {
        projects: 0,
        employees: 0,
        publications: 0,
        budgetRaw: 0,
        grants: 0,
        programs: 0
      };
      regionBucket.employees += 1;
      byRegionMap.set(regionKey, regionBucket);
    }

    let doctors = 0;
    let candidates = 0;
    let masters = 0;
    let femaleCount = 0;
    let maleCount = 0;
    let genderKnownCount = 0;

    for (const employee of employees.items) {
      const gender = normalize(toStringValue(employee.metrics["gender"]));
      if (/жен|female/.test(gender)) {
        femaleCount += 1;
        genderKnownCount += 1;
      } else if (/муж|male/.test(gender)) {
        maleCount += 1;
        genderKnownCount += 1;
      }

      const degree = toStringValue(employee.metrics["academicDegree"]);
      if (!degree) {
        continue;
      }

      const level = classifyAcademicDegree(degree);
      if (level === "doctor") {
        doctors += 1;
      } else if (level === "candidate") {
        candidates += 1;
      } else if (level === "master") {
        masters += 1;
      }
    }

    const byRegion = Array.from(byRegionMap.entries())
      .map(([regionName, value]) => ({
        region: regionName,
        projects: value.projects,
        employees: value.employees,
        publications: value.publications,
        budget: Number((value.budgetRaw / 1_000_000_000).toFixed(2)),
        grants: value.grants,
        programs: value.programs
      }))
      .sort((a, b) => b.projects - a.projects);

    const totalBudget = totalBudgetRaw / 1_000_000_000;
    const lastYear = selectedYearBudgetRaw / 1_000_000_000;

    return {
      projects: {
        total: projects.length,
        grants,
        programs,
        contracts,
        commercialization,
        avgDuration: durationCount > 0 ? Number((durationSumYears / durationCount).toFixed(1)) : 0
      },
      publications: {
        total: Math.round(totalPublications),
        journals: Math.round(journals),
        conferences: Math.round(conferences),
        books: Math.round(books),
        other: Math.round(other),
        securityDocuments: Math.round(securityDocuments),
        implementations: Math.round(implementations)
      },
      people: {
        total: employees.items.length,
        docents: doctors,
        professors: candidates,
        associateProfessors: masters,
        femaleSharePercent: genderKnownCount ? Number(((femaleCount / genderKnownCount) * 100).toFixed(1)) : 0,
        maleSharePercent: genderKnownCount ? Number(((maleCount / genderKnownCount) * 100).toFixed(1)) : 0
      },
      finances: {
        total: Number(totalBudget.toFixed(2)),
        lastYear: Number(lastYear.toFixed(2)),
        // Average of each project's own approved total budget ("Общая одобренная сумма"),
        // in thousand KZT, matching the "unit_thousand_tg" label on the frontend card —
        // independent of the selected-period budget estimate used for `lastYear`.
        avgExpense: projects.length ? Number((totalBudgetRaw / projects.length / 1000).toFixed(0)) : 0,
        budgetUsage: totalBudget > 0 ? Number(((lastYear / totalBudget) * 100).toFixed(1)) : 0,
        regionalPrograms: byRegion.filter((item) => item.projects > 0).length
      },
      byRegion
    };
  }

  private async listAllEmployees(region?: string) {
    const items = [];
    let page = 1;

    while (true) {
      const result = await this.employeeRepository.list({ region, page, limit: MAX_LIMIT });
      items.push(...result.items);
      if (!result.meta.hasNextPage) {
        break;
      }
      page += 1;
    }

    return items;
  }

  private async listAllProjects() {
    const items = [];
    let page = 1;

    while (true) {
      const result = await this.projectRepository.list({ page, limit: 10000 });
      items.push(...result.items);
      if (!result.meta.hasNextPage) {
        break;
      }
      page += 1;
    }

    return items;
  }
}
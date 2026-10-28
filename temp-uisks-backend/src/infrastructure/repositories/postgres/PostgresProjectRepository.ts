import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { CATALOG_CACHE_TTL_MS, TtlCache } from "../../../shared/cache/ttlCache";
import { splitMultiValue } from "../../../shared/filters/multiValue";
import {
  FilterOptionCountString,
  ProjectFilterMeta,
  ProjectFilterOptions,
  ProjectListFilters,
  ProjectRepository
} from "../../../application/ports/CatalogRepositories";
import { PaginatedResult, paginateArray } from "../../../application/ports/Pagination";
import { Project } from "../../../domain/catalog/Project";

const toNumber = (value: unknown): number => {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
};

const toStringValue = (value: unknown): string => String(value ?? "").trim();

const normalize = (value: string): string => value.toLowerCase().trim();

const isNoFilterValue = (value?: string): boolean => {
  const normalized = normalize(String(value ?? ""));
  if (!normalized) {
    return true;
  }

  return ["all", "any", "все", "все регионы", "все регионы рк", "любой", "-", "null", "undefined"].includes(normalized);
};

const isSame = (left: string, right: string): boolean => normalize(left) === normalize(right);

const contains = (source: string, needle: string): boolean => normalize(source).includes(normalize(needle));

const normalizeRegion = (value: string): string =>
  normalize(value)
    // "Мангыстауская" and "Мангистауская" are both used for the same region.
    .replace(/ё/g, "е")
    .replace(/ы/g, "и")
    .replace(/[.,]/g, " ")
    .replace(/(^|\s)(город|г|область|обл|обл\.|обл)(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Selected values of a multi-select filter, or undefined when it doesn't filter.
const toMultiFilter = (value?: string): string[] | undefined => {
  const values = splitMultiValue(value).filter((item) => !isNoFilterValue(item));
  return values.length > 0 ? values : undefined;
};

const matchesRegion = (itemRegion: string, filterRegion: string): boolean => {
  const left = normalizeRegion(itemRegion);
  const right = normalizeRegion(filterRegion);
  if (!left || !right) {
    return false;
  }

  // Exact match after normalization: a substring match lets "Алматы" also catch
  // "Алматинская обл." (and folding ы→и makes that overlap worse).
  return left === right;
};

const sortUniqueStrings = (values: string[]): string[] => Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b));

const toCountedStrings = (values: string[]): FilterOptionCountString[] => {
  const counter = new Map<string, number>();
  for (const value of values.filter(Boolean)) {
    counter.set(value, (counter.get(value) ?? 0) + 1);
  }
  return Array.from(counter.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, count }));
};

const toRecord = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
};

const firstNonEmpty = (values: unknown[]): string => {
  for (const value of values) {
    const text = toStringValue(value);
    if (text) {
      return text;
    }
  }
  return "";
};

// Raw "Тип финансирования"/"Тип конкурса" values can be many differently worded
// contest names (e.g. specific grant-round titles). The filter groups them into
// three canonical buckets by keyword instead of listing every raw variant.
type FinancingBucket = "grant" | "program" | "commercialization";

const FINANCING_BUCKET_ORDER: FinancingBucket[] = ["grant", "program", "commercialization"];

const FINANCING_BUCKET_LABELS: Record<FinancingBucket, string> = {
  grant: "Грантовое",
  program: "Программно-целевое",
  commercialization: "Коммерциализация РННТД"
};

const FINANCING_LABEL_TO_BUCKET: Record<string, FinancingBucket> = Object.fromEntries(
  (Object.entries(FINANCING_BUCKET_LABELS) as [FinancingBucket, string][]).map(([bucket, label]) => [
    normalize(label),
    bucket
  ])
);

const classifyFinancingBucket = (value: string): FinancingBucket | null => {
  const normalized = normalize(value);
  if (!normalized) {
    return null;
  }
  if (/коммерциализ|рннтд/.test(normalized)) {
    return "commercialization";
  }
  if (/грант|grant|\bгф\b/.test(normalized)) {
    return "grant";
  }
  if (/программ|целев|program|пцф/.test(normalized)) {
    return "program";
  }
  return null;
};

const financingBucketOptions = (values: string[]): string[] => {
  const present = new Set(
    values.map((value) => classifyFinancingBucket(value)).filter((bucket): bucket is FinancingBucket => bucket !== null)
  );
  return FINANCING_BUCKET_ORDER.filter((bucket) => present.has(bucket)).map((bucket) => FINANCING_BUCKET_LABELS[bucket]);
};

const financingBucketCounts = (values: string[]): FilterOptionCountString[] => {
  const counts = new Map<FinancingBucket, number>();
  for (const value of values) {
    const bucket = classifyFinancingBucket(value);
    if (!bucket) {
      continue;
    }
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  return FINANCING_BUCKET_ORDER.filter((bucket) => counts.has(bucket)).map((bucket) => ({
    value: FINANCING_BUCKET_LABELS[bucket],
    count: counts.get(bucket) ?? 0
  }));
};

const pickExcelValue = (excelData: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const direct = toStringValue(excelData[key]);
    if (direct) {
      return direct;
    }

    const normalizedKey = normalize(key);
    const fuzzy = Object.entries(excelData).find(([candidate, candidateValue]) => {
      const normalizedCandidate = normalize(candidate);
      if (!normalizedCandidate) {
        return false;
      }
      const valueText = toStringValue(candidateValue);
      if (!valueText) {
        return false;
      }
      return normalizedCandidate.includes(normalizedKey) || normalizedKey.includes(normalizedCandidate);
    });

    if (fuzzy) {
      return toStringValue(fuzzy[1]);
    }
  }

  return "";
};

const parseYearFromDate = (value: string | null | undefined): number | null => {
  const raw = toStringValue(value);
  if (!raw) {
    return null;
  }

  const yearMatch = raw.match(/(19|20)\d{2}/);
  if (!yearMatch) {
    return null;
  }

  const year = Number(yearMatch[0]);
  return Number.isFinite(year) ? year : null;
};

const parseYearsFromPeriod = (value: string): { startYear: number | null; endYear: number | null } => {
  const raw = toStringValue(value);
  if (!raw) {
    return { startYear: null, endYear: null };
  }

  const years = raw.match(/(19|20)\d{2}/g) ?? [];
  const numeric = years.map((item) => Number(item)).filter((item) => Number.isFinite(item));
  if (numeric.length === 0) {
    return { startYear: null, endYear: null };
  }
  if (numeric.length === 1) {
    return { startYear: numeric[0], endYear: numeric[0] };
  }

  return {
    startYear: Math.min(...numeric),
    endYear: Math.max(...numeric)
  };
};

const parseTrl = (value: string): number | null => {
  const raw = toStringValue(value);
  if (!raw) {
    return null;
  }

  const digits = raw.match(/\d{1,2}/);
  if (!digits) {
    return null;
  }
  const parsed = Number(digits[0]);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed >= 1 && parsed <= 9 ? parsed : null;
};

const toTrlLabel = (value: number | null | undefined): string => {
  if (!value || !Number.isFinite(value)) {
    return "";
  }
  return `TRL ${value}`;
};

const FINANCING_KEYS = ["Тип финансирования", "Тип конкурса", "competition_type", "financing_type", "GF/PCF/PK"];
const PRIORITY_KEYS = ["Приоритет", "Приоритетное научное направление", "Приоритетное направление"];
const CONTEST_KEYS = ["Конкурс", "Наименование конкурса", "Тип конкурса"];
const CUSTOMER_KEYS = ["Заказчик", "Тип заказчика"];
const MRNTI_KEYS = ["МРНТИ", "MRNTI"];
const TRL_KEYS = ["TRL", "Уровень TRL"];
const PERIOD_KEYS = ["Период реализации"];

// MRNTI comes either as a code ("31.25.00") or as a description from older imports
// ("86-ОХРАНА ТРУДА 01-Общие вопросы ... 86.01.00"); both start with the section code.
const toMrntiSectionCode = (value: string | undefined): string => toStringValue(value).match(/^(\d{2})[-.]/)?.[1] ?? "";

// Section titles are taken from the descriptions ("86-ОХРАНА ТРУДА") and attached to
// every project, so code-only rows get the same "86 — Охрана труда" filter option.
// Sections that only appear as bare codes in project data (titles from the MRNTI classifier).
const MRNTI_FALLBACK_TITLES: Record<string, string> = {
  "72": "Внешняя торговля",
  "77": "Физическая культура и спорт"
};

const assignMrntiSections = (projects: Project[]): void => {
  const titleCounts = new Map<string, Map<string, number>>();
  for (const project of projects) {
    const match = toStringValue(project.mrnti).match(/^(\d{2})-(.+?)(?=\s+\d{2}-|\s+\d{2}\.\d{2}|$)/);
    if (!match) continue;
    const title = match[2].trim().toLowerCase();
    const counts = titleCounts.get(match[1]) ?? new Map<string, number>();
    counts.set(title, (counts.get(title) ?? 0) + 1);
    titleCounts.set(match[1], counts);
  }
  const titles = new Map(
    Array.from(titleCounts.entries()).map(([code, counts]) => {
      const title = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0];
      return [code, `${title.charAt(0).toUpperCase()}${title.slice(1)}`];
    })
  );
  for (const project of projects) {
    const code = toMrntiSectionCode(project.mrnti);
    if (code) {
      const title = titles.get(code) ?? MRNTI_FALLBACK_TITLES[code];
      project.mrntiSection = title ? `${code} — ${title}` : code;
    }
  }
};

const toQualifiedTable = (value: string): string => {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error("USERS_PROJECTS_TABLE must not be empty");
  }

  const parts = normalized.split(".");
  const valid = /^[A-Za-z_][A-Za-z0-9_]*$/;
  if (parts.some((part) => !valid.test(part))) {
    throw new Error("USERS_PROJECTS_TABLE contains unsupported characters");
  }

  return parts.map((part) => `"${part}"`).join(".");
};

const withOverlay = <T extends { id: string }>(
  baseItems: T[],
  localMap: Map<string, T>,
  deletedIds: Set<string>
): T[] => {
  const merged = new Map<string, T>();
  for (const item of baseItems) {
    if (!deletedIds.has(item.id)) {
      merged.set(item.id, item);
    }
  }
  for (const [id, item] of localMap.entries()) {
    if (!deletedIds.has(id)) {
      merged.set(id, item);
    }
  }
  return Array.from(merged.values());
};

type ProjectRow = {
  id: string;
  title: string;
  lead: string;
  region: string;
  status: string;
  budget: number | string | null;
  spent: number | string | null;
  start_date: string | null;
  end_date: string | null;
  priority: string | null;
  financing_type: string | null;
  tags: string | null;
  excel_data: unknown;
};

// Number of projects running in each year of their period (a 2023–2025 project counts in 3 years).
const countProjectsByYear = (projects: Project[]): Array<{ value: number; count: number }> => {
  const counts = new Map<number, number>();
  for (const project of projects) {
    const start = project.startYear;
    const end = project.endYear ?? start;
    if (!start || !end || end < start) continue;
    for (let year = start; year <= end; year += 1) {
      counts.set(year, (counts.get(year) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([value, count]) => ({ value, count }));
};

// Keyword search covers the descriptive fields of a project, in all languages present.
const KEYWORD_EXCEL_PATTERN =
  /^(Наименование|Реферат|Классификатор научных направлений|Специализированное направление|Предметное направление|Продукция, предлагаемая к реализации|Вид исследования|МРНТИ)/;

const toKeywordForm = (value: string): string => normalize(value).replace(/ё/g, "е");

// Several words separated by spaces or commas; a project must contain every one of them.
const toKeywords = (value?: string): string[] =>
  isNoFilterValue(value)
    ? []
    : Array.from(new Set(toKeywordForm(String(value)).split(/[\s,;]+/).filter(Boolean)));

const keywordTextCache = new WeakMap<Project, string>();

const keywordText = (project: Project): string => {
  const cached = keywordTextCache.get(project);
  if (cached !== undefined) {
    return cached;
  }
  const excelValues = Object.entries(project.excelData ?? {})
    .filter(([key]) => KEYWORD_EXCEL_PATTERN.test(key))
    .map(([, value]) => toStringValue(value));
  const text = toKeywordForm([project.title, project.contest ?? "", project.priority ?? "", ...excelValues].join(" "));
  keywordTextCache.set(project, text);
  return text;
};

// Whole-list sorting (before pagination), chosen in the "Сортировка" select. Without a sort
// the list keeps the table order.
const titleSortKey = (project: Project): string => project.title.replace(/^[^\p{L}\p{N}]+/u, "");

const hasCyrillicTitle = (project: Project): boolean => /^[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/.test(titleSortKey(project));

// Cyrillic titles first (as on the Employees page), then the rest; direction applies within each group.
const compareTitles = (a: Project, b: Project, direction: 1 | -1 = 1): number =>
  Number(hasCyrillicTitle(b)) - Number(hasCyrillicTitle(a)) ||
  direction * titleSortKey(a).localeCompare(titleSortKey(b), "ru", { sensitivity: "base" });

const sortProjects = (projects: Project[], sort?: string): Project[] => {
  const byNumber = (value: (project: Project) => number | null | undefined, direction: 1 | -1) =>
    [...projects].sort((a, b) => {
      const left = value(a);
      const right = value(b);
      // Projects without the value go last in both directions.
      if (left === null || left === undefined || right === null || right === undefined) {
        return Number(left === null || left === undefined) - Number(right === null || right === undefined) || compareTitles(a, b);
      }
      return direction * (left - right) || compareTitles(a, b);
    });

  switch (sort) {
    case "amount_desc":
      return byNumber((project) => project.budget, -1);
    case "amount_asc":
      return byNumber((project) => project.budget, 1);
    case "title_asc":
      return [...projects].sort((a, b) => compareTitles(a, b));
    case "title_desc":
      return [...projects].sort((a, b) => compareTitles(a, b, -1));
    case "year_desc":
      return byNumber((project) => project.startYear, -1);
    case "year_asc":
      return byNumber((project) => project.startYear, 1);
    default:
      return projects;
  }
};

export class PostgresProjectRepository implements ProjectRepository {
  private readonly localProjects = new Map<string, Project>();
  private readonly deletedProjectIds = new Set<string>();
  private readonly qualifiedTable: string;

  private readonly baseCache = new TtlCache<Project[]>(CATALOG_CACHE_TTL_MS);

  constructor(
    private readonly pool: Pool,
    tableName: string
  ) {
    this.qualifiedTable = toQualifiedTable(tableName);
  }

  async list(filters: ProjectListFilters): Promise<PaginatedResult<Project>> {
    const allProjects = sortProjects(await this.listAll(filters), filters.sort);
    return paginateArray(allProjects, filters);
  }

  async getFilters(): Promise<ProjectFilterOptions> {
    const projects = await this.listAll({});

    const financingValues = projects
      .map((project) => firstNonEmpty([project.financingType, project.tags[1], project.tags.find((tag) => /grant|program|contract|грант|договор|програм/i.test(tag))]))
      .filter(Boolean);

    const priorityValues = projects
      .map((project) => firstNonEmpty([project.priority, project.tags[0]]))
      .filter(Boolean);

    return {
      irn: sortUniqueStrings(projects.map((project) => project.id)),
      status: sortUniqueStrings(projects.map((project) => project.status)),
      region: sortUniqueStrings(projects.map((project) => project.region)),
      financingType: financingBucketOptions(financingValues),
      priority: sortUniqueStrings(priorityValues),
      applicant: sortUniqueStrings(projects.map((project) => project.lead)),
      contest: sortUniqueStrings(projects.map((project) => toStringValue(project.contest)).filter(Boolean)),
      customer: sortUniqueStrings(projects.map((project) => toStringValue(project.customer)).filter(Boolean)),
      mrnti: sortUniqueStrings(projects.map((project) => toStringValue(project.mrntiSection)).filter(Boolean)),
      trl: sortUniqueStrings(projects.map((project) => toTrlLabel(project.trl)).filter(Boolean))
    };
  }

  async getFilterMeta(filters: ProjectListFilters): Promise<ProjectFilterMeta> {
    const projects = await this.listAll(filters);

    const financingValues = projects
      .map((project) => firstNonEmpty([project.financingType, project.tags[1], project.tags.find((tag) => /grant|program|contract|грант|договор|програм/i.test(tag))]))
      .filter(Boolean);

    const priorityValues = projects
      .map((project) => firstNonEmpty([project.priority, project.tags[0]]))
      .filter(Boolean);

    return {
      irn: toCountedStrings(projects.map((project) => project.id)),
      status: toCountedStrings(projects.map((project) => project.status)),
      region: toCountedStrings(projects.map((project) => project.region)),
      financingType: financingBucketCounts(financingValues),
      priority: toCountedStrings(priorityValues),
      applicant: toCountedStrings(projects.map((project) => project.lead)),
      contest: toCountedStrings(projects.map((project) => toStringValue(project.contest)).filter(Boolean)),
      customer: toCountedStrings(projects.map((project) => toStringValue(project.customer)).filter(Boolean)),
      mrnti: toCountedStrings(projects.map((project) => toStringValue(project.mrntiSection)).filter(Boolean)),
      trl: toCountedStrings(projects.map((project) => toTrlLabel(project.trl)).filter(Boolean)),
      yearCounts: countProjectsByYear(
        await this.listAll({ ...filters, startYear: undefined, endYear: undefined })
      )
    };
  }

  async getById(id: string): Promise<Project | null> {
    const projects = await this.listAll({});
    const project = projects.find((item) => item.id === id);

    return project
      ? {
          ...project,
          description: project.description ?? "",
          teamIds: project.teamIds ?? [],
          publicationsIds: project.publicationsIds ?? [],
          files: project.files ?? []
        }
      : null;
  }

  async create(input: Project): Promise<Project> {
    const id = input.id || randomUUID();
    const created = { ...input, id };
    this.localProjects.set(id, created);
    this.deletedProjectIds.delete(id);
    return created;
  }

  async update(id: string, input: Partial<Project>): Promise<Project | null> {
    const existing = await this.getById(id);
    if (!existing) {
      return null;
    }

    const updated = { ...existing, ...input, id };
    this.localProjects.set(id, updated);
    this.deletedProjectIds.delete(id);
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    this.localProjects.delete(id);
    this.deletedProjectIds.add(id);
    return true;
  }

  // Whole-table read, cached: the table only changes on Excel imports. Filters run on the
  // cached rows for every request.
  private loadBase(): Promise<Project[]> {
    return this.baseCache.get("all", async () => {
      const query = `
        SELECT
          id,
          title,
          lead,
          region,
          status,
          budget,
          spent,
          start_date,
          end_date,
          priority,
          financing_type,
          tags,
          excel_data
        FROM ${this.qualifiedTable}
        ORDER BY id
      `;

      const rows = (await this.pool.query<ProjectRow>(query)).rows;
      const base: Project[] = rows.map((row) => {
        const excelData = toRecord(row.excel_data);
        const financingType = firstNonEmpty([row.financing_type, pickExcelValue(excelData, FINANCING_KEYS)]);
        const priority = firstNonEmpty([row.priority, pickExcelValue(excelData, PRIORITY_KEYS)]);
        const contest = pickExcelValue(excelData, CONTEST_KEYS);
        const customer = pickExcelValue(excelData, CUSTOMER_KEYS);
        const mrnti = pickExcelValue(excelData, MRNTI_KEYS);

        const periodValue = pickExcelValue(excelData, PERIOD_KEYS);
        const periodYears = parseYearsFromPeriod(periodValue);
        const startYearFromDate = parseYearFromDate(row.start_date);
        const endYearFromDate = parseYearFromDate(row.end_date);
        const startYear = startYearFromDate ?? periodYears.startYear;
        const endYear = endYearFromDate ?? periodYears.endYear;

        const tags = [toStringValue(row.priority), toStringValue(row.financing_type)]
          .concat(
            toStringValue(row.tags)
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean)
          )
          .concat([priority, financingType])
          .filter(Boolean);

        const trl =
          parseTrl(pickExcelValue(excelData, TRL_KEYS)) ??
          parseTrl(tags.find((tag) => /trl/i.test(tag)) ?? "");

        const status = firstNonEmpty([row.status, pickExcelValue(excelData, ["Статус", "статус", "Состояние"])]);
        const region = firstNonEmpty([row.region, pickExcelValue(excelData, ["Регион заявителя", "Регион", "Город заявителя"])]);
        const lead = firstNonEmpty([row.lead, pickExcelValue(excelData, ["Заявитель", "Научный руководитель"])]);
        const title = firstNonEmpty([
          row.title,
          pickExcelValue(excelData, ["Наименование на русском языке", "Название проекта", "Наименование на казахском языке", "Наименование на английском языке"])
        ]);

        return {
          id: toStringValue(row.id),
          title,
          lead,
          region,
          status,
          budget: toNumber(row.budget),
          spent: toNumber(row.spent),
          startDate: row.start_date ? toStringValue(row.start_date) : null,
          endDate: row.end_date ? toStringValue(row.end_date) : null,
          tags: Array.from(new Set(tags)),
          financingType: financingType || undefined,
          priority: priority || undefined,
          contest: contest || undefined,
          customer: customer || undefined,
          mrnti: mrnti || undefined,
          trl,
          startYear,
          endYear,
          excelData
        };
      });

      assignMrntiSections(base);
      return base;
    });
  }

  private async listAll(filters: {
    irn?: string;
    status?: string;
    region?: string;
    financingType?: string;
    priority?: string;
    applicant?: string;
    contest?: string;
    customer?: string;
    mrnti?: string;
    trl?: number;
    startYear?: number;
    endYear?: number;
    q?: string;
    keywords?: string;
  }): Promise<Project[]> {
    const base = await this.loadBase();

    return withOverlay(base, this.localProjects, this.deletedProjectIds).filter((project) => {
      const irnFilter = isNoFilterValue(filters.irn) ? undefined : filters.irn;
      const statusFilter = isNoFilterValue(filters.status) ? undefined : filters.status;
      const regionFilter = isNoFilterValue(filters.region) ? undefined : filters.region;
      const financingTypeFilter = isNoFilterValue(filters.financingType) ? undefined : filters.financingType;
      // Multi-select filters: several values joined by "||", any of them matches.
      const priorityFilter = toMultiFilter(filters.priority);
      const applicantFilter = toMultiFilter(filters.applicant);
      const contestFilter = toMultiFilter(filters.contest);
      const customerFilter = isNoFilterValue(filters.customer) ? undefined : filters.customer;
      const mrntiFilter = toMultiFilter(filters.mrnti);
      const qFilter = isNoFilterValue(filters.q) ? undefined : filters.q;
      const keywordFilter = toKeywords(filters.keywords);

      if (irnFilter && !isSame(project.id, irnFilter)) {
        return false;
      }
      if (statusFilter && !isSame(project.status, statusFilter)) {
        return false;
      }
      if (regionFilter && !matchesRegion(project.region, regionFilter)) {
        return false;
      }
      if (financingTypeFilter) {
        const filterBucket =
          FINANCING_LABEL_TO_BUCKET[normalize(financingTypeFilter)] ?? classifyFinancingBucket(financingTypeFilter);
        const matchesBucket = filterBucket
          ? classifyFinancingBucket(project.financingType ?? project.tags.join(" ")) === filterBucket
          : project.tags.some((tag) => contains(tag, financingTypeFilter));
        if (!matchesBucket) {
          return false;
        }
      }
      // Options are exact values, so match exactly: a substring match would also pick up
      // longer priorities like "«Интеллектуальный потенциал страны» по направлению науки …".
      if (priorityFilter && !priorityFilter.some((value) => isSame(firstNonEmpty([project.priority, project.tags[0]]), value))) {
        return false;
      }
      if (applicantFilter && !applicantFilter.some((value) => isSame(project.lead, value))) {
        return false;
      }
      if (contestFilter && !contestFilter.some((value) => isSame(project.contest ?? "", value))) {
        return false;
      }
      if (customerFilter && !isSame(project.customer ?? "", customerFilter)) {
        return false;
      }
      if (mrntiFilter) {
        // Options are sections ("31 — Химия"); match on the section code.
        const matches = mrntiFilter.some((value) => {
          const section = value.match(/^\d{2}/)?.[0];
          return section ? toMrntiSectionCode(project.mrnti) === section : contains(project.mrnti ?? "", value);
        });
        if (!matches) {
          return false;
        }
      }
      if (filters.trl !== undefined && project.trl !== filters.trl) {
        return false;
      }

      const filterStart = filters.startYear;
      const filterEnd = filters.endYear;
      if (filterStart !== undefined || filterEnd !== undefined) {
        const projectStart = project.startYear;
        const projectEnd = project.endYear;
        if (projectStart === null || projectStart === undefined || projectEnd === null || projectEnd === undefined) {
          return false;
        }

        const effectiveFilterStart = filterStart ?? filterEnd ?? projectStart;
        const effectiveFilterEnd = filterEnd ?? filterStart ?? projectEnd;
        if (projectEnd < effectiveFilterStart || projectStart > effectiveFilterEnd) {
          return false;
        }
      }

      if (keywordFilter.length > 0) {
        const text = keywordText(project);
        if (!keywordFilter.every((word) => text.includes(word))) {
          return false;
        }
      }

      if (qFilter) {
        return contains(
          `${project.id} ${project.title} ${project.lead} ${project.contest ?? ""} ${project.customer ?? ""} ${project.mrnti ?? ""}`,
          qFilter
        );
      }
      return true;
    });
  }
}

import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { CATALOG_CACHE_TTL_MS, TtlCache } from "../../../shared/cache/ttlCache";
import { splitMultiValue } from "../../../shared/filters/multiValue";
import {
  EmployeeFilterMeta,
  EmployeeFilterOptions,
  EmployeeListFilters,
  EmployeeRepository,
  FilterOptionCountString,
  MrntiLevelOption,
  MrntiLevelOptions
} from "../../../application/ports/CatalogRepositories";
import { PaginatedResult, paginateArray } from "../../../application/ports/Pagination";
import { Employee } from "../../../domain/catalog/Employee";

const toNumber = (value: unknown): number => {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
};

const toStringValue = (value: unknown): string => String(value ?? "").trim();

const normalize = (value: string): string => value.toLowerCase().trim();

const isSame = (left: string, right: string): boolean => normalize(left) === normalize(right);

const contains = (source: string, needle: string): boolean => normalize(source).includes(normalize(needle));

const cleanText = (value: unknown, fallback = "Не указано"): string => {
  const text = toStringValue(value);
  return text || fallback;
};

const normalizeRegion = (value: string): string =>
  normalize(value)
    // "Мангыстауская" and "Мангистауская" are both used for the same region.
    .replace(/ё/g, "е")
    .replace(/ы/g, "и")
    .replace(/[.,]/g, " ")
    .replace(/(^|\s)(город|г|область|обл|обл\.)(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const matchesRegion = (source: string, filter: string): boolean => {
  const left = normalizeRegion(source);
  const right = normalizeRegion(filter);
  if (!left || !right) {
    return false;
  }
  // Exact match after normalization: a substring match lets "Алматы" also catch
  // "Алматинская обл." (and folding ы→и makes that overlap worse).
  return left === right;
};

const toHIndexGroup = (hIndex: number): string => {
  if (!Number.isFinite(hIndex) || hIndex <= 0) {
    return "0";
  }
  if (hIndex <= 2) {
    return "1-2";
  }
  if (hIndex <= 5) {
    return "3-5";
  }
  if (hIndex <= 10) {
    return "6-10";
  }
  return "11+";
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

const toQualifiedTable = (value: string): string => {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error("USERS_EMPLOYEES_TABLE must not be empty");
  }

  const parts = normalized.split(".");
  const valid = /^[A-Za-z_][A-Za-z0-9_]*$/;
  if (parts.some((part) => !valid.test(part))) {
    throw new Error("USERS_EMPLOYEES_TABLE contains unsupported characters");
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

type EmployeeRow = {
  id: string;
  name: string;
  position: string | null;
  department: string | null;
  region: string | null;
  email: string | null;
  phone: string | null;
  h_index: number | string | null;
  academic_degree: string | null;
  h_index_scopus: string | null;
  mrnti_title: string | null;
  mrnti_levels: Record<string, unknown> | null;
  scopus_author_id: string | null;
  researcher_id_wos: string | null;
  orcid: string | null;
  gender: string | null;
  citizenship: string | null;
  project_role: string | null;
  mrnti: string | null;
  classifier: string | null;
  project_ids: string | null;
};

// The degree filter uses the "Ученая степень" column of the employees export, a short
// fixed list (PhD, Кандидат наук, Магистр, ...); employees without one are "Не указано".
const toDegreeGroup = (value: string | null): string => {
  const text = toStringValue(value);
  if (!text) {
    return "Не указано";
  }
  return /^ph\.?\s*d$/i.test(text) ? "PhD" : text;
};

// The filter lists degrees in this order; any other value goes before "Не указано".
const DEGREE_ORDER = ["Кандидат наук", "PhD", "Аспирант", "Докторант", "Магистр", "Бакалавр", "Специалист"];

const sortDegrees = (values: string[]): string[] => {
  const rank = (value: string): number => {
    if (value === "Не указано") return DEGREE_ORDER.length + 1;
    const index = DEGREE_ORDER.indexOf(value);
    return index === -1 ? DEGREE_ORDER.length : index;
  };
  return [...values].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "ru"));
};

// An employee has up to three MRNTI codes, each split into levels in the export:
// "1-К.МРНТИ-УР1" = 2, "1-К.МРНТИ-УР2" = 15, "1-К.МРНТИ-УР3" = 21 (codes) and "1-Т.МРНТИ-УР*" (titles).
// A path holds the full code of each level: ["02", "02.15", "02.15.21"]; zero levels are absent.
type MrntiPath = string[];

const MRNTI_PATH_SEPARATOR = "||";

// Each level is one or two digits; longer numbers ("1996") are data-entry errors and are dropped.
const toMrntiSegment = (value: unknown): string => {
  const digits = toStringValue(value).match(/^\d+/)?.[0];
  return digits && digits.length <= 2 ? digits.padStart(2, "0") : "";
};

// Titles of the first level come in capitals ("ИСТОРИЯ. ИСТОРИЧЕСКИЕ НАУКИ"); write them as sentences.
const toMrntiTitle = (value: unknown): string => {
  const text = toStringValue(value).replace(/\s+/g, " ");
  if (!text || text !== text.toUpperCase()) {
    return text;
  }
  return text
    .toLowerCase()
    .replace(/(^|[.!?]\s+)(\p{L})/gu, (_match, prefix: string, letter: string) => prefix + letter.toUpperCase());
};

const readMrntiPaths = (
  levels: Record<string, unknown> | null,
  fallbackCode: string | null,
  titleVotes: Map<string, Map<string, number>>
): MrntiPath[] => {
  const vote = (code: string, title: string) => {
    if (!title) return;
    const counts = titleVotes.get(code) ?? new Map<string, number>();
    counts.set(title, (counts.get(title) ?? 0) + 1);
    titleVotes.set(code, counts);
  };

  const paths: MrntiPath[] = [];
  for (const index of [1, 2, 3]) {
    const segments = [1, 2, 3].map((level) => toMrntiSegment(levels?.[`${index}-К.МРНТИ-УР${level}`]));
    if (!segments[0]) continue;
    const path: MrntiPath = [segments[0]];
    vote(path[0], toMrntiTitle(levels?.[`${index}-Т.МРНТИ-УР1`]));
    for (const level of [2, 3]) {
      const segment = segments[level - 1];
      if (!segment || segment === "00") break;
      path.push(`${path[path.length - 1]}.${segment}`);
      vote(path[path.length - 1], toMrntiTitle(levels?.[`${index}-Т.МРНТИ-УР${level}`]));
    }
    paths.push(path);
  }

  if (paths.length === 0 && fallbackCode) {
    const segments = toStringValue(fallbackCode).split(".").map(toMrntiSegment);
    if (segments[0]) {
      const path: MrntiPath = [segments[0]];
      for (const segment of segments.slice(1, 3)) {
        if (!segment || segment === "00") break;
        path.push(`${path[path.length - 1]}.${segment}`);
      }
      paths.push(path);
    }
  }
  return paths;
};

const getMrntiPaths = (employee: Employee): MrntiPath[] =>
  toStringValue(employee.metrics["mrntiPaths"])
    .split(MRNTI_PATH_SEPARATOR)
    .filter(Boolean)
    .map((code) => code.split(".").map((_segment, index, segments) => segments.slice(0, index + 1).join(".")));

// The MRNTI levels narrow each other like a tree: a level-2 choice under "02" narrows only
// section 02, other chosen sections stay whole. A level-2/3 code also implies its parents.
const toMrntiSelection = (filters: EmployeeListFilters): Array<Set<string>> => {
  const level1 = splitMultiValue(filters.mrnti).map((value) => toMrntiSegment(value)).filter(Boolean);
  const level2 = splitMultiValue(filters.mrnti2);
  const level3 = splitMultiValue(filters.mrnti3);
  const parent = (code: string) => code.split(".").slice(0, -1).join(".");
  return [
    new Set([...level1, ...level2.map(parent), ...level3.map((code) => parent(parent(code)))]),
    new Set([...level2, ...level3.map(parent)]),
    new Set(level3)
  ];
};

const matchesMrnti = (paths: MrntiPath[], selection: Array<Set<string>>): boolean => {
  if (selection[0].size === 0) {
    return true;
  }
  return paths.some((path) =>
    selection.every((selected, level) => {
      if (level === 0) {
        return selected.has(path[0]);
      }
      // Only the choices under this path's parent narrow it.
      const parentCode = path[level - 1];
      const narrowed = Array.from(selected).some((code) => code.startsWith(`${parentCode}.`));
      return !narrowed || (path[level] !== undefined && selected.has(path[level]));
    })
  );
};

// Top-level MRNTI section for the filter, e.g. "31.19.0" + "ХИМИЯ" -> "31 — Химия".
const toMrntiGroup = (code: string | null, title: string | null): string => {
  const section = toStringValue(code).match(/^\d+/)?.[0];
  if (!section) {
    return "";
  }
  const name = toStringValue(title).toLowerCase();
  return name ? `${section} — ${name.charAt(0).toUpperCase()}${name.slice(1)}` : section;
};

// The source spells some section titles differently ("44 — Энергетика" / "44 — Электротехника");
// give every section its most frequent title so the filter lists it once.
const unifyMrntiGroups = (employees: Employee[]): void => {
  const titleCounts = new Map<string, Map<string, number>>();
  for (const employee of employees) {
    const group = toStringValue(employee.metrics["mrntiGroup"]);
    const section = group.split(" ")[0];
    if (!section) continue;
    const counts = titleCounts.get(section) ?? new Map<string, number>();
    counts.set(group, (counts.get(group) ?? 0) + 1);
    titleCounts.set(section, counts);
  }
  const canonical = new Map(
    Array.from(titleCounts.entries()).map(([section, counts]) => [
      section,
      Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0]
    ])
  );
  for (const employee of employees) {
    const section = toStringValue(employee.metrics["mrntiGroup"]).split(" ")[0];
    if (section) {
      employee.metrics["mrntiGroup"] = canonical.get(section) ?? employee.metrics["mrntiGroup"];
    }
  }
};

// "H-index SCOPUS" is a number or a placeholder such as "не указано" (unknown).
const toOptionalNumber = (value: string | null): number | null => {
  const text = toStringValue(value).replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) {
    return null;
  }
  return Number(text);
};

// Whole-list sorting (before pagination). Employees without a Scopus H-index always go
// last; the default "hindex_desc" matches the SQL order of listAll.
const hasCyrillicName = (name: string): boolean => /^[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/.test(name.trim());
// Cyrillic names first (as in the default list), then Latin; direction applies within each group.
const compareNames = (a: Employee, b: Employee, direction: 1 | -1 = 1): number =>
  Number(hasCyrillicName(b.name)) - Number(hasCyrillicName(a.name)) ||
  direction * a.name.localeCompare(b.name, "ru", { sensitivity: "base" });

const sortEmployees = (employees: Employee[], sort?: string): Employee[] => {
  const scopus = (employee: Employee): number | undefined => {
    const value = employee.metrics["hIndexScopus"];
    return typeof value === "number" ? value : undefined;
  };
  switch (sort) {
    case "name_asc":
      return [...employees].sort((a, b) => compareNames(a, b));
    case "name_desc":
      return [...employees].sort((a, b) => compareNames(a, b, -1));
    case "hindex_asc":
      return [...employees].sort((a, b) => {
        const left = scopus(a);
        const right = scopus(b);
        if (left === undefined || right === undefined) {
          return Number(left === undefined) - Number(right === undefined) || compareNames(a, b);
        }
        return left - right || compareNames(a, b);
      });
    default:
      return employees;
  }
};

export class PostgresEmployeeRepository implements EmployeeRepository {
  private readonly localEmployees = new Map<string, Employee>();
  private readonly deletedEmployeeIds = new Set<string>();
  private readonly qualifiedTable: string;

  private readonly baseCache = new TtlCache<Employee[]>(CATALOG_CACHE_TTL_MS);
  // MRNTI code ("02", "02.15", "02.15.21") -> title, filled by loadBase.
  private mrntiTitles = new Map<string, string>();

  constructor(
    private readonly pool: Pool,
    tableName: string
  ) {
    this.qualifiedTable = toQualifiedTable(tableName);
  }

  private toMrntiLevelOptions(employees: Employee[]): MrntiLevelOptions {
    const codes = new Set(employees.flatMap((employee) => getMrntiPaths(employee).flat()));
    const levels: MrntiLevelOption[][] = [[], [], []];
    for (const code of Array.from(codes).sort()) {
      const segments = code.split(".");
      const title = this.mrntiTitles.get(code);
      // A few codes in the source have no title (typos); a bare number would mean nothing in the list.
      if (!title) {
        continue;
      }
      levels[segments.length - 1].push({
        value: code,
        label: `${segments[segments.length - 1]}-${title}`,
        ...(segments.length > 1 ? { parent: segments.slice(0, -1).join(".") } : {})
      });
    }
    return { level1: levels[0], level2: levels[1], level3: levels[2] };
  }

  async list(filters: EmployeeListFilters): Promise<PaginatedResult<Employee>> {
    const allEmployees = sortEmployees(await this.listAll(filters), filters.sort);
    return paginateArray(allEmployees, filters);
  }

  async getFilters(): Promise<EmployeeFilterOptions> {
    const employees = await this.listAll({});
    const ages = employees.map((employee) => toNumber(employee.metrics["age"])).filter((value) => Number.isFinite(value) && value > 0);

    return {
      searchTerm: sortUniqueStrings(employees.map((employee) => employee.name)),
      region: sortUniqueStrings(employees.map((employee) => employee.region)),
      position: sortUniqueStrings(employees.map((employee) => employee.position)),
      department: sortUniqueStrings(employees.map((employee) => employee.department)),
      affiliateType: sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["affiliateType"]))),
      gender: sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["gender"]))),
      degree: sortDegrees(sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["degreeGroup"])))),
      citizenship: sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["citizenship"]))),
      projectRole: sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["projectRole"]))),
      hIndexGroup: sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["hIndexGroup"]))),
      mrnti: sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["mrntiGroup"]))),
      mrntiLevels: this.toMrntiLevelOptions(employees),
      classifier: sortUniqueStrings(employees.map((employee) => toStringValue(employee.metrics["classifier"]))),
      minAge: ages.length ? Math.min(...ages) : 0,
      maxAge: ages.length ? Math.max(...ages) : 0
    };
  }

  async getFilterMeta(filters: EmployeeListFilters): Promise<EmployeeFilterMeta> {
    const employees = await this.listAll(filters);
    const hasMrntiFilter = Boolean(filters.mrnti || filters.mrnti2 || filters.mrnti3);
    const withoutMrnti = hasMrntiFilter
      ? await this.listAll({ ...filters, mrnti: undefined, mrnti2: undefined, mrnti3: undefined })
      : employees;
    const ages = employees.map((employee) => toNumber(employee.metrics["age"])).filter((value) => Number.isFinite(value) && value > 0);

    return {
      searchTerm: toCountedStrings(employees.map((employee) => employee.name)),
      region: toCountedStrings(employees.map((employee) => employee.region)),
      position: toCountedStrings(employees.map((employee) => employee.position)),
      department: toCountedStrings(employees.map((employee) => employee.department)),
      affiliateType: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["affiliateType"]))),
      gender: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["gender"]))),
      degree: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["degreeGroup"]))),
      citizenship: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["citizenship"]))),
      projectRole: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["projectRole"]))),
      hIndexGroup: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["hIndexGroup"]))),
      mrnti: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["mrntiGroup"]))),
      // Counted with every filter except MRNTI itself, so the codes next to a chosen one keep
      // their numbers; an employee counts once per code even when several of their codes share it.
      mrntiLevels: toCountedStrings(
        withoutMrnti.flatMap((employee) => Array.from(new Set(getMrntiPaths(employee).flat())))
      ),
      classifier: toCountedStrings(employees.map((employee) => toStringValue(employee.metrics["classifier"]))),
      minAge: ages.length ? Math.min(...ages) : 0,
      maxAge: ages.length ? Math.max(...ages) : 0
    };
  }

  // Whole-table read, cached: the table only changes on Excel imports. Filters run on the
  // cached rows for every request.
  private loadBase(): Promise<Employee[]> {
    return this.baseCache.get("all", async () => {
      const query = `
        SELECT
          id, name, position, department, region, email, phone, h_index, academic_degree,
          scopus_author_id, researcher_id_wos, orcid, gender, citizenship, project_role,
          mrnti, classifier, project_ids, excel_data->>'H-index SCOPUS' AS h_index_scopus,
          excel_data->>'1-Т.МРНТИ-УР1' AS mrnti_title,
          (
            SELECT jsonb_object_agg(key, value)
            FROM jsonb_each(excel_data)
            WHERE key ~ '^[123]-[КТ]\.МРНТИ-УР[123]$'
          ) AS mrnti_levels
        FROM ${this.qualifiedTable}
        -- Employees with a Scopus H-index first (highest first), then the rest alphabetically.
        ORDER BY
          CASE WHEN excel_data->>'H-index SCOPUS' ~ '^[0-9]+(\.[0-9]+)?$'
            THEN (excel_data->>'H-index SCOPUS')::numeric END DESC NULLS LAST,
          (name ~ '^[А-Яа-яЁё]') DESC,
          name
      `;

      const rows = (await this.pool.query<EmployeeRow>(query)).rows;
      const titleVotes = new Map<string, Map<string, number>>();

      const base: Employee[] = rows.map((row) => {
        const mrntiPaths = readMrntiPaths(row.mrnti_levels, row.mrnti, titleVotes);
        const hIndex = toNumber(row.h_index);
        const hIndexScopus = toOptionalNumber(row.h_index_scopus);
        const region = cleanText(row.region);

        return {
          id: toStringValue(row.id),
          name: toStringValue(row.name),
          position: cleanText(row.position),
          department: cleanText(row.department),
          region,
          email: cleanText(row.email),
          phone: cleanText(row.phone),
          avatarUrl: "Не указано",
          projectsIds: toStringValue(row.project_ids)
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
          metrics: {
            hIndex,
            academicDegree: cleanText(row.academic_degree),
            degreeGroup: toDegreeGroup(row.academic_degree),
            scopusAuthorId: cleanText(row.scopus_author_id),
            researcherIdWos: cleanText(row.researcher_id_wos),
            orcid: cleanText(row.orcid),
            age: 0,
            affiliateType: cleanText(row.department),
            gender: cleanText(row.gender),
            citizenship: cleanText(row.citizenship),
            projectRole: cleanText(row.project_role),
            hIndexGroup: toHIndexGroup(hIndex),
            mrnti: cleanText(row.mrnti),
            mrntiGroup: toMrntiGroup(row.mrnti, row.mrnti_title),
            mrntiPaths: mrntiPaths.map((path) => path[path.length - 1]).join(MRNTI_PATH_SEPARATOR),
            classifier: cleanText(row.classifier),
            status: "подтвержденный",
            // Omitted when the export has no Scopus H-index for the employee.
            ...(hIndexScopus !== null ? { hIndexScopus } : {})
          },
          bio: "Не указано",
          publicationsIds: []
        } satisfies Employee;
      });

      unifyMrntiGroups(base);
      // The source spells some titles differently; each code takes its most frequent title.
      this.mrntiTitles = new Map(
        Array.from(titleVotes.entries()).map(([code, counts]) => [
          code,
          Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0]
        ])
      );
      return base;
    });
  }

  private async listAll(filters: EmployeeListFilters): Promise<Employee[]> {
    const base = await this.loadBase();
    const searchTerm = filters.searchTerm ?? filters.q;

    const mrntiSelection = toMrntiSelection(filters);

    return withOverlay(base, this.localEmployees, this.deletedEmployeeIds).filter((employee) => {
      if (filters.region && !matchesRegion(employee.region, filters.region)) {
        return false;
      }
      if (filters.position && !contains(employee.position, filters.position)) {
        return false;
      }
      if (filters.department && !contains(employee.department, filters.department)) {
        return false;
      }
      // Affiliation and MRNTI are multi-select: several values joined by "||", any of them matches.
      const affiliateTypes = splitMultiValue(filters.affiliateType);
      if (
        affiliateTypes.length > 0 &&
        !affiliateTypes.some((value) => contains(toStringValue(employee.metrics["affiliateType"]), value))
      ) {
        return false;
      }
      if (filters.gender && !contains(toStringValue(employee.metrics["gender"]), filters.gender)) {
        return false;
      }
      if (filters.citizenship && !contains(toStringValue(employee.metrics["citizenship"]), filters.citizenship)) {
        return false;
      }
      if (filters.projectRole && !contains(toStringValue(employee.metrics["projectRole"]), filters.projectRole)) {
        return false;
      }
      if (filters.hIndexGroup && !isSame(toStringValue(employee.metrics["hIndexGroup"]), filters.hIndexGroup)) {
        return false;
      }
      if (!matchesMrnti(getMrntiPaths(employee), mrntiSelection)) {
        return false;
      }
      if (filters.classifier && !contains(toStringValue(employee.metrics["classifier"]), filters.classifier)) {
        return false;
      }
      if (filters.degree && !isSame(toStringValue(employee.metrics["degreeGroup"]), filters.degree)) {
        return false;
      }
      const age = toNumber(employee.metrics["age"]);
      if (age > 0) {
        if (filters.minAge !== undefined && age < filters.minAge) {
          return false;
        }
        if (filters.maxAge !== undefined && age > filters.maxAge) {
          return false;
        }
      }
      const hIndex = toNumber(employee.metrics["hIndex"]);
      if (filters.minHIndex !== undefined && hIndex < filters.minHIndex) {
        return false;
      }
      if (filters.maxHIndex !== undefined && hIndex > filters.maxHIndex) {
        return false;
      }
      if (searchTerm) {
        return contains(
          `${employee.name} ${employee.position} ${employee.department} ${toStringValue(employee.metrics["mrnti"])} ${toStringValue(employee.metrics["classifier"])} ${toStringValue(employee.metrics["projectRole"])}`,
          searchTerm
        );
      }
      return true;
    });
  }

  async getById(id: string): Promise<Employee | null> {
    const employees = await this.listAll({});
    return employees.find((item) => item.id === id) ?? null;
  }

  async create(input: Employee): Promise<Employee> {
    const id = input.id || randomUUID();
    const created = { ...input, id };
    this.localEmployees.set(id, created);
    this.deletedEmployeeIds.delete(id);
    return created;
  }

  async update(id: string, input: Partial<Employee>): Promise<Employee | null> {
    const existing = await this.getById(id);
    if (!existing) {
      return null;
    }

    const updated = { ...existing, ...input, id };
    this.localEmployees.set(id, updated);
    this.deletedEmployeeIds.delete(id);
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    this.localEmployees.delete(id);
    this.deletedEmployeeIds.add(id);
    return true;
  }
}

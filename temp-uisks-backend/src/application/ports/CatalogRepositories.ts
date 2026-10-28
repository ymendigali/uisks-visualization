import { Employee } from "../../domain/catalog/Employee";
import { FinanceHistoryItem, FinanceProject, FinanceSummary } from "../../domain/catalog/Finance";
import { Project } from "../../domain/catalog/Project";
import { Publication } from "../../domain/catalog/Publication";
import { ProjectResult } from "../../domain/catalog/ProjectResult";
import { PaginatedResult, PaginationInput } from "./Pagination";

export type ProjectListFilters = {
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
  // Words looked up in titles, abstract and classifiers; all of them must occur.
  keywords?: string;
  sort?: string;
} & PaginationInput;

export type EmployeeListFilters = {
  searchTerm?: string;
  region?: string;
  position?: string;
  department?: string;
  minAge?: number;
  maxAge?: number;
  affiliateType?: string;
  gender?: string;
  citizenship?: string;
  projectRole?: string;
  hIndexGroup?: string;
  mrnti?: string;
  // Second and third MRNTI levels ("02.15", "02.15.21"), multi-select like mrnti.
  mrnti2?: string;
  mrnti3?: string;
  classifier?: string;
  degree?: string;
  minHIndex?: number;
  maxHIndex?: number;
  q?: string;
  // "hindex_desc" (default), "hindex_asc", "name_asc", "name_desc"
  sort?: string;
} & PaginationInput;

export type PublicationListFilters = {
  year?: number;
  type?: string;
  q?: string;
} & PaginationInput;

export interface ProjectFilterOptions {
  irn: string[];
  status: string[];
  region: string[];
  financingType: string[];
  priority: string[];
  applicant: string[];
  contest: string[];
  customer: string[];
  mrnti: string[];
  trl: string[];
}

export interface FilterOptionCountString {
  value: string;
  count: number;
}

export interface FilterOptionCountNumber {
  value: number;
  count: number;
}

export interface ProjectFilterMeta {
  irn: FilterOptionCountString[];
  status: FilterOptionCountString[];
  region: FilterOptionCountString[];
  financingType: FilterOptionCountString[];
  priority: FilterOptionCountString[];
  applicant: FilterOptionCountString[];
  contest: FilterOptionCountString[];
  customer: FilterOptionCountString[];
  mrnti: FilterOptionCountString[];
  trl: FilterOptionCountString[];
  // Projects running in each year, counted with every filter except the period itself.
  yearCounts: FilterOptionCountNumber[];
}

export interface EmployeeFilterOptions {
  searchTerm: string[];
  region: string[];
  position: string[];
  department: string[];
  affiliateType: string[];
  gender: string[];
  degree: string[];
  citizenship: string[];
  projectRole: string[];
  hIndexGroup: string[];
  mrnti: string[];
  mrntiLevels: MrntiLevelOptions;
  classifier: string[];
  minAge: number;
  maxAge: number;
}

// MRNTI levels as "код-текст" options: value is the full code ("02", "02.15", "02.15.21"),
// label shows the level's own segment ("15-Общефилософские проблемы"), parent links the levels.
export interface MrntiLevelOption {
  value: string;
  label: string;
  parent?: string;
}

export interface MrntiLevelOptions {
  level1: MrntiLevelOption[];
  level2: MrntiLevelOption[];
  level3: MrntiLevelOption[];
}

export interface EmployeeFilterMeta {
  searchTerm: FilterOptionCountString[];
  region: FilterOptionCountString[];
  position: FilterOptionCountString[];
  department: FilterOptionCountString[];
  affiliateType: FilterOptionCountString[];
  gender: FilterOptionCountString[];
  degree: FilterOptionCountString[];
  citizenship: FilterOptionCountString[];
  projectRole: FilterOptionCountString[];
  hIndexGroup: FilterOptionCountString[];
  mrnti: FilterOptionCountString[];
  // Employees per MRNTI code of any level, keyed by the full code.
  mrntiLevels: FilterOptionCountString[];
  classifier: FilterOptionCountString[];
  minAge: number;
  maxAge: number;
}

export interface PublicationFilterOptions {
  type: string[];
  year: number[];
  applicant: string[];
}

export interface PublicationFilterMeta {
  type: FilterOptionCountString[];
  year: FilterOptionCountNumber[];
  applicant: FilterOptionCountString[];
}

export interface ProjectRepository {
  list(filters: ProjectListFilters): Promise<PaginatedResult<Project>>;
  getFilters(): Promise<ProjectFilterOptions>;
  getFilterMeta(filters: ProjectListFilters): Promise<ProjectFilterMeta>;
  getById(id: string): Promise<Project | null>;
  create(input: Project): Promise<Project>;
  update(id: string, input: Partial<Project>): Promise<Project | null>;
  delete(id: string): Promise<boolean>;
}

export interface EmployeeRepository {
  list(filters: EmployeeListFilters): Promise<PaginatedResult<Employee>>;
  getFilters(): Promise<EmployeeFilterOptions>;
  getFilterMeta(filters: EmployeeListFilters): Promise<EmployeeFilterMeta>;
  getById(id: string): Promise<Employee | null>;
  create(input: Employee): Promise<Employee>;
  update(id: string, input: Partial<Employee>): Promise<Employee | null>;
  delete(id: string): Promise<boolean>;
}

export interface PublicationRepository {
  list(filters: PublicationListFilters): Promise<PaginatedResult<Publication>>;
  getFilters(): Promise<PublicationFilterOptions>;
  getFilterMeta(filters: PublicationListFilters): Promise<PublicationFilterMeta>;
  getById(id: string): Promise<Publication | null>;
  create(input: Publication): Promise<Publication>;
  update(id: string, input: Partial<Publication>): Promise<Publication | null>;
  delete(id: string): Promise<boolean>;
}

export interface FinanceRepository {
  getSummary(year?: number): Promise<FinanceSummary>;
  getProject(projectId: string): Promise<FinanceProject | null>;
  upsertHistory(projectId: string, item: FinanceHistoryItem): Promise<FinanceProject>;
}

export interface ProjectResultRepository {
  listAll(): Promise<ProjectResult[]>;
}

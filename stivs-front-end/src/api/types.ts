export interface ApiErrorResponse {
  error?: string;
}

export type UserRole = 'admin' | 'staff' | 'viewer';

export interface ApiUser {
  id: string;
  email: string;
  name?: string;
  fullName?: string;
  role?: UserRole;
}

// Access levels (ВНТИ access spec): the backend enforces them; the UI only adapts to them.
export type AccessLevel = 'PREVIEW' | 'INDIVIDUAL' | 'LEGAL_ENTITY' | 'STAFF';
export type AccountType = 'INDIVIDUAL' | 'LEGAL_ENTITY';
export type Permission = 'view_full' | 'view_charts' | 'download_image' | 'export_pdf' | 'bulk_export';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface AccountView {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  accountType: AccountType | null;
  position: string | null;
  phone: string | null;
  verificationStatus: VerificationStatus;
  verificationMethod: string | null;
  organization: { bin: string; name: string; region: string | null; city: string | null } | null;
  accessLevel: AccessLevel;
  permissions: Permission[];
  pendingVerification: boolean;
}

export interface RegistrationPayload {
  accountType: AccountType;
  email: string;
  password: string;
  lastName: string;
  firstName: string;
  middleName?: string;
  phone: string;
  consent: true;
  position?: string;
  organization?: {
    bin: string;
    name: string;
    region: string;
    city?: string;
    street?: string;
    house?: string;
    postalCode?: string;
    phone: string;
    email: string;
  };
  ecp?: { signature: string; signedData: string };
}

export interface OrganizationLookup {
  found: boolean;
  source: string | null;
  organization?: {
    bin: string;
    name: string;
    region: string | null;
    city: string | null;
    street: string | null;
    house: string | null;
    postalCode: string | null;
  };
}

export interface AuthResponse {
  token: string;
  role?: UserRole;
  user: ApiUser;
}

export interface BackendProject {
  id: string;
  title: string;
  lead: string;
  region: string;
  status: string;
  budget: number;
  spent: number;
  startDate: string | null;
  endDate: string | null;
  startYear?: number | null;
  endYear?: number | null;
  tags?: string[];
  description?: string;
  teamIds?: string[];
  publicationsIds?: string[];
  files?: string[];
  financingType?: string;
  priority?: string;
  contest?: string;
  customer?: string;
  mrnti?: string;
  trl?: number | null;
  excelData?: Record<string, unknown>;
}

export interface BackendEmployee {
  id: string;
  name: string;
  position: string;
  department: string;
  region: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  projectsIds?: string[];
  metrics?: Record<string, number | string>;
  bio?: string;
  publicationsIds?: string[];
}

export interface BackendPublication {
  id: string;
  title: string;
  authors: string[];
  year: number;
  type: string;
  doi?: string;
  projectId?: string;
  link?: string;
  abstract?: string;
  pdfUrl?: string;
}

export interface FinanceSummary {
  totalBudget: number;
  totalSpent: number;
  grantsCount: number;
  programsCount: number;
  cofinancingTotal: number;
  byCategory: Array<{ category: string; amount: number }>;
  byRegion: Array<{ region: string; amount: number }>;
}

export interface FinanceFilterOptions {
  irn: string[];
  financingType: string[];
  cofinancing: string[];
  expense: string[];
  priority: string[];
  competition: string[];
  applicant: string[];
  customer: string[];
  status: string[];
  yearRange?: number[];
  minYear?: number;
  maxYear?: number;
}

// Faceted: each list holds the values that still have projects under all OTHER selected
// filters (its own selection excluded), with project counts.
export interface FinanceFilterMeta {
  // Projects matching every selected filter.
  total?: number;
  region?: FilterOptionCountString[];
  irn: FilterOptionCountString[];
  financingType: FilterOptionCountString[];
  cofinancing: FilterOptionCountString[];
  expense: FilterOptionCountString[];
  priority: FilterOptionCountString[];
  competition: FilterOptionCountString[];
  applicant: FilterOptionCountString[];
  customer: FilterOptionCountString[];
  status: FilterOptionCountString[];
  minYear?: number;
  maxYear?: number;
  yearCounts?: Array<{ value: number; count: number }>;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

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

export interface EmployeeFilterOptions {
  searchTerm?: string;
  region: string[];
  position: string[];
  department: string[];
  minAge: number;
  maxAge: number;
  affiliateType: string[];
  gender: string[];
  degree: string[];
  citizenship: string[];
  projectRole: string[];
  hIndexGroup: string[];
  mrnti: string[];
  mrntiLevels?: MrntiLevelOptions;
  classifier: string[];
}

// MRNTI levels as "код-текст" options: value is the full code ("02", "02.15", "02.15.21"),
// label the level's own segment ("15-Общефилософские проблемы"), parent the code one level up.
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

export interface PublicationFilterOptions {
  type: string[];
  year: number[];
  applicant: string[];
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
  mrnti: FilterOptionCountString[];
  trl: FilterOptionCountString[];
  yearCounts?: FilterOptionCountNumber[];
}

export interface EmployeeFilterMeta {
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
  // Employees per MRNTI code of any level.
  mrntiLevels?: FilterOptionCountString[];
  classifier: FilterOptionCountString[];
  minAge: number;
  maxAge: number;
}

export interface PublicationFilterMeta {
  type: FilterOptionCountString[];
  year: FilterOptionCountNumber[];
  applicant: FilterOptionCountString[];
}

export interface DashboardRegionSummary {
  region: string;
  projects: number;
  publications: number;
  employees: number;
  budget: number;
  grants: number;
  programs: number;
}

export interface DashboardFilterOption {
  value: string;
  label: string;
}

export interface DashboardFilterOptions {
  priority: DashboardFilterOption[];
  applicant: DashboardFilterOption[];
  period: DashboardFilterOption[];
}

export interface DashboardSummary {
  projects: {
    total: number;
    grants: number;
    programs: number;
    contracts: number;
    commercialization: number;
    avgDuration: number;
  };
  publications: {
    total: number;
    journals: number;
    conferences: number;
    books: number;
    other: number;
    securityDocuments: number;
    implementations: number;
  };
  people: {
    total: number;
    docents: number;
    professors: number;
    associateProfessors: number;
    femaleSharePercent: number;
    maleSharePercent: number;
  };
  finances: {
    total: number;
    lastYear: number;
    avgExpense: number;
    budgetUsage: number;
    regionalPrograms: number;
  };
  byRegion: DashboardRegionSummary[];
}

export interface PublicationsAnalyticsQuery {
  region?: string;
  yearFrom?: number;
  yearTo?: number;
  irn?: string;
  financingType?: string;
  priority?: string;
  contest?: string;
  applicant?: string;
  customer?: string;
  mrnti?: string;
  status?: string;
}

export interface PublicationsSummary {
  total: number;
  domestic: number;
  foreign: number;
  scopus: number;
  wos: number;
  patents: number;
  implementations: number;
  projects: number;
}

export interface PublicationsTimeseriesItem {
  year: number;
  total: number;
  domestic: number;
  foreign: number;
  scopus: number;
  wos: number;
  patents: number;
  implementations: number;
}

// Results per region for the map heat map (all filters except the region itself).
export interface PublicationsRegionItem {
  region: string;
  publications: number;
  patents: number;
  implementations: number;
}

export interface PublicationsDistributions {
  scopusWos: { scopus: number; wos: number };
  // value = publications; short is the abbreviation from the export ("НоЖЗ"), may be empty.
  priorities: Array<{ priority: string; short: string; value: number; patents: number; implementations: number }>;
  topApplicants: Array<{ name: string; value: number }>;
  patentsVsImplementations: { patents: number; implementations: number };
}

export interface PublicationsAnalyticsFilterOptions {
  irn: FilterOptionCountString[];
  financingType: FilterOptionCountString[];
  priority: FilterOptionCountString[];
  contest: FilterOptionCountString[];
  applicant: FilterOptionCountString[];
  customer: FilterOptionCountString[];
  mrnti: FilterOptionCountString[];
  status: FilterOptionCountString[];
  region: FilterOptionCountString[];
  yearRange: { min: number | null; max: number | null };
}

// GET /api/v1/publications/organizations: articles, citations and authors per organization (one period).
export interface OrganizationPublication {
  id: number;
  nameRu: string;
  nameKk: string;
  nameEn: string;
  articles: number;
  citations: number;
  authors: number;
  region: string; // canonical map name, e.g. "Город Алматы"
  regionRu: string;
  regionKk: string;
  regionEn: string;
}

export interface OrganizationPublicationRegion {
  region: string;
  regionRu: string;
  regionKk: string;
  regionEn: string;
  organizations: number;
  articles: number;
  citations: number;
  authors: number;
  // Region-level indicators for the standardized indices, from the authors sheet of
  // «Организации Публикации цитир» (null when it has not been imported). B2 and D3 need
  // article-level data that the file does not have yet.
  authorsInBase?: number | null; // authors listed for the region
  medianHIndex?: number | null;
  meanHIndex?: number | null; // B3 (see regionIndices.ts for why the mean)
  top10Share?: number | null; // C1: articles of the top-10 authors / articles of all the region's authors, 0–1
  activeAuthors?: number | null; // C2: authors with ≥ activeMinArticles articles over the period
  citedShare?: number | null; // B2: share of articles with ≥1 citation, 0–1
  interregionalShare?: number | null; // D3: share of articles with co-authors from other regions, 0–1
}

export interface OrganizationPublicationsReport {
  period: string;
  activeMinArticles?: number; // C2 threshold: an author with at least this many articles is active
  totals: { organizations: number; articles: number; citations: number; authors: number };
  regions: OrganizationPublicationRegion[];
  items: OrganizationPublication[];
}

// GET /api/v1/publications/trl: projects by start year in TRL groups 1–3 / 4–6 / 7–9.
export interface PublicationsTrl {
  items: Array<{ year: number; low: number; mid: number; high: number }>;
  unknown: number; // projects without a TRL
}

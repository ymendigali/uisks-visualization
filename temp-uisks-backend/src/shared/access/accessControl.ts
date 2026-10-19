import { User } from "../../domain/users/User";

// Access levels (based on the ВНТИ access spec §2, §7; viewing was later opened to everyone):
//   PREVIEW      — not signed in: every section and record can be viewed, nothing can be downloaded
//   INDIVIDUAL   — identified person: view everything permitted, charts as images, no data export
//   LEGAL_ENTITY — verified organization representative: + PDF export, bulk export if granted
//   STAFF        — admin/staff accounts of the operator
export type AccessLevel = "PREVIEW" | "INDIVIDUAL" | "LEGAL_ENTITY" | "STAFF";

export type Permission =
  | "view_full" // all records and all permitted sections
  | "view_charts" // charts and dashboards
  | "download_image" // chart/dashboard as PNG/JPEG
  | "export_pdf" // table export in permitted formats
  | "bulk_export"; // mass export (by permission only)

const MATRIX: Record<AccessLevel, Permission[]> = {
  PREVIEW: ["view_full", "view_charts"],
  INDIVIDUAL: ["view_full", "view_charts", "download_image"],
  LEGAL_ENTITY: ["view_full", "view_charts", "download_image", "export_pdf"],
  STAFF: ["view_full", "view_charts", "download_image", "export_pdf", "bulk_export"]
};

// Formats a legal entity may export tables in (spec §5.2). Raw/tabular formats are never allowed.
export const ALLOWED_EXPORT_FORMATS = ["pdf"] as const;

// Page size for regular (non-export) list requests; larger reads must go through export.
export const MAX_VIEW_PAGE_SIZE = 100;

// An export above this many records is a bulk export and needs an explicit grant (spec §5.2).
export const BULK_EXPORT_THRESHOLD = 5000;

export const PREVIEW_MESSAGE = "Для просмотра полной информации необходимо зарегистрироваться или войти в систему";
export const SIGN_IN_FOR_DOWNLOAD_MESSAGE = "Скачивание и выгрузка данных доступны после входа в систему";

export interface AccessContext {
  level: AccessLevel;
  permissions: Permission[];
  user: User | null;
  // Set for legal entities whose organization/authority is not confirmed yet.
  pendingVerification: boolean;
}

// Spec §10: authentication → user type → verification → role → permissions.
export const resolveAccess = (user: User | null): AccessContext => {
  if (!user) {
    return { level: "PREVIEW", permissions: MATRIX.PREVIEW, user: null, pendingVerification: false };
  }

  if (user.role === "admin" || user.role === "staff") {
    return { level: "STAFF", permissions: MATRIX.STAFF, user, pendingVerification: false };
  }

  // A legal entity gets export rights only after its organization and authority are verified;
  // until then it works with individual-level rights.
  if (user.accountType === "LEGAL_ENTITY") {
    const verified = user.verificationStatus === "verified";
    const permissions = verified ? [...MATRIX.LEGAL_ENTITY] : [...MATRIX.INDIVIDUAL];
    if (verified && user.bulkExportAllowed) {
      permissions.push("bulk_export");
    }
    return { level: verified ? "LEGAL_ENTITY" : "INDIVIDUAL", permissions, user, pendingVerification: !verified };
  }

  // Individuals and older accounts without a type.
  return { level: "INDIVIDUAL", permissions: MATRIX.INDIVIDUAL, user, pendingVerification: false };
};

export const can = (access: AccessContext, permission: Permission): boolean => access.permissions.includes(permission);

export type UserRole = "admin" | "staff" | "viewer";

// INDIVIDUAL — identified person (limited access); LEGAL_ENTITY — organization representative
// (full permitted access once verified). Staff/admin accounts have no account type.
export type AccountType = "INDIVIDUAL" | "LEGAL_ENTITY";

export type VerificationStatus = "unverified" | "pending" | "verified" | "rejected";

export interface Organization {
  id: string;
  bin: string;
  name: string;
  region: string | null;
  city: string | null;
  street: string | null;
  house: string | null;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  source: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  role: UserRole;
  accountType: AccountType | null;
  position: string | null;
  phone: string | null;
  verificationStatus: VerificationStatus;
  verificationMethod: string | null;
  bulkExportAllowed: boolean;
  organization: Organization | null;
  createdAt: Date;
  updatedAt: Date;
}

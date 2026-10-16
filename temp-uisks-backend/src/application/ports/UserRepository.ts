import { AccountType, Organization, User, UserRole, VerificationStatus } from "../../domain/users/User";

export interface CreateUserInput {
  email: string;
  fullName: string;
  passwordHash: string;
  role?: UserRole;
  accountType?: AccountType | null;
  organizationId?: string | null;
  position?: string | null;
  phone?: string | null;
  verificationStatus?: VerificationStatus;
  verificationMethod?: string | null;
  ecpSignature?: string | null;
  ecpSignedData?: string | null;
}

export type OrganizationInput = Omit<Organization, "id" | "source"> & { source?: string };

export interface AuditEntry {
  userId: string | null;
  email: string | null;
  accountType: string | null;
  organizationBin: string | null;
  action: "export" | "bulk_export" | "image" | "denied";
  dataset: string;
  format: string | null;
  records: number | null;
  ip: string | null;
}

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  create(input: CreateUserInput): Promise<User>;
  findOrganizationByBin(bin: string): Promise<Organization | null>;
  // Creates the organization or fills its empty fields; an existing BIN is never duplicated.
  upsertOrganization(input: OrganizationInput): Promise<Organization>;
  listUsers(): Promise<User[]>;
  updateAccess(
    id: string,
    patch: { verificationStatus?: VerificationStatus; verificationMethod?: string | null; bulkExportAllowed?: boolean }
  ): Promise<User | null>;
  logAudit(entry: AuditEntry): Promise<void>;
}

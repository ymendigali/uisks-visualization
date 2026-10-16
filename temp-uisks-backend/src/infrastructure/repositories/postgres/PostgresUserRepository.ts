import { Pool } from "pg";
import { AccountType, Organization, User, UserRole, VerificationStatus } from "../../../domain/users/User";
import {
  AuditEntry,
  CreateUserInput,
  OrganizationInput,
  UserRepository
} from "../../../application/ports/UserRepository";

type UserRow = {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role: UserRole;
  account_type: AccountType | null;
  position: string | null;
  phone: string | null;
  verification_status: VerificationStatus;
  verification_method: string | null;
  bulk_export_allowed: boolean;
  created_at: Date;
  updated_at: Date;
  org_id: string | null;
  org_bin: string | null;
  org_name: string | null;
  org_region: string | null;
  org_city: string | null;
  org_street: string | null;
  org_house: string | null;
  org_postal_code: string | null;
  org_phone: string | null;
  org_email: string | null;
  org_source: string | null;
};

type OrganizationRow = {
  id: string;
  bin: string;
  name: string;
  region: string | null;
  city: string | null;
  street: string | null;
  house: string | null;
  postal_code: string | null;
  phone: string | null;
  email: string | null;
  source: string;
};

const USER_SELECT = `
  SELECT u.id, u.email, u.full_name, u.password_hash, u.role, u.account_type, u.position, u.phone,
         u.verification_status, u.verification_method, u.bulk_export_allowed, u.created_at, u.updated_at,
         o.id AS org_id, o.bin AS org_bin, o.name AS org_name, o.region AS org_region, o.city AS org_city,
         o.street AS org_street, o.house AS org_house, o.postal_code AS org_postal_code,
         o.phone AS org_phone, o.email AS org_email, o.source AS org_source
  FROM users u
  LEFT JOIN organizations o ON o.id = u.organization_id`;

const toOrganization = (row: OrganizationRow): Organization => ({
  id: row.id,
  bin: row.bin,
  name: row.name,
  region: row.region,
  city: row.city,
  street: row.street,
  house: row.house,
  postalCode: row.postal_code,
  phone: row.phone,
  email: row.email,
  source: row.source
});

const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  fullName: row.full_name,
  passwordHash: row.password_hash,
  role: row.role,
  accountType: row.account_type,
  position: row.position,
  phone: row.phone,
  verificationStatus: row.verification_status,
  verificationMethod: row.verification_method,
  bulkExportAllowed: row.bulk_export_allowed,
  organization: row.org_id
    ? toOrganization({
        id: row.org_id,
        bin: row.org_bin ?? "",
        name: row.org_name ?? "",
        region: row.org_region,
        city: row.org_city,
        street: row.org_street,
        house: row.org_house,
        postal_code: row.org_postal_code,
        phone: row.org_phone,
        email: row.org_email,
        source: row.org_source ?? "manual"
      })
    : null,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

export class PostgresUserRepository implements UserRepository {
  constructor(private readonly usersDbPool: Pool) {}

  async findByEmail(email: string): Promise<User | null> {
    const result = await this.usersDbPool.query<UserRow>(`${USER_SELECT} WHERE u.email = $1`, [email]);
    return result.rowCount ? toUser(result.rows[0]) : null;
  }

  async findById(id: string): Promise<User | null> {
    const result = await this.usersDbPool.query<UserRow>(`${USER_SELECT} WHERE u.id = $1`, [id]);
    return result.rowCount ? toUser(result.rows[0]) : null;
  }

  async create(input: CreateUserInput): Promise<User> {
    const inserted = await this.usersDbPool.query<{ id: string }>(
      `INSERT INTO users (email, full_name, password_hash, role, account_type, organization_id, position, phone,
                          verification_status, verification_method, ecp_signature, ecp_signed_data, ecp_signed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CASE WHEN $11::text IS NULL THEN NULL ELSE NOW() END)
       RETURNING id`,
      [
        input.email,
        input.fullName,
        input.passwordHash,
        input.role ?? "viewer",
        input.accountType ?? null,
        input.organizationId ?? null,
        input.position ?? null,
        input.phone ?? null,
        input.verificationStatus ?? "unverified",
        input.verificationMethod ?? null,
        input.ecpSignature ?? null,
        input.ecpSignedData ?? null
      ]
    );
    const user = await this.findById(inserted.rows[0].id);
    if (!user) {
      throw new Error("User was not created");
    }
    return user;
  }

  async findOrganizationByBin(bin: string): Promise<Organization | null> {
    const result = await this.usersDbPool.query<OrganizationRow>(`SELECT * FROM organizations WHERE bin = $1`, [bin]);
    return result.rowCount ? toOrganization(result.rows[0]) : null;
  }

  async upsertOrganization(input: OrganizationInput): Promise<Organization> {
    const result = await this.usersDbPool.query<OrganizationRow>(
      `INSERT INTO organizations (bin, name, region, city, street, house, postal_code, phone, email, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (bin) DO UPDATE SET
         region = COALESCE(organizations.region, EXCLUDED.region),
         city = COALESCE(organizations.city, EXCLUDED.city),
         street = COALESCE(organizations.street, EXCLUDED.street),
         house = COALESCE(organizations.house, EXCLUDED.house),
         postal_code = COALESCE(organizations.postal_code, EXCLUDED.postal_code),
         phone = COALESCE(organizations.phone, EXCLUDED.phone),
         email = COALESCE(organizations.email, EXCLUDED.email),
         updated_at = NOW()
       RETURNING *`,
      [
        input.bin,
        input.name,
        input.region,
        input.city,
        input.street,
        input.house,
        input.postalCode,
        input.phone,
        input.email,
        input.source ?? "manual"
      ]
    );
    return toOrganization(result.rows[0]);
  }

  async listUsers(): Promise<User[]> {
    const result = await this.usersDbPool.query<UserRow>(`${USER_SELECT} ORDER BY u.created_at DESC`);
    return result.rows.map(toUser);
  }

  async updateAccess(
    id: string,
    patch: { verificationStatus?: VerificationStatus; verificationMethod?: string | null; bulkExportAllowed?: boolean }
  ): Promise<User | null> {
    await this.usersDbPool.query(
      `UPDATE users SET
         verification_status = COALESCE($2, verification_status),
         verification_method = CASE WHEN $2::text IS NULL THEN verification_method ELSE COALESCE($3, verification_method) END,
         bulk_export_allowed = COALESCE($4, bulk_export_allowed),
         updated_at = NOW()
       WHERE id = $1`,
      [id, patch.verificationStatus ?? null, patch.verificationMethod ?? null, patch.bulkExportAllowed ?? null]
    );
    return this.findById(id);
  }

  async logAudit(entry: AuditEntry): Promise<void> {
    await this.usersDbPool.query(
      `INSERT INTO access_audit_log (user_id, email, account_type, organization_bin, action, dataset, format, records, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        entry.userId,
        entry.email,
        entry.accountType,
        entry.organizationBin,
        entry.action,
        entry.dataset,
        entry.format,
        entry.records,
        entry.ip
      ]
    );
  }
}

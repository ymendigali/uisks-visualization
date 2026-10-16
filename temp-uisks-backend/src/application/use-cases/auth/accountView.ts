import { User } from "../../../domain/users/User";
import { resolveAccess } from "../../../shared/access/accessControl";

// What the frontend receives about the signed-in account: identity, organization and the
// effective access level/permissions (the frontend only adapts the UI; the backend enforces).
export const toAccountView = (user: User) => {
  const access = resolveAccess(user);
  return {
    id: user.id,
    email: user.email,
    name: user.fullName,
    role: user.role,
    accountType: user.accountType,
    position: user.position,
    phone: user.phone,
    verificationStatus: user.verificationStatus,
    verificationMethod: user.verificationMethod,
    organization: user.organization
      ? { bin: user.organization.bin, name: user.organization.name, region: user.organization.region, city: user.organization.city }
      : null,
    accessLevel: access.level,
    permissions: access.permissions,
    pendingVerification: access.pendingVerification
  };
};

export type AccountView = ReturnType<typeof toAccountView>;

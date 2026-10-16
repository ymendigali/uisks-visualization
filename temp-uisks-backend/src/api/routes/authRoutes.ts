import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/http/asyncHandler";
import { LoginUserUseCase } from "../../application/use-cases/auth/LoginUserUseCase";
import { RegisterUserUseCase } from "../../application/use-cases/auth/RegisterUserUseCase";
import { toAccountView } from "../../application/use-cases/auth/accountView";
import { JwtService } from "../../infrastructure/services/JwtService";
import { InMemoryTokenBlacklist } from "../../infrastructure/services/InMemoryTokenBlacklist";
import { authMiddleware, AuthenticatedRequest, requireRole } from "../../shared/http/authMiddleware";
import { UserRepository } from "../../application/ports/UserRepository";
import { AppError } from "../../shared/http/errors";
import { RateLimiter } from "../../shared/access/rateLimiter";
import { AccessRequest, requirePermission } from "../../shared/access/accessMiddleware";
import { isValidKzIdentifier } from "../../shared/validation/kzIdentifiers";

const clientIp = (req: { headers: Record<string, unknown>; socket: { remoteAddress?: string } }): string =>
  (String(req.headers["x-forwarded-for"] ?? "").split(",")[0] || req.socket.remoteAddress || "").trim();

export const buildAuthRoutes = (
  registerUserUseCase: RegisterUserUseCase,
  loginUserUseCase: LoginUserUseCase,
  jwtService: JwtService,
  tokenBlacklist: InMemoryTokenBlacklist,
  userRepository: UserRepository
): Router => {
  const router = Router();
  // Brute-force protection for credentials and sign-ups (spec §9: rate limiting).
  const authLimiter = new RateLimiter(10, 60_000);
  const imageLimiter = new RateLimiter(60, 60 * 60_000);

  const limitAuth = (req: Parameters<typeof clientIp>[0]) => {
    if (!authLimiter.take(clientIp(req))) {
      throw new AppError("Слишком много попыток. Повторите через минуту.", 429);
    }
  };

  router.post(
    "/register",
    asyncHandler(async (req, res) => {
      limitAuth(req);
      const result = await registerUserUseCase.execute(req.body);
      res.status(201).json(result);
    })
  );

  router.post(
    "/login",
    asyncHandler(async (req, res) => {
      limitAuth(req);
      const result = await loginUserUseCase.execute(req.body);
      res.status(200).json(result);
    })
  );

  router.post(
    "/logout",
    authMiddleware(jwtService, tokenBlacklist),
    asyncHandler(async (req, res) => {
      const authReq = req as AuthenticatedRequest;
      if (authReq.token) {
        tokenBlacklist.revoke(authReq.token);
      }

      res.status(200).json({ success: true });
    })
  );

  router.get(
    "/me",
    authMiddleware(jwtService, tokenBlacklist),
    asyncHandler(async (req, res) => {
      const authReq = req as AuthenticatedRequest;
      const user = await userRepository.findById(authReq.userId || "");

      if (!user) {
        throw new AppError("Unauthorized", 401);
      }

      const account = toAccountView(user);
      res.status(200).json({ user: account, role: user.role });
    })
  );

  // Registration autofill: an organization already registered by another representative.
  // The AIS NCSTE lookup will plug in here once that integration is agreed (spec §5, §12).
  router.get(
    "/organizations/:bin",
    asyncHandler(async (req, res) => {
      limitAuth(req);
      const bin = String(req.params.bin);
      if (!isValidKzIdentifier(bin)) {
        throw new AppError("Некорректный БИН", 400);
      }
      const organization = await userRepository.findOrganizationByBin(bin);
      if (!organization) {
        res.status(200).json({ found: false, source: null });
        return;
      }
      // Public lookup: only fields that are printed on the organization's registration card.
      res.status(200).json({
        found: true,
        source: organization.source,
        organization: {
          bin: organization.bin,
          name: organization.name,
          region: organization.region,
          city: organization.city,
          street: organization.street,
          house: organization.house,
          postalCode: organization.postalCode
        }
      });
    })
  );

  // Chart/dashboard image downloads are made in the browser; the client reports them here
  // so they land in the same journal as exports (spec §9).
  router.post(
    "/audit/image",
    requirePermission("download_image"),
    asyncHandler(async (req, res) => {
      const access = (req as AccessRequest).access;
      const body = z
        .object({ dataset: z.string().min(1).max(120), format: z.enum(["png", "jpeg"]) })
        .safeParse(req.body);
      if (!body.success) {
        throw new AppError("Некорректный запрос", 400);
      }
      if (!imageLimiter.take(access?.user?.id ?? clientIp(req))) {
        throw new AppError("Слишком много скачиваний. Попробуйте позже.", 429);
      }
      await userRepository.logAudit({
        userId: access?.user?.id ?? null,
        email: access?.user?.email ?? null,
        accountType: access?.user?.accountType ?? access?.level ?? null,
        organizationBin: access?.user?.organization?.bin ?? null,
        action: "image",
        dataset: body.data.dataset,
        format: body.data.format,
        records: null,
        ip: clientIp(req)
      });
      res.status(201).json({ success: true });
    })
  );

  // Operator console: accounts and their verification (until ЭЦП verification is automated).
  router.get(
    "/admin/users",
    authMiddleware(jwtService, tokenBlacklist),
    requireRole("admin", "staff"),
    asyncHandler(async (_req, res) => {
      const users = await userRepository.listUsers();
      res.status(200).json({ items: users.map(toAccountView) });
    })
  );

  router.patch(
    "/admin/users/:id/access",
    authMiddleware(jwtService, tokenBlacklist),
    requireRole("admin"),
    asyncHandler(async (req, res) => {
      const patch = z
        .object({
          verificationStatus: z.enum(["unverified", "pending", "verified", "rejected"]).optional(),
          bulkExportAllowed: z.boolean().optional()
        })
        .safeParse(req.body);
      if (!patch.success) {
        throw new AppError("Некорректный запрос", 400);
      }
      const user = await userRepository.updateAccess(String(req.params.id), {
        ...patch.data,
        verificationMethod: patch.data.verificationStatus === "verified" ? "admin" : undefined
      });
      if (!user) {
        throw new AppError("Пользователь не найден", 404);
      }
      res.status(200).json({ user: toAccountView(user) });
    })
  );

  return router;
};

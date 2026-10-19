import { NextFunction, Request, Response } from "express";
import { JwtService } from "../../infrastructure/services/JwtService";
import { InMemoryTokenBlacklist } from "../../infrastructure/services/InMemoryTokenBlacklist";
import { UserRepository } from "../../application/ports/UserRepository";
import { AppError } from "../http/errors";
import {
  AccessContext,
  ALLOWED_EXPORT_FORMATS,
  BULK_EXPORT_THRESHOLD,
  can,
  MAX_VIEW_PAGE_SIZE,
  Permission,
  PREVIEW_MESSAGE,
  resolveAccess,
  SIGN_IN_FOR_DOWNLOAD_MESSAGE
} from "./accessControl";
import { RateLimiter } from "./rateLimiter";

export type AccessRequest = Request & { access?: AccessContext };

const clientIp = (req: Request): string =>
  (req.headers["x-forwarded-for"]?.toString().split(",")[0] ?? req.socket.remoteAddress ?? "").trim();

// Resolves who is calling. A missing, expired or revoked token means PREVIEW, not an error:
// public sections must keep working for anonymous visitors.
export const resolveAccessMiddleware =
  (jwtService: JwtService, tokenBlacklist: InMemoryTokenBlacklist, userRepository: UserRepository) =>
  async (req: AccessRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.headers.authorization;
      let user = null;
      if (header?.startsWith("Bearer ")) {
        const token = header.slice("Bearer ".length);
        if (!tokenBlacklist.isRevoked(token)) {
          try {
            const payload = jwtService.verify(token);
            user = await userRepository.findById(payload.sub);
          } catch {
            user = null;
          }
        }
      }
      req.access = resolveAccess(user);
      next();
    } catch (error) {
      next(error);
    }
  };

const accessOf = (req: AccessRequest): AccessContext => req.access ?? resolveAccess(null);

// Closed sections (Финансы, Результативность…): 401 for anonymous visitors, 403 without the right.
export const requirePermission =
  (permission: Permission) =>
  (req: AccessRequest, _res: Response, next: NextFunction): void => {
    const access = accessOf(req);
    if (!can(access, permission) && access.level === "PREVIEW") {
      throw new AppError(permission === "view_full" || permission === "view_charts" ? PREVIEW_MESSAGE : SIGN_IN_FOR_DOWNLOAD_MESSAGE, 401);
    }
    if (!can(access, permission)) {
      throw new AppError("Недостаточно прав для этого действия", 403);
    }
    next();
  };

// List endpoints (Проекты, Сотрудники):
//   - export=<format>: PDF export rights (+ bulk grant above the threshold), rate-limited, journaled
//   - otherwise: page size capped, so whole tables can't be pulled through the regular API
export const listAccessMiddleware =
  (dataset: string, userRepository: UserRepository, exportLimiter: RateLimiter) =>
  async (req: AccessRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (req.method !== "GET" || req.path !== "/") {
        next();
        return;
      }
      const access = accessOf(req);
      const query = req.query as Record<string, unknown>;
      const requestedLimit = Number(query.limit ?? 20);
      const exportFormat = query.export?.toString().toLowerCase();

      if (exportFormat) {
        const audit = (action: "denied" | "export" | "bulk_export", records: number | null) =>
          userRepository.logAudit({
            userId: access.user?.id ?? null,
            email: access.user?.email ?? null,
            accountType: access.user?.accountType ?? access.level,
            organizationBin: access.user?.organization?.bin ?? null,
            action,
            dataset,
            format: exportFormat,
            records,
            ip: clientIp(req)
          });

        if (access.level === "PREVIEW") {
          throw new AppError(SIGN_IN_FOR_DOWNLOAD_MESSAGE, 401);
        }
        if (!can(access, "export_pdf") || !(ALLOWED_EXPORT_FORMATS as readonly string[]).includes(exportFormat)) {
          await audit("denied", null);
          throw new AppError("Выгрузка данных доступна только верифицированным юридическим лицам (формат PDF)", 403);
        }
        const isBulk = Number.isFinite(requestedLimit) && requestedLimit > BULK_EXPORT_THRESHOLD;
        if (isBulk && !can(access, "bulk_export")) {
          await audit("denied", requestedLimit);
          throw new AppError(
            `Массовая выгрузка (более ${BULK_EXPORT_THRESHOLD} записей) доступна только по отдельному разрешению. Уточните фильтры.`,
            403
          );
        }
        if (!exportLimiter.take(access.user?.id ?? clientIp(req))) {
          throw new AppError("Слишком много выгрузок. Попробуйте позже.", 429);
        }

        // Journal the export with the number of records actually returned.
        const originalJson = res.json.bind(res);
        res.json = (body: unknown) => {
          const records = Array.isArray((body as { items?: unknown[] })?.items)
            ? (body as { items: unknown[] }).items.length
            : null;
          void audit(isBulk ? "bulk_export" : "export", records).catch(() => undefined);
          return originalJson(body);
        };
        next();
        return;
      }

      if (Number.isFinite(requestedLimit) && requestedLimit > MAX_VIEW_PAGE_SIZE) {
        query.limit = String(MAX_VIEW_PAGE_SIZE);
      }
      next();
    } catch (error) {
      next(error);
    }
  };

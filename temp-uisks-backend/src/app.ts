import express from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import { healthRoutes } from "./api/routes/healthRoutes";
import { buildAuthRoutes } from "./api/routes/authRoutes";
import { PostgresUserRepository } from "./infrastructure/repositories/postgres/PostgresUserRepository";
import { usersDbPool } from "./shared/db/postgresPool";
import { PasswordService } from "./infrastructure/services/PasswordService";
import { JwtService } from "./infrastructure/services/JwtService";
import { env } from "./shared/config/env";
import { RegisterUserUseCase } from "./application/use-cases/auth/RegisterUserUseCase";
import { LoginUserUseCase } from "./application/use-cases/auth/LoginUserUseCase";
import { FileSystemSqlTemplateRepository } from "./infrastructure/repositories/filesystem/FileSystemSqlTemplateRepository";
import { toHttpError } from "./shared/http/errors";
import { listAccessMiddleware, requirePermission, resolveAccessMiddleware } from "./shared/access/accessMiddleware";
import { RateLimiter } from "./shared/access/rateLimiter";
import { appDbPool } from "./shared/db/mysqlPool";
import { createLegacyRepositories } from "./infrastructure/repositories/legacy/LegacyCatalogRepository";
import { ProjectService } from "./application/use-cases/catalog/ProjectService";
import { EmployeeService } from "./application/use-cases/catalog/EmployeeService";
import { PublicationService } from "./application/use-cases/catalog/PublicationService";
import { FinanceService } from "./application/use-cases/catalog/FinanceService";
import { buildProjectRoutes } from "./api/routes/projectRoutes";
import { buildEmployeeRoutes } from "./api/routes/employeeRoutes";
import { buildPublicationRoutes } from "./api/routes/publicationRoutes";
import { buildFinanceRoutes } from "./api/routes/financeRoutes";
import { buildDashboardRoutes } from "./api/routes/dashboardRoutes";
import { InMemoryTokenBlacklist } from "./infrastructure/services/InMemoryTokenBlacklist";
import { openApiSpec } from "./api/docs/openapi";
import { DashboardService } from "./application/use-cases/dashboard/DashboardService";
import { PostgresProjectRepository } from "./infrastructure/repositories/postgres/PostgresProjectRepository";
import { PostgresEmployeeRepository } from "./infrastructure/repositories/postgres/PostgresEmployeeRepository";
import { PostgresProjectResultRepository } from "./infrastructure/repositories/postgres/PostgresProjectResultRepository";
import { PostgresOrganizationPublicationRepository } from "./infrastructure/repositories/postgres/PostgresOrganizationPublicationRepository";
import { buildOrganizationPublicationRoutes } from "./api/routes/organizationPublicationRoutes";

export const buildApp = (): express.Express => {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.get("/docs-json", (_req, res) => {
    res.status(200).json(openApiSpec);
  });
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  const userRepository = new PostgresUserRepository(usersDbPool);
  const passwordService = new PasswordService();
  const jwtService = new JwtService(env.JWT_SECRET, env.JWT_EXPIRES_IN);
  const tokenBlacklist = new InMemoryTokenBlacklist();
  const sqlTemplateRepository = new FileSystemSqlTemplateRepository(env.SQL_EXAMPLE_BASE);

  const registerUserUseCase = new RegisterUserUseCase(userRepository, passwordService, jwtService);
  const loginUserUseCase = new LoginUserUseCase(userRepository, passwordService, jwtService);

  const { publicationRepository, financeRepository } = createLegacyRepositories(
    appDbPool,
    sqlTemplateRepository,
    env.APP_DB_LOCALE
  );

  const projectRepository = new PostgresProjectRepository(usersDbPool, env.USERS_PROJECTS_TABLE);
  const employeeRepository = new PostgresEmployeeRepository(usersDbPool, env.USERS_EMPLOYEES_TABLE);
  const projectResultRepository = new PostgresProjectResultRepository(usersDbPool, env.USERS_PROJECT_RESULTS_TABLE);
  const organizationPublicationRepository = new PostgresOrganizationPublicationRepository(usersDbPool, env.USERS_ORG_PUBLICATIONS_TABLE, env.USERS_ORG_AUTHORS_TABLE);

  const projectService = new ProjectService(projectRepository);
  const employeeService = new EmployeeService(employeeRepository);
  const publicationService = new PublicationService(publicationRepository, projectResultRepository);
  const financeService = new FinanceService(financeRepository, projectRepository);
  const dashboardService = new DashboardService(projectRepository, employeeRepository, projectResultRepository);

  // Who is calling (PREVIEW when not signed in) — every /api/v1 route can check access.
  app.use("/api/v1", resolveAccessMiddleware(jwtService, tokenBlacklist, userRepository));
  // Exports per user/IP: 30 per hour (spec §9: rate limiting of bulk downloads).
  const exportLimiter = new RateLimiter(30, 60 * 60_000);

  app.use("/api/v1", healthRoutes);
  app.use(
    "/api/v1/auth",
    buildAuthRoutes(registerUserUseCase, loginUserUseCase, jwtService, tokenBlacklist, userRepository)
  );
  // Preview sections: ≤5 records without sign-in; exports only for verified legal entities.
  app.use("/api/v1/projects", listAccessMiddleware("projects", userRepository, exportLimiter), buildProjectRoutes(projectService, jwtService, tokenBlacklist));
  app.use("/api/v1/employees", listAccessMiddleware("employees", userRepository, exportLimiter), buildEmployeeRoutes(employeeService, jwtService, tokenBlacklist));
  // Closed for anonymous visitors (spec §4: "Остальные разделы закрыть").
  // Mounted before the publications router, whose "/:id" route would otherwise catch "/organizations".
  app.use("/api/v1/publications/organizations", requirePermission("view_full"), buildOrganizationPublicationRoutes(organizationPublicationRepository));
  app.use("/api/v1/publications", requirePermission("view_full"), buildPublicationRoutes(publicationService, jwtService, tokenBlacklist));
  app.use("/api/v1/finances", requirePermission("view_full"), buildFinanceRoutes(financeService, jwtService, tokenBlacklist));
  app.use("/api/v1/dashboard", buildDashboardRoutes(dashboardService));

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const httpError = toHttpError(error);
    res.status(httpError.status).json({ error: httpError.message });
  });

  return app;
};

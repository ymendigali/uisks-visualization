import { Router } from "express";
import { PostgresOrganizationPublicationRepository } from "../../infrastructure/repositories/postgres/PostgresOrganizationPublicationRepository";
import { asyncHandler } from "../../shared/http/asyncHandler";

// GET /api/v1/publications/organizations: articles, citations and authors per organization and region.
export const buildOrganizationPublicationRoutes = (repository: PostgresOrganizationPublicationRepository): Router => {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (_req, res) => {
      res.json(await repository.getReport());
    })
  );
  return router;
};

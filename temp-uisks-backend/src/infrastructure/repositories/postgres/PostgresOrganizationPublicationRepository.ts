import { Pool } from "pg";
import { CATALOG_CACHE_TTL_MS, TtlCache } from "../../../shared/cache/ttlCache";

// Articles, citations and authors per organization over one period
// (imported by scripts/import-organization-publications-xlsx.mjs).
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
}

export interface OrganizationPublicationsReport {
  period: string;
  totals: { organizations: number; articles: number; citations: number; authors: number };
  regions: OrganizationPublicationRegion[];
  items: OrganizationPublication[];
}

type Row = {
  id: number;
  name_ru: string;
  name_kk: string | null;
  name_en: string | null;
  articles: number;
  citations: number;
  authors: number;
  region: string | null;
  region_ru: string | null;
  region_kk: string | null;
  region_en: string | null;
  period: string | null;
};

const EMPTY: OrganizationPublicationsReport = {
  period: "",
  totals: { organizations: 0, articles: 0, citations: 0, authors: 0 },
  regions: [],
  items: []
};

export class PostgresOrganizationPublicationRepository {
  private readonly table: string;

  private readonly cache = new TtlCache<OrganizationPublicationsReport>(CATALOG_CACHE_TTL_MS);

  constructor(
    private readonly pool: Pool,
    tableName: string
  ) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tableName)) {
      throw new Error("USERS_ORG_PUBLICATIONS_TABLE contains unsupported characters");
    }
    this.table = `"${tableName}"`;
  }

  // Cached: the table only changes on Excel imports.
  getReport(): Promise<OrganizationPublicationsReport> {
    return this.cache.get("all", () => this.load());
  }

  private async load(): Promise<OrganizationPublicationsReport> {
    const exists = await this.pool.query<{ name: string | null }>("SELECT to_regclass($1) AS name", [this.table]);
    if (!exists.rows[0]?.name) {
      return EMPTY;
    }

    const result = await this.pool.query<Row>(`
      SELECT id, name_ru, name_kk, name_en, articles, citations, authors, region, region_ru, region_kk, region_en, period
      FROM ${this.table}
      ORDER BY articles DESC, citations DESC, name_ru
    `);

    const items = result.rows.map((row) => ({
      id: row.id,
      nameRu: row.name_ru,
      nameKk: row.name_kk ?? row.name_ru,
      nameEn: row.name_en ?? row.name_ru,
      articles: Number(row.articles) || 0,
      citations: Number(row.citations) || 0,
      authors: Number(row.authors) || 0,
      region: row.region ?? "",
      regionRu: row.region_ru ?? row.region ?? "",
      regionKk: row.region_kk ?? row.region_ru ?? "",
      regionEn: row.region_en ?? row.region_ru ?? ""
    }));

    // Region totals = sum over organizations (the same as the file's "Сводка по регионам" sheet).
    const regions = new Map<string, OrganizationPublicationRegion>();
    for (const item of items) {
      const current = regions.get(item.region) ?? {
        region: item.region,
        regionRu: item.regionRu,
        regionKk: item.regionKk,
        regionEn: item.regionEn,
        organizations: 0,
        articles: 0,
        citations: 0,
        authors: 0
      };
      current.organizations += 1;
      current.articles += item.articles;
      current.citations += item.citations;
      current.authors += item.authors;
      regions.set(item.region, current);
    }

    return {
      period: result.rows[0]?.period ?? "",
      totals: {
        organizations: items.length,
        articles: items.reduce((sum, item) => sum + item.articles, 0),
        citations: items.reduce((sum, item) => sum + item.citations, 0),
        authors: items.reduce((sum, item) => sum + item.authors, 0)
      },
      regions: [...regions.values()].sort((a, b) => b.articles - a.articles),
      items
    };
  }
}

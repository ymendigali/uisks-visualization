#!/usr/bin/env node
// Imports "Организации-публикации-цитир.xlsx": articles, citations and authors per organization
// (2021–2025) with names and regions in RU/KK/EN. The file is a full snapshot, so the table is
// replaced on every run. The "Сводка по регионам" sheet is not stored: it is the sum over
// organizations and the API computes it.
//
// Usage: node --env-file=.env scripts/import-organization-publications-xlsx.mjs <file.xlsx> [--dry-run]
import path from "node:path";
import process from "node:process";
import pg from "pg";
import xlsx from "xlsx";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const filePath = args.find((arg) => !arg.startsWith("--"));
if (!filePath) {
  console.error("Usage: node scripts/import-organization-publications-xlsx.mjs <file.xlsx> [--dry-run]");
  process.exit(1);
}

const env = {
  host: process.env.USERS_DB_HOST ?? "localhost",
  port: Number(process.env.USERS_DB_PORT ?? 5433),
  database: process.env.USERS_DB_NAME ?? "users_db",
  user: process.env.USERS_DB_USER ?? "users_admin",
  password: process.env.USERS_DB_PASSWORD ?? "users_password",
  table: process.env.USERS_ORG_PUBLICATIONS_TABLE ?? "organization_publications"
};

if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(env.table)) {
  console.error(`Invalid table name: ${env.table}`);
  process.exit(1);
}
const table = `"${env.table}"`;

const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const int = (value) => {
  const number = Number(String(value ?? "").replace(/\s/g, ""));
  return Number.isFinite(number) ? Math.round(number) : 0;
};

// Regions under the map's canonical names ("г. Алматы" -> "Город Алматы", "Область Абай" -> "Абайская область").
const REGION_ALIASES = [
  ["астана", "Город Астана"],
  ["шымкент", "Город Шымкент"],
  ["алматинская", "Алматинская область"],
  ["алматы", "Город Алматы"],
  ["западно-казахстан", "Западно-Казахстанская область"],
  ["восточно-казахстан", "Восточно-Казахстанская область"],
  ["северо-казахстан", "Северо-Казахстанская область"],
  ["жетысу", "Жетысуская область"],
  ["мангыстау", "Мангистауская область"],
  ["мангистау", "Мангистауская область"],
  ["акмолинская", "Акмолинская область"],
  ["атырау", "Атырауская область"],
  ["карагандинская", "Карагандинская область"],
  ["туркестанская", "Туркестанская область"],
  ["кызылординская", "Кызылординская область"],
  ["улытау", "Улытауская область"],
  ["абай", "Абайская область"],
  ["павлодарская", "Павлодарская область"],
  ["жамбылская", "Жамбылская область"],
  ["костанайская", "Костанайская область"],
  ["актюбинская", "Актюбинская область"]
];
const canonicalRegion = (value) => {
  const lower = text(value).toLowerCase();
  return REGION_ALIASES.find(([needle]) => lower.includes(needle))?.[1] ?? text(value);
};

// Columns are found by the start of their (trilingual) header, not by position.
const COLUMNS = {
  nameRu: "название организации (рус)",
  nameKk: "название организации (қаз)",
  nameEn: "название организации (eng)",
  articles: "количество статей",
  citations: "количество цитирований",
  authors: "количество авторов",
  regionRu: "регион (рус)",
  regionKk: "регион (қаз)",
  regionEn: "регион (eng)"
};

const workbook = xlsx.readFile(path.resolve(process.cwd(), filePath));
const sheetName = workbook.SheetNames.find((name) => name.toLowerCase().startsWith("организации")) ?? workbook.SheetNames[0];
const rows = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "" });
const header = rows[0].map((cell) => text(cell).toLowerCase());
const index = {};
for (const [key, prefix] of Object.entries(COLUMNS)) {
  index[key] = header.findIndex((cell) => cell.startsWith(prefix));
  if (index[key] < 0) {
    console.error(`Column not found in sheet "${sheetName}": ${prefix}`);
    process.exit(1);
  }
}
const periodMatch = header[index.articles].match(/\((\d{4})\s*[–-]\s*(\d{4})\)/);
const period = periodMatch ? `${periodMatch[1]}–${periodMatch[2]}` : "";

const records = rows
  .slice(1)
  .map((row, rowIndex) => ({
    nameRu: text(row[index.nameRu]),
    nameKk: text(row[index.nameKk]),
    nameEn: text(row[index.nameEn]),
    articles: int(row[index.articles]),
    citations: int(row[index.citations]),
    authors: int(row[index.authors]),
    regionRu: text(row[index.regionRu]),
    regionKk: text(row[index.regionKk]),
    regionEn: text(row[index.regionEn]),
    region: canonicalRegion(row[index.regionRu]),
    sourceRef: `${path.basename(filePath)}:${sheetName}:${rowIndex + 2}`
  }))
  .filter((record) => record.nameRu);

const totals = records.reduce(
  (sum, record) => ({
    articles: sum.articles + record.articles,
    citations: sum.citations + record.citations,
    authors: sum.authors + record.authors
  }),
  { articles: 0, citations: 0, authors: 0 }
);
const regions = new Set(records.map((record) => record.region));
console.log(
  `Sheet "${sheetName}", period ${period || "?"}: ${records.length} organizations in ${regions.size} regions; ` +
    `articles ${totals.articles}, citations ${totals.citations}, authors ${totals.authors}`
);
const unmapped = [...regions].filter((region) => !REGION_ALIASES.some(([, name]) => name === region));
if (unmapped.length) {
  console.warn(`Regions not matched to the map: ${unmapped.join(", ")}`);
}

if (dryRun) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}

const client = new pg.Client(env);
await client.connect();
try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${table} (
      id SERIAL PRIMARY KEY,
      name_ru TEXT NOT NULL,
      name_kk TEXT NULL,
      name_en TEXT NULL,
      articles INTEGER NOT NULL DEFAULT 0,
      citations INTEGER NOT NULL DEFAULT 0,
      authors INTEGER NOT NULL DEFAULT 0,
      region TEXT NULL,
      region_ru TEXT NULL,
      region_kk TEXT NULL,
      region_en TEXT NULL,
      period TEXT NULL,
      source_ref TEXT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await client.query(`TRUNCATE TABLE ${table} RESTART IDENTITY`);
  for (const record of records) {
    await client.query(
      `INSERT INTO ${table} (name_ru, name_kk, name_en, articles, citations, authors, region, region_ru, region_kk, region_en, period, source_ref)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        record.nameRu,
        record.nameKk || null,
        record.nameEn || null,
        record.articles,
        record.citations,
        record.authors,
        record.region || null,
        record.regionRu || null,
        record.regionKk || null,
        record.regionEn || null,
        period || null,
        record.sourceRef
      ]
    );
  }
  await client.query("COMMIT");
  console.log(`Imported ${records.length} organizations into ${env.database}.${env.table}`);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}

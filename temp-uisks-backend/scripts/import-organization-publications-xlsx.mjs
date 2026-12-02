#!/usr/bin/env node
// Imports "Организации-публикации-цитир.xlsx": articles, citations and authors per organization
// (2021–2025) with names and regions in RU/KK/EN, and, when the file has it, the "База данных по
// авторам" sheet (one row per author: city, articles, citations, h-index, organization) used for
// the regional indices. The file is a full snapshot, so both tables are replaced on every run.
// The "Сводка по регионам" sheet is not stored: it is the sum over organizations and the API
// computes it.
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
  table: process.env.USERS_ORG_PUBLICATIONS_TABLE ?? "organization_publications",
  authorsTable: process.env.USERS_ORG_AUTHORS_TABLE ?? "organization_authors"
};

for (const name of [env.table, env.authorsTable]) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    console.error(`Invalid table name: ${name}`);
    process.exit(1);
  }
}
const table = `"${env.table}"`;
const authorsTable = `"${env.authorsTable}"`;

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

// Author city -> map region. A cell that already names a region ("Жамбылская область") goes
// through canonicalRegion; a city is matched by name.
const CITY_REGIONS = [
  ["алматы", "Город Алматы"],
  ["астана", "Город Астана"],
  ["шымкент", "Город Шымкент"],
  ["караганд", "Карагандинская область"],
  ["уральск", "Западно-Казахстанская область"],
  ["павлодар", "Павлодарская область"],
  ["семей", "Абайская область"],
  ["актобе", "Актюбинская область"],
  ["усть-каменогорск", "Восточно-Казахстанская область"],
  ["костанай", "Костанайская область"],
  ["аркалык", "Костанайская область"],
  ["тараз", "Жамбылская область"],
  ["туркестан", "Туркестанская область"],
  ["кокшетау", "Акмолинская область"],
  ["кызылорда", "Кызылординская область"],
  ["талдыкорган", "Жетысуская область"],
  ["петропавловск", "Северо-Казахстанская область"],
  ["атырау", "Атырауская область"],
  ["актау", "Мангистауская область"],
  ["жезказган", "Улытауская область"]
];
const cityRegion = (value) => {
  const lower = text(value).toLowerCase();
  if (!lower) return "";
  if (/област|облыс|region/.test(lower)) return canonicalRegion(value);
  return CITY_REGIONS.find(([needle]) => lower.includes(needle))?.[1] ?? "";
};

// Columns are found by the start of their header, not by position. Each column lists the header
// spellings seen so far: the first export had trilingual headers ("Название организации (ҚАЗ) /
// Ұйым атауы…"), the second one has one language per column ("Ұйым атауы (ҚАЗ)").
const COLUMNS = {
  nameRu: ["название организации (рус)"],
  nameKk: ["название организации (қаз)", "ұйым атауы (қаз)"],
  nameEn: ["название организации (eng)", "organization name (en)"],
  articles: ["количество статей"],
  citations: ["количество цитирований"],
  authors: ["количество авторов"],
  regionRu: ["регион (рус)"],
  regionKk: ["регион (қаз)", "өңір (қаз)"],
  regionEn: ["регион (eng)", "region (en)"]
};

const AUTHOR_COLUMNS = {
  surname: ["фамилия"],
  firstName: ["имя"],
  middleName: ["отчество"],
  city: ["город"],
  articles: ["количество статей"],
  citations: ["количество цитирований"],
  hIndex: ["индекс хирша"],
  orgRu: ["название организации (рус)"],
  orgKk: ["ұйым атауы (қаз)", "название организации (қаз)"],
  orgEn: ["organization name (en)", "название организации (eng)"]
};

const findColumns = (headerRow, columns, sheet) => {
  const header = headerRow.map((cell) => text(cell).toLowerCase());
  const found = {};
  for (const [key, prefixes] of Object.entries(columns)) {
    found[key] = header.findIndex((cell) => prefixes.some((prefix) => cell.startsWith(prefix)));
    if (found[key] < 0) {
      console.error(`Column not found in sheet "${sheet}": ${prefixes.join(" | ")}`);
      process.exit(1);
    }
  }
  return { header, found };
};

const workbook = xlsx.readFile(path.resolve(process.cwd(), filePath));

// --- Organizations ---
const sheetName = workbook.SheetNames.find((name) => name.toLowerCase().startsWith("организации")) ?? workbook.SheetNames[0];
const rows = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "" });
const { header, found: index } = findColumns(rows[0], COLUMNS, sheetName);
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

// --- Authors (optional sheet) ---
// Region by the author's city; without a known city, the region of their organization when the
// name matches the organizations sheet.
const orgRegions = new Map(records.map((record) => [record.nameRu.toLowerCase(), record.region]));
const authorSheet = workbook.SheetNames.find((name) => name.toLowerCase().includes("автор"));
let authors = [];
if (authorSheet) {
  const authorRows = xlsx.utils.sheet_to_json(workbook.Sheets[authorSheet], { header: 1, defval: "" });
  const { found: col } = findColumns(authorRows[0], AUTHOR_COLUMNS, authorSheet);
  authors = authorRows
    .slice(1)
    .map((row) => {
      const orgRu = text(row[col.orgRu]);
      return {
        surname: text(row[col.surname]),
        firstName: text(row[col.firstName]),
        middleName: text(row[col.middleName]),
        city: text(row[col.city]),
        region: cityRegion(row[col.city]) || orgRegions.get(orgRu.toLowerCase()) || "",
        articles: int(row[col.articles]),
        citations: int(row[col.citations]),
        hIndex: int(row[col.hIndex]),
        orgRu,
        orgKk: text(row[col.orgKk]),
        orgEn: text(row[col.orgEn])
      };
    })
    .filter((author) => author.surname || author.firstName);
  const withRegion = authors.filter((author) => author.region).length;
  console.log(`Sheet "${authorSheet}": ${authors.length} authors, ${withRegion} with a region`);
} else {
  console.log("No authors sheet: the authors table is left as it is.");
}

if (dryRun) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}

const AUTHOR_FIELDS = ["surname", "first_name", "middle_name", "city", "region", "articles", "citations", "h_index", "org_ru", "org_kk", "org_en", "period"];
const authorValues = (author) => [
  author.surname || null,
  author.firstName || null,
  author.middleName || null,
  author.city || null,
  author.region || null,
  author.articles,
  author.citations,
  author.hIndex,
  author.orgRu || null,
  author.orgKk || null,
  author.orgEn || null,
  period || null
];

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

  if (authorSheet) {
    await client.query(`
      CREATE TABLE IF NOT EXISTS ${authorsTable} (
        id SERIAL PRIMARY KEY,
        surname TEXT NULL,
        first_name TEXT NULL,
        middle_name TEXT NULL,
        city TEXT NULL,
        region TEXT NULL,
        articles INTEGER NOT NULL DEFAULT 0,
        citations INTEGER NOT NULL DEFAULT 0,
        h_index INTEGER NOT NULL DEFAULT 0,
        org_ru TEXT NULL,
        org_kk TEXT NULL,
        org_en TEXT NULL,
        period TEXT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`TRUNCATE TABLE ${authorsTable} RESTART IDENTITY`);
    // Multi-row inserts: ~24k authors one by one would take minutes.
    const BATCH = 500;
    for (let start = 0; start < authors.length; start += BATCH) {
      const chunk = authors.slice(start, start + BATCH);
      const placeholders = chunk.map(
        (_, rowIndex) => `(${AUTHOR_FIELDS.map((__, field) => `$${rowIndex * AUTHOR_FIELDS.length + field + 1}`).join(", ")})`
      );
      await client.query(
        `INSERT INTO ${authorsTable} (${AUTHOR_FIELDS.join(", ")}) VALUES ${placeholders.join(", ")}`,
        chunk.flatMap(authorValues)
      );
    }
  }

  await client.query("COMMIT");
  console.log(`Imported ${records.length} organizations into ${env.database}.${env.table}`);
  if (authorSheet) console.log(`Imported ${authors.length} authors into ${env.database}.${env.authorsTable}`);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}

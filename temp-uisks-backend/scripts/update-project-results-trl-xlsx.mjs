#!/usr/bin/env node
// Fills project_results.trl (technology readiness level, 1–9) from the "ТРЛ" column of a
// results export ("Результативность с TRL ….xlsx"), matched by IRN. Only the TRL is written:
// other columns (e.g. "Заказчик", already corrected from «ВНТИ Проекты») are left as they are.
// A cell with several levels ("TRL1, TRL2") stores the highest one; an empty cell stores NULL.
//
// Usage: node --env-file=.env scripts/update-project-results-trl-xlsx.mjs <file.xlsx> [--dry-run]
import path from "node:path";
import process from "node:process";
import pg from "pg";
import xlsx from "xlsx";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const filePath = args.find((arg) => !arg.startsWith("--"));
if (!filePath) {
  console.error("Usage: node scripts/update-project-results-trl-xlsx.mjs <file.xlsx> [--dry-run]");
  process.exit(1);
}

const env = {
  host: process.env.USERS_DB_HOST ?? "localhost",
  port: Number(process.env.USERS_DB_PORT ?? 5433),
  database: process.env.USERS_DB_NAME ?? "users_db",
  user: process.env.USERS_DB_USER ?? "users_admin",
  password: process.env.USERS_DB_PASSWORD ?? "users_password",
  table: process.env.USERS_PROJECT_RESULTS_TABLE ?? "project_results"
};
if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(env.table)) {
  console.error(`Invalid table name: ${env.table}`);
  process.exit(1);
}
const table = `"${env.table}"`;

const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const header = (row, name) => Object.keys(row).find((key) => text(key).toLowerCase() === name);

// "TRL1, TRL2" -> 2; "TRL 6" -> 6; "" -> null.
const parseTrl = (value) => {
  const levels = [...text(value).matchAll(/(\d+)/g)].map((match) => Number(match[1])).filter((level) => level >= 1 && level <= 9);
  return levels.length ? Math.max(...levels) : null;
};

const workbook = xlsx.readFile(path.resolve(process.cwd(), filePath));
const rows = xlsx.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: "" });
if (!rows.length) {
  console.error("The sheet is empty");
  process.exit(1);
}
const irnKey = header(rows[0], "ирн");
const trlKey = header(rows[0], "трл") ?? header(rows[0], "trl");
if (!irnKey || !trlKey) {
  console.error('Columns "ИРН" and "ТРЛ" are required');
  process.exit(1);
}

const updates = new Map();
for (const row of rows) {
  const irn = text(row[irnKey]);
  if (irn) updates.set(irn, { trl: parseTrl(row[trlKey]), raw: text(row[trlKey]) });
}
const withTrl = [...updates.values()].filter((item) => item.trl !== null).length;
console.log(`${updates.size} projects in the file: ${withTrl} with TRL, ${updates.size - withTrl} without`);

const client = new pg.Client(env);
await client.connect();
try {
  const existing = await client.query(`SELECT irn FROM ${table}`);
  const known = new Set(existing.rows.map((row) => row.irn));
  const matched = [...updates.keys()].filter((irn) => known.has(irn));
  console.log(`Matched by IRN: ${matched.length} of ${updates.size} (table has ${known.size} projects)`);
  if (dryRun) {
    console.log("Dry run: nothing written.");
    process.exit(0);
  }

  await client.query("BEGIN");
  await client.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS trl SMALLINT NULL`);
  for (const irn of matched) {
    const { trl, raw } = updates.get(irn);
    await client.query(
      `UPDATE ${table}
       SET trl = $2,
           excel_data = CASE WHEN $3 = '' THEN excel_data - 'ТРЛ' ELSE jsonb_set(excel_data, '{ТРЛ}', to_jsonb($3::text)) END,
           updated_at = NOW()
       WHERE irn = $1`,
      [irn, trl, raw]
    );
  }
  await client.query("COMMIT");
  console.log(`Updated TRL for ${matched.length} projects in ${env.database}.${env.table}`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}

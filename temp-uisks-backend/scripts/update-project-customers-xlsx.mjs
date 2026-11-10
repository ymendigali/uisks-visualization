#!/usr/bin/env node
// Sets the "Заказчик" (customer) from a projects export, matched by ИРН, in one of two tables:
//   --target projects (default): excel_data->'Заказчик' of the projects table;
//   --target results: the customer column (and excel_data->'Заказчик') of the project results table.
// Every other field is left as it is.
//
// Usage: node scripts/update-project-customers-xlsx.mjs <file.xlsx> [--target projects|results] [--sheet <sheetName>] [--dry-run]
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import pg from "pg";
import xlsx from "xlsx";

const { Client } = pg;

const args = process.argv.slice(2);
let filePath;
let sheetName;
let dryRun = false;
let target = "projects";
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--sheet") {
    sheetName = args[index + 1];
    index += 1;
  } else if (arg === "--target") {
    target = args[index + 1];
    index += 1;
  } else if (arg === "--dry-run") {
    dryRun = true;
  } else if (!arg.startsWith("--") && !filePath) {
    filePath = arg;
  } else {
    console.error(`Unknown option: ${arg}`);
    process.exit(1);
  }
}

if (!filePath || !["projects", "results"].includes(target)) {
  console.log(
    "Usage: node scripts/update-project-customers-xlsx.mjs <file.xlsx> [--target projects|results] [--sheet <sheetName>] [--dry-run]"
  );
  process.exit(1);
}

const resolved = path.resolve(process.cwd(), filePath);
if (!fs.existsSync(resolved)) {
  console.error(`File not found: ${resolved}`);
  process.exit(1);
}

const env = {
  host: process.env.USERS_DB_HOST ?? "localhost",
  port: Number(process.env.USERS_DB_PORT ?? 5433),
  database: process.env.USERS_DB_NAME ?? "users_db",
  user: process.env.USERS_DB_USER ?? "users_admin",
  password: process.env.USERS_DB_PASSWORD ?? "users_password",
  table:
    target === "results"
      ? process.env.USERS_PROJECT_RESULTS_TABLE ?? "project_results"
      : process.env.USERS_PROJECTS_TABLE ?? "projects"
};

const safeIdentifier = (identifier) => {
  const parts = String(identifier).split(".");
  if (parts.some((part) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(part))) {
    throw new Error(`Invalid table name: ${identifier}`);
  }
  return parts.map((part) => `"${part}"`).join(".");
};

const tableName = safeIdentifier(env.table);
const toStringValue = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
// The export spells some names with a Latin "o" ("Министерствo"); store the Cyrillic one.
const fixLatinLetters = (value) => value.replace(/(?<=[А-Яа-яЁё])o|o(?=[А-Яа-яЁё])/g, "о");

const workbook = xlsx.readFile(resolved);
const sheet = workbook.Sheets[sheetName || workbook.SheetNames[0]];
if (!sheet) {
  console.error(`Sheet not found: ${sheetName}. Available: ${workbook.SheetNames.join(", ")}`);
  process.exit(1);
}

const rows = xlsx.utils.sheet_to_json(sheet, { defval: "" });
const headers = rows.length ? Object.keys(rows[0]) : [];
const findHeader = (name) => headers.find((header) => toStringValue(header).toLowerCase() === name.toLowerCase());
const irnHeader = findHeader("ИРН");
const customerHeader = findHeader("Заказчик");
if (!irnHeader || !customerHeader) {
  console.error(`Columns "ИРН" and "Заказчик" are required. Found: ${headers.join(", ")}`);
  process.exit(1);
}

const customers = new Map();
for (const row of rows) {
  const irn = toStringValue(row[irnHeader]);
  const customer = fixLatinLetters(toStringValue(row[customerHeader]));
  if (irn && customer) {
    customers.set(irn, customer);
  }
}

const client = new Client(env);
await client.connect();

try {
  // A project's ИРН is its id, or the "ИРН" field of its source row; a result row is keyed by irn.
  const existing = await client.query(
    target === "results"
      ? `SELECT irn AS id, irn, customer FROM ${tableName}`
      : `SELECT id, COALESCE(NULLIF(excel_data->>'ИРН', ''), id) AS irn, excel_data->>'Заказчик' AS customer FROM ${tableName}`
  );
  const byIrn = new Map(existing.rows.map((row) => [toStringValue(row.irn), row]));

  const changes = [];
  let unchanged = 0;
  const missing = [];
  for (const [irn, customer] of customers) {
    const row = byIrn.get(irn);
    if (!row) {
      missing.push(irn);
    } else if (toStringValue(row.customer) === customer) {
      unchanged += 1;
    } else {
      changes.push({ id: row.id, irn, from: toStringValue(row.customer), to: customer });
    }
  }

  console.log(`File: ${path.basename(resolved)} — ${customers.size} projects with a customer; table: ${env.table}`);
  console.log(`To update: ${changes.length}, already correct: ${unchanged}, not found in the database: ${missing.length}`);
  if (missing.length) {
    console.log(`Not found (first 10): ${missing.slice(0, 10).join(", ")}`);
  }
  const summary = new Map();
  for (const change of changes) {
    const key = `${change.from || "(пусто)"} → ${change.to}`;
    summary.set(key, (summary.get(key) ?? 0) + 1);
  }
  for (const [key, count] of Array.from(summary.entries()).sort((a, b) => b[1] - a[1]).slice(0, 15)) {
    console.log(`  ${count} × ${key}`);
  }

  if (dryRun) {
    console.log("Dry run: nothing written.");
  } else if (changes.length) {
    await client.query("BEGIN");
    for (const change of changes) {
      await client.query(
        target === "results"
          ? `UPDATE ${tableName}
             SET customer = $2,
                 excel_data = jsonb_set(COALESCE(excel_data, '{}'::jsonb), '{Заказчик}', to_jsonb($2::text), true),
                 updated_at = NOW()
             WHERE irn = $1`
          : `UPDATE ${tableName}
             SET excel_data = jsonb_set(COALESCE(excel_data, '{}'::jsonb), '{Заказчик}', to_jsonb($2::text), true),
                 updated_at = NOW()
             WHERE id = $1`,
        [change.id, change.to]
      );
    }
    await client.query("COMMIT");
    console.log(`Updated ${changes.length} projects. Restart the backend so its cache picks up the change.`);
  }
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Update failed:", error.message || error);
  process.exitCode = 1;
} finally {
  await client.end();
}

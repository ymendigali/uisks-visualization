#!/usr/bin/env node
// Creates an administrator account, or makes an existing user an administrator and resets the
// password. The password is never passed on the command line (it would stay in the shell history):
// the script asks for it with hidden input, and an empty answer generates a random one that is
// printed once.
//
// Usage: node --env-file=.env scripts/create-admin.mjs <email> ["Full name"]
import crypto from "node:crypto";
import process from "node:process";
import readline from "node:readline";
import bcrypt from "bcryptjs";
import pg from "pg";

const [rawEmail, fullName = "Администратор"] = process.argv.slice(2);
const email = String(rawEmail ?? "").trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: node --env-file=.env scripts/create-admin.mjs <email> ["Full name"]');
  process.exit(1);
}

const askHidden = (question) =>
  new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      resolve("");
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => {
      if (text.startsWith(question)) rl.output.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });

let password = await askHidden("Пароль (Enter — сгенерировать): ");
let generated = false;
if (!password) {
  password = crypto.randomBytes(12).toString("base64url");
  generated = true;
} else if (password.length < 8) {
  console.error("Пароль должен быть не короче 8 символов");
  process.exit(1);
}

const client = new pg.Client({
  host: process.env.USERS_DB_HOST ?? "localhost",
  port: Number(process.env.USERS_DB_PORT ?? 5433),
  database: process.env.USERS_DB_NAME ?? "users_db",
  user: process.env.USERS_DB_USER ?? "users_admin",
  password: process.env.USERS_DB_PASSWORD ?? "users_password"
});
await client.connect();
try {
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await client.query(
    `INSERT INTO users (email, full_name, password_hash, role, verification_status, verification_method)
     VALUES ($1, $2, $3, 'admin', 'verified', 'admin')
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           role = 'admin',
           verification_status = 'verified',
           verification_method = 'admin',
           updated_at = NOW()
     RETURNING (xmax = 0) AS created`,
    [email, fullName, hash]
  );
  console.log(rows[0].created ? `Администратор создан: ${email}` : `Пользователь ${email} теперь администратор, пароль обновлён`);
  if (generated) console.log(`Пароль: ${password}\n(показан один раз — сохраните его)`);
} finally {
  await client.end();
}

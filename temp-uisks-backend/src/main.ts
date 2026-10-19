import type { Server } from "node:http";
import { buildApp } from "./app";
import { env } from "./shared/config/env";
import { closePools, usersDbPool } from "./shared/db/postgresPool";
import { closeMysqlPool } from "./shared/db/mysqlPool";
import { ensureAccessSchema } from "./shared/db/accessSchema";

const app = buildApp();
let server: Server | undefined;

const startServer = () => {
  server = app.listen(env.PORT, () => {
    console.log(`API is running on http://localhost:${env.PORT}`);
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${env.PORT} is already in use. Stop previous process or run with PORT=<free_port>.`);
      process.exit(1);
    }

    console.error("Server failed to start:", error.message);
    process.exit(1);
  });
};

// The access-level schema (users, organizations, account types, audit log) is applied before
// the server accepts requests, so every environment upgrades itself on start. If it fails the
// API still starts: catalog data keeps working and only sign-in/registration are affected.
ensureAccessSchema(usersDbPool)
  .catch((error: Error) => {
    console.error("Failed to prepare access schema (sign-in/registration may not work):", error.message);
  })
  .finally(startServer);

const shutdown = async (): Promise<void> => {
  const closeAll = async () => {
    await Promise.all([closePools(), closeMysqlPool()]);
    process.exit(0);
  };
  if (server) {
    server.close(() => void closeAll());
  } else {
    await closeAll();
  }
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

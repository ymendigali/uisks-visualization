import type { Server } from "node:http";
import { buildApp } from "./app";
import { env } from "./shared/config/env";
import { closePools, usersDbPool } from "./shared/db/postgresPool";
import { closeMysqlPool } from "./shared/db/mysqlPool";
import { ensureAccessSchema } from "./shared/db/accessSchema";

const app = buildApp();
let server: Server | undefined;

// The access-level schema (organizations, account types, audit log) is applied before
// the server accepts requests, so every environment upgrades itself on start.
ensureAccessSchema(usersDbPool)
  .then(() => {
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
  })
  .catch((error: Error) => {
    console.error("Failed to prepare access schema:", error.message);
    process.exit(1);
  });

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

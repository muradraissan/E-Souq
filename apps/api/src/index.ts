import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { connectWithRetry, prisma } from "./lib/prisma.js";
import { logger } from "./lib/logger.js";

async function main(): Promise<void> {
  logger.info({ port: env.PORT, env: env.NODE_ENV, demoMode: env.DEMO_MODE }, "starting api");

  await connectWithRetry().catch((err) => {
    logger.error({ err }, "database connection failed after retries");
    process.exit(1);
  });

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, "api listening");
  });

  const shutdown = (signal: string): void => {
    logger.info({ signal }, "shutting down");
    server.close(async () => {
      await prisma.$disconnect().catch(() => undefined);
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  logger.error({ err }, "fatal during boot");
  process.exit(1);
});

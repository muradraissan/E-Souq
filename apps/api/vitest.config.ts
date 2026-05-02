import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globals: false,
    // env.ts validates 5 distinct ≥32-char secrets at module load — these
    // must satisfy that even when no test exercises them directly.
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      JWT_CUSTOMER_SECRET: "test-customer-secret-min-32-chars-XXXXXXX",
      JWT_MERCHANT_SECRET: "test-merchant-secret-min-32-chars-XXXXXXX",
      JWT_ADMIN_SECRET: "test-admin-secret-min-32-chars-XXXXXXXXXX",
      ZAINCASH_SECRET: "test-zaincash-secret-min-32-chars-XXXXX",
      KICARD_SECRET: "test-kicard-secret-min-32-chars-XXXXXXXX",
      API_PUBLIC_URL: "http://localhost:4000",
      WEB_ORIGIN: "http://localhost:3000",
    },
  },
  resolve: {
    alias: {
      "@souq/shared": path.resolve(__dirname, "../../packages/shared/src/index.ts"),
    },
  },
});

import { defineConfig } from "vitest/config";
import { resolve } from "path";

/**
 * Backend tests.
 *
 *   npm test              everything (unit + database tests)
 *   npm run test:unit     only the fast tests that need no database
 *
 * The database tests run against PGlite, a real PostgreSQL engine that runs inside the test
 * process, with the schema built from manual-sql/baseline.sql. They never touch Neon or any
 * real data. Run these from the backend folder: the schema file is found relative to it.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup/env.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    restoreMocks: true,
    alias: {
      "/home/runner/work/://synkrave.com": resolve(__dirname, "./tests/helpers/testDb.ts"),
      "/home/runner/work/://synkrave.com": resolve(__dirname, "./tests/helpers/server.ts"),
    },
  },
});

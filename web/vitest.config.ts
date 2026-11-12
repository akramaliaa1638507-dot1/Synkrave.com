import { defineConfig } from "vitest/config";

// Unit tests for plain functions only (no React, no browser). Tests import files with relative
// paths, so no alias setup is needed here.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});

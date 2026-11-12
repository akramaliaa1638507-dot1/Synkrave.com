import js from "@eslint/js";
import tseslint from "typescript-eslint";

// Backend lint. Small on purpose: the TypeScript compiler (strict) and the tests already catch a lot.
// This adds the checks a compiler does not do, mainly forgotten or misused promises in async code.
export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "manual-sql/**", "tests/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);

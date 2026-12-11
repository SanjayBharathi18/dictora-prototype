// ESLint flat config: the recommended JavaScript and TypeScript rules (syntax only, no type information), with
// browser globals for the pages under src/ and Node globals everywhere else.
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/", "src/public/", "submission/", "test-results/", "playwright-report/"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // A parameter named _x keeps a shared signature (the route factories); a key named before a ...rest is
      // left out of the copy on purpose.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  { ignores: ["src/**"], languageOptions: { globals: globals.node } },
  { files: ["src/**"], languageOptions: { globals: globals.browser } },
  // Unit tests run under `node --test`, the pages' tests included.
  { files: ["**/*.test.ts"], languageOptions: { globals: globals.node } },
  {
    files: ["**/*.test.ts", "server/test/**", "e2e/**"],
    rules: {
      // Tests and their kit build partial fixtures and fake replies; the code under test is fully typed.
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
);

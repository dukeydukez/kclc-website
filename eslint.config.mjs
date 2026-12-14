import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Flat config for Next 16 (`next lint` was removed). Run with `npm run lint`.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated, vendored or local-only output:
    "node_modules/**",
    "src/node_modules/**",
    "supabase/.temp/**",
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    "coverage/**",
    ".vercel/**",
  ]),
]);

export default eslintConfig;

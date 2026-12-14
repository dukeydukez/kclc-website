import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

const alias = { "@": path.resolve(__dirname, "src") };

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: [...configDefaults.exclude, "src/test/pg/**"],
        },
      },
      {
        resolve: { alias },
        test: {
          name: "pglite",
          environment: "node",
          include: ["src/test/pg/**/*.test.ts"],
          // Booting an in-memory Postgres is CPU-bound. In a full run every worker
          // does it at once, so a hook that takes about 2s alone can pass the 10s
          // default. Only these suites get the longer limits; the rest keep the defaults.
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});

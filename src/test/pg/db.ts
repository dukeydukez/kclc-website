import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const STUBS = path.resolve(__dirname, "stubs.sql");
const MIGRATIONS_DIR = path.resolve(__dirname, "../../../supabase/migrations");

export type Query = <T = Record<string, unknown>>(
  sql: string,
  params?: unknown[],
) => Promise<T[]>;

export type Aal = "aal1" | "aal2";

/**
 * Fresh in-memory Postgres with the Supabase stubs and every migration, in
 * filename order. `before` stops ahead of the first migration whose filename
 * sorts at or after it, so a test can stage old data and then apply the rest
 * with applyMigrationsFrom().
 */
export async function createTestDb(opts: { before?: string } = {}): Promise<PGlite> {
  // pgcrypto ships with hosted Supabase (schema `extensions`); PGlite loads it as contrib.
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(await readFile(STUBS, "utf8"));

  const files = (await migrationFiles()).filter((f) => !opts.before || f < opts.before);
  await applyFiles(db, files);
  return db;
}

/** Applies every migration whose filename sorts at or after `from`. */
export async function applyMigrationsFrom(db: PGlite, from: string): Promise<void> {
  await applyFiles(db, (await migrationFiles()).filter((f) => f >= from));
}

async function migrationFiles(): Promise<string[]> {
  return (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
}

async function applyFiles(db: PGlite, files: string[]): Promise<void> {
  for (const file of files) {
    try {
      await db.exec(await readFile(path.join(MIGRATIONS_DIR, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
}

function scopedQuery(db: PGlite, role: string, claims: Record<string, unknown>): Query {
  return async <T>(sql: string, params: unknown[] = []) =>
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await tx.query(`set local role ${role}`);
      const result = await tx.query<T>(sql, params);
      return result.rows;
    });
}

/**
 * Runs each query in its own transaction as the `authenticated` role with the
 * JWT claims PostgREST would set for this user.
 */
export async function asUser(
  db: PGlite,
  userId: string,
  opts: { aal?: Aal } = {},
): Promise<Query> {
  return scopedQuery(db, "authenticated", {
    sub: userId,
    role: "authenticated",
    aal: opts.aal ?? "aal1",
  });
}

/** Runs each query as `anon` with no user. */
export async function asAnon(db: PGlite): Promise<Query> {
  return scopedQuery(db, "anon", { role: "anon" });
}

/** Runs each query as `service_role`, which bypasses RLS. */
export async function asService(db: PGlite): Promise<Query> {
  return scopedQuery(db, "service_role", { role: "service_role" });
}

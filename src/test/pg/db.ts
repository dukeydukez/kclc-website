import { createHash } from "node:crypto";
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Fresh in-memory Postgres with the Supabase stubs and every migration, in
 * filename order. `before` stops ahead of the first migration whose filename
 * sorts at or after it, so a test can stage old data and then apply the rest
 * with applyMigrationsFrom().
 */
export async function createTestDb(opts: { before?: string } = {}): Promise<PGlite> {
  // Applying every migration costs seconds of CPU, and most tests create a fresh
  // database in beforeEach. Under a full `npm test` the workers compete for cores
  // and that setup blew the hook timeout. Migrate once per worker process, keep
  // the data directory, and start each test's database from that snapshot.
  const snapshot = await migratedSnapshot(opts.before);
  return PGlite.create({ extensions: { pgcrypto }, loadDataDir: snapshot });
}

const snapshots = new Map<string, Promise<File | Blob>>();

function migratedSnapshot(before: string | undefined): Promise<File | Blob> {
  const key = before ?? "";
  const cached = snapshots.get(key);
  if (cached) return cached;
  const built = buildSnapshot(before);
  snapshots.set(key, built);
  // A failed build must not poison every later test in this process.
  built.catch(() => snapshots.delete(key));
  return built;
}

async function buildSnapshot(before: string | undefined): Promise<File | Blob> {
  // pgcrypto ships with hosted Supabase (schema `extensions`); PGlite loads it as contrib.
  const db = await PGlite.create({ extensions: { pgcrypto } });
  try {
    await db.exec(await readFile(STUBS, "utf8"));
    const files = (await migrationFiles()).filter((f) => !before || f < before);
    await applyFiles(db, files);
    return await db.dumpDataDir("none");
  } finally {
    await db.close();
  }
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
 * The session id asUser puts in the claims when the test doesn't pick one:
 * fixed per user, so a test can stage rows keyed to it.
 */
export function defaultSessionId(userId: string): string {
  const hex = createHash("sha256").update(`session:${userId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Runs each query in its own transaction as the `authenticated` role with the
 * JWT claims PostgREST would set for this user, including `session_id`.
 * `sessionId: null` leaves the session_id claim out.
 */
export async function asUser(
  db: PGlite,
  userId: string,
  opts: { aal?: Aal; sessionId?: string | null } = {},
): Promise<Query> {
  const claims: Record<string, unknown> = {
    sub: userId,
    role: "authenticated",
    aal: opts.aal ?? "aal1",
  };
  if (opts.sessionId !== null) {
    claims.session_id = opts.sessionId ?? defaultSessionId(userId);
    // A live sign-in session, as Supabase Auth keeps one while the user is signed in.
    // Claims that aren't UUIDs (malformed-token tests) have no session row.
    // An aal2 token raises the session to aal2, as Auth does on a two-step verify. A
    // token never lowers it: Auth does that only when a factor is removed, which a
    // test stages with its own update of auth.sessions.
    if (UUID.test(String(claims.session_id))) {
      await db.query(
        "insert into auth.sessions (id, user_id, aal) values ($1, $2, $3) on conflict (id) do update set aal = 'aal2' where auth.sessions.user_id = excluded.user_id and excluded.aal = 'aal2'",
        [claims.session_id, userId, claims.aal],
      );
    }
  }
  return scopedQuery(db, "authenticated", claims);
}

/** Runs each query as `anon` with no user. */
export async function asAnon(db: PGlite): Promise<Query> {
  return scopedQuery(db, "anon", { role: "anon" });
}

/** Runs each query as `service_role`, which bypasses RLS. */
export async function asService(db: PGlite): Promise<Query> {
  return scopedQuery(db, "service_role", { role: "service_role" });
}

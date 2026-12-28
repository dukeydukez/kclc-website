// Generates the view-as read-path migration and its inventory from the live
// catalogue (spec: docs/superpowers/specs/2026-12-27-portal-view-as-design.md,
// section 3). Run with `npm run gen:view-as`.
//
// It boots PGlite the way src/test/pg/db.ts buildSnapshot does (stubs, then
// every migration sorting before the one it writes), reads pg_proc and
// pg_policies, and writes:
//   supabase/view-as-inventory.json
//   supabase/migrations/20261227000200_portal_view_as_reads.sql
//
// Rules:
// - Functions: every portal/public function whose prosrc contains auth.uid().
//   Stable and immutable go to swap, volatile to keep ("write"), unless a hand
//   classification below says otherwise. Swapped functions are emitted from
//   pg_get_functiondef with every auth.uid() replaced by portal.viewer_id().
// - Policies: every pg_policies row in public, portal, storage and realtime
//   whose qual contains auth.uid() and whose cmd is SELECT or ALL, unless held
//   back below. Emitted as alter policy ... using (<qual, swapped>); an ALL
//   policy with no with_check also gets with check (<the original qual>), so
//   the swapped using never starts governing inserts and updates.
// - Insert, update and delete policies and every with check stay as they are.
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUBS = path.join(ROOT, "src/test/pg/stubs.sql");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const TARGET = "20261227000200";
const OUT_SQL = path.join(MIGRATIONS, `${TARGET}_portal_view_as_reads.sql`);
const OUT_JSON = path.join(ROOT, "supabase/view-as-inventory.json");
const SCHEMAS = ["public", "portal", "storage", "realtime"];
const TOKEN = "auth.uid()";
const VIEWER = "portal.viewer_id()";

/** View-as itself: these must keep reading the real caller. */
const ALWAYS_KEEP = {
  "portal.viewer_id()": "view-as itself: decides who reads are for from the real caller",
  "portal.is_viewing()": "view-as itself: compares viewer_id() with the real caller",
  "portal.my_view_state()": "view-as itself: describes the real caller and their viewing",
  "portal.start_view_as(uuid)": "view-as itself: the real caller must be a super admin",
  "portal.end_view_as(text)": "view-as itself: ends the real caller's session row",
};

/** Volatile, but read-only RPCs granted to authenticated: they follow the viewer. */
const HAND_SWAP = {
  "portal.my_badge_count()":
    "volatile only because it is plpgsql; read-only badge RPC granted to authenticated (brief)",
};

/** Stable, but not a read path for the caller. */
const HAND_KEEP = {
  "portal.badge_counts(uuid[])":
    "auth.uid() appears only in a comment; counts for the profile ids it is given (my_badge_count passes the viewer)",
  "portal.under_upload_cap()":
    "write-only: used only in insert with check (portal_forum_insert, portal_avatars_insert)",
  "portal.has_delete_ticket(text)":
    "write-only: used only in the delete policy portal_files_sensitive_delete",
};

/** Select-side policies left on auth.uid(), with the reason. */
const HOLD_POLICIES = {
  "public.calendar_feeds.calendar_feeds_own":
    "the row holds the person's calendar feed token, a secret of theirs (spec anti-goal); while viewing the super admin sees only their own feed row",
  "public.push_subscriptions.push_subscriptions_select_own":
    "the person's push devices (spec anti-goal; outside view-as a super admin can't read them either); while viewing the super admin sees only their own devices",
  "public.push_prefs.push_prefs_select_own":
    "the person's notification preferences, hidden while viewing (spec section 6), held like calendar_feeds; while viewing the super admin sees only their own prefs",
};

async function boot() {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(await readFile(STUBS, "utf8"));
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql") && f < TARGET).sort();
  for (const file of files) {
    try {
      await db.exec(await readFile(path.join(MIGRATIONS, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${error.message}`);
    }
  }
  // Deparse with an empty search_path so every table, type and function in the
  // generated SQL comes out schema-qualified, whatever the path it is applied with.
  await db.exec("set search_path = ''");
  return db;
}

async function readFunctions(db) {
  const { rows } = await db.query(
    `select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as fn,
            p.provolatile as volatility,
            pg_get_functiondef(p.oid) as def
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('portal', 'public')
        and p.prokind = 'f'
        and position($1 in p.prosrc) > 0
      order by 1`,
    [TOKEN],
  );
  return rows;
}

async function readPolicies(db) {
  const { rows } = await db.query(
    `select schemaname as schema, tablename as "table", policyname as policy, cmd, qual, with_check,
            quote_ident(schemaname) || '.' || quote_ident(tablename) as rel,
            quote_ident(policyname) as ident
       from pg_policies
      where schemaname = any($1::text[])
        and cmd in ('SELECT', 'ALL')
        and position($2 in coalesce(qual, '')) > 0
      order by schemaname, tablename, policyname`,
    [SCHEMAS, TOKEN],
  );
  return rows;
}

function classify(functions) {
  const found = new Set(functions.map((f) => f.fn));
  for (const name of [...Object.keys(ALWAYS_KEEP), ...Object.keys(HAND_SWAP), ...Object.keys(HAND_KEEP)]) {
    if (!found.has(name)) throw new Error(`Hand classification names ${name}, which doesn't read auth.uid() any more`);
  }
  const swap = [];
  const keep = [];
  for (const f of functions) {
    const reason = ALWAYS_KEEP[f.fn] ?? HAND_KEEP[f.fn];
    if (reason) keep.push({ fn: f.fn, reason });
    else if (HAND_SWAP[f.fn] || f.volatility !== "v") swap.push(f);
    else keep.push({ fn: f.fn, reason: "write" });
  }
  return { swap, keep };
}

function splitPolicies(policies) {
  const found = new Set(policies.map((p) => `${p.schema}.${p.table}.${p.policy}`));
  for (const name of Object.keys(HOLD_POLICIES)) {
    if (!found.has(name)) throw new Error(`Held policy ${name} no longer reads auth.uid() on the select side`);
  }
  const held = policies.filter((p) => HOLD_POLICIES[`${p.schema}.${p.table}.${p.policy}`]);
  const swapped = policies.filter((p) => !HOLD_POLICIES[`${p.schema}.${p.table}.${p.policy}`]);
  return { swapped, held };
}

function swapToken(text) {
  return text.split(TOKEN).join(VIEWER);
}

function functionSql(f) {
  const body = swapToken(f.def).trimEnd();
  if (body.includes(TOKEN)) throw new Error(`${f.fn} still reads ${TOKEN} after the swap`);
  return `${body};\n`;
}

function policySql(p) {
  const using = swapToken(p.qual);
  const check = p.cmd === "ALL" && p.with_check === null ? `\n  with check (${p.qual})` : "";
  return `alter policy ${p.ident} on ${p.rel}\n  using (${using})${check};\n`;
}

function header(date, counts, handNotes) {
  return `-- KCLC staff portal: Super Admin "View as", part 2 (read paths follow
-- portal.viewer_id()). Spec: docs/superpowers/specs/2026-12-27-portal-view-as-design.md,
-- section 3. GENERATED from the live catalogue on ${date} by
-- scripts/view-as-inventory.mjs, then reviewed by hand. Don't edit by hand:
-- change the generator's rules or hand classifications and run
--   npm run gen:view-as
-- which rewrites this file and supabase/view-as-inventory.json (the checked
-- inventory src/test/pg/view-as-fidelity.test.ts holds the schema to).
--
-- 1. Functions (${counts.swap}): every portal/public function whose source reads
--    auth.uid() and is stable or immutable is recreated from its latest
--    definition (pg_get_functiondef) with each auth.uid() replaced by
--    portal.viewer_id(). Same signatures, so grants and comments carry over.
--    Volatile functions are writes and keep auth.uid() (${counts.keep} kept in all).
--    Hand classifications:
${handNotes.map((n) => `--      ${n}`).join("\n")}
-- 2. Policies (${counts.policies}): every SELECT or ALL policy in public, portal,
--    storage and realtime whose using clause reads auth.uid() gets that clause
--    with portal.viewer_id() instead. An ALL policy with no with check of its
--    own would otherwise use the new using for inserts and updates too, so it
--    also gets with check (<its original using>). Insert, update and delete
--    policies and every with check are left as they are: writes are refused
--    while viewing (part 3) and keep judging the real caller.
--    Held back on auth.uid():
${(counts.held.length ? counts.held : ["none"]).flatMap((h) => wrap(h, 70)).map((l) => `--      ${l}`).join("\n")}
--
-- Not viewing, viewer_id() is auth.uid(), so nothing changes for anyone.
-- Sensitive folders stay closed while viewing without a rule of their own:
-- current_unlock() keys on the profile and the session, and the viewed
-- person's unlocks belong to their sessions, never the super admin's.
`;
}

async function main() {
  const db = await boot();
  try {
    const functions = await readFunctions(db);
    const policies = await readPolicies(db);
    const { swap, keep } = classify(functions);
    const { swapped, held } = splitPolicies(policies);

    const inventory = {
      swap: swap.map((f) => f.fn),
      keep,
      policies: swapped.map(({ schema, table, policy, cmd }) => ({ schema, table, policy, cmd })),
      heldPolicies: held.map(({ schema, table, policy, cmd }) => ({
        schema,
        table,
        policy,
        cmd,
        reason: HOLD_POLICIES[`${schema}.${table}.${policy}`],
      })),
    };

    const date = new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
    const handNotes = [
      ...Object.entries(HAND_SWAP).map(([fn, why]) => `swap ${fn}: ${why}.`),
      ...Object.entries(HAND_KEEP).map(([fn, why]) => `keep ${fn}: ${why}.`),
      `keep ${Object.keys(ALWAYS_KEEP).join(", ")}: view-as itself.`,
    ].flatMap((line) => wrap(line, 70));
    const sql = [
      header(date, {
        swap: swap.length,
        keep: keep.length,
        policies: swapped.length,
        held: held.map((p) => `${p.schema}.${p.table} ${p.policy}: ${HOLD_POLICIES[`${p.schema}.${p.table}.${p.policy}`]}.`),
      }, handNotes),
      "-- 1 ---------------------------------------------------------------------------",
      ...swap.map(functionSql),
      "-- 2 ---------------------------------------------------------------------------",
      ...swapped.map(policySql),
    ].join("\n");

    await writeFile(OUT_SQL, sql);
    await writeFile(OUT_JSON, `${JSON.stringify(inventory, null, 2)}\n`);
    process.stdout.write(
      `swap ${swap.length}, keep ${keep.length}, policies ${swapped.length}, held ${held.length}\n` +
        `wrote ${path.relative(ROOT, OUT_SQL)} and ${path.relative(ROOT, OUT_JSON)}\n`,
    );
  } finally {
    await db.close();
  }
}

/** Wraps a note to the header width, continuation lines indented. */
function wrap(text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = `  ${word}`;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error}\n`);
  process.exit(1);
});

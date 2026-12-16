import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb } from "./db";

// Sensitive folders and phone alerts (20261224000200): a lock-screen alert
// must never carry a file or folder name, so no trigger on files or folders
// may queue a push, and a file landing in a sensitive folder queues nothing.

let db: PGlite;
let lead: string;
let folderId: string;

async function person(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query("update public.profiles set status = 'approved', church_role = 'staff' where id = $1", [rows[0].id]);
  await db.query(
    `insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, device_label)
     values ($1::uuid, 'https://web.push.apple.com/' || $1::text, repeat('A', 87), repeat('a', 22), 'iPhone')`,
    [rows[0].id],
  );
  return rows[0].id;
}

async function outboxCount(): Promise<number> {
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from public.push_outbox");
  return rows[0].n;
}

beforeEach(async () => {
  db = await createTestDb();
  lead = await person("lead@kclc.test");
  await person("team@kclc.test");
  const { rows: m } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ('altar-call', 'Altar Call') returning id",
  );
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'lead')", [
    m[0].id,
    lead,
  ]);
  const { rows: f } = await db.query<{ id: string }>(
    "insert into public.folders (name, ministry_id, visibility) values ('Prayer requests', $1, 'ministry') returning id",
    [m[0].id],
  );
  folderId = f[0].id;
  await db.query("update public.folders set sensitive = true where id = $1", [folderId]);
});

afterEach(async () => {
  await db.close();
});

describe("sensitive files never reach phone alerts", () => {
  it("guard: portal.enqueue_push exists, so this guard is live", async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'portal' and p.proname = 'enqueue_push'`,
    );
    expect(rows[0].n).toBe(1);
  });

  it("guard: no trigger on files or folders calls enqueue_push", async () => {
    const { rows } = await db.query<{ trigger: string }>(
      `select t.tgname as trigger
         from pg_trigger t
         join pg_proc p on p.oid = t.tgfoid
        where t.tgrelid in ('public.files'::regclass, 'public.folders'::regclass)
          and not t.tgisinternal
          and p.prosrc ilike '%enqueue_push%'`,
    );
    expect(rows).toEqual([]);
  });

  it("guard: inserting a file into a sensitive folder adds no push_outbox row", async () => {
    // Control: a post does queue alerts, so a zero below means files are silent.
    await db.query("insert into public.posts (title, body, author_id) values ('Word', 'Body', $1)", [lead]);
    const afterPost = await outboxCount();
    expect(afterPost).toBeGreaterThan(0);

    await db.query(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1::uuid, $1::text || '/' || gen_random_uuid() || '-names.pdf', 'names.pdf', 10, 'application/pdf', $2)`,
      [folderId, lead],
    );
    expect(await outboxCount()).toBe(afterPost);
  });
});

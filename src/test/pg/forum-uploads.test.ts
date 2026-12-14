import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb } from "./db";

// Final review fix wave (migration 20261215000600): the hourly upload cap on
// forum storage, the orphan sweep, and attachment rows checked against the
// stored object.

const BUCKET = "portal-files";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query("update public.profiles set status = 'approved' where id = $1", [rows[0].id]);
  return rows[0].id;
}

async function seedThread(author: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.forum_threads (category, title, body, author_id) values ('general', 'Seeded', 'Body', $1) returning id",
    [author],
  );
  return rows[0].id;
}

/** An object as storage writes it: owner, metadata, and a creation time `ago` in the past. */
async function storeObject(path: string, owner: string, meta: { size: number; mimetype: string }, ago = "0 minutes"): Promise<void> {
  await db.query(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata, created_at)
     values ($1, $2, $3::uuid, $4, $5::jsonb, now() - $6::interval)`,
    [BUCKET, path, owner, owner, JSON.stringify(meta), ago],
  );
}

const ATTACH = `insert into public.forum_attachments (thread_id, reply_id, storage_path, name, size_bytes, mime, uploaded_by)
  values ($1, null, $2, $3, $4, $5, $6) returning id`;
const UPLOAD = "insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3) returning id";

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

describe("hourly upload cap on forum storage", () => {
  it("refuses a forum upload once the caller stored 50 objects in the last hour; older ones don't count", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    for (let i = 0; i < 49; i++) {
      await storeObject(`forum/${thread}/n${i}.pdf`, author, { size: 1, mimetype: "application/pdf" });
    }
    await storeObject(`forum/${thread}/old.pdf`, author, { size: 1, mimetype: "application/pdf" }, "2 hours");
    const q = await asUser(db, author);
    expect(await q(UPLOAD, [BUCKET, `forum/${thread}/fiftieth.pdf`, author])).toHaveLength(1);
    await expect(q(UPLOAD, [BUCKET, `forum/${thread}/fifty-first.pdf`, author])).rejects.toThrow(/row-level security/);
  });

  it("record_upload and the storage cap read the same number", async () => {
    const rows = await (await asService(db))<{ cap: number }>("select portal.upload_hourly_cap() as cap");
    expect(rows[0].cap).toBe(50);
  });
});

describe("orphan listing (migration 1200 replaced the SQL sweep)", () => {
  it("lists only forum objects with no attachment row that are over 3 hours old, and deletes nothing", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const meta = { size: 10, mimetype: "application/pdf" };
    await storeObject(`forum/${thread}/old-orphan.pdf`, author, meta, "4 hours");
    await storeObject(`forum/${thread}/new-orphan.pdf`, author, meta, "1 hour");
    await storeObject(`forum/${thread}/attached.pdf`, author, meta, "4 hours");
    await storeObject(`ministry/old-library-file.pdf`, author, meta, "4 hours");
    await db.query(ATTACH, [thread, `forum/${thread}/attached.pdf`, "attached.pdf", 10, "application/pdf", author]);

    const listed = await (await asService(db))<{ p: string }>("select p from portal.forum_orphan_paths() p");
    expect(listed).toEqual([{ p: `forum/${thread}/old-orphan.pdf` }]);
    const { rows } = await db.query("select name from storage.objects");
    expect(rows).toHaveLength(4);
  });

  it("is for the service role only, and the old SQL sweep is gone", async () => {
    const author = await person("s@kclc.test");
    expect(await sqlState((await asUser(db, author))("select portal.forum_orphan_paths()"))).toBe("42501");
    const { rows } = await db.query("select 1 from pg_proc where proname = 'sweep_forum_orphans'");
    expect(rows).toEqual([]);
  });
});

describe("attachment rows checked against the stored object", () => {
  it("accepts a row that matches the stored object", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const path = `forum/${thread}/minutes.pdf`;
    await storeObject(path, author, { size: 2048, mimetype: "application/pdf" });
    const q = await asUser(db, author);
    expect(await q(ATTACH, [thread, path, "minutes.pdf", 2048, "application/pdf", author])).toHaveLength(1);
  });

  it("refuses a row whose size or MIME type doesn't match the stored object (23514)", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const path = `forum/${thread}/invoice.pdf`;
    await storeObject(path, author, { size: 900, mimetype: "text/plain" });
    const q = await asUser(db, author);
    expect(await sqlState(q(ATTACH, [thread, path, "invoice.pdf", 900, "application/pdf", author]))).toBe("23514");
    expect(await sqlState(q(ATTACH, [thread, path, "invoice.pdf", 10, "text/plain", author]))).toBe("23514");
  });

  it("refuses a row for an object that was never uploaded (23514)", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const q = await asUser(db, author);
    expect(await sqlState(q(ATTACH, [thread, `forum/${thread}/ghost.pdf`, "ghost.pdf", 10, "application/pdf", author]))).toBe("23514");
  });

  it("refuses .html and other runnable files, by display name, object name or stored MIME type (23514)", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const q = await asUser(db, author);

    const page = `forum/${thread}/page.html`;
    await storeObject(page, author, { size: 10, mimetype: "text/plain" });
    expect(await sqlState(q(ATTACH, [thread, page, "notes.txt", 10, "text/plain", author]))).toBe("23514");

    const renamed = `forum/${thread}/notes.txt`;
    await storeObject(renamed, author, { size: 10, mimetype: "text/plain" });
    expect(await sqlState(q(ATTACH, [thread, renamed, "Sign in again.html", 10, "text/plain", author]))).toBe("23514");

    const disguised = `forum/${thread}/flyer.pdf`;
    await storeObject(disguised, author, { size: 10, mimetype: "text/html" });
    expect(await sqlState(q(ATTACH, [thread, disguised, "flyer.pdf", 10, "text/html", author]))).toBe("23514");

    for (const ext of ["svg", "js", "exe", "sh", "ps1", "jar"]) {
      const p = `forum/${thread}/x.${ext}`;
      await storeObject(p, author, { size: 10, mimetype: "application/octet-stream" });
      expect(await sqlState(q(ATTACH, [thread, p, `x.${ext}`, 10, "application/octet-stream", author]))).toBe("23514");
    }
  });

  // Migration 20261215000700: Windows drops trailing dots and spaces when it
  // saves a download, so "x.html." would land on disk as "x.html".
  it("refuses a runnable extension hidden behind trailing dots or spaces (23514)", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const q = await asUser(db, author);
    const stored = `forum/${thread}/notes.txt`;
    await storeObject(stored, author, { size: 10, mimetype: "text/plain" });

    for (const name of ["Sign in again.html.", "Sign in again.html ", "Sign in again.HTML. . ", "run.exe\t"]) {
      expect(await sqlState(q(ATTACH, [thread, stored, name, 10, "text/plain", author])), JSON.stringify(name)).toBe("23514");
    }
  });

  it("still accepts an ordinary name that ends in a dot", async () => {
    const author = await person("s@kclc.test");
    const thread = await seedThread(author);
    const q = await asUser(db, author);
    const stored = `forum/${thread}/notes.txt`;
    await storeObject(stored, author, { size: 10, mimetype: "text/plain" });
    await q(ATTACH, [thread, stored, "Notes for Sunday.", 10, "text/plain", author]);
  });
});

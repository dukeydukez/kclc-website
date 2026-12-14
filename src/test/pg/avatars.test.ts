import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

// Migration 20261215001000: profile pictures. The portal-avatars bucket,
// profiles.avatar_path, the definer setters, the shared upload cap and the
// orphan listing. Fix round 1: nothing in SQL deletes from storage.objects
// (hosted Supabase blocks it); the setters return the replaced path and the
// app removes it through the Storage API.

const BUCKET = "portal-avatars";

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function person(email: string, opts: { role?: string; status?: string } = {}): Promise<string> {
  const role = opts.role ?? "staff";
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = $3::account_status, church_role = $2::church_role,
            mfa_required_from = case when $2::church_role in ('super_admin', 'admin', 'leadership') then '2999-01-01'::date end
      where id = $1`,
    [rows[0].id, role, opts.status ?? "approved"],
  );
  await db.query("delete from public.audit_log");
  return rows[0].id;
}

const avatarName = (owner: string, ext = "webp") => `${owner}/${randomUUID()}.${ext}`;

/** An object as storage writes it, created `ago` in the past. */
async function storeObject(name: string, owner: string, ago = "0 minutes", bucket = BUCKET): Promise<void> {
  await db.query(
    `insert into storage.objects (bucket_id, name, owner, owner_id, metadata, created_at)
     values ($1, $2, $3::uuid, $4, $5::jsonb, now() - $6::interval)`,
    [bucket, name, owner, owner, JSON.stringify({ size: 1000, mimetype: "image/webp" }), ago],
  );
}

async function objectNames(): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(
    "select name from storage.objects where bucket_id = $1 order by name",
    [BUCKET],
  );
  return rows.map((r) => r.name);
}

async function avatarOf(id: string): Promise<string | null> {
  const { rows } = await db.query<{ avatar_path: string | null }>(
    "select avatar_path from public.profiles where id = $1",
    [id],
  );
  return rows[0].avatar_path;
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

const UPLOAD = "insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3) returning id";
const SET_OWN = "select portal.set_own_avatar($1)";
const ADMIN_SET = "select portal.admin_set_avatar($1::uuid, $2)";

describe("own picture", () => {
  it("approved staff can upload into their own folder and set_own_avatar stores the path", async () => {
    const me = await person("s@kclc.test");
    const q = await asUser(db, me);
    const name = avatarName(me);
    expect(await q(UPLOAD, [BUCKET, name, me])).toHaveLength(1);
    await q(SET_OWN, [name]);
    expect(await avatarOf(me)).toBe(name);
  });

  it("set_own_avatar refuses another person's folder with 22023", async () => {
    const me = await person("s@kclc.test");
    const other = await person("o@kclc.test");
    const name = avatarName(other);
    await storeObject(name, other);
    expect(await sqlState((await asUser(db, me))(SET_OWN, [name]))).toBe("22023");
    expect(await avatarOf(me)).toBeNull();
  });

  it("set_own_avatar refuses a path with no stored object with 22023", async () => {
    const me = await person("s@kclc.test");
    const q = await asUser(db, me);
    expect(await sqlState(q(SET_OWN, [avatarName(me)]))).toBe("22023");
    expect(await sqlState(q(SET_OWN, [`${me}/not-a-uuid.webp`]))).toBe("22023");
  });

  it("a pending person cannot insert into portal-avatars", async () => {
    const pending = await person("p@kclc.test", { status: "pending" });
    const q = await asUser(db, pending);
    await expect(q(UPLOAD, [BUCKET, avatarName(pending), pending])).rejects.toThrow(/row-level security/);
    expect(await sqlState(q(SET_OWN, [null]))).toBe("42501");
  });

  it("refuses an upload into someone else's folder or with a bad name", async () => {
    const me = await person("s@kclc.test");
    const other = await person("o@kclc.test");
    const q = await asUser(db, me);
    await expect(q(UPLOAD, [BUCKET, avatarName(other), me])).rejects.toThrow(/row-level security/);
    await expect(q(UPLOAD, [BUCKET, `${me}/photo.png`, me])).rejects.toThrow(/row-level security/);
    await expect(q(UPLOAD, [BUCKET, `${me}/a/${randomUUID()}.webp`, me])).rejects.toThrow(/row-level security/);
  });

  it("direct update of profiles.avatar_path by authenticated raises 42501", async () => {
    const me = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "super_admin" });
    const name = avatarName(me);
    await storeObject(name, me);
    const update = "update public.profiles set avatar_path = $1 where id = $2";
    expect(await sqlState((await asUser(db, me))(update, [name, me]))).toBe("42501");
    expect(await sqlState((await asUser(db, admin, { aal: "aal2" }))(update, [name, me]))).toBe("42501");
    expect(await avatarOf(me)).toBeNull();
    // Other self-edits still work.
    await (await asUser(db, me))("update public.profiles set role_title = 'Usher' where id = $1", [me]);
  });

  it("set_own_avatar returns the previous path and deletes nothing", async () => {
    const me = await person("s@kclc.test");
    const q = await asUser(db, me);
    const first = avatarName(me);
    const second = avatarName(me, "jpg");
    await q(UPLOAD, [BUCKET, first, me]);
    expect(await q<{ old: string | null }>("select portal.set_own_avatar($1) as old", [first])).toEqual([{ old: null }]);
    await q(UPLOAD, [BUCKET, second, me]);
    expect(await q<{ old: string | null }>("select portal.set_own_avatar($1) as old", [second])).toEqual([{ old: first }]);
    expect(await avatarOf(me)).toBe(second);
    expect(await objectNames()).toEqual([first, second].sort());

    expect(await q<{ old: string | null }>("select portal.set_own_avatar($1) as old", [null])).toEqual([{ old: second }]);
    expect(await avatarOf(me)).toBeNull();
    expect(await objectNames()).toEqual([first, second].sort());
  });

  it("a suspended person is refused on select, insert and set_own_avatar", async () => {
    const gone = await person("g@kclc.test");
    const name = avatarName(gone);
    await storeObject(name, gone);
    await db.query("update public.profiles set status = 'suspended' where id = $1", [gone]);
    const q = await asUser(db, gone);
    expect(await q("select name from storage.objects where bucket_id = $1", [BUCKET])).toEqual([]);
    await expect(q(UPLOAD, [BUCKET, avatarName(gone), gone])).rejects.toThrow(/row-level security/);
    expect(await sqlState(q(SET_OWN, [name]))).toBe("42501");
  });

  it("anon can't call the setters, and authenticated can't call store_avatar_path", async () => {
    const me = await person("s@kclc.test");
    const anon = await asAnon(db);
    expect(await sqlState(anon(SET_OWN, [null]))).toBe("42501");
    expect(await sqlState(anon(ADMIN_SET, [me, null]))).toBe("42501");
    expect(await sqlState((await asUser(db, me))("select portal.store_avatar_path($1::uuid, null)", [me]))).toBe("42501");
  });

  it("a person can delete their own unused upload but not the picture in use", async () => {
    const me = await person("s@kclc.test");
    const q = await asUser(db, me);
    const used = avatarName(me);
    const spare = avatarName(me);
    await q(UPLOAD, [BUCKET, used, me]);
    await q(UPLOAD, [BUCKET, spare, me]);
    await q(SET_OWN, [used]);
    const del = "delete from storage.objects where bucket_id = $1 and name = $2 returning name";
    expect(await q(del, [BUCKET, used])).toEqual([]);
    expect(await q(del, [BUCKET, spare])).toEqual([{ name: spare }]);
    expect(await objectNames()).toEqual([used]);
  });
});

describe("admin picture", () => {
  it("admin_set_avatar without aal2 raises 42501", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const name = avatarName(staff);
    await storeObject(name, admin);
    expect(await sqlState((await asUser(db, admin, { aal: "aal1" }))(ADMIN_SET, [staff, name]))).toBe("42501");
    expect(await sqlState((await asUser(db, staff, { aal: "aal2" }))(ADMIN_SET, [staff, name]))).toBe("42501");
    // Refused before any argument checks: a bad path still gets 42501.
    expect(await sqlState((await asUser(db, admin, { aal: "aal1" }))(ADMIN_SET, [staff, "nonsense"]))).toBe("42501");
    expect(await avatarOf(staff)).toBeNull();
    const { rows } = await db.query("select 1 from public.audit_log");
    expect(rows).toHaveLength(0);
  });

  it("admin_set_avatar with aal2 sets the path and writes a profile.avatar_set audit row with the admin as actor", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const q = await asUser(db, admin, { aal: "aal2" });
    const name = avatarName(staff);
    expect(await q(UPLOAD, [BUCKET, name, admin])).toHaveLength(1);
    await q(ADMIN_SET, [staff, name]);
    expect(await avatarOf(staff)).toBe(name);
    const { rows } = await db.query<{ actor_id: string; action: string; target_type: string; target_id: string }>(
      "select actor_id, action, target_type, target_id from public.audit_log",
    );
    expect(rows).toEqual([{ actor_id: admin, action: "profile.avatar_set", target_type: "profile", target_id: staff }]);
  });

  it("admin_set_avatar refuses a path outside the target's folder with 22023", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const name = avatarName(admin);
    await storeObject(name, admin);
    expect(await sqlState((await asUser(db, admin, { aal: "aal2" }))(ADMIN_SET, [staff, name]))).toBe("22023");
  });

  it("an admin at aal1 cannot upload into someone else's folder", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const q = await asUser(db, admin, { aal: "aal1" });
    await expect(q(UPLOAD, [BUCKET, avatarName(staff), admin])).rejects.toThrow(/row-level security/);
  });

  it("admin_set_avatar(null) returns the old path, writes profile.avatar_removed with from and to, and deletes nothing", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const name = avatarName(staff);
    await storeObject(name, staff);
    await (await asUser(db, staff))(SET_OWN, [name]);

    const q = await asUser(db, admin, { aal: "aal2" });
    expect(await q<{ old: string | null }>("select portal.admin_set_avatar($1::uuid, null) as old", [staff])).toEqual([{ old: name }]);
    expect(await avatarOf(staff)).toBeNull();
    expect(await objectNames()).toEqual([name]);
    const { rows } = await db.query<{ actor_id: string; action: string; target_id: string; detail: unknown }>(
      "select actor_id, action, target_id, detail from public.audit_log",
    );
    expect(rows).toEqual([{ actor_id: admin, action: "profile.avatar_removed", target_id: staff, detail: { from: name, to: null } }]);
  });

  it("admin_set_avatar writes no audit row when nothing changes", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const name = avatarName(staff);
    await storeObject(name, staff);
    const q = await asUser(db, admin, { aal: "aal2" });
    expect(await q<{ old: string | null }>("select portal.admin_set_avatar($1::uuid, null) as old", [staff])).toEqual([{ old: null }]);
    await q(ADMIN_SET, [staff, name]);
    await q(ADMIN_SET, [staff, name]);
    const { rows } = await db.query<{ action: string; detail: unknown }>("select action, detail from public.audit_log");
    expect(rows).toEqual([{ action: "profile.avatar_set", detail: { from: null, to: name } }]);
  });

  it("an admin at aal2 can't delete someone's picture in use through storage", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const name = avatarName(staff);
    await storeObject(name, staff);
    await (await asUser(db, staff))(SET_OWN, [name]);
    const q = await asUser(db, admin, { aal: "aal2" });
    expect(await q("delete from storage.objects where bucket_id = $1 and name = $2 returning name", [BUCKET, name])).toEqual([]);
    expect(await objectNames()).toEqual([name]);
  });
});

describe("storage rules, cap and sweep", () => {
  it("under_upload_cap counts avatar uploads together with portal-files uploads", async () => {
    const me = await person("s@kclc.test");
    for (let i = 0; i < 25; i++) {
      await storeObject(avatarName(me), me);
      await storeObject(`forum/x/n${i}.pdf`, me, "0 minutes", "portal-files");
    }
    const q = await asUser(db, me);
    const rows = await q<{ ok: boolean }>("select portal.under_upload_cap() as ok");
    expect(rows[0].ok).toBe(false);
    await expect(q(UPLOAD, [BUCKET, avatarName(me), me])).rejects.toThrow(/row-level security/);
  });

  it("avatar_orphan_paths lists only unreferenced objects older than 3 hours", async () => {
    const me = await person("s@kclc.test");
    const current = avatarName(me);
    const oldOrphan = avatarName(me);
    const newOrphan = avatarName(me);
    await storeObject(current, me, "4 hours");
    await storeObject(oldOrphan, me, "4 hours");
    await storeObject(newOrphan, me, "1 hour");
    await storeObject("forum/x/old.pdf", me, "4 hours", "portal-files");
    await (await asUser(db, me))(SET_OWN, [current]);

    const listed = await (await asService(db))<{ p: string }>("select p from portal.avatar_orphan_paths() p");
    expect(listed).toEqual([{ p: oldOrphan }]);
    expect(await objectNames()).toEqual([current, oldOrphan, newOrphan].sort());
    expect(await sqlState((await asUser(db, me))("select portal.avatar_orphan_paths()"))).toBe("42501");
    expect(await sqlState((await asUser(db, me))("select portal.forum_orphan_paths()"))).toBe("42501");
  });

  it("a suspended person's picture isn't readable by other staff; admins and the owner's own folder rules still apply", async () => {
    const gone = await person("g@kclc.test");
    const staff = await person("s@kclc.test");
    const admin = await person("a@kclc.test", { role: "admin" });
    const name = avatarName(gone);
    await storeObject(name, gone);
    await db.query("update public.profiles set status = 'suspended' where id = $1", [gone]);
    const select = "select name from storage.objects where bucket_id = $1";
    expect(await (await asUser(db, staff))(select, [BUCKET])).toEqual([]);
    expect(await (await asUser(db, admin, { aal: "aal2" }))(select, [BUCKET])).toEqual([{ name }]);
  });

  it("an unapproved caller cannot select from portal-avatars", async () => {
    const me = await person("s@kclc.test");
    const pending = await person("p@kclc.test", { status: "pending" });
    const name = avatarName(me);
    await storeObject(name, me);
    const select = "select name from storage.objects where bucket_id = $1";
    expect(await (await asUser(db, pending))(select, [BUCKET])).toEqual([]);
    expect(await (await asUser(db, me))(select, [BUCKET])).toEqual([{ name }]);
  });

  it("the bucket is private, 2 MB, WebP and JPEG only", async () => {
    const { rows } = await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1", [BUCKET]);
    expect(rows).toEqual([{ public: false, file_size_limit: 2097152, allowed_mime_types: ["image/webp", "image/jpeg"] }]);
  });
});

describe("no SQL deletes from storage", () => {
  it("no migration from 1000 onward deletes from storage.objects", () => {
    const dir = path.resolve(__dirname, "../../../supabase/migrations");
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith(".sql") && f >= "20261215001000")
      .filter((f) => /delete\s+from\s+storage\.objects/i.test(readFileSync(path.join(dir, f), "utf8")));
    expect(offenders).toEqual([]);
  });
});

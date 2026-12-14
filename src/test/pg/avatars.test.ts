import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb } from "./db";

// Migration 20261215001000: profile pictures. The portal-avatars bucket,
// profiles.avatar_path, the definer setters, the shared upload cap and the
// orphan sweep.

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
            mfa_required_from = case when $2::church_role in ('admin', 'leadership') then '2999-01-01'::date end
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
    const admin = await person("a@kclc.test", { role: "admin" });
    const name = avatarName(me);
    await storeObject(name, me);
    const update = "update public.profiles set avatar_path = $1 where id = $2";
    expect(await sqlState((await asUser(db, me))(update, [name, me]))).toBe("42501");
    expect(await sqlState((await asUser(db, admin, { aal: "aal2" }))(update, [name, me]))).toBe("42501");
    expect(await avatarOf(me)).toBeNull();
    // Other self-edits still work.
    await (await asUser(db, me))("update public.profiles set role_title = 'Usher' where id = $1", [me]);
  });

  it("replacing a picture deletes the previous object", async () => {
    const me = await person("s@kclc.test");
    const q = await asUser(db, me);
    const first = avatarName(me);
    const second = avatarName(me, "jpg");
    await q(UPLOAD, [BUCKET, first, me]);
    await q(SET_OWN, [first]);
    await q(UPLOAD, [BUCKET, second, me]);
    await q(SET_OWN, [second]);
    expect(await avatarOf(me)).toBe(second);
    expect(await objectNames()).toEqual([second]);

    await q(SET_OWN, [null]);
    expect(await avatarOf(me)).toBeNull();
    expect(await objectNames()).toEqual([]);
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

  it("admin_set_avatar(null) writes profile.avatar_removed and deletes the object", async () => {
    const admin = await person("a@kclc.test", { role: "admin" });
    const staff = await person("s@kclc.test");
    const name = avatarName(staff);
    await storeObject(name, staff);
    await (await asUser(db, staff))(SET_OWN, [name]);

    await (await asUser(db, admin, { aal: "aal2" }))(ADMIN_SET, [staff, null]);
    expect(await avatarOf(staff)).toBeNull();
    expect(await objectNames()).toEqual([]);
    const { rows } = await db.query<{ actor_id: string; action: string; target_id: string }>(
      "select actor_id, action, target_id from public.audit_log",
    );
    expect(rows).toEqual([{ actor_id: admin, action: "profile.avatar_removed", target_id: staff }]);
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

  it("sweep_avatar_orphans deletes only unreferenced objects older than 3 hours", async () => {
    const me = await person("s@kclc.test");
    const current = avatarName(me);
    const oldOrphan = avatarName(me);
    const newOrphan = avatarName(me);
    await storeObject(current, me, "4 hours");
    await storeObject(oldOrphan, me, "4 hours");
    await storeObject(newOrphan, me, "1 hour");
    await storeObject("forum/x/old.pdf", me, "4 hours", "portal-files");
    await (await asUser(db, me))(SET_OWN, [current]);

    const swept = await (await asService(db))<{ n: number }>("select portal.sweep_avatar_orphans() as n");
    expect(swept[0].n).toBe(1);
    expect(await objectNames()).toEqual([current, newOrphan].sort());
    const { rows } = await db.query("select 1 from storage.objects where bucket_id = 'portal-files'");
    expect(rows).toHaveLength(1);
    expect(await sqlState((await asUser(db, me))("select portal.sweep_avatar_orphans()"))).toBe("42501");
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

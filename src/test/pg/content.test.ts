import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, type Query } from "./db";

type Status = "pending" | "approved" | "declined" | "suspended";
type ChurchRole = "admin" | "leadership" | "staff" | "member";

const BUCKET = "portal-files";
const RLS_POSTS = /new row violates row-level security policy for table "posts"/;
const RLS_FILES = /new row violates row-level security policy for table "files"/;
const RLS_OBJECTS = /new row violates row-level security policy for table "objects"/;

let db: PGlite;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

// Setup runs as the superuser, the way GoTrue and the dashboard would.
async function person(
  email: string,
  status: Status,
  role: ChurchRole = "staff",
  mfaRequiredFrom: string | null = null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  const id = rows[0].id;
  await db.query(
    `update public.profiles
        set status = $2::account_status, church_role = $3::church_role, mfa_required_from = coalesce($4::date, case when $3::church_role in ('admin', 'leadership') then '2999-01-01'::date end)
      where id = $1`,
    [id, status, role, mfaRequiredFrom],
  );
  return id;
}

async function ministry(slug: string, name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.ministries (slug, name) values ($1, $2) returning id",
    [slug, name],
  );
  return rows[0].id;
}

async function join(ministryId: string, profileId: string, role: "lead" | "team"): Promise<void> {
  await db.query(
    "insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, $3)",
    [ministryId, profileId, role],
  );
}

async function seededFolder(name: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "select id from public.folders where name = $1 and ministry_id is null",
    [name],
  );
  expect(rows, `seeded folder ${name}`).toHaveLength(1);
  return rows[0].id;
}

async function ministryFolder(
  ministryId: string,
  name: string,
  visibility: "ministry" | "all" = "ministry",
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.folders (name, ministry_id, visibility) values ($1, $2, $3) returning id",
    [name, ministryId, visibility],
  );
  return rows[0].id;
}

/** Puts an object in the bucket the way the storage service would after a signed upload. */
async function storeObject(path: string): Promise<void> {
  await db.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, path]);
}

async function fileRow(folderId: string, path: string, uploadedBy: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
     values ($1, $2, 'doc.pdf', 1024, 'application/pdf', $3) returning id`,
    [folderId, path, uploadedBy],
  );
  return rows[0].id;
}

async function readableObjects(q: Query, path: string): Promise<number> {
  const rows = await q<{ n: number }>(
    "select count(*)::int as n from storage.objects where bucket_id = $1 and name = $2",
    [BUCKET, path],
  );
  return rows[0].n;
}

function uploadObject(q: Query, path: string): Promise<unknown> {
  return q("insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, path]);
}

function post(q: Query, authorId: string, ministryId: string | null, title = "Update") {
  return q<{ id: string }>(
    `insert into public.posts (ministry_id, author_id, title, body)
     values ($1, $2, $3, 'Body in **Markdown**') returning id`,
    [ministryId, authorId, title],
  );
}

describe("portal content schema", () => {
  it("seeds the six folders and a private bucket with the upload limits", async () => {
    const { rows: folders } = await db.query<{ name: string; visibility: string }>(
      "select name, visibility::text from public.folders where ministry_id is null order by sort_order",
    );
    expect(folders).toEqual([
      { name: "Templates & Forms", visibility: "all" },
      { name: "Brand & Media", visibility: "all" },
      { name: "Policies", visibility: "all" },
      { name: "2027 Vision", visibility: "all" },
      { name: "Meeting Notes", visibility: "leadership" },
      { name: "Board & Finance", visibility: "leadership" },
    ]);

    const { rows: buckets } = await db.query<{
      public: boolean;
      file_size_limit: string;
      allowed_mime_types: string[];
    }>("select public, file_size_limit::text, allowed_mime_types from storage.buckets where id = $1", [
      BUCKET,
    ]);
    expect(buckets).toHaveLength(1);
    expect(buckets[0].public).toBe(false);
    expect(buckets[0].file_size_limit).toBe("52428800");
    const mimes = buckets[0].allowed_mime_types;
    for (const allowed of [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "image/heic",
      "audio/mpeg",
      "video/quicktime",
    ]) {
      expect(mimes).toContain(allowed);
    }
    for (const hostile of ["text/html", "image/svg+xml", "application/javascript"]) {
      expect(mimes).not.toContain(hostile);
    }
  });

  it("staff cannot read objects in the Board & Finance folder by guessed path", async () => {
    const leader = await person("lead@example.com", "approved", "leadership");
    const staff = await person("staff@example.com", "approved");
    const board = await seededFolder("Board & Finance");
    const path = `${board}/0b6c7f0e-3f39-4bb0-9c55-0f6f2d1c0a11-budget-2027.pdf`;
    await storeObject(path);
    await fileRow(board, path, leader);

    const q = await asUser(db, staff);
    expect(await readableObjects(q, path)).toBe(0);
    const files = await q("select id from public.files where folder_id = $1", [board]);
    expect(files).toHaveLength(0);
    const folders = await q("select id from public.folders where id = $1", [board]);
    expect(folders).toHaveLength(0);

    expect(await readableObjects(await asUser(db, leader), path)).toBe(1);
  });

  it("staff can read All-staff folder objects", async () => {
    const leader = await person("lead@example.com", "approved", "leadership");
    const staff = await person("staff@example.com", "approved");
    const pending = await person("new@example.com", "pending");
    const templates = await seededFolder("Templates & Forms");
    const path = `${templates}/1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f-expense-form.pdf`;
    await storeObject(path);
    await fileRow(templates, path, leader);

    const q = await asUser(db, staff);
    expect(await readableObjects(q, path)).toBe(1);
    expect(await q("select id from public.files where folder_id = $1", [templates])).toHaveLength(1);

    expect(await readableObjects(await asUser(db, pending), path)).toBe(0);
    // Supabase grants anon table access on storage.objects; no policy lets it see a row.
    expect(await readableObjects(await asAnon(db), path)).toBe(0);
    await expect(
      (await asAnon(db))("select count(*) from public.files"),
    ).rejects.toThrow(/permission denied/);
  });

  it("team member uploads to own ministry folder, not to another ministry", async () => {
    const youth = await ministry("youth", "Youth");
    const worship = await ministry("worship", "Worship");
    const youthFolder = await ministryFolder(youth, "Youth files");
    const worshipFolder = await ministryFolder(worship, "Worship files");
    const member = await person("team@example.com", "approved");
    await join(youth, member, "team");

    const q = await asUser(db, member);
    const own = `${youthFolder}/2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a-roster.pdf`;
    await uploadObject(q, own);
    await q(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, $2, 'roster.pdf', 2048, 'application/pdf', $3)`,
      [youthFolder, own, member],
    );
    expect(await readableObjects(q, own)).toBe(1);

    const other = `${worshipFolder}/3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b-setlist.pdf`;
    await expect(uploadObject(q, other)).rejects.toThrow(RLS_OBJECTS);
    await expect(
      q(
        `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
         values ($1, $2, 'setlist.pdf', 2048, 'application/pdf', $3)`,
        [worshipFolder, other, member],
      ),
    ).rejects.toThrow(RLS_FILES);

    // Paths outside the <folder_id>/<name> convention are refused, not errors.
    await expect(uploadObject(q, "not-a-folder/roster.pdf")).rejects.toThrow(RLS_OBJECTS);
    await expect(uploadObject(q, `${youthFolder}/nested/roster.pdf`)).rejects.toThrow(RLS_OBJECTS);
  });

  it("staff cannot upload to a church-wide folder; leadership can", async () => {
    const staff = await person("staff@example.com", "approved");
    const leader = await person("lead@example.com", "approved", "leadership");
    const policies = await seededFolder("Policies");
    const path = `${policies}/4f5a6b7c-8d9e-4f0a-9b1c-2d3e4f5a6b7c-handbook.pdf`;

    await expect(uploadObject(await asUser(db, staff), path)).rejects.toThrow(RLS_OBJECTS);

    const q = await asUser(db, leader);
    await uploadObject(q, path);
    await q(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, $2, 'handbook.pdf', 4096, 'application/pdf', $3)`,
      [policies, path, leader],
    );
    expect(await readableObjects(await asUser(db, staff), path)).toBe(1);
  });

  it("a ministry lead uploads to a church-wide all-staff folder; a plain team member and a leadership folder stay closed", async () => {
    const youth = await ministry("youth", "Youth");
    const worship = await ministry("worship", "Worship");
    const lead = await person("lead@example.com", "approved");
    const team = await person("team@example.com", "approved");
    const leader = await person("leader@example.com", "approved", "leadership");
    const admin = await person("admin@example.com", "approved", "admin");
    await join(youth, lead, "lead");
    await join(worship, team, "team");
    const templates = await seededFolder("Templates & Forms");
    const minutes = await seededFolder("Meeting Notes");

    const open = `${templates}/5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d-form.pdf`;
    const leadQ = await asUser(db, lead);
    await uploadObject(leadQ, open);
    await leadQ(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, $2, 'form.pdf', 1024, 'application/pdf', $3)`,
      [templates, open, lead],
    );
    expect(await readableObjects(await asUser(db, team), open)).toBe(1);

    // A member who isn't a lead of any ministry is still refused.
    const refused = `${templates}/6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e-form.pdf`;
    const teamQ = await asUser(db, team);
    await expect(uploadObject(teamQ, refused)).rejects.toThrow(RLS_OBJECTS);
    await expect(
      teamQ(
        `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
         values ($1, $2, 'form.pdf', 1024, 'application/pdf', $3)`,
        [templates, refused, team],
      ),
    ).rejects.toThrow(RLS_FILES);
    expect(await leadQ<{ ok: boolean }>("select portal.can_upload_to($1) as ok", [templates])).toEqual([{ ok: true }]);
    expect(await teamQ<{ ok: boolean }>("select portal.can_upload_to($1) as ok", [templates])).toEqual([{ ok: false }]);

    // A lead still can't write into a leadership-only folder.
    const hidden = `${minutes}/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0a-notes.pdf`;
    await expect(uploadObject(leadQ, hidden)).rejects.toThrow(RLS_OBJECTS);
    await expect(
      leadQ(
        `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
         values ($1, $2, 'notes.pdf', 1024, 'application/pdf', $3)`,
        [minutes, hidden, lead],
      ),
    ).rejects.toThrow(RLS_FILES);
    expect(await leadQ<{ ok: boolean }>("select portal.can_upload_to($1) as ok", [minutes])).toEqual([{ ok: false }]);

    // Leadership and admins are unchanged: both kinds of church-wide folder.
    for (const [who, folder] of [[leader, minutes], [admin, minutes], [leader, templates], [admin, templates]] as const) {
      const q = await asUser(db, who);
      expect(await q<{ ok: boolean }>("select portal.can_upload_to($1) as ok", [folder])).toEqual([{ ok: true }]);
    }

    // A lead's own rights elsewhere don't widen: another ministry's folder stays closed.
    const worshipFolder = await ministryFolder(worship, "Worship files");
    expect(await leadQ<{ ok: boolean }>("select portal.can_upload_to($1) as ok", [worshipFolder])).toEqual([{ ok: false }]);
  });

  it("a suspended lead can't upload to a church-wide folder", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@example.com", "approved");
    await join(youth, lead, "lead");
    const templates = await seededFolder("Templates & Forms");
    await db.query("update public.profiles set status = 'suspended' where id = $1", [lead]);
    const q = await asUser(db, lead);
    expect(await q<{ ok: boolean }>("select portal.can_upload_to($1) as ok", [templates])).toEqual([{ ok: false }]);
  });

  const insertFile = (q: Query, folder: string, path: string, by: string) =>
    q(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, $2, 'form.pdf', 1024, 'application/pdf', $3)`,
      [folder, path, by],
    );

  it.each(["pending", "declined", "suspended"] as const)(
    "a %s lead is refused on both real upload paths into a church-wide folder",
    async (status) => {
      const youth = await ministry("youth", "Youth");
      const lead = await person("lead@example.com", "approved");
      await join(youth, lead, "lead");
      const templates = await seededFolder("Templates & Forms");
      await db.query("update public.profiles set status = $2::account_status where id = $1", [lead, status]);
      const path = `${templates}/8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f1a-form.pdf`;
      const q = await asUser(db, lead);
      await expect(uploadObject(q, path)).rejects.toThrow(RLS_OBJECTS);
      await expect(insertFile(q, templates, path, lead)).rejects.toThrow(RLS_FILES);
    },
  );

  it("a lead who is also leadership, past their two-step date at aal1, is refused; at aal2 they upload", async () => {
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@example.com", "approved", "leadership", "2026-01-01");
    await join(youth, lead, "lead");
    const templates = await seededFolder("Templates & Forms");
    const path = `${templates}/9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b-form.pdf`;

    const aal1 = await asUser(db, lead);
    await expect(uploadObject(aal1, path)).rejects.toThrow(RLS_OBJECTS);
    // The files table's restrictive MFA policy names itself in the error.
    await expect(insertFile(aal1, templates, path, lead)).rejects.toThrow(/files_mfa_gate/);

    const aal2 = await asUser(db, lead, { aal: "aal2" });
    await uploadObject(aal2, path);
    await insertFile(aal2, templates, path, lead);
  });

  it("a lead of an archived ministry can still upload church-wide (known, accepted: matches portal.is_lead)", async () => {
    // can_upload_to's lead branch reads ministry_members only and never looks at
    // ministries.archived, the same as portal.is_lead. Archiving a ministry doesn't
    // strip its leads' church-wide upload right; removing the membership does.
    // This pins today's behaviour so a change to it is deliberate.
    const youth = await ministry("youth", "Youth");
    const lead = await person("lead@example.com", "approved");
    await join(youth, lead, "lead");
    await db.query("update public.ministries set archived = true where id = $1", [youth]);
    const templates = await seededFolder("Templates & Forms");
    const path = `${templates}/0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b3c-form.pdf`;
    const q = await asUser(db, lead);
    await uploadObject(q, path);
    await insertFile(q, templates, path, lead);
  });

  it("team member cannot post church-wide; lead can post in own ministry only", async () => {
    const youth = await ministry("youth", "Youth");
    const worship = await ministry("worship", "Worship");
    const team = await person("team@example.com", "approved");
    const lead = await person("lead@example.com", "approved");
    const pastor = await person("pastor@example.com", "approved", "leadership");
    await join(youth, team, "team");
    await join(youth, lead, "lead");

    const teamQ = await asUser(db, team);
    await expect(post(teamQ, team, null)).rejects.toThrow(RLS_POSTS);
    await expect(post(teamQ, team, youth)).rejects.toThrow(RLS_POSTS);

    const leadQ = await asUser(db, lead);
    const [youthPost] = await post(leadQ, lead, youth, "Youth night");
    await expect(post(leadQ, lead, worship)).rejects.toThrow(RLS_POSTS);
    await expect(post(leadQ, lead, null)).rejects.toThrow(RLS_POSTS);
    // Nobody posts as someone else.
    await expect(post(leadQ, pastor, youth)).rejects.toThrow(RLS_POSTS);

    const pastorQ = await asUser(db, pastor);
    await post(pastorQ, pastor, null, "Church-wide");
    // Leadership posts church-wide, not into a ministry they don't lead.
    await expect(post(pastorQ, pastor, worship)).rejects.toThrow(RLS_POSTS);

    // Team members read posts but can't edit or pin them; the lead can, and the edit is stamped.
    const pinned = await teamQ("update public.posts set pinned = true where id = $1 returning id", [
      youthPost.id,
    ]);
    expect(pinned).toHaveLength(0);
    expect(await teamQ("select id from public.posts")).toHaveLength(2);

    const [edited] = await leadQ<{ pinned: boolean; edited: boolean }>(
      `update public.posts set pinned = true, body = 'Updated' where id = $1
       returning pinned, edited_at is not null as edited`,
      [youthPost.id],
    );
    expect(edited).toEqual({ pinned: true, edited: true });

    // A lead can't move a post into a ministry they don't lead, or reassign its author.
    await expect(
      leadQ("update public.posts set ministry_id = $2 where id = $1", [youthPost.id, worship]),
    ).rejects.toThrow(/cannot post to that ministry/);
    await expect(
      leadQ("update public.posts set author_id = $2 where id = $1", [youthPost.id, pastor]),
    ).rejects.toThrow(/author and created date are read-only/);

    // Only an admin deletes.
    expect(await leadQ("delete from public.posts where id = $1 returning id", [youthPost.id])).toHaveLength(0);
    const admin = await person("admin@example.com", "approved", "admin");
    const adminQ = await asUser(db, admin);
    expect(await adminQ("delete from public.posts where id = $1 returning id", [youthPost.id])).toHaveLength(1);
  });

  it("file delete by lead writes audit_log", async () => {
    const youth = await ministry("youth", "Youth");
    const folder = await ministryFolder(youth, "Youth files");
    const lead = await person("lead@example.com", "approved");
    const team = await person("team@example.com", "approved");
    await join(youth, lead, "lead");
    await join(youth, team, "team");
    const path = `${folder}/5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d-flyer.pdf`;
    await storeObject(path);
    const fileId = await fileRow(folder, path, team);

    // A team member can't delete, from the table or the bucket.
    const teamQ = await asUser(db, team);
    expect(await teamQ("delete from public.files where id = $1 returning id", [fileId])).toHaveLength(0);
    expect(
      await teamQ("delete from storage.objects where bucket_id = $1 and name = $2 returning id", [
        BUCKET,
        path,
      ]),
    ).toHaveLength(0);

    // Users have no insert on audit_log; the trigger writes it.
    await expect(
      teamQ(
        "insert into public.audit_log (actor_id, action, target_type) values ($1, 'file.delete', 'file')",
        [team],
      ),
    ).rejects.toThrow(/permission denied/);

    const leadQ = await asUser(db, lead);
    const deleteObject = () =>
      leadQ("delete from storage.objects where bucket_id = $1 and name = $2 returning id", [
        BUCKET,
        path,
      ]);
    // The object can't go first: that would skip the audit and orphan the row.
    expect(await deleteObject()).toHaveLength(0);
    expect(await readableObjects(leadQ, path)).toBe(1);
    const { rows: noAudit } = await db.query("select id from public.audit_log where action = 'file.delete'");
    expect(noAudit).toHaveLength(0);

    expect(await leadQ("delete from public.files where id = $1 returning id", [fileId])).toHaveLength(1);
    expect(
      await leadQ("delete from storage.objects where bucket_id = $1 and name = $2 returning id", [
        BUCKET,
        path,
      ]),
    ).toHaveLength(1);

    const { rows } = await db.query<{
      actor_id: string;
      action: string;
      target_type: string;
      target_id: string;
      detail: { name: string; folder_id: string; storage_path: string };
    }>("select actor_id, action, target_type, target_id, detail from public.audit_log where action = 'file.delete'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor_id: lead,
      target_type: "file",
      target_id: fileId,
      detail: { name: "doc.pdf", folder_id: folder, storage_path: path },
    });
  });

  it("an all-staff ministry folder is readable by everyone approved; uploads stay with the ministry", async () => {
    const youth = await ministry("youth", "Youth");
    const worship = await ministry("worship", "Worship");
    const folder = await ministryFolder(youth, "Youth shared", "all");
    const lead = await person("lead@example.com", "approved");
    const outsider = await person("worship@example.com", "approved");
    await join(youth, lead, "lead");
    await join(worship, outsider, "team");

    const path = `${folder}/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f-poster.pdf`;
    const leadQ = await asUser(db, lead);
    await uploadObject(leadQ, path);
    await leadQ(
      `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
       values ($1, $2, 'poster.pdf', 1024, 'application/pdf', $3)`,
      [folder, path, lead],
    );

    const q = await asUser(db, outsider);
    expect(await readableObjects(q, path)).toBe(1);
    expect(await q("select id from public.files where folder_id = $1", [folder])).toHaveLength(1);

    const other = `${folder}/8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f1a-mine.pdf`;
    await expect(uploadObject(q, other)).rejects.toThrow(RLS_OBJECTS);
    await expect(
      q(
        `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by)
         values ($1, $2, 'mine.pdf', 1024, 'application/pdf', $3)`,
        [folder, other, outsider],
      ),
    ).rejects.toThrow(RLS_FILES);

    // Leadership folders stay church-wide.
    await expect(
      db.query(
        "insert into public.folders (name, ministry_id, visibility) values ('Leads only', $1, 'leadership')",
        [youth],
      ),
    ).rejects.toThrow(/violates check constraint/);
  });

  it("pending user reads zero posts", async () => {
    const pastor = await person("pastor@example.com", "approved", "leadership");
    await post(await asUser(db, pastor), pastor, null, "Welcome");
    const svc = await asService(db);
    expect(await svc("select id from public.posts")).toHaveLength(1);

    for (const status of ["pending", "declined", "suspended"] as const) {
      const id = await person(`${status}@example.com`, status);
      const q = await asUser(db, id);
      expect(await q("select id from public.posts"), status).toHaveLength(0);
      expect(await q("select id from public.folders"), status).toHaveLength(0);
      expect(await q("select id from public.files"), status).toHaveLength(0);
    }
  });

  it("leadership past their two-factor date reads no content at aal1", async () => {
    const leader = await person("lead@example.com", "approved", "leadership", "2026-01-01");
    const board = await seededFolder("Board & Finance");
    const path = `${board}/6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e-minutes.pdf`;
    await storeObject(path);
    await fileRow(board, path, leader);
    await post(await asUser(db, leader, { aal: "aal2" }), leader, null, "Gated");

    const aal1 = await asUser(db, leader);
    expect(await aal1("select id from public.posts")).toHaveLength(0);
    expect(await aal1("select id from public.folders")).toHaveLength(0);
    expect(await aal1("select id from public.files")).toHaveLength(0);
    expect(await readableObjects(aal1, path)).toBe(0);

    const aal2 = await asUser(db, leader, { aal: "aal2" });
    expect(await aal2("select id from public.posts")).toHaveLength(1);
    expect(await readableObjects(aal2, path)).toBe(1);
  });
});

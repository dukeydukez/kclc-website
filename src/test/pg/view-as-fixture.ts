import type { PGlite } from "@electric-sql/pglite";

// A small church for the view-as fidelity tests: one ordinary ministry (Media)
// and one with a sensitive folder (Prayer), and one person per role. Every
// person owns at least one row in every table with an owner column, plus a
// section visit, push prefs, a push device, a queued notification, a calendar
// feed and an avatar. Setup runs as the superuser, the way GoTrue, the
// dashboard and trusted RPCs would write. No sensitive unlock is staged: tests
// that need one add it for the session they mean.

export type ViewAsFixture = {
  /** The super admin who views as the others. */
  superAdmin: string;
  /** A second approved super admin, viewed as a person in their own right. */
  otherSuperAdmin: string;
  admin: string;
  leadership: string;
  /** Lead of Media. */
  lead: string;
  /** Team member of Media. */
  staff: string;
  /** Team member of Prayer, which has a sensitive folder. */
  sensitiveMember: string;
  ministries: Record<string, string>;
  folders: Record<string, string>;
};

type Role = "super_admin" | "admin" | "leadership" | "staff";

async function one<T>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<Record<string, T>>(sql, params);
  return Object.values(rows[0])[0];
}

async function person(db: PGlite, email: string, role: Role): Promise<string> {
  const id = await one<string>(
    db,
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  await db.query(
    `update public.profiles
        set status = 'approved', church_role = $2::church_role, details_answered_at = now(),
            mfa_required_from = case when $2::church_role = 'staff' then null else '2999-01-01'::date end
      where id = $1`,
    [id, role],
  );
  return id;
}

async function ministry(db: PGlite, slug: string, name: string): Promise<string> {
  return one<string>(db, "insert into public.ministries (slug, name, writes_plan) values ($1, $2, true) returning id", [
    slug,
    name,
  ]);
}

async function folder(db: PGlite, name: string, ministryId: string | null, visibility: string): Promise<string> {
  return one<string>(
    db,
    "insert into public.folders (name, ministry_id, visibility) values ($1, $2, $3::folder_visibility) returning id",
    [name, ministryId, visibility],
  );
}

async function storedFile(db: PGlite, folderId: string, name: string, owner: string, postId: string | null = null) {
  const path = `${folderId}/${name}`;
  await db.query("insert into storage.objects (bucket_id, name, owner, owner_id) values ('portal-files', $1, $2::uuid, $2)", [
    path,
    owner,
  ]);
  await db.query(
    `insert into public.files (folder_id, storage_path, name, size_bytes, mime, uploaded_by, post_id)
     values ($1, $2, $3, 10, 'application/pdf', $4, $5)`,
    [folderId, path, name, owner, postId],
  );
}

async function ownedRows(db: PGlite, who: string, tag: string, f: { media: string; mediaFolder: string; churchFolder: string }) {
  const post = await one<string>(
    db,
    "insert into public.posts (author_id, ministry_id, title, body) values ($1, $2, $3, 'A note about the anniversary') returning id",
    [who, tag === "staff" || tag === "lead" ? f.media : null, `Update from ${tag}`],
  );
  await storedFile(db, tag === "staff" || tag === "lead" ? f.mediaFolder : f.churchFolder, `${tag}.pdf`, who, null);
  await db.query(
    `insert into public.events (title, starts_at, ends_at, created_by, owner_id, status, visibility)
     values ($1, now() + interval '2 days', now() + interval '2 days 1 hour', $2, $2, 'confirmed',
             $3::event_visibility)`,
    [`Event by ${tag}`, who, tag === "leadership" ? "leadership" : "staff"],
  );
  const thread = await one<string>(
    db,
    "insert into public.forum_threads (category, title, body, author_id) values ('general', $1, 'A thread about anything', $2) returning id",
    [`Thread by ${tag}`, who],
  );
  await db.query("insert into public.forum_replies (thread_id, body, author_id) values ($1, 'A reply', $2)", [thread, who]);
  await db.query("insert into public.forum_reactions (thread_id, emoji, user_id) values ($1, '🙏', $2)", [thread, who]);
  const attachment = `forum/${thread}/${tag}.pdf`;
  await db.query("insert into storage.objects (bucket_id, name, owner, owner_id) values ('portal-files', $1, $2::uuid, $2)", [
    attachment,
    who,
  ]);
  await db.query(
    `insert into public.forum_attachments (thread_id, storage_path, name, size_bytes, mime, uploaded_by)
     values ($1, $2, $3, 10, 'application/pdf', $4)`,
    [thread, attachment, `${tag}.pdf`, who],
  );
  await db.query(
    "insert into public.plan_comments (ministry_id, section, body, kind, author_id) values ($1, 1, $2, 'comment', $3)",
    [f.media, `Comment by ${tag}`, who],
  );
  await db.query("insert into public.section_visits (profile_id, section, seen_at) values ($1, 'updates', now() - interval '1 day')", [
    who,
  ]);
  await db.query("insert into public.push_prefs (profile_id) values ($1)", [who]);
  await db.query(
    `insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, device_label)
     values ($1, $2, repeat('k', 87), repeat('a', 22), 'iPhone')`,
    [who, `https://fcm.googleapis.com/fcm/send/${tag}`],
  );
  await db.query(
    "insert into public.push_outbox (profile_id, category, variant, ref_id, dedupe_key) values ($1, 'updates', 'new', $2, $3)",
    [who, post, `post:${post}:${who}`],
  );
  await db.query("insert into public.calendar_feeds (profile_id) values ($1)", [who]);
  const avatar = `${who}/${who}.webp`;
  await db.query("insert into storage.objects (bucket_id, name, owner, owner_id) values ('portal-avatars', $1, $2::uuid, $2)", [
    avatar,
    who,
  ]);
  await db.query("update public.profiles set avatar_path = $2 where id = $1", [who, avatar]);
  await db.query(
    "insert into public.audit_log (actor_id, action, target_type, target_id) values ($1, 'fixture.seed', 'profile', $1)",
    [who],
  );
}

export async function seedViewAsFixture(db: PGlite): Promise<ViewAsFixture> {
  const superAdmin = await person(db, "dwayne@kclc.test", "super_admin");
  const otherSuperAdmin = await person(db, "pastor@kclc.test", "super_admin");
  const admin = await person(db, "office@kclc.test", "admin");
  const leadership = await person(db, "elder@kclc.test", "leadership");
  const lead = await person(db, "mediaLead@kclc.test", "staff");
  const staff = await person(db, "celine@kclc.test", "staff");
  const sensitiveMember = await person(db, "intercessor@kclc.test", "staff");

  const media = await ministry(db, "media", "Media");
  const prayer = await ministry(db, "prayer", "Prayer");
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'lead'), ($1, $3, 'team')", [
    media,
    lead,
    staff,
  ]);
  await db.query("insert into public.ministry_members (ministry_id, profile_id, role) values ($1, $2, 'team')", [
    prayer,
    sensitiveMember,
  ]);

  const mediaFolder = await folder(db, "Media files", media, "ministry");
  const churchFolder = await folder(db, "Church-wide", null, "all");
  const leadershipFolder = await folder(db, "Leadership only", null, "leadership");
  const prayerFolder = await folder(db, "Prayer requests", prayer, "ministry");
  // Trusted writer, as set_folder_sensitive would be.
  await db.query("update public.folders set sensitive = true where id = $1", [prayerFolder]);
  await storedFile(db, leadershipFolder, "board.pdf", leadership);
  await storedFile(db, prayerFolder, "requests.pdf", sensitiveMember);

  const people: [string, string][] = [
    [superAdmin, "superAdmin"],
    [otherSuperAdmin, "otherSuperAdmin"],
    [admin, "admin"],
    [leadership, "leadership"],
    [lead, "lead"],
    [staff, "staff"],
    [sensitiveMember, "sensitiveMember"],
  ];
  for (const [who, tag] of people) await ownedRows(db, who, tag, { media, mediaFolder, churchFolder });

  await db.query("insert into public.key_dates (date, label, is_blackout) values ('2027-03-28', 'Easter', true)");
  await db.query("insert into public.locations (name, bookable) values ('Sanctuary', true)");
  await db.query("insert into public.plan_dates (id, initial_due) values (true, '2027-01-31') on conflict (id) do update set initial_due = excluded.initial_due");
  await db.query(
    `insert into public.plan_snapshots (ministry_id, number, round, content, content_version, submitted_by)
     values ($1, 1, 'initial', '{}'::jsonb, 1, $2)`,
    [media, lead],
  );
  await db.query(
    `insert into public.word_drafts (service_date, title, body, status)
     values ('2027-01-03', 'Watch and pray', 'Draft body', 'draft')`,
  );
  await db.query(
    `insert into public.sensitive_access_log (actor_id, actor_name, kind, folder_id, folder_name)
     values ($1, 'intercessor', 'unlock_attempt', $2, 'Prayer requests')`,
    [sensitiveMember, prayerFolder],
  );

  return {
    superAdmin,
    otherSuperAdmin,
    admin,
    leadership,
    lead,
    staff,
    sensitiveMember,
    ministries: { media, prayer },
    folders: { media: mediaFolder, church: churchFolder, leadership: leadershipFolder, prayer: prayerFolder },
  };
}

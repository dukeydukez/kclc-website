import "server-only";
import { servedAvatarUrl, shownAvatarPath, signAvatarUrls } from "../avatars/sign";
import type { AccountStatus, ChurchRole, FolderVisibility, Json, MinistryRole } from "../database.aliases";
import { type AdminSession, isSuperAdmin, logFailure, requireAdmin } from "./guard";

/**
 * `superAdmin` says whether the viewer can manage people, so the admin frame
 * shows only the tabs they can use. `superOnly` on a refusal means the viewer
 * is an admin but the page is for super admins.
 */
export type AdminLoad<T> =
  | { kind: "ok"; data: T; superAdmin: boolean }
  | { kind: "forbidden"; superAdmin?: boolean; superOnly?: boolean }
  | { kind: "error"; superAdmin?: boolean };

type Outcome = { error: unknown };

/**
 * Gate on portal.can_administer() (and portal.can_manage_people() for
 * super-only pages), run the reads as the admin, and fail closed.
 */
export async function adminLoad<T>(
  where: string,
  read: (session: AdminSession) => Promise<{ results: Outcome[]; build: () => T }>,
  opts: { superOnly?: boolean } = {},
): Promise<AdminLoad<T>> {
  try {
    const session = await requireAdmin();
    if (!session) return { kind: "forbidden" };
    const superAdmin = await isSuperAdmin(session);
    if (opts.superOnly && !superAdmin) return { kind: "forbidden", superAdmin, superOnly: true };
    const { results, build } = await read(session);
    const failed = results.find((r) => r.error);
    if (failed) {
      logFailure(`${where} load`, failed.error);
      return { kind: "error", superAdmin };
    }
    return { kind: "ok", data: build(), superAdmin };
  } catch (err) {
    logFailure(`${where} load`, err);
    return { kind: "error" };
  }
}

export type MinistryOption = { id: string; name: string };
export type QueueEntry = {
  id: string;
  fullName: string;
  email: string;
  roleTitle: string | null;
  requested: string[];
  createdAt: string;
  /** Always null: a pending person's picture is never served. */
  avatarUrl: null;
};

// Pending rows read before the confirmed-email filter (which needs admin_profile_facts).
const QUEUE_READ_LIMIT = 1000;

const activeMinistries = (s: AdminSession) =>
  s.supabase.from("ministries").select("id, name").eq("archived", false).order("sort_order").order("name");

/** Pending people who confirmed their email, oldest first. */
export function loadQueue(): Promise<AdminLoad<{ queue: QueueEntry[]; ministries: MinistryOption[] }>> {
  return adminLoad("queue", async (s) => {
    const [people, facts, ministries] = await Promise.all([
      s.supabase.from("profiles").select("id, full_name, role_title").eq("status", "pending").limit(QUEUE_READ_LIMIT),
      s.supabase.schema("portal").rpc("admin_profile_facts"),
      activeMinistries(s),
    ]);
    const factsById = new Map((facts.data ?? []).map((f) => [f.id, f]));
    // Confirmed email only, oldest first; these columns come from admin_profile_facts.
    const rows = (people.data ?? [])
      .flatMap((p) => {
        const f = factsById.get(p.id);
        return f?.email_confirmed ? [{ ...p, requested_ministries: f.requested_ministries, created_at: f.created_at }] : [];
      })
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, 200);
    const contacts = await Promise.all(
      rows.map((p) => s.supabase.schema("portal").rpc("profile_contact", { p_profile: p.id })),
    );
    return {
      results: [people, facts, ministries, ...contacts],
      build: () => ({
        queue: rows.map((p, i) => ({
          id: p.id,
          fullName: p.full_name,
          email: contacts[i].data?.[0]?.email ?? "",
          roleTitle: p.role_title,
          requested: p.requested_ministries ?? [],
          createdAt: p.created_at,
          avatarUrl: null,
        })),
        ministries: ministries.data ?? [],
      }),
    };
  }, { superOnly: true });
}

export type PersonEntry = {
  id: string;
  fullName: string;
  roleTitle: string | null;
  status: AccountStatus;
  churchRole: ChurchRole;
  mfaRequiredFrom: string | null;
  ministries: string[];
  /** A signed picture link for an approved person, else null. */
  avatarUrl: string | null;
};

/** Everyone past the queue: approved, suspended and declined. */
export function loadPeople(): Promise<AdminLoad<{ people: PersonEntry[]; selfId: string }>> {
  return adminLoad("people", async (s) => {
    const [people, facts, members, ministries] = await Promise.all([
      s.supabase
        .from("profiles")
        .select("id, full_name, role_title, status, church_role, avatar_path")
        .neq("status", "pending")
        .order("full_name"),
      s.supabase.schema("portal").rpc("admin_profile_facts"),
      s.supabase.from("ministry_members").select("ministry_id, profile_id, role"),
      s.supabase.from("ministries").select("id, name"),
    ]);
    // Approved people only: a suspended or declined person's picture is never served.
    const avatars = await signAvatarUrls(s.supabase, (people.data ?? []).map(shownAvatarPath));
    return {
      results: [people, facts, members, ministries],
      build: () => {
        const names = new Map((ministries.data ?? []).map((m) => [m.id, m.name]));
        const dates = new Map((facts.data ?? []).map((f) => [f.id, f.mfa_required_from]));
        return {
          selfId: s.uid,
          people: (people.data ?? []).map((p) => ({
            id: p.id,
            fullName: p.full_name,
            roleTitle: p.role_title,
            status: p.status,
            churchRole: p.church_role,
            mfaRequiredFrom: dates.get(p.id) ?? null,
            avatarUrl: servedAvatarUrl(p, avatars),
            ministries: (members.data ?? [])
              .filter((m) => m.profile_id === p.id)
              .map((m) => `${names.get(m.ministry_id) ?? "Unknown"}${m.role === "lead" ? " (lead)" : ""}`),
          })),
        };
      },
    };
  }, { superOnly: true });
}

export type MinistryEntry = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  archived: boolean;
  /** "Writes a 2027 plan". */
  writesPlan: boolean;
  /** Owns a sensitive folder: only a super admin may change its members. */
  sensitive: boolean;
  members: { profileId: string; fullName: string; role: MinistryRole }[];
};

export function loadMinistries(): Promise<AdminLoad<{ ministries: MinistryEntry[]; people: MinistryOption[] }>> {
  return adminLoad("ministries", async (s) => {
    const [ministries, members, people] = await Promise.all([
      s.supabase.from("ministries").select("id, slug, name, description, sort_order, archived, writes_plan").order("sort_order").order("name"),
      s.supabase.from("ministry_members").select("ministry_id, profile_id, role"),
      s.supabase.from("profiles").select("id, full_name").eq("status", "approved").order("full_name"),
    ]);
    // Per ministry through the definer helper: RLS hides a sensitive folder from a content admin.
    const rows = ministries.data ?? [];
    const flags = await Promise.all(
      rows.map((m) => s.supabase.schema("portal").rpc("ministry_has_sensitive_folder", { p_ministry: m.id })),
    );
    const sensitive = new Map(rows.map((m, i) => [m.id, flags[i].data === true]));
    return {
      results: [ministries, members, people, ...flags],
      build: () => {
        const names = new Map((people.data ?? []).map((p) => [p.id, p.full_name]));
        return {
          people: (people.data ?? []).map((p) => ({ id: p.id, name: p.full_name })),
          ministries: (ministries.data ?? []).map((m) => ({
            id: m.id,
            slug: m.slug,
            name: m.name,
            description: m.description,
            sortOrder: m.sort_order,
            archived: m.archived,
            writesPlan: m.writes_plan,
            sensitive: sensitive.get(m.id) === true,
            members: (members.data ?? [])
              .filter((x) => x.ministry_id === m.id && names.has(x.profile_id))
              .map((x) => ({ profileId: x.profile_id, fullName: names.get(x.profile_id) ?? "", role: x.role }))
              .sort((a, b) => a.fullName.localeCompare(b.fullName)),
          })),
        };
      },
    };
  });
}

export type FolderEntry = {
  id: string;
  name: string;
  visibility: FolderVisibility;
  ministryId: string | null;
  sortOrder: number;
  /** Needs the two-step unlock; only super admins see the switch. */
  sensitive: boolean;
};

export function loadFolders(): Promise<AdminLoad<{ folders: FolderEntry[]; ministries: MinistryOption[] }>> {
  return adminLoad("folders", async (s) => {
    const [folders, ministries] = await Promise.all([
      s.supabase.from("folders").select("id, name, visibility, ministry_id, sort_order, sensitive").order("sort_order").order("name"),
      activeMinistries(s),
    ]);
    return {
      results: [folders, ministries],
      build: () => ({
        folders: (folders.data ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          visibility: f.visibility,
          ministryId: f.ministry_id,
          sortOrder: f.sort_order,
          sensitive: f.sensitive === true,
        })),
        ministries: ministries.data ?? [],
      }),
    };
  });
}

/** The three 2027 plan dates (YYYY-MM-DD or null), for the Admin key dates page. */
export type PlanDatesEntry = { initialDue: string | null; revisedDue: string | null; boardSignoff: string | null };

export function loadPlanDatesForAdmin(): Promise<AdminLoad<PlanDatesEntry>> {
  return adminLoad("plan dates", async (s) => {
    const dates = await s.supabase.from("plan_dates").select("initial_due, revised_due, board_signoff");
    return {
      results: [dates],
      build: () => {
        const row = (dates.data ?? [])[0];
        return { initialDue: row?.initial_due ?? null, revisedDue: row?.revised_due ?? null, boardSignoff: row?.board_signoff ?? null };
      },
    };
  });
}

export type KeyDateEntry = { id: string; date: string; label: string; isBlackout: boolean };

export function loadKeyDates(): Promise<AdminLoad<KeyDateEntry[]>> {
  return adminLoad("key dates", async (s) => {
    const dates = await s.supabase.from("key_dates").select("id, date, label, is_blackout").order("date").order("label");
    return {
      results: [dates],
      build: () => (dates.data ?? []).map((d) => ({ id: d.id, date: d.date, label: d.label, isBlackout: d.is_blackout })),
    };
  });
}

export type AuditEntry = {
  id: number;
  actor: string;
  action: string;
  target: string;
  detail: Json;
  createdAt: string;
};

export const AUDIT_LIMIT = 200;

export function loadAudit(): Promise<AdminLoad<AuditEntry[]>> {
  return adminLoad("audit", async (s) => {
    const [log, people] = await Promise.all([
      s.supabase
        .from("audit_log")
        .select("id, actor_id, action, target_type, target_id, detail, created_at")
        .order("created_at", { ascending: false })
        .limit(AUDIT_LIMIT),
      s.supabase.from("profiles").select("id, full_name"),
    ]);
    return {
      results: [log, people],
      build: () => {
        const names = new Map((people.data ?? []).map((p) => [p.id, p.full_name]));
        const who = (id: string | null, fallback: string) => (id ? (names.get(id) ?? fallback) : fallback);
        return (log.data ?? []).map((r) => ({
          id: r.id,
          actor: who(r.actor_id, "System"),
          action: r.action,
          target: r.target_type === "profile" ? who(r.target_id, "Removed person") : `${r.target_type}`,
          detail: r.detail,
          createdAt: r.created_at,
        }));
      },
    };
  }, { superOnly: true });
}

import "server-only";

// Directory reads, made as the signed-in person so RLS and the definer gate
// decide. Contact details come only from portal.directory_contacts. Fails
// closed: any read error is "error", never a partial directory.
import { unstable_rethrow } from "next/navigation";
import { servedAvatarUrl, shownAvatarPath, signAvatarUrls } from "../avatars/sign";
import { calendarCaller } from "../calendar/session";
import type { AccountStatus } from "../database.aliases";
import { logPortalFailure } from "../log";
import { type DirectoryCard, type MinistryRole, type ProfileMembership, directoryCards } from "./view";

export type DirectoryData = {
  cards: DirectoryCard[];
  ministries: { id: string; name: string }[];
  viewerId: string;
};

export type DirectoryLoad = { kind: "ok"; data: DirectoryData } | { kind: "signed_out" } | { kind: "error" };

type ProfileRow = {
  id: string;
  full_name: string;
  role_title: string | null;
  directory_show_email: boolean;
  directory_show_phone: boolean;
  status: AccountStatus;
  avatar_path: string | null;
  preferred_name: string | null;
  birthday_month: number | null;
  birthday_day: number | null;
};
type MinistryRow = { id: string; name: string; archived: boolean };
type MemberRow = { ministry_id: string; profile_id: string; role: MinistryRole };
type ContactRow = { profile_id: string; email: string | null; phone: string | null };
type BirthYearRow = { profile_id: string; birth_year: number };

/**
 * Birth years for the cards. portal.birth_years() returns rows for super admins
 * only, so there's no separate admin check. Cosmetic: a failed read logs and
 * leaves every year out rather than failing the directory.
 */
function birthYears(res: { data: unknown; error: { code?: string } | null }): Map<string, number> {
  if (res.error) {
    logPortalFailure("birth years read", res.error);
    return new Map();
  }
  return new Map(((res.data ?? []) as BirthYearRow[]).map((r) => [r.profile_id, r.birth_year]));
}

/** At ~60 people this is generous; a full page means someone should paginate. */
const PEOPLE_LIMIT = 1000;

class ReadFailed extends Error {
  constructor(readonly where: string, readonly code: string) {
    super(where);
  }
}

function must<T>(where: string, res: { data: unknown; error: { code?: string } | null }): T {
  if (res.error) throw new ReadFailed(where, res.error.code ?? "unknown");
  return (res.data ?? []) as T;
}

export function assembleDirectory(
  viewerId: string,
  profiles: readonly ProfileRow[],
  ministries: readonly MinistryRow[],
  members: readonly MemberRow[],
  contacts: readonly ContactRow[],
  /** Signed picture links by path, from signAvatarUrls. */
  avatars: ReadonlyMap<string, string> = new Map(),
  /** Birth years by profile id, from portal.birth_years(): super admins only, else empty. */
  years: ReadonlyMap<string, number> = new Map(),
): DirectoryData {
  const live = new Map(ministries.filter((m) => !m.archived).map((m) => [m.id, m.name]));
  const byId = new Map(contacts.map((c) => [c.profile_id, c]));
  const memberships: ProfileMembership[] = members.flatMap((m) => {
    const name = live.get(m.ministry_id);
    return name ? [{ profileId: m.profile_id, ministryId: m.ministry_id, ministryName: name, role: m.role }] : [];
  });
  const cards = directoryCards(
    profiles.map((p) => ({
      id: p.id,
      fullName: p.full_name,
      roleTitle: p.role_title,
      showEmail: p.directory_show_email,
      showPhone: p.directory_show_phone,
      email: byId.get(p.id)?.email ?? null,
      phone: byId.get(p.id)?.phone ?? null,
      // Approved only, a second lock behind the approved-only read.
      avatarUrl: servedAvatarUrl(p, avatars),
      preferredName: p.preferred_name,
      birthdayMonth: p.birthday_month,
      birthdayDay: p.birthday_day,
      birthYear: years.get(p.id) ?? null,
    })),
    memberships,
  );
  // From the cards, not the raw rows: a pending person's membership must not
  // add a filter that leads to "Nobody matches".
  const used = new Set(cards.flatMap((c) => c.ministries.map((m) => m.id)));
  const options = [...live]
    .filter(([id]) => used.has(id))
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-CA"));
  return { cards, ministries: options, viewerId };
}

export async function loadDirectory(): Promise<DirectoryLoad> {
  try {
    const caller = await calendarCaller();
    if (!caller) return { kind: "signed_out" };
    const db = caller.supabase;
    const [profiles, ministries, members, contacts, years] = await Promise.all([
      db
        .from("profiles")
        .select(
          "id, full_name, role_title, directory_show_email, directory_show_phone, status, avatar_path, preferred_name, birthday_month, birthday_day",
        )
        .eq("status", "approved")
        .order("full_name")
        .limit(PEOPLE_LIMIT),
      db.from("ministries").select("id, name, archived"),
      db.from("ministry_members").select("ministry_id, profile_id, role"),
      db.schema("portal").rpc("directory_contacts"),
      db.schema("portal").rpc("birth_years"),
    ]);
    const people = must<ProfileRow[]>("profiles", profiles);
    const avatars = await signAvatarUrls(db, people.map(shownAvatarPath));
    return {
      kind: "ok",
      data: assembleDirectory(
        caller.uid,
        people,
        must<MinistryRow[]>("ministries", ministries),
        must<MemberRow[]>("members", members),
        must<ContactRow[]>("contacts", contacts),
        avatars,
        birthYears(years),
      ),
    };
  } catch (err) {
    unstable_rethrow(err);
    const detail = err instanceof ReadFailed ? `${err.where} ${err.code}` : err instanceof Error ? err.name : "unknown";
    console.error("[portal directory] load failed", detail);
    return { kind: "error" };
  }
}

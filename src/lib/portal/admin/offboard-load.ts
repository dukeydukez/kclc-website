import "server-only";
import type { AccountStatus, MinistryRole } from "../database.aliases";
import { torontoDate } from "../access";
import { shownAvatarPath, signAvatarUrl } from "../avatars/sign";
import { type AdminLoad, adminLoad } from "./load";
import { type ChecklistNames, type OffboardSummary, parseOffboardSummary } from "./offboard-checklist";
import { profileIdSchema } from "./schema";

export type OffboardPageData = {
  /** avatarUrl: a signed link for an approved person's picture, else null. */
  person: { id: string; fullName: string; status: AccountStatus; avatarUrl: string | null } | null;
  isSelf: boolean;
  memberships: { ministryId: string; name: string; role: MinistryRole }[];
  /** Events offboard_person would move: starting later, or repeating and not yet over. */
  events: { id: string; title: string; startsAt: string }[];
  successors: { id: string; name: string }[];
  /**
   * The latest first-run profile.offboard row (already_suspended false), or the
   * latest row when there's none, so running Offboard again on a suspended
   * person can't blank the checklist. `banned` is the latest auth.ban outcome
   * after that row, or null when none was recorded.
   */
  checklist: { summary: OffboardSummary; names: ChecklistNames; banned: boolean | null; at: string } | null;
};

const LATEST = { ascending: false } as const;

/** Everything the offboard screen needs for one person, read as the admin. */
export function loadOffboard(profileId: string): Promise<AdminLoad<OffboardPageData>> {
  return adminLoad("offboard", async (s) => {
    const id = profileIdSchema.safeParse(profileId);
    const empty: OffboardPageData = { person: null, isSelf: false, memberships: [], events: [], successors: [], checklist: null };
    if (!id.success) return { results: [], build: () => empty };

    const now = Date.now();
    const today = torontoDate(now);
    const offboardRows = () =>
      s.supabase
        .from("audit_log")
        .select("detail, created_at")
        .eq("action", "profile.offboard")
        .eq("target_id", id.data);
    const [person, members, ministries, events, people, firstRun, latestRun, ban] = await Promise.all([
      s.supabase.from("profiles").select("id, full_name, status, avatar_path").eq("id", id.data).maybeSingle(),
      s.supabase.from("ministry_members").select("ministry_id, role").eq("profile_id", id.data),
      s.supabase.from("ministries").select("id, name"),
      s.supabase
        .from("events")
        .select("id, title, starts_at")
        .eq("owner_id", id.data)
        .or(
          `starts_at.gt.${new Date(now).toISOString()},and(recurrence.neq.none,or(recurrence_until.is.null,recurrence_until.gte.${today}))`,
        )
        .order("starts_at"),
      s.supabase.from("profiles").select("id, full_name").eq("status", "approved").order("full_name"),
      offboardRows().eq("detail->>already_suspended", "false").order("created_at", LATEST).limit(1).maybeSingle(),
      offboardRows().order("created_at", LATEST).limit(1).maybeSingle(),
      s.supabase
        .from("audit_log")
        .select("detail, created_at")
        .eq("action", "auth.ban")
        .eq("target_id", id.data)
        .order("created_at", LATEST)
        .limit(1)
        .maybeSingle(),
    ]);

    const offboard = firstRun.data ? firstRun : latestRun;
    // The checklist names events that may no longer be readable through the list above.
    const summary = offboard.data ? parseOffboardSummary(offboard.data.detail) : null;
    const eventIds = summary ? [...summary.eventsUnowned, ...summary.eventsReassigned] : [];
    const named = eventIds.length
      ? await s.supabase.from("events").select("id, title").in("id", eventIds)
      : { data: [] as { id: string; title: string }[], error: null };
    const avatarUrl = person.data ? await signAvatarUrl(s.supabase, shownAvatarPath(person.data)) : null;

    return {
      results: [person, members, ministries, events, people, firstRun, latestRun, ban, named],
      build: () => {
        if (!person.data) return empty;
        const ministryNames = Object.fromEntries((ministries.data ?? []).map((m) => [m.id, m.name]));
        const peopleNames = new Map((people.data ?? []).map((p) => [p.id, p.full_name]));
        const banAfter = ban.data && offboard.data && ban.data.created_at >= offboard.data.created_at;
        const banDetail = banAfter ? (ban.data?.detail as { ok?: unknown } | null) : null;
        return {
          person: { id: person.data.id, fullName: person.data.full_name, status: person.data.status, avatarUrl },
          isSelf: person.data.id === s.uid,
          memberships: (members.data ?? []).map((m) => ({
            ministryId: m.ministry_id,
            name: ministryNames[m.ministry_id] ?? "Unknown ministry",
            role: m.role,
          })),
          events: (events.data ?? []).map((e) => ({ id: e.id, title: e.title, startsAt: e.starts_at })),
          successors: (people.data ?? []).filter((p) => p.id !== id.data).map((p) => ({ id: p.id, name: p.full_name })),
          checklist:
            summary && offboard.data
              ? {
                  summary,
                  at: offboard.data.created_at,
                  banned: typeof banDetail?.ok === "boolean" ? banDetail.ok : null,
                  names: {
                    ministries: ministryNames,
                    events: Object.fromEntries((named.data ?? []).map((e) => [e.id, e.title])),
                    successor: summary.successorId ? (peopleNames.get(summary.successorId) ?? "their successor") : null,
                  },
                }
              : null,
        };
      },
    };
  }, { superOnly: true });
}

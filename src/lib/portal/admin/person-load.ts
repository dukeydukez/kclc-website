import "server-only";
import type { AccountStatus, ChurchRole } from "../database.aliases";
import { signAvatarUrl } from "../avatars/sign";
import { formatBirthday, isValidMonthDay } from "../birthdays/dates";
import { type AdminLoad, adminLoad } from "./load";
import { profileIdSchema } from "./schema";

export type PersonPageData = {
  /**
   * Any status. avatarUrl is a one-hour signed link, or null; hasPicture says
   * whether one is stored, so a picture whose link fails can still be removed.
   */
  person: {
    id: string;
    fullName: string;
    status: AccountStatus;
    avatarUrl: string | null;
    hasPicture: boolean;
    churchRole: ChurchRole;
    approvesPlans: boolean;
    /** Null when none is set. Only a super admin sees this page. */
    preferredName: string | null;
    /** "March 4, 1980", "March 4", "Not shared" or "Not answered yet". */
    birthday: string;
  } | null;
  isSelf: boolean;
};

type Facts = {
  preferred_name: string | null;
  birthday_month: number | null;
  birthday_day: number | null;
  birth_year: number | null;
  details_answered_at: string | null;
};

/** The person page's birthday line. The year shows here: this page is super admins only. */
export function birthdayLine(f: Facts | null | undefined): string {
  if (!f?.details_answered_at) return "Not answered yet";
  const { birthday_month: m, birthday_day: d } = f;
  return m != null && d != null && isValidMonthDay(m, d) ? formatBirthday(m, d, f.birth_year) : "Not shared";
}

/** One person for the admin person page, read as a super admin (adminLoad with superOnly). */
export function loadPerson(profileId: string): Promise<AdminLoad<PersonPageData>> {
  return adminLoad("person", async (s) => {
    const empty: PersonPageData = { person: null, isSelf: false };
    const id = profileIdSchema.safeParse(profileId);
    if (!id.success) return { results: [], build: () => empty };

    const [row, facts] = await Promise.all([
      s.supabase.from("profiles").select("id, full_name, status, avatar_path, church_role, approves_plans").eq("id", id.data).maybeSingle(),
      s.supabase.schema("portal").rpc("admin_profile_facts", { p_profile: id.data }),
    ]);
    const fact = facts.data?.[0];
    const path = row.data?.avatar_path ?? null;
    // Admin moderation exception: the storage policy lets admins read every
    // picture, so an admin can see what they're removing, whatever the status.
    // Approved-only (shownAvatarPath) applies to staff-facing lists, People and offboarding.
    const avatarUrl = await signAvatarUrl(s.supabase, path);
    return {
      results: [row, facts],
      build: () =>
        row.data
          ? {
              person: {
                id: row.data.id,
                fullName: row.data.full_name,
                status: row.data.status,
                avatarUrl,
                hasPicture: path !== null,
                churchRole: row.data.church_role,
                approvesPlans: row.data.approves_plans,
                preferredName: fact?.preferred_name ?? null,
                birthday: birthdayLine(fact),
              },
              isSelf: row.data.id === s.uid,
            }
          : empty,
    };
  }, { superOnly: true });
}

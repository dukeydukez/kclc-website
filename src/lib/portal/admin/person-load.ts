import "server-only";
import type { AccountStatus, ChurchRole } from "../database.aliases";
import { signAvatarUrl } from "../avatars/sign";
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
  } | null;
  isSelf: boolean;
};

/** One person for the admin person page, read as a super admin (adminLoad with superOnly). */
export function loadPerson(profileId: string): Promise<AdminLoad<PersonPageData>> {
  return adminLoad("person", async (s) => {
    const empty: PersonPageData = { person: null, isSelf: false };
    const id = profileIdSchema.safeParse(profileId);
    if (!id.success) return { results: [], build: () => empty };

    const row = await s.supabase.from("profiles").select("id, full_name, status, avatar_path, church_role, approves_plans").eq("id", id.data).maybeSingle();
    const path = row.data?.avatar_path ?? null;
    // Admin moderation exception: the storage policy lets admins read every
    // picture, so an admin can see what they're removing, whatever the status.
    // Approved-only (shownAvatarPath) applies to staff-facing lists, People and offboarding.
    const avatarUrl = await signAvatarUrl(s.supabase, path);
    return {
      results: [row],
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
              },
              isSelf: row.data.id === s.uid,
            }
          : empty,
    };
  }, { superOnly: true });
}

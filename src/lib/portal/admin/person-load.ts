import "server-only";
import type { AccountStatus } from "../database.aliases";
import { shownAvatarPath, signAvatarUrl } from "../avatars/sign";
import { type AdminLoad, adminLoad } from "./load";
import { profileIdSchema } from "./schema";

export type PersonPageData = {
  /**
   * Any status. avatarUrl is a one-hour signed link, or null (always null for
   * anyone not approved); hasPicture says whether one is stored, so a picture
   * that isn't served or won't load can still be removed.
   */
  person: { id: string; fullName: string; status: AccountStatus; avatarUrl: string | null; hasPicture: boolean } | null;
  isSelf: boolean;
};

/** One person for the admin person page, read as the admin (requireAdmin through adminLoad). */
export function loadPerson(profileId: string): Promise<AdminLoad<PersonPageData>> {
  return adminLoad("person", async (s) => {
    const empty: PersonPageData = { person: null, isSelf: false };
    const id = profileIdSchema.safeParse(profileId);
    if (!id.success) return { results: [], build: () => empty };

    const row = await s.supabase.from("profiles").select("id, full_name, status, avatar_path").eq("id", id.data).maybeSingle();
    const path = row.data?.avatar_path ?? null;
    const avatarUrl = row.data ? await signAvatarUrl(s.supabase, shownAvatarPath(row.data)) : null;
    return {
      results: [row],
      build: () =>
        row.data
          ? {
              person: { id: row.data.id, fullName: row.data.full_name, status: row.data.status, avatarUrl, hasPicture: path !== null },
              isSelf: row.data.id === s.uid,
            }
          : empty,
    };
  });
}

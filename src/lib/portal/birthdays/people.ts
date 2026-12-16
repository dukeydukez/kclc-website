import "server-only";

// The one staff-facing birthday read: approved people with a shared month and
// day, as the signed-in person so RLS still applies. Never the year: birth_year
// has no column grant, and is read only through birth_years() and
// admin_profile_facts() (super admins).
import { logPortalFailure } from "../log";
import type { createPortalServerClient } from "../supabase/server";
import { type BirthdayPerson, type BirthdayRow, toBirthdayPeople } from "./dates";

type PortalClient = Awaited<ReturnType<typeof createPortalServerClient>>;

export const BIRTHDAY_COLUMNS = "id, full_name, preferred_name, birthday_month, birthday_day, status";

/** Same cap as the Directory. The feed uses it too. */
export const BIRTHDAY_LIMIT = 1000;

/**
 * Everyone approved with a shared birthday. The status filter is explicit, since
 * a super admin's RLS also returns suspended rows, and toBirthdayPeople checks
 * it again. Cosmetic: any failure logs and returns nobody.
 */
export async function readBirthdayPeople(supabase: PortalClient): Promise<BirthdayPerson[]> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select(BIRTHDAY_COLUMNS)
      .eq("status", "approved")
      .not("birthday_month", "is", null)
      .limit(BIRTHDAY_LIMIT);
    if (error) {
      logPortalFailure("birthday read", error);
      return [];
    }
    return toBirthdayPeople((data ?? []) as BirthdayRow[]);
  } catch (err) {
    logPortalFailure("birthday read", err);
    return [];
  }
}

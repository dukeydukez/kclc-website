import "server-only";
import { unstable_rethrow } from "next/navigation";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer } from "../view-as/viewer";

/** The caller's own About you answers. The year is theirs alone (and super admins'). */
export type MyDetails = {
  preferredName: string | null;
  month: number | null;
  day: number | null;
  year: number | null;
  answered: boolean;
};

export type MyDetailsRow = {
  preferred_name: string | null;
  birthday_month: number | null;
  birthday_day: number | null;
  birth_year: number | null;
  details_answered_at: string | null;
};

export type MyDetailsLoad = { kind: "ok"; details: MyDetails; fullName: string } | { kind: "signed_out" } | { kind: "error" };

export function toMyDetails(row: MyDetailsRow): MyDetails {
  return {
    preferredName: row.preferred_name,
    month: row.birthday_month,
    day: row.birthday_day,
    year: row.birth_year,
    answered: row.details_answered_at !== null,
  };
}

/** The About you screen's data, read as the signed-in person through portal.my_details(). */
export async function loadMyDetails(): Promise<MyDetailsLoad> {
  try {
    const uid = (await getPortalViewer())?.uid;
    if (!uid) return { kind: "signed_out" };
    const supabase = await createPortalServerClient();

    const [profile, details] = await Promise.all([
      supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle(),
      supabase.schema("portal").rpc("my_details"),
    ]);
    const row = details.data?.[0];
    if (profile.error || details.error || !profile.data || !row) {
      logPortalFailure("about you load", profile.error ?? details.error ?? new Error("no row"));
      return { kind: "error" };
    }
    return { kind: "ok", details: toMyDetails(row), fullName: profile.data.full_name };
  } catch (err) {
    // Next's dynamic-rendering and redirect signals must propagate.
    unstable_rethrow(err);
    logPortalFailure("about you load", err);
    return { kind: "error" };
  }
}

import { NextResponse } from "next/server";
import type { ChurchRole } from "@/lib/portal/database.aliases";
import { FEED_BIRTHDAY_COLUMNS, FEED_EVENT_COLUMNS, type FeedDeps, type FeedEventRow, feedResponse } from "@/lib/portal/calendar/feed";
import { type BirthdayRow, toBirthdayPeople } from "@/lib/portal/birthdays/dates";
import { BIRTHDAY_LIMIT } from "@/lib/portal/birthdays/people";
import { logPortalNoticeOnce } from "@/lib/portal/log";
import { portalEnv } from "@/lib/portal/env";
import { createPortalAdminClient } from "@/lib/portal/supabase/admin";
import { seriesReachingFilter } from "@/lib/portal/calendar/series-filter";

// Private .ics feed. The token is the credential, so this is the one calendar
// path that reads with the service role; feedResponse re-applies every access
// rule using the owner's status and role as they are right now.
export const dynamic = "force-dynamic";

const SERIES_LIMIT = 2000;
/** Postgres undefined_column: the birthdays migration isn't applied yet. */
const UNDEFINED_COLUMN = "42703";

function adminDeps(): FeedDeps {
  const admin = createPortalAdminClient();
  return {
    siteUrl: portalEnv().siteUrl,
    findFeed: async (token) => {
      const { data, error } = await admin
        .from("calendar_feeds")
        .select("profile_id, ministry_ids, include_birthdays")
        .eq("token", token)
        .maybeSingle();
      if (error?.code === UNDEFINED_COLUMN) {
        // Before the birthdays migration: serve events, never birthdays.
        logPortalNoticeOnce("calendar_feeds has no include_birthdays; migration not applied");
        const retry = await admin.from("calendar_feeds").select("profile_id, ministry_ids").eq("token", token).maybeSingle();
        if (retry.error) throw retry.error;
        return retry.data ? { profileId: retry.data.profile_id, ministryIds: retry.data.ministry_ids, includeBirthdays: false } : null;
      }
      if (error) throw error;
      return data ? { profileId: data.profile_id, ministryIds: data.ministry_ids, includeBirthdays: data.include_birthdays === true } : null;
    },
    findOwner: async (profileId) => {
      const { data, error } = await admin.from("profiles").select("status, church_role, mfa_required_from").eq("id", profileId).maybeSingle();
      if (error) throw error;
      return data ? { status: data.status, churchRole: data.church_role as ChurchRole, mfaRequiredFrom: data.mfa_required_from } : null;
    },
    hasVerifiedTotp: async (profileId) => {
      const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: profileId });
      if (error) throw error;
      return data.factors.some((f) => f.factor_type === "totp" && f.status === "verified");
    },
    loadEvents: async (window) => {
      const { data, error } = await admin
        .from("events")
        .select(FEED_EVENT_COLUMNS)
        .neq("status", "declined")
        .lt("starts_at", window.to.toISOString())
        .or(seriesReachingFilter(window.from))
        .order("starts_at")
        .limit(SERIES_LIMIT);
      if (error) throw error;
      if ((data ?? []).length >= SERIES_LIMIT) console.warn("[portal feed] series limit reached; feed may be partial");
      return (data ?? []) as FeedEventRow[];
    },
    // Named columns, never birth_year. The status filter is explicit: the
    // service role sees suspended rows too, and toBirthdayPeople checks again.
    loadBirthdays: async () => {
      const { data, error } = await admin
        .from("profiles")
        .select(FEED_BIRTHDAY_COLUMNS)
        .eq("status", "approved")
        .not("birthday_month", "is", null)
        .limit(BIRTHDAY_LIMIT);
      if (error) throw error;
      return toBirthdayPeople((data ?? []) as BirthdayRow[]);
    },
    loadLocations: async () => {
      const { data, error } = await admin.from("locations").select("id, name");
      if (error) throw error;
      return data ?? [];
    },
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let deps: FeedDeps;
  try {
    deps = adminDeps();
  } catch {
    console.error("[portal feed] service configuration is missing");
    return new NextResponse("Unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const res = await feedResponse(token, deps);
  return new NextResponse(res.body, { status: res.status, headers: res.headers });
}

import "server-only";
import { torontoDate } from "../access";
import { logPortalFailure, logPortalNotice } from "../log";
import { requireAdmin } from "../admin/guard";
import { shownAvatarPath, signAvatarUrls } from "../avatars/sign";
import { readBirthdayPeople } from "../birthdays/people";
import type { PlanDatesRow } from "../plans/view";
import { PLANS_OPEN_TO_STAFF } from "../plans/release";
import { createPortalServerClient } from "../supabase/server";
import {
  CHURCH_POST_LIMIT,
  type HomeData,
  type HomeRaw,
  type OnlinePerson,
  KEY_DATE_LIMIT,
  MINISTRY_POST_LIMIT,
  type RawEvent,
  type RawKeyDate,
  type RawPost,
  buildHome,
  weekWindow,
} from "./select";
import { loadWhatsNew } from "../seen/load";
import { type PushClientConfig, pushClientConfig } from "../push/load";
import { seriesReachingFilter } from "../calendar/series-filter";

type PortalClient = Awaited<ReturnType<typeof createPortalServerClient>>;

type OwnName = { viewerId: string | null; fullName: string | null; preferredName: string | null };
const NO_NAME: OwnName = { viewerId: null, fullName: null, preferredName: null };

/**
 * The signed-in person's id and own names for the greeting and their birthday
 * card. Cosmetic: a failed read means no name, but the id still marks their card.
 */
async function readOwnName(supabase: PortalClient): Promise<OwnName> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) return NO_NAME;
    const { data, error } = await supabase.from("profiles").select("full_name, preferred_name").eq("id", uid).maybeSingle();
    if (error) {
      logPortalFailure("home name read", error);
      return { ...NO_NAME, viewerId: uid };
    }
    return { viewerId: uid, fullName: data?.full_name ?? null, preferredName: data?.preferred_name ?? null };
  } catch (err) {
    logPortalFailure("home name read", err);
    return NO_NAME;
  }
}

/**
 * Names and signed picture links for the Online now row. Admins only: anyone else
 * gets an empty list and no read is made. Cosmetic, so any failure is an empty list.
 */
async function readPeople(supabase: PortalClient): Promise<OnlinePerson[]> {
  try {
    if ((await requireAdmin()) === null) return [];
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, status, avatar_path")
      .eq("status", "approved")
      .order("full_name")
      .limit(PEOPLE_LIMIT);
    if (error || !data) {
      logPortalFailure("home people read", error);
      return [];
    }
    const avatars = await signAvatarUrls(supabase, data.map(shownAvatarPath));
    return data.map((p) => {
      const path = shownAvatarPath(p);
      return { id: p.id, name: p.full_name, avatarSrc: path ? (avatars.get(path) ?? null) : null };
    });
  } catch (err) {
    logPortalFailure("home people read", err);
    return [];
  }
}

type MyPlans = { myPlans: NonNullable<HomeRaw["myPlans"]>; planDates: PlanDatesRow | null };
const NO_PLANS: MyPlans = { myPlans: [], planDates: null };

/**
 * The planning ministries the viewer belongs to, their plan rows and the plan
 * dates, for the "2027 plan" card. Read only once plans are open to staff.
 * Cosmetic: any failure means no card.
 */
async function readMyPlans(supabase: PortalClient, openToStaff: boolean): Promise<MyPlans> {
  if (!openToStaff) return NO_PLANS;
  try {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) return NO_PLANS;
    const memberships = await supabase.from("ministry_members").select("ministry_id").eq("profile_id", uid);
    if (memberships.error) throw memberships.error;
    const ids = (memberships.data ?? []).map((m) => m.ministry_id);
    if (ids.length === 0) return NO_PLANS;
    const [ministries, plans, dates] = await Promise.all([
      supabase.from("ministries").select("id, name").in("id", ids).eq("writes_plan", true).eq("archived", false),
      supabase.from("ministry_plans").select("ministry_id, status, review_state, draft_saved_at").in("ministry_id", ids),
      supabase.from("plan_dates").select("initial_due, revised_due, board_signoff"),
    ]);
    const failed = [ministries, plans, dates].find((r) => r.error);
    if (failed) throw failed.error;
    const byMinistry = new Map((plans.data ?? []).map((p) => [p.ministry_id, p]));
    return {
      myPlans: (ministries.data ?? []).flatMap((m) => {
        const plan = byMinistry.get(m.id);
        return plan ? [{ ministryId: m.id, name: m.name, round: plan.status, reviewState: plan.review_state, draftSaved: plan.draft_saved_at !== null }] : [];
      }),
      planDates: (dates.data ?? [])[0] ?? null,
    };
  } catch (err) {
    logPortalFailure("home plans read", err);
    return NO_PLANS;
  }
}

/** `push`: the alerts switch with the public key, so the home card's tap can subscribe. */
export type HomeLoad = { kind: "ok"; data: HomeData; push: PushClientConfig } | { kind: "error" };

/** Seeded in 20261214000200_portal_content.sql; looked up by name, never by id. */
export const BRAND_FOLDER_NAME = "Brand & Media";
/** Far more series than a church calendar holds; expansion is capped separately. */
const EVENT_SERIES_LIMIT = 500;
/** Same cap as the Directory. */
const PEOPLE_LIMIT = 1000;

const EVENT_COLUMNS =
  "id, title, starts_at, ends_at, all_day, recurrence, recurrence_until, status, visibility, ministry_id, support_teams, priority";
const POST_COLUMNS = "id, title, body, ministry_id, created_at";

/**
 * Everything on the home page, read as the signed-in person so RLS decides what
 * they see. An empty read is a normal empty state; any error fails closed.
 */
export async function loadHome(now: Date = new Date(), openToStaff: boolean = PLANS_OPEN_TO_STAFF): Promise<HomeLoad> {
  try {
    const supabase = await createPortalServerClient();
    const { from, to } = weekWindow(now);
    const [events, churchPosts, ministryPosts, keyDates, ministries, folders, own, whatsNew, people, plans, birthdays] = await Promise.all([
      supabase
        .from("events")
        .select(EVENT_COLUMNS)
        .neq("status", "declined")
        .lt("starts_at", to.toISOString())
        .or(seriesReachingFilter(from))
        .order("starts_at")
        .limit(EVENT_SERIES_LIMIT),
      supabase
        .from("posts")
        .select(POST_COLUMNS)
        .is("ministry_id", null)
        .order("created_at", { ascending: false })
        .limit(CHURCH_POST_LIMIT),
      supabase
        .from("posts")
        .select(POST_COLUMNS)
        .not("ministry_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(MINISTRY_POST_LIMIT),
      supabase
        .from("key_dates")
        .select("id, date, label, is_blackout")
        .gte("date", torontoDate(now.getTime()))
        .order("date")
        .limit(KEY_DATE_LIMIT),
      supabase.from("ministries").select("id, name"),
      supabase.from("folders").select("id").eq("name", BRAND_FOLDER_NAME).is("ministry_id", null).limit(1),
      readOwnName(supabase),
      // Never throws: a failed read is an empty card, not a broken Home.
      loadWhatsNew(now),
      readPeople(supabase),
      readMyPlans(supabase, openToStaff),
      // Never throws: a failed read is no shout-out, not a broken Home.
      readBirthdayPeople(supabase),
    ]);

    const failed = [events, churchPosts, ministryPosts, keyDates, ministries, folders].find((r) => r.error);
    if (failed) {
      logPortalFailure("home load", failed.error);
      return { kind: "error" };
    }

    if ((events.data?.length ?? 0) >= EVENT_SERIES_LIMIT) {
      logPortalNotice(`home events hit the ${EVENT_SERIES_LIMIT}-series cap; later series may be missing`);
    }

    const raw = {
      events: (events.data ?? []) as RawEvent[],
      churchPosts: (churchPosts.data ?? []) as RawPost[],
      ministryPosts: (ministryPosts.data ?? []) as RawPost[],
      keyDates: (keyDates.data ?? []) as RawKeyDate[],
      ministries: ministries.data ?? [],
      brandFolderId: folders.data?.[0]?.id ?? null,
      ...own,
      birthdays,
      whatsNew,
      people,
      ...plans,
    };
    return { kind: "ok", data: buildHome(raw, now), push: pushClientConfig() };
  } catch (err) {
    logPortalFailure("home load", err);
    return { kind: "error" };
  }
}

"use server";

// Plan writes, made as the signed-in person so the plan RPCs and the comment
// guard decide (20261220000100, 20261220000200 and 20261220000300, which lets
// an admin at aal2 save and submit a ministry's plan from its Word form). The
// admin client is never used here. Each action validates first, then refuses a signed-out caller.
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { NEEDS_AAL2 } from "../admin/guard";
import { GENERIC } from "../calendar/errors";
import { type CalendarCaller, calendarCaller } from "../calendar/session";
import { logPortalFailure } from "../log";
import { planContentSchema } from "./content";
import { CONFLICT, LOCKED, NOT_YOURS, mapPlanError } from "./errors";
import { pruneHidden, readiness } from "./readiness";
import {
  commentSchema,
  finalizeSchema,
  planDatesSchema,
  planInputError,
  reopenSchema,
  resolveCommentSchema,
  saveDraftSchema,
  submitSchema,
} from "./schema";
import { nudgePushDrain } from "../push/nudge";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const DATES_ADMIN_ONLY = "Only an admin can change the plan dates.";
const STILL_TO_ANSWER = "Still to answer before you submit";
const BOARD = "/portal/plans";

type DbError = { code?: string; message?: string } | null;
type Missing = { section: number; label: string }[];
type Refusal = { ok: false; error: string; conflict?: true; stop?: true };
type SaveResult = { ok: true; revision: number; savedAt: string } | Refusal;

const fail = (error: string) => ({ ok: false as const, error });
const invalid = (error: z.ZodError) => fail(planInputError(error));
/** The Conflict line, flagged so the editor can keep the typed text and offer a reload. */
const conflict = (): Refusal => ({ ok: false, error: CONFLICT, conflict: true });

function refresh(ministryId: string) {
  revalidatePath(BOARD);
  revalidatePath(`${BOARD}/${ministryId}`);
}

/**
 * Runs `work` as the signed-in caller. A database error becomes plan copy;
 * anything thrown is logged and generic. `work` returns the ministry to
 * refresh, or a finished result when it refuses on its own.
 */
async function asCaller(
  where: string,
  work: (caller: CalendarCaller) => Promise<{ error: DbError; ministryId?: string } | ActionResult>,
  message: string,
): Promise<ActionResult> {
  try {
    const caller = await calendarCaller();
    if (!caller) return fail(SIGNED_OUT);
    const out = await work(caller);
    if ("ok" in out) return out;
    if (out.error) {
      logPortalFailure(where, out.error);
      return fail(mapPlanError(out.error));
    }
    if (out.ministryId) refresh(out.ministryId);
    else revalidatePath(BOARD, "layout");
  } catch (err) {
    logPortalFailure(where, err);
    return fail(GENERIC);
  }
  return { ok: true, message };
}

/**
 * Saves the draft at the revision the editor loaded. The draft keeps every
 * answer, hidden ones included. No revalidation: an autosave must not
 * re-render the page, and the editor takes the new revision from the result.
 */
export async function savePlanDraft(input: { ministryId: string; revision: number; content: unknown }): Promise<SaveResult> {
  const parsed = saveDraftSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ministryId, revision, content } = parsed.data;
  try {
    const caller = await calendarCaller();
    if (!caller) return fail(SIGNED_OUT);
    const { data, error } = await caller.supabase
      .schema("portal")
      .rpc("save_plan_draft", { p_ministry: ministryId, p_content: content, p_revision: revision });
    if (error) {
      logPortalFailure("plan draft save", error);
      if (error.code === "40001") return conflict();
      const copy = mapPlanError(error);
      // Retrying can't help a Final plan or one that isn't theirs: autosave stops on `stop`.
      return copy === LOCKED || copy === NOT_YOURS ? { ...fail(copy), stop: true } : fail(copy);
    }
    return { ok: true, revision: data, savedAt: new Date().toISOString() };
  } catch (err) {
    logPortalFailure("plan draft save", err);
    return fail(GENERIC);
  }
}

/**
 * Submits the stored draft at `revision`, once it has every required answer.
 * The snapshot gets the draft without the answers a branch hides; the draft
 * itself is never rewritten, so a lead who switches a branch back keeps them.
 */
export async function submitPlan(input: { ministryId: string; revision: number }): Promise<(ActionResult | Refusal) & { missing?: Missing }> {
  const parsed = submitSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ministryId, revision } = parsed.data;
  let missing: Missing = [];
  const out = await asCaller(
    "plan submit",
    async (caller) => {
      const read = await caller.supabase.from("ministry_plans").select("content, revision").eq("ministry_id", ministryId);
      if (read.error) {
        logPortalFailure("plan submit read", read.error);
        return fail(GENERIC);
      }
      const plan = (read.data ?? [])[0];
      if (!plan) return fail(NOT_YOURS);
      if (plan.revision !== revision) return conflict();
      const content = planContentSchema.safeParse(plan.content);
      if (!content.success) {
        logPortalFailure("plan submit parse", { code: "plan_content_invalid" });
        return fail(GENERIC);
      }
      const ready = readiness(content.data);
      if (!ready.ready) {
        missing = ready.missing.map(({ section, label }) => ({ section, label }));
        return fail(STILL_TO_ANSWER);
      }
      const { error } = await caller.supabase
        .schema("portal")
        .rpc("submit_plan", { p_ministry: ministryId, p_revision: revision, p_content: pruneHidden(content.data) });
      return { error, ministryId };
    },
    "Plan submitted.",
  );
  if (missing.length > 0) return { ...out, missing };
  return !out.ok && out.error === CONFLICT ? conflict() : out;
}

/** Hands back an action's result, nudging the alert drain first when it succeeded. */
async function nudged(pending: Promise<ActionResult>): Promise<ActionResult> {
  const result = await pending;
  if (result.ok) nudgePushDrain();
  return result;
}

/** Marks the latest snapshot Final. Approvers outside the ministry only; the RPC checks. */
export async function finalizePlan(input: { ministryId: string; snapshotId: string }): Promise<ActionResult> {
  const parsed = finalizeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ministryId, snapshotId } = parsed.data;
  return nudged(
    asCaller(
      "plan finalize",
      async (caller) => {
        const { error } = await caller.supabase.schema("portal").rpc("finalize_plan", { p_ministry: ministryId, p_snapshot: snapshotId });
        return { error, ministryId };
      },
      "Plan marked Final.",
    ),
  );
}

export async function reopenPlan(input: { ministryId: string; reason: string }): Promise<ActionResult> {
  const parsed = reopenSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ministryId, reason } = parsed.data;
  return nudged(
    asCaller(
      "plan reopen",
      async (caller) => {
        const { error } = await caller.supabase.schema("portal").rpc("reopen_plan", { p_ministry: ministryId, p_reason: reason });
        return { error, ministryId };
      },
      "Plan reopened.",
    ),
  );
}

/** A comment, a reply, or (reviewers only, the guard checks) an offline note with the day it was discussed. */
export async function addPlanComment(input: {
  ministryId: string;
  section: number;
  parentId: string | null;
  snapshotId: string | null;
  body: string;
  offline?: { discussedOn: string };
}): Promise<ActionResult> {
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ministryId, section, parentId, snapshotId, body, offline } = parsed.data;
  return nudged(
    asCaller(
      "plan comment",
      async (caller) => {
        const { error } = await caller.supabase.from("plan_comments").insert({
          ministry_id: ministryId,
          section,
          parent_id: parentId,
          snapshot_id: snapshotId,
          kind: offline ? "offline_note" : "comment",
          discussed_on: offline?.discussedOn ?? null,
          body,
        });
        return { error, ministryId };
      },
      offline ? "Offline note added." : "Comment added.",
    ),
  );
}

export async function resolvePlanComment(input: { commentId: string; resolved: boolean }): Promise<ActionResult> {
  const parsed = resolveCommentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { commentId, resolved } = parsed.data;
  return asCaller(
    "plan comment resolve",
    async (caller) => {
      // The comment's plan, for the page to refresh. RLS hides comments the caller can't see.
      const read = await caller.supabase.from("plan_comments").select("ministry_id").eq("id", commentId);
      if (read.error) return { error: read.error };
      const comment = (read.data ?? [])[0];
      if (!comment) return fail(NOT_YOURS);
      const { error } = await caller.supabase.schema("portal").rpc("resolve_plan_comment", { p_comment: commentId, p_resolved: resolved });
      return { error, ministryId: comment.ministry_id };
    },
    resolved ? "Comment resolved." : "Comment reopened.",
  );
}

/**
 * The three plan dates, shown on every plan page, so the whole plans layout
 * refreshes. Admins at aal2 only (20261231000100); set_plan_dates checks again.
 */
export async function setPlanDates(input: { initialDue: string | null; revisedDue: string | null; boardSignoff: string | null }): Promise<ActionResult> {
  const parsed = planDatesSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { initialDue, revisedDue, boardSignoff } = parsed.data;
  return asCaller(
    "plan dates",
    async (caller) => {
      if (!caller.admin) return fail(DATES_ADMIN_ONLY);
      const aal2 = await caller.supabase.schema("portal").rpc("session_aal2");
      if (aal2.error) return { error: aal2.error };
      if (aal2.data !== true) return fail(NEEDS_AAL2);
      const { error } = await caller.supabase
        .schema("portal")
        .rpc("set_plan_dates", { p_initial: initialDue, p_revised: revisedDue, p_board: boardSignoff });
      return { error };
    },
    "Plan dates saved.",
  );
}

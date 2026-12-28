import "server-only";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";
import type { ActionResult } from "../auth/schema";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { type ViewState, type ViewingAs, viewRowIsBroken, viewStateFrom } from "./state";

/**
 * Whose portal this request shows. `uid` is the person being viewed while a
 * Super Admin is viewing as them, and the signed-in person otherwise. `realUid`
 * is always the signed-in person: use it only for the view-as controls.
 */
export type PortalViewer = { uid: string; realUid: string; viewingAs: ViewingAs | null };

export type PortalViewState = { realUid: string; state: ViewState };

export type PortalViewStatus =
  | { kind: "signed_out" }
  | { kind: "unreadable" }
  | { kind: "ok"; realUid: string; state: ViewState };

/**
 * The signed-in person and their portal.my_view_state() row, read once per
 * request. "signed_out" is a genuine absence of a user; "unreadable" is a user
 * whose view state couldn't be read (read error, broken row, thrown error).
 */
export const getPortalViewStatus = cache(async (): Promise<PortalViewStatus> => {
  try {
    const supabase = await createPortalServerClient();
    const { data, error: userError } = await supabase.auth.getUser();
    const realUid = data?.user?.id;
    if (!realUid) {
      // Signed out is no error, or a missing session. Any other error (network, an
      // invalid or expired JWT) could be a signed-in viewer: fail closed.
      if (!userError || isAuthSessionMissingError(userError)) return { kind: "signed_out" };
      logPortalFailure("view state read", userError);
      return { kind: "unreadable" };
    }
    const { data: rows, error } = await supabase.schema("portal").rpc("my_view_state");
    if (error) {
      logPortalFailure("view state read", error);
      return { kind: "unreadable" };
    }
    const row = rows?.[0];
    // Viewing someone the app can't describe: no screen, rather than the admin's own.
    if (viewRowIsBroken(row)) {
      logPortalFailure("view state read", { code: "view_state_malformed" });
      return { kind: "unreadable" };
    }
    return { kind: "ok", realUid, state: viewStateFrom(row) };
  } catch (err) {
    logPortalFailure("view state read", err);
    return { kind: "unreadable" };
  }
});

/** Null when signed out or when the read fails: fail closed, never fall back to the real id. */
export const getPortalViewState = cache(async (): Promise<PortalViewState | null> => {
  const status = await getPortalViewStatus();
  return status.kind === "ok" ? { realUid: status.realUid, state: status.state } : null;
});

/** Every portal loader reads as this viewer's `uid`, never auth.getUser(). */
export const getPortalViewer = cache(async (): Promise<PortalViewer | null> => {
  const read = await getPortalViewState();
  if (!read) return null;
  const viewingAs = read.state.viewingAs;
  return { uid: viewingAs?.id ?? read.realUid, realUid: read.realUid, viewingAs };
});

/** The result a write action returns while viewing as someone, else null. An ActionResult. */
export function readOnlyRefusal(viewer: PortalViewer | null): Extract<ActionResult, { ok: false }> | null {
  if (!viewer?.viewingAs) return null;
  return { ok: false, error: `Read-only while viewing as ${viewer.viewingAs.firstName}.` };
}

export const VIEW_STATE_UNREADABLE = "We couldn’t confirm whose portal this is. Please try again.";

/**
 * The guard for session-triggered service-role paths. Refuses while viewing as
 * someone (the read-only message) and when a user is signed in but their view
 * state can't be read. Allows only a genuinely signed-out visitor or someone
 * not viewing.
 */
export async function serviceRoleRefusal(): Promise<Extract<ActionResult, { ok: false }> | null> {
  const status = await getPortalViewStatus();
  if (status.kind === "signed_out") return null;
  if (status.kind === "unreadable") return { ok: false, error: VIEW_STATE_UNREADABLE };
  return readOnlyRefusal({ uid: status.state.viewingAs?.id ?? status.realUid, realUid: status.realUid, viewingAs: status.state.viewingAs });
}

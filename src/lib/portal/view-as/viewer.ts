import "server-only";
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

/**
 * The signed-in person and their portal.my_view_state() row, read once per
 * request. Null when signed out or when the read fails: fail closed, never fall
 * back to the real id, or an admin's own rows could show as the person's.
 */
export const getPortalViewState = cache(async (): Promise<PortalViewState | null> => {
  try {
    const supabase = await createPortalServerClient();
    const { data } = await supabase.auth.getUser();
    const realUid = data?.user?.id;
    if (!realUid) return null;
    const { data: rows, error } = await supabase.schema("portal").rpc("my_view_state");
    if (error) {
      logPortalFailure("view state read", error);
      return null;
    }
    const row = rows?.[0];
    // Viewing someone the app can't describe: no screen, rather than the admin's own.
    if (viewRowIsBroken(row)) {
      logPortalFailure("view state read", { code: "view_state_malformed" });
      return null;
    }
    return { realUid, state: viewStateFrom(row) };
  } catch (err) {
    logPortalFailure("view state read", err);
    return null;
  }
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

"use server";

import { loadIsAdmin } from "./load";

/**
 * The Admin tab's value for this session, asked again after each client
 * navigation: the portal layout isn't re-rendered then, so its per-request
 * value would otherwise go stale. Navigation only; admin pages check again.
 */
export async function adminAccess(): Promise<boolean> {
  return loadIsAdmin();
}

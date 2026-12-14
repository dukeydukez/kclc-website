"use server";

import { loadShellViewer } from "./load";
import type { ShellViewer } from "./nav";

/**
 * The Admin and Plans tabs and the unread dots for this session, asked again after each client
 * navigation: the portal layout isn't re-rendered then, so its per-request
 * value would otherwise go stale. Navigation only; those pages check again.
 */
export async function shellAccess(): Promise<ShellViewer> {
  return loadShellViewer();
}

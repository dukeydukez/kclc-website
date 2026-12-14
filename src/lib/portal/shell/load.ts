import "server-only";
import { requireAdmin } from "../admin/guard";
import { logPortalFailure } from "../log";

/**
 * Whether to show the Admin tab: portal.can_administer() for this session.
 * Navigation only; every admin page and action checks again. Fails closed.
 */
export async function loadIsAdmin(): Promise<boolean> {
  try {
    return (await requireAdmin()) !== null;
  } catch (err) {
    logPortalFailure("shell admin check", err);
    return false;
  }
}

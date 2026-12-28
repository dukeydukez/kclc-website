import "server-only";
import { cookies } from "next/headers";
import { PORTAL_MODE_COOKIE, PORTAL_SEEN_COOKIE } from "../access";
import { logPortalFailure } from "../log";
import type { SubscriptionInput } from "../push/schema";
import { portalCookieOptions } from "../session-cookies";
import { createPortalServerClient } from "../supabase/server";

/**
 * A tapped Sign out, server side: forgets this device's alert subscription
 * (when given), locks this session's sensitive unlocks, ends the Supabase
 * session and clears portal_mode and portal_seen. Each step is best effort and
 * never stops the ones after it. Shared by the signOut action and the view-as
 * exit route, which signs out itself because the proxy refuses the action
 * while viewing.
 */
export async function endPortalSession(device: SubscriptionInput | null): Promise<void> {
  try {
    const supabase = await createPortalServerClient();
    if (device) {
      try {
        const { error } = await supabase.schema("portal").rpc("forget_push_endpoint", {
          p_endpoint: device.endpoint,
          p_p256dh: device.keys.p256dh,
          p_auth: device.keys.auth,
        });
        if (error) logPortalFailure("signout push forget", error);
      } catch (err) {
        logPortalFailure("signout push forget", err);
      }
    }
    // Sensitive unlocks are tied to this session id; end them server-side
    // before the session goes, so a copied session token can't reopen them.
    try {
      const { error } = await supabase.schema("portal").rpc("lock_my_session_sensitive_folders");
      if (error) logPortalFailure("signout sensitive lock", error);
    } catch (err) {
      logPortalFailure("signout sensitive lock", err);
    }
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) logPortalFailure("signout", error);
  } catch (err) {
    logPortalFailure("signout", err);
  }
  const store = await cookies();
  store.set(PORTAL_MODE_COOKIE, "", { ...portalCookieOptions(), maxAge: 0 });
  store.set(PORTAL_SEEN_COOKIE, "", { ...portalCookieOptions(), maxAge: 0 });
}

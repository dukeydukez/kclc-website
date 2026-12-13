// Cookie options for portal_mode and portal_seen, shared by src/proxy.ts and
// the auth actions so every writer sets them the same way.

// Longer than the 30-day trusted limit, so the browser never drops portal_seen
// (which would read as "fresh activity") before the idle rule can fire.
export const PORTAL_COOKIE_MAX_AGE_S = 400 * 24 * 60 * 60;

export function portalCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: PORTAL_COOKIE_MAX_AGE_S,
  };
}

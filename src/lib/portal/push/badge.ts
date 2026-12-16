/** The largest number the app icon shows. The cap is applied here, on the device. */
export const BADGE_DISPLAY_MAX = 99;

type BadgeNavigator = {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/**
 * Sets or clears the app-icon badge. Never throws: an unsupported browser, a
 * missing permission or a rejected call all end quietly. Safe in the browser
 * and in the service worker (no server-only imports).
 */
export async function applyBadge(count: number | null, nav?: Navigator): Promise<void> {
  if (count === null || !Number.isFinite(count)) return;
  const target = (nav ?? (typeof navigator === "undefined" ? undefined : navigator)) as BadgeNavigator | undefined;
  if (!target) return;
  const whole = Math.floor(count);
  try {
    if (whole <= 0) {
      if (typeof target.clearAppBadge === "function") await target.clearAppBadge();
      return;
    }
    if (typeof target.setAppBadge === "function") {
      await target.setAppBadge(Math.min(whole, BADGE_DISPLAY_MAX));
    }
  } catch {
    // A badge is a nicety; never let it break the page.
  }
}

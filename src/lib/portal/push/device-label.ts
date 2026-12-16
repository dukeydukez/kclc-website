export type DeviceLabel = "iPhone" | "iPad" | "Android" | "Mac" | "Windows" | "Other";

/**
 * A short device name from the user agent, matching the labels the database
 * allows. A desktop-mode iPad reads as Mac: the server can't see touch points.
 */
export function deviceLabelFrom(userAgent: string | null): DeviceLabel {
  const ua = userAgent ?? "";
  if (/iPhone|iPod/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "Other";
}

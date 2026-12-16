export type PushContext =
  | "unsupported"
  | "ios-needs-update"
  | "ios-add-to-home-screen"
  | "ready"
  | "denied"
  | "lost"
  | "subscribed";

export type PushContextInput = {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: "default" | "granted" | "denied" | null;
  subscribed: boolean;
  optedInBefore: boolean;
};

/** iPhone, iPad and iPod, plus an iPad in desktop mode (Macintosh with a touch screen). */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/** The iOS version from an `OS 16_4` style string, or null (non-iOS, or a desktop-mode iPad). */
export function iosVersion(userAgent: string): { major: number; minor: number } | null {
  if (!/iPhone|iPad|iPod/.test(userAgent)) return null;
  const match = /\bOS (\d+)_(\d+)/.exec(userAgent);
  return match ? { major: Number(match[1]), minor: Number(match[2]) } : null;
}

/** Which Account-page state this browser is in for alerts. */
export function detectPushContext(input: PushContextInput): PushContext {
  const hasApis = input.hasServiceWorker && input.hasPushManager && input.hasNotification;

  if (isIos(input.userAgent, input.maxTouchPoints)) {
    const version = iosVersion(input.userAgent);
    if (version && (version.major < 16 || (version.major === 16 && version.minor < 4))) {
      return "ios-needs-update";
    }
    if (!input.standalone) return "ios-add-to-home-screen";
  }

  if (!hasApis) return "unsupported";
  if (input.permission === "denied") return "denied";
  if (input.permission === "granted") {
    if (input.subscribed) return "subscribed";
    if (input.optedInBefore) return "lost";
  }
  return "ready";
}

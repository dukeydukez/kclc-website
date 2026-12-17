// Pure rules and copy for sensitive folders. No I/O.
import { z } from "zod";
import type { Database } from "../database.types";

/** Matches portal.sensitive_unlock_window() in 20261225000100. */
export const SENSITIVE_UNLOCK_MINUTES = 15;

/**
 * Code attempts per person in 15 minutes (attempts that ended in an unlock
 * don't count). Not runtime config: the database enforces the limit in
 * begin_sensitive_unlock_attempt (20261225000200), and this constant only
 * mirrors it so sensitive.test.ts can pin the two together against drift.
 */
export const UNLOCK_ATTEMPT_LIMIT = 5;

/** How long the "too many tries" pause lasts. Matches the 15-minute attempt window in begin_sensitive_unlock_attempt. */
export const UNLOCK_ATTEMPT_WINDOW_MINUTES = 15;

/** A six-digit code, spaces allowed while typing and stripped before the check. */
export const unlockInputSchema = z.object({
  folderId: z.uuid(),
  code: z
    .string()
    .transform((value) => value.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^\d{6}$/)),
});

export function lockAt(unlockedAt: Date): Date {
  return new Date(unlockedAt.getTime() + SENSITIVE_UNLOCK_MINUTES * 60_000);
}

/**
 * When a pause that starts now ends: one attempt window on. The refusal carries no timestamp, so this is the
 * longest the pause can last (the database frees you when the oldest counted attempt is 15 minutes old, which
 * can be sooner). It never understates the wait. The database still decides.
 */
export function pauseEnds(start: Date): Date {
  return new Date(start.getTime() + UNLOCK_ATTEMPT_WINDOW_MINUTES * 60_000);
}

/** A short name (Altar Call, a person's name) joined with no-break spaces so it never splits across lines. Long names are left to wrap. */
export function keepWhole(name: string, max = 24): string {
  return name.length <= max ? name.replace(/ /g, "\u00a0") : name;
}

const TORONTO_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Toronto",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** Toronto time in the "3:42 p.m." style, whatever the server's own time zone. */
export function formatLockTime(at: Date): string {
  return TORONTO_TIME.format(at).replace(/\s*(AM|PM)$/i, (_m, half: string) =>
    half.toUpperCase() === "AM" ? " a.m." : " p.m.",
  );
}

export const SENSITIVE_COPY = {
  lockedTitle: "This folder is locked",
  lockedBody: (folderName: string) =>
    `Enter the 6-digit code from your authenticator app to open ${folderName} for ${SENSITIVE_UNLOCK_MINUTES} minutes.`,
  unlockButton: "Unlock folder",
  recordNotice:
    "Each time you try a code, open this folder, open or download a file, or add or delete one, we record your name and the time. Super admins can see that record.",
  wrongCode: "That code didn’t work. Check your app and try again.",
  /** until is already a clock time ending in a period ("7:15 p.m."), so the sentence ends there. */
  paused: (until: Date) => `Too many tries. Try again after ${formatLockTime(until)}`,
  needsTwoStep: "You need two-step sign-in to open this folder.",
  /** Shown on the no-factor card and the two-step setup screen: sensitive_factor_ready waits 24 hours from the first verify. */
  newFactorWait: "A new or changed authenticator can’t open sensitive folders until a day after you set it up.",
  factorTooNew:
    "Your two-step sign-in can’t open sensitive folders yet. If you set up or changed your authenticator in the last day, try again tomorrow. If you have more than one authenticator, ask Dwayne to remove the extra one. If you didn’t make a change, tell Dwayne.",
  setUpTwoStep: "Set up two-step sign-in",
  unlockedBanner: (until: Date) => `Unlocked until ${formatLockTime(until)} It locks again on its own.`,
  lockNow: "Lock now",
  lockedAgain: "This folder locked again. Enter your code to keep going.",
  /** log_sensitive_access's 54000: 200 view, download, upload and delete rows per unlock. */
  recordFull: "That’s as many files as one unlock allows. Lock the folder, then enter your code again to keep going.",
  cardHint: "Needs your code",
  adminSwitchLabel: "Sensitive",
  /** The switch's accessible name in the folders table, so each switch says which folder it changes. */
  adminSwitchName: (folderName: string) => `Sensitive folder: ${folderName}`,
  adminSwitchHint:
    "Only this ministry’s members and super admins can open it, with their two-step code each time. Only super admins can change its members.",
  adminSwitchHintOff:
    "Turn this on to limit it to this ministry’s members and super admins, with their two-step code each time.",
  membersLocked: "Only a super admin can change who’s on this ministry.",
} as const;

export const SENSITIVE_KIND_LABELS: Record<Database["public"]["Enums"]["sensitive_access_kind"], string> = {
  unlock_attempt: "Code attempt",
  unlock_failed: "Wrong code",
  unlock: "Unlocked with code",
  folder_open: "Opened folder",
  view: "Viewed file",
  download: "Downloaded file",
  upload: "Uploaded file",
  delete: "Deleted file",
  lock: "Locked",
  // No-break space before the last word, so the label never strands it.
  unlock_refused: "Refused: two-step new or\u00a0changed",
};

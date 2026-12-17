import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  SENSITIVE_COPY,
  SENSITIVE_KIND_LABELS,
  SENSITIVE_UNLOCK_MINUTES,
  UNLOCK_ATTEMPT_LIMIT,
  UNLOCK_ATTEMPT_WINDOW_MINUTES,
  formatLockTime,
  keepWhole,
  lockAt,
  pauseEnds,
  unlockInputSchema,
} from "./sensitive";
import type { Database } from "../database.types";

const migration = (name: string) => readFileSync(`supabase/migrations/${name}`, "utf8");
const UUID = "6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab";

describe("window and limit match the migrations", () => {
  it("SENSITIVE_UNLOCK_MINUTES equals sensitive_unlock_window()", () => {
    const sql = migration("20261225000100_portal_sensitive_folders.sql");
    const m = sql.match(/sensitive_unlock_window\(\)[\s\S]*?interval '(\d+) minutes'/);
    expect(Number(m?.[1])).toBe(SENSITIVE_UNLOCK_MINUTES);
  });

  it("UNLOCK_ATTEMPT_LIMIT equals the attempt cap in begin_sensitive_unlock_attempt", () => {
    const sql = migration("20261225000200_portal_sensitive_record.sql");
    const m = sql.match(/\)\s*<\s*(\d+);/);
    expect(Number(m?.[1])).toBe(UNLOCK_ATTEMPT_LIMIT);
  });

  it("UNLOCK_ATTEMPT_WINDOW_MINUTES equals the window begin_sensitive_unlock_attempt counts over", () => {
    const sql = migration("20261225000200_portal_sensitive_record.sql");
    const body = sql.match(/function portal\.begin_sensitive_unlock_attempt[\s\S]*?\$\$;/)?.[0] ?? "";
    const m = body.match(/kind = 'unlock_attempt'\s*and l\.at >= now\(\) - interval '(\d+) minutes'/);
    expect(Number(m?.[1])).toBe(UNLOCK_ATTEMPT_WINDOW_MINUTES);
  });

  it("lockAt adds the window", () => {
    const at = new Date("2027-03-04T04:58:00Z");
    expect(lockAt(at).getTime() - at.getTime()).toBe(SENSITIVE_UNLOCK_MINUTES * 60_000);
  });
});

describe("formatLockTime", () => {
  it("gives Toronto time in the 3:42 p.m. style", () => {
    expect(formatLockTime(new Date("2027-03-04T04:58:00Z"))).toBe("11:58 p.m.");
    expect(formatLockTime(new Date("2027-03-04T17:05:00Z"))).toBe("12:05 p.m.");
    expect(formatLockTime(new Date("2027-03-04T05:07:00Z"))).toBe("12:07 a.m.");
  });

  it("handles the March 14, 2027 change to daylight time", () => {
    expect(formatLockTime(new Date("2027-03-14T06:59:00Z"))).toBe("1:59 a.m.");
    expect(formatLockTime(new Date("2027-03-14T07:01:00Z"))).toBe("3:01 a.m.");
  });

  it("gives the same output under another process time zone", () => {
    const script =
      'import("./src/lib/portal/files/sensitive.ts").then((m)=>console.info(m.formatLockTime(new Date("2027-03-04T04:58:00Z"))))';
    const out = execFileSync(
      process.execPath,
      ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script],
      { env: { ...process.env, TZ: "Pacific/Kiritimati" }, encoding: "utf8" },
    ).trim();
    expect(out).toBe("11:58 p.m.");
  });
});

describe("unlockInputSchema", () => {
  it("accepts a spaced code and strips the spaces", () => {
    const r = unlockInputSchema.safeParse({ folderId: UUID, code: "123 456" });
    expect(r.success && r.data.code).toBe("123456");
  });

  it.each(["12345", "1234567", "12a456", ""])("refuses %j", (code) => {
    expect(unlockInputSchema.safeParse({ folderId: UUID, code }).success).toBe(false);
  });

  it("refuses a non-UUID folder", () => {
    expect(unlockInputSchema.safeParse({ folderId: "nope", code: "123456" }).success).toBe(false);
  });
});

describe("SENSITIVE_KIND_LABELS", () => {
  it("covers every enum value and nothing else", () => {
    const sql = migration("20261225000200_portal_sensitive_record.sql");
    const body = sql.match(/create type public\.sensitive_access_kind as enum \(([^)]*)\)/)?.[1] ?? "";
    const values = [...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(Object.keys(SENSITIVE_KIND_LABELS).sort()).toEqual(values);
    const typed: Database["public"]["Enums"]["sensitive_access_kind"][] = Object.keys(
      SENSITIVE_KIND_LABELS,
    ) as never;
    expect(typed.length).toBe(10);
  });

  it("uses the record page labels", () => {
    expect(SENSITIVE_KIND_LABELS).toEqual({
      unlock_attempt: "Code attempt",
      unlock_failed: "Wrong code",
      unlock: "Unlocked with code",
      folder_open: "Opened folder",
      view: "Viewed file",
      download: "Downloaded file",
      upload: "Uploaded file",
      delete: "Deleted file",
      lock: "Locked",
      unlock_refused: "Refused: two-step new or\u00a0changed",
    });
  });
});

describe("SENSITIVE_COPY", () => {
  const all = (): string[] => [
    ...Object.values(SENSITIVE_COPY).flatMap((v) => (typeof v === "string" ? [v] : [])),
    SENSITIVE_COPY.lockedBody("Pastoral care"),
    SENSITIVE_COPY.unlockedBanner(new Date("2027-03-04T20:42:00Z")),
    SENSITIVE_COPY.paused(new Date("2027-03-04T20:42:00Z")),
  ];

  it("renders the spec text", () => {
    expect(SENSITIVE_COPY.lockedTitle).toBe("This folder is locked");
    expect(SENSITIVE_COPY.lockedBody("Pastoral care")).toBe(
      "Enter the 6-digit code from your authenticator app to open Pastoral care for 15 minutes.",
    );
    expect(SENSITIVE_COPY.unlockButton).toBe("Unlock folder");
    expect(SENSITIVE_COPY.recordNotice).toBe(
      "Each time you try a code, open this folder, open or download a file, or add or delete one, we record your name and the time. Super admins can see that record.",
    );
    expect(SENSITIVE_COPY.wrongCode).toBe("That code didn’t work. Check your app and try again.");
    expect(SENSITIVE_COPY.paused(new Date("2027-03-04T20:42:00Z"))).toBe("Too many tries. Try again after 3:42 p.m.");
    expect(SENSITIVE_COPY.needsTwoStep).toBe("You need two-step sign-in to open this folder.");
    expect(SENSITIVE_COPY.newFactorWait).toBe(
      "A new or changed authenticator can’t open sensitive folders until a day after you set it up.",
    );
    expect(SENSITIVE_COPY.factorTooNew).toBe(
      "Your two-step sign-in can’t open sensitive folders yet. If you set up or changed your authenticator in the last day, try again tomorrow. If you have more than one authenticator, ask Dwayne to remove the extra one. If you didn’t make a change, tell Dwayne.",
    );
    expect(SENSITIVE_COPY.recordFull).toBe(
      "That’s as many files as one unlock allows. Lock the folder, then enter your code again to keep going.",
    );
    expect(SENSITIVE_COPY.setUpTwoStep).toBe("Set up two-step sign-in");
    expect(SENSITIVE_COPY.unlockedBanner(new Date("2027-03-04T20:42:00Z"))).toBe(
      "Unlocked until 3:42 p.m. It locks again on its own.",
    );
    expect(SENSITIVE_COPY.lockNow).toBe("Lock now");
    expect(SENSITIVE_COPY.lockedAgain).toBe("This folder locked again. Enter your code to keep going.");
    expect(SENSITIVE_COPY.cardHint).toBe("Needs your code");
    expect(SENSITIVE_COPY.adminSwitchLabel).toBe("Sensitive");
    expect(SENSITIVE_COPY.adminSwitchHint).toBe(
      "Only this ministry’s members and super admins can open it, with their two-step code each time. Only super admins can change its members.",
    );
    expect(SENSITIVE_COPY.adminSwitchHintOff).toBe(
      "Turn this on to limit it to this ministry’s members and super admins, with their two-step code each time.",
    );
    expect(SENSITIVE_COPY.membersLocked).toBe("Only a super admin can change who’s on this ministry.");
  });

  it("the pause ends a whole attempt window after it starts, as a Toronto clock time", () => {
    const start = new Date("2026-12-16T20:30:00Z");
    expect(pauseEnds(start).toISOString()).toBe(new Date(start.getTime() + UNLOCK_ATTEMPT_WINDOW_MINUTES * 60_000).toISOString());
    expect(SENSITIVE_COPY.paused(pauseEnds(start))).toBe("Too many tries. Try again after 3:45 p.m.");
  });

  it("pauseEnds is plain instant arithmetic, so the clock time follows Toronto across both clock changes", () => {
    // Spring forward, March 14, 2027: 1:55 a.m. EST + 15 minutes is 3:10 a.m. EDT (2:00 to 3:00 does not exist).
    expect(SENSITIVE_COPY.paused(pauseEnds(new Date("2027-03-14T06:55:00Z")))).toBe("Too many tries. Try again after 3:10 a.m.");
    // Fall back, November 1, 2026: 1:55 a.m. EDT + 15 minutes is 1:10 a.m. EST, the repeated hour (known, once a year, never overstates the wait).
    expect(SENSITIVE_COPY.paused(pauseEnds(new Date("2026-11-01T05:55:00Z")))).toBe("Too many tries. Try again after 1:10 a.m.");
    // Midnight: 11:55 p.m. + 15 minutes is 12:10 a.m.
    expect(SENSITIVE_COPY.paused(pauseEnds(new Date("2026-12-17T04:55:00Z")))).toBe("Too many tries. Try again after 12:10 a.m.");
  });

  it("keepWhole joins short names with no-break spaces and leaves long ones to wrap", () => {
    expect(keepWhole("Altar Call")).toBe("Altar\u00a0Call");
    const long = "Intercession prayer requests and pastoral follow-up";
    expect(keepWhole(long)).toBe(long);
  });

  it("has no em dash and no straight apostrophe", () => {
    for (const text of all()) {
      expect(text).not.toContain("—");
      expect(text).not.toContain("'");
    }
  });
});

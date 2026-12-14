import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resendConstructed = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    constructor() {
      resendConstructed();
    }
  },
}));

const { alertDigestProblem, digestAction, digestAlert, problemFor, runDigestSchedule } = await import("./schedule");
import type { PortalEmailMessage } from "../email/send";
import type { PortalBatchMessage } from "../email/batch";
import type { DigestData } from "./build";
import type { ScheduleDeps } from "./schedule";

const SITE = "https://kclcministries.org";

describe("digestAction", () => {
  // EST: Monday, January 4, 2027 (UTC-5). EDT: Monday, March 15, 2027 (UTC-4).
  it.each([
    ["EST 11:00 UTC is 6 AM", "2027-01-04T11:00:00Z", "not-time"],
    ["EST 12:00 UTC is 7 AM", "2027-01-04T12:00:00Z", "send"],
    ["EST 16:00 UTC is 11 AM", "2027-01-04T16:00:00Z", "check-missed"],
    ["EDT 11:00 UTC is 7 AM", "2027-03-15T11:00:00Z", "send"],
    ["EDT 12:00 UTC is 8 AM", "2027-03-15T12:00:00Z", "not-time"],
    ["EDT 16:00 UTC is noon", "2027-03-15T16:00:00Z", "check-missed"],
    ["EDT 16:59 UTC is 12:59 PM", "2027-03-15T16:59:00Z", "check-missed"],
    ["a Tuesday at 16:00 UTC", "2027-03-16T16:00:00Z", "not-time"],
    ["a Monday evening", "2027-03-15T23:00:00Z", "not-time"],
  ])("%s: %s", (_label, iso, expected) => {
    expect(digestAction(new Date(iso))).toBe(expected);
  });
});

describe("problemFor", () => {
  it("is failed for a failed run, partial for a send with failures, and null otherwise", () => {
    expect(problemFor({ status: "failed" })).toEqual({ kind: "failed" });
    expect(problemFor({ status: "sent", sent: 3, failed: 2, skipped: 1 })).toEqual({ kind: "partial", sent: 3, failed: 2, skipped: 1 });
    expect(problemFor({ status: "sent", sent: 3, failed: 0, skipped: 1 })).toBeNull();
    for (const status of ["disabled", "not-time", "already-sent"] as const) expect(problemFor({ status })).toBeNull();
  });
});

describe("digestAlert", () => {
  it("names the problem and the week in the subject, and links the admin page, with no digest content", () => {
    const failed = digestAlert({ kind: "failed" }, "2027-03-15", SITE);
    expect(failed.subject).toBe("KCLC digest: the run failed for the week of March 15, 2027");
    expect(failed.text).toContain(`${SITE}/portal/admin/digest`);
    expect(failed.html).toContain(`${SITE}/portal/admin/digest`);

    const partial = digestAlert({ kind: "partial", sent: 40, failed: 3, skipped: 2 }, "2027-03-15", SITE);
    expect(partial.subject).toBe("KCLC digest: 3 emails not sent for the week of March 15, 2027");
    expect(partial.text).toContain("Sent: 40");
    expect(partial.text).toContain("Not sent: 3");
    expect(partial.text).toContain("Nothing to send: 2");

    const one = digestAlert({ kind: "partial", sent: 1, failed: 1, skipped: 0 }, "2027-03-15", SITE);
    expect(one.subject).toBe("KCLC digest: 1 email not sent for the week of March 15, 2027");

    const unfinished = digestAlert({ kind: "unfinished" }, "2027-03-15", SITE);
    expect(unfinished.subject).toBe("KCLC digest: the run didn’t finish for the week of March 15, 2027");
    expect(unfinished.text).toContain(`${SITE}/portal/admin/digest`);

    const missed = digestAlert({ kind: "missed" }, "2027-11-08", SITE);
    expect(missed.subject).toBe("KCLC digest: no run by late morning for the week of November 8, 2027");
    expect(missed.text).toContain("Send this week’s digest");
  });
});

describe("alertDigestProblem", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("sends nothing without an alert address or without a problem", async () => {
    const send = vi.fn(async (_m: PortalEmailMessage) => true);
    await alertDigestProblem({ kind: "failed" }, "2027-03-15", { alertTo: null, sendAlert: send, siteUrl: SITE });
    await alertDigestProblem(null, "2027-03-15", { alertTo: "admin@example.org", sendAlert: send, siteUrl: SITE });
    expect(send).not.toHaveBeenCalled();
  });

  it("an alert that fails or throws is logged, never thrown", async () => {
    const error = vi.spyOn(console, "error");
    await expect(
      alertDigestProblem({ kind: "failed" }, "2027-03-15", { alertTo: "admin@example.org", sendAlert: vi.fn(async () => false), siteUrl: SITE }),
    ).resolves.toBeUndefined();
    await expect(
      alertDigestProblem({ kind: "failed" }, "2027-03-15", {
        alertTo: "admin@example.org",
        sendAlert: vi.fn(async () => Promise.reject(new Error("down"))),
        siteUrl: SITE,
      }),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});

function weekData(week: { weekStart: string; from: Date; to: Date }): DigestData {
  return {
    ...week,
    events: [],
    keyDates: [{ date: week.weekStart, label: "Staff retreat", isBlackout: false }],
    updates: [],
    threads: [],
    pendingApprovals: 0,
  };
}

function deps(over: Partial<ScheduleDeps> = {}) {
  const d = {
    enabled: vi.fn(() => true),
    loadData: vi.fn(async (week: { weekStart: string; from: Date; to: Date }) => weekData(week)),
    recipients: vi.fn(async () => [{ email: "a@example.com", name: "A", leadership: false }]),
    claim: vi.fn(async (_w: string) => true),
    finish: vi.fn(async (_w: string) => {}),
    sendBatch: vi.fn(async (messages: PortalBatchMessage[], _key: string) => ({ sent: messages.length, failed: 0 })),
    siteUrl: SITE,
    onlyTo: null as string | null,
    weekRun: vi.fn(async (_w: string): Promise<{ finished: boolean } | null> => null),
    alertTo: "admin@example.org" as string | null,
    sendAlert: vi.fn(async (_m: PortalEmailMessage) => true),
  } satisfies ScheduleDeps;
  return { ...d, ...over } as typeof d;
}

describe("runDigestSchedule", () => {
  beforeEach(() => {
    resendConstructed.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    expect(resendConstructed).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("at 7 AM it runs the digest and alerts nobody when everything went", async () => {
    const d = deps();
    expect(await runDigestSchedule(new Date("2027-03-15T11:00:00Z"), d)).toEqual({ status: "sent", sent: 1, failed: 0, skipped: 0 });
    expect(d.sendAlert).not.toHaveBeenCalled();
    expect(d.weekRun).not.toHaveBeenCalled();
  });

  it("alerts when a run fails, or sends with failures", async () => {
    const failing = deps({ claim: vi.fn(async () => Promise.reject(new Error("db"))) });
    expect(await runDigestSchedule(new Date("2027-03-15T11:00:00Z"), failing)).toEqual({ status: "failed" });
    expect(failing.sendAlert).toHaveBeenCalledTimes(1);
    expect(failing.sendAlert.mock.calls[0][0]).toMatchObject({ to: "admin@example.org", subject: "KCLC digest: the run failed for the week of March 15, 2027" });

    const partial = deps({ sendBatch: vi.fn(async () => ({ sent: 0, failed: 1 })) });
    await runDigestSchedule(new Date("2027-03-15T11:00:00Z"), partial);
    expect(partial.sendAlert.mock.calls[0][0].subject).toBe("KCLC digest: 1 email not sent for the week of March 15, 2027");
  });

  it("outside both windows it reports not-time and reads nothing", async () => {
    const d = deps();
    expect(await runDigestSchedule(new Date("2027-03-15T12:00:00Z"), d)).toEqual({ status: "not-time" });
    expect(d.claim).not.toHaveBeenCalled();
    expect(d.weekRun).not.toHaveBeenCalled();
  });

  it("the missed-run check alerts when this week was never claimed, and never sends the digest", async () => {
    const d = deps();
    expect(await runDigestSchedule(new Date("2027-01-04T16:00:00Z"), d)).toEqual({ status: "missed" });
    expect(d.weekRun).toHaveBeenCalledWith("2027-01-04");
    expect(d.sendAlert).toHaveBeenCalledTimes(1);
    expect(d.sendAlert.mock.calls[0][0].subject).toBe("KCLC digest: no run by late morning for the week of January 4, 2027");
    // A duplicate 16 UTC fire reuses the key, so Resend sends the alert once.
    expect(d.sendAlert.mock.calls[0][0].idempotencyKey).toBe("portal-digest-missed/2027-01-04");
    expect(d.claim).not.toHaveBeenCalled();
    expect(d.sendBatch).not.toHaveBeenCalled();
  });

  it("the missed-run check stays quiet only when the week finished", async () => {
    const d = deps({ weekRun: vi.fn(async () => ({ finished: true })) });
    expect(await runDigestSchedule(new Date("2027-03-15T16:00:00Z"), d)).toEqual({ status: "on-time" });
    expect(d.sendAlert).not.toHaveBeenCalled();
  });

  it("an unfinished claim at the late-morning check sends a didn't-finish alert, once per week", async () => {
    const d = deps({ weekRun: vi.fn(async () => ({ finished: false })) });
    expect(await runDigestSchedule(new Date("2027-03-15T16:00:00Z"), d)).toEqual({ status: "unfinished" });
    expect(d.sendAlert).toHaveBeenCalledTimes(1);
    expect(d.sendAlert.mock.calls[0][0]).toMatchObject({
      to: "admin@example.org",
      subject: "KCLC digest: the run didn’t finish for the week of March 15, 2027",
      idempotencyKey: "portal-digest-unfinished/2027-03-15",
    });
    expect(d.claim).not.toHaveBeenCalled();
    expect(d.sendBatch).not.toHaveBeenCalled();
  });

  it("the missed-run check does nothing when the digest is off, or in test mode", async () => {
    const off = deps({ enabled: vi.fn(() => false) });
    expect(await runDigestSchedule(new Date("2027-03-15T16:00:00Z"), off)).toEqual({ status: "disabled" });
    expect(off.weekRun).not.toHaveBeenCalled();

    const test = deps({ onlyTo: "dwayne@example.org" });
    expect(await runDigestSchedule(new Date("2027-03-15T16:00:00Z"), test)).toEqual({ status: "test-mode" });
    expect(test.weekRun).not.toHaveBeenCalled();
    expect(test.sendAlert).not.toHaveBeenCalled();
  });

  it("a ledger read failure during the check is logged and reported as failed, never thrown", async () => {
    const d = deps({ weekRun: vi.fn(async () => Promise.reject(new Error("db"))) });
    expect(await runDigestSchedule(new Date("2027-03-15T16:00:00Z"), d)).toEqual({ status: "failed" });
    expect(d.sendAlert).not.toHaveBeenCalled();
  });
});

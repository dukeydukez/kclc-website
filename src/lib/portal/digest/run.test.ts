import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resendConstructed = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    constructor() {
      resendConstructed();
    }
  },
}));

const { runWeeklyDigest } = await import("./run");
import type { DigestData, DigestRecipient } from "./build";
import type { PortalBatchMessage } from "../email/batch";
import type { DigestDeps } from "./run";

// 7:05 AM EDT on Monday, March 15, 2027.
const MONDAY_7AM = new Date("2027-03-15T11:05:00Z");
const MONDAY_8AM = new Date("2027-03-15T12:05:00Z");

function weekData(week: { weekStart: string; from: Date; to: Date }, over: Partial<DigestData> = {}): DigestData {
  return {
    ...week,
    events: [
      {
        eventId: "e1",
        title: "Youth Night",
        startsAt: new Date("2027-03-19T23:00:00Z"),
        endsAt: new Date("2027-03-20T01:00:00Z"),
        allDay: false,
        status: "confirmed",
        visibility: "leadership",
        ministryId: "m1",
        ministryName: "Youth",
      },
    ],
    keyDates: [],
    updates: [],
    threads: [],
    pendingApprovals: 0,
    ...over,
  };
}

const people: DigestRecipient[] = [
  { email: "a@example.com", name: "A", leadership: true },
  { email: "b@example.com", name: "B", leadership: false },
  { email: "c@example.com", name: "C", leadership: true },
];

/** In-memory ledger with Task 6's rules: a finished week is never claimed again. */
function deps(over: Partial<DigestDeps> = {}) {
  const ledger = new Map<string, { finished: boolean }>();
  const d = {
    enabled: vi.fn(() => true),
    loadData: vi.fn(async (week: { weekStart: string; from: Date; to: Date }) => weekData(week)),
    recipients: vi.fn(async () => people),
    claim: vi.fn(async (weekStart: string) => {
      if (ledger.has(weekStart)) return false;
      ledger.set(weekStart, { finished: false });
      return true;
    }),
    finish: vi.fn(async (weekStart: string) => {
      ledger.set(weekStart, { finished: true });
    }),
    sendBatch: vi.fn(async (messages: PortalBatchMessage[], _key: string) => ({ sent: messages.length, failed: 0 })),
    siteUrl: "https://kclcministries.org",
  } satisfies DigestDeps;
  // Every override in these tests is a vi.fn too, so the mock types still hold.
  return { ...d, ...over } as typeof d;
}

describe("runWeeklyDigest", () => {
  beforeEach(() => {
    resendConstructed.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    expect(resendConstructed).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("runWeeklyDigest returns disabled and calls neither claim nor sendBatch when not enabled", async () => {
    const d = deps({ enabled: vi.fn(() => false) });
    expect(await runWeeklyDigest(MONDAY_7AM, d)).toEqual({ status: "disabled" });
    expect(await runWeeklyDigest(MONDAY_7AM, d, { force: true })).toEqual({ status: "disabled" });
    expect(d.claim).not.toHaveBeenCalled();
    expect(d.sendBatch).not.toHaveBeenCalled();
    expect(d.loadData).not.toHaveBeenCalled();
  });

  it("returns not-time outside Monday 7 AM Toronto unless force", async () => {
    const d = deps();
    expect(await runWeeklyDigest(MONDAY_8AM, d)).toEqual({ status: "not-time" });
    expect(await runWeeklyDigest(new Date("2027-03-16T11:05:00Z"), d)).toEqual({ status: "not-time" });
    expect(d.claim).not.toHaveBeenCalled();
    expect(d.sendBatch).not.toHaveBeenCalled();

    const forced = await runWeeklyDigest(MONDAY_8AM, d, { force: true });
    expect(forced).toMatchObject({ status: "sent" });
    expect(d.claim).toHaveBeenCalledWith("2027-03-15");
  });

  it("second run for the same week returns already-sent and sends nothing", async () => {
    const d = deps();
    expect(await runWeeklyDigest(MONDAY_7AM, d)).toMatchObject({ status: "sent" });
    expect(d.sendBatch).toHaveBeenCalledTimes(1);

    expect(await runWeeklyDigest(new Date("2027-03-15T11:40:00Z"), d)).toEqual({ status: "already-sent" });
    expect(await runWeeklyDigest(MONDAY_8AM, d, { force: true })).toEqual({ status: "already-sent" });
    expect(d.sendBatch).toHaveBeenCalledTimes(1);
    expect(d.loadData).toHaveBeenCalledTimes(1);
  });

  it("across the fall change, of the 11:00 and 12:00 UTC calls on Monday, November 8, 2027 exactly one sends", async () => {
    const d = deps({
      loadData: vi.fn(async (week) =>
        weekData(week, { events: [], keyDates: [{ date: "2027-11-11", label: "Remembrance Day", isBlackout: false }] }),
      ),
    });
    expect(await runWeeklyDigest(new Date("2027-11-08T11:00:00Z"), d)).toEqual({ status: "not-time" });
    expect(await runWeeklyDigest(new Date("2027-11-08T12:00:00Z"), d)).toMatchObject({ status: "sent" });
    expect(d.sendBatch).toHaveBeenCalledTimes(1);
    expect(d.sendBatch.mock.calls[0][1]).toBe("portal-digest/2027-11-08");
  });

  it("sends one message per non-empty recipient with key portal-digest/2027-03-15 and finishes with sent, failed and skipped", async () => {
    const d = deps({ sendBatch: vi.fn(async () => ({ sent: 1, failed: 1 })) });
    const outcome = await runWeeklyDigest(MONDAY_7AM, d);

    // B is staff and the only event is leadership-only: B's digest is empty.
    expect(d.sendBatch).toHaveBeenCalledTimes(1);
    const [messages, key] = d.sendBatch.mock.calls[0] as unknown as [{ to: string; subject: string }[], string];
    expect(key).toBe("portal-digest/2027-03-15");
    expect(messages.map((m) => m.to)).toEqual(["a@example.com", "c@example.com"]);
    expect(messages[0].subject).toBe("This week at Kingsway: March 15, 2027");
    expect(outcome).toEqual({ status: "sent", sent: 1, failed: 1, skipped: 1 });
    expect(d.finish).toHaveBeenCalledWith("2027-03-15", { sent: 1, failed: 1, skipped: 1 });
    expect(d.claim.mock.invocationCallOrder[0]).toBeLessThan(d.loadData.mock.invocationCallOrder[0]);
    expect(d.sendBatch.mock.invocationCallOrder[0]).toBeLessThan(d.finish.mock.invocationCallOrder[0]);
  });

  it("an all-empty week sends nothing and still finishes with everyone skipped", async () => {
    const d = deps({ loadData: vi.fn(async (week) => weekData(week, { events: [] })) });
    expect(await runWeeklyDigest(MONDAY_7AM, d)).toEqual({ status: "sent", sent: 0, failed: 0, skipped: 3 });
    expect(d.sendBatch).not.toHaveBeenCalled();
    expect(d.finish).toHaveBeenCalledWith("2027-03-15", { sent: 0, failed: 0, skipped: 3 });
  });

  it("a loadData failure returns failed and still never throws", async () => {
    const d = deps({ loadData: vi.fn(async () => Promise.reject(new Error("db down"))) });
    await expect(runWeeklyDigest(MONDAY_7AM, d)).resolves.toEqual({ status: "failed" });
    expect(d.sendBatch).not.toHaveBeenCalled();
    expect(d.finish).not.toHaveBeenCalled();
  });

  it("returns failed without throwing when enabled, claim, recipients or sendBatch throw", async () => {
    const boom = () => {
      throw new Error("boom");
    };
    await expect(runWeeklyDigest(MONDAY_7AM, deps({ enabled: vi.fn(boom) }))).resolves.toEqual({ status: "failed" });
    await expect(runWeeklyDigest(MONDAY_7AM, deps({ claim: vi.fn(async () => boom()) }))).resolves.toEqual({ status: "failed" });
    await expect(runWeeklyDigest(MONDAY_7AM, deps({ recipients: vi.fn(async () => boom()) }))).resolves.toEqual({ status: "failed" });
    await expect(runWeeklyDigest(MONDAY_7AM, deps({ sendBatch: vi.fn(async () => boom()) }))).resolves.toEqual({ status: "failed" });
  });

  it("a finish failure after sending still reports what was sent", async () => {
    const d = deps({ finish: vi.fn(async () => Promise.reject(new Error("db down"))) });
    expect(await runWeeklyDigest(MONDAY_7AM, d)).toEqual({ status: "sent", sent: 2, failed: 0, skipped: 1 });
  });

  describe("test mode (onlyTo)", () => {
    it("sends one message to the onlyTo address with portal-digest-test/<weekStart>, and never claims or finishes", async () => {
      const d = deps({ onlyTo: "c@example.com" });
      const outcome = await runWeeklyDigest(MONDAY_7AM, d);
      expect(outcome).toEqual({ status: "sent", sent: 1, failed: 0, skipped: 0, test: true });
      expect(d.claim).not.toHaveBeenCalled();
      expect(d.finish).not.toHaveBeenCalled();
      expect(d.sendBatch).toHaveBeenCalledTimes(1);
      const [messages, key] = d.sendBatch.mock.calls[0] as unknown as [{ to: string; html: string }[], string];
      expect(key).toBe("portal-digest-test/2027-03-15");
      expect(messages.map((m) => m.to)).toEqual(["c@example.com"]);
      expect(messages[0].html).toContain("Hi C,");
    });

    it("a matching portal person gets their own view, matched without regard to case", async () => {
      // B is staff: the only event is leadership-only, so B's own view is empty.
      const d = deps({ onlyTo: "B@Example.com" });
      expect(await runWeeklyDigest(MONDAY_7AM, d)).toEqual({ status: "sent", sent: 0, failed: 0, skipped: 1, test: true });
      expect(d.sendBatch).not.toHaveBeenCalled();
    });

    it("an address that isn't a portal person gets the leadership view", async () => {
      const d = deps({ onlyTo: "dwayne@example.org" });
      expect(await runWeeklyDigest(MONDAY_7AM, d)).toMatchObject({ status: "sent", sent: 1, test: true });
      const [messages] = d.sendBatch.mock.calls[0] as unknown as [{ to: string; html: string }[], string];
      expect(messages.map((m) => m.to)).toEqual(["dwayne@example.org"]);
      expect(messages[0].html).toContain("Youth Night");
    });

    it("still respects the switch and the clock, and force skips only the clock", async () => {
      expect(await runWeeklyDigest(MONDAY_7AM, deps({ onlyTo: "c@example.com", enabled: vi.fn(() => false) }))).toEqual({ status: "disabled" });
      const d = deps({ onlyTo: "c@example.com" });
      expect(await runWeeklyDigest(MONDAY_8AM, d)).toEqual({ status: "not-time" });
      expect(await runWeeklyDigest(MONDAY_8AM, d, { force: true })).toMatchObject({ status: "sent", test: true });
      expect(d.claim).not.toHaveBeenCalled();
    });

    it("leaves the real week unclaimed, so a run after test mode ends still sends to everyone", async () => {
      const d = deps({ onlyTo: "c@example.com" });
      await runWeeklyDigest(MONDAY_7AM, d);
      const live = { ...d, onlyTo: null };
      expect(await runWeeklyDigest(MONDAY_7AM, live)).toEqual({ status: "sent", sent: 2, failed: 0, skipped: 1 });
      expect(d.sendBatch.mock.calls[1][1]).toBe("portal-digest/2027-03-15");
    });
  });
});

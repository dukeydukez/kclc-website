import { beforeEach, describe, expect, it, vi } from "vitest";

const loadMonthExport = vi.fn();
vi.mock("@/lib/portal/calendar/load", () => ({ loadMonthExport: (...args: unknown[]) => loadMonthExport(...args) }));

const viewStatus = vi.fn();
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewStatus: () => viewStatus() }));

const { GET } = await import("./route");

const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const call = (query: string) => GET(new Request(`https://kclcministries.org/portal/calendar/export/ics${query}`));
const EMPTY = { month: "2027-01", label: "January 2027", weeks: [], events: [], birthdays: [], filterLabels: [] };

describe("GET /portal/calendar/export/ics", () => {
  beforeEach(() => {
    loadMonthExport.mockReset();
    viewStatus.mockReset();
    viewStatus.mockResolvedValue({ kind: "ok", realUid: "me", state: { viewingAs: null } });
  });

  it("downloads the month as a private .ics file named by month", async () => {
    loadMonthExport.mockResolvedValue({ kind: "ok", data: EMPTY });
    const res = await call(`?month=2027-01&ministry=${YOUTH}&team=bogus`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="kclc-calendar-2027-01.ics"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const body = await res.text();
    expect(body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    // The month and the screen's filters reach the read; unknown ones don't.
    expect(loadMonthExport).toHaveBeenCalledWith("2027-01", { ministryId: YOUTH }, expect.any(Date));
  });

  it("sends someone signed out to sign in, then back to that month, tab and filters", async () => {
    viewStatus.mockResolvedValue({ kind: "signed_out" });
    loadMonthExport.mockResolvedValue({ kind: "signed_out" });
    const res = await call("?month=2027-01");
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("https://kclcministries.org/portal/sign-in?next=%2Fportal%2Fcalendar%3Fmonth%3D2027-01");
    const filtered = await call(`?view=agenda&month=2027-01&ministry=${YOUTH}&team=media`);
    const next = new URL(filtered.headers.get("Location") as string).searchParams.get("next");
    expect(next).toBe(`/portal/calendar?view=agenda&month=2027-01&ministry=${YOUTH}&team=media`);
  });

  it("passes the ministry and support-team filters to the read", async () => {
    loadMonthExport.mockResolvedValue({ kind: "ok", data: EMPTY });
    await call(`?month=2027-01&ministry=church-wide&team=events&location=${YOUTH}&status=proposed`);
    expect(loadMonthExport).toHaveBeenCalledWith(
      "2027-01",
      { ministryId: "church-wide", supportTeam: "events", locationId: YOUTH, status: "proposed" },
      expect.any(Date),
    );
  });

  it("is a 403 while viewing as someone, without reading anything", async () => {
    viewStatus.mockResolvedValue({ kind: "ok", realUid: "me", state: { viewingAs: { id: "them", firstName: "Sam" } } });
    const res = await call("?month=2027-01");
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(loadMonthExport).not.toHaveBeenCalled();
  });

  it("is a 404 for a malformed month without reading anything", async () => {
    for (const q of ["?month=2027-13", "?month=junk", "?month=2027-01&month=2027-02"]) {
      const res = await call(q);
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    }
    expect(loadMonthExport).not.toHaveBeenCalled();
  });

  it("uses the current month when none is given", async () => {
    loadMonthExport.mockResolvedValue({ kind: "ok", data: EMPTY });
    await call("");
    expect(loadMonthExport.mock.calls[0][0]).toMatch(/^\d{4}-\d{2}$/);
  });

  it("is a 503 when the read fails", async () => {
    loadMonthExport.mockResolvedValue({ kind: "error" });
    expect((await call("?month=2027-01")).status).toBe(503);
  });
});

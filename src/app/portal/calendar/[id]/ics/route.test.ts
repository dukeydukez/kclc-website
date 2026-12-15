import { beforeEach, describe, expect, it, vi } from "vitest";

const loadCalendarFile = vi.fn();
vi.mock("@/lib/portal/calendar/load", () => ({ loadCalendarFile: (...args: unknown[]) => loadCalendarFile(...args) }));

const { GET } = await import("./route");

const ID = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const call = (id: string) => GET(new Request(`https://kclcministries.org/portal/calendar/${id}/ics`), { params: Promise.resolve({ id }) });

describe("GET /portal/calendar/[id]/ics", () => {
  beforeEach(() => loadCalendarFile.mockReset());

  it("downloads the event as a private .ics file", async () => {
    loadCalendarFile.mockResolvedValue({ kind: "ok", data: { filename: "kclc-youth-night.ics", body: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n" } });
    const res = await call(ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="kclc-youth-night.ics"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toBe("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n");
  });

  it("sends someone signed out to sign in, then back to the event", async () => {
    loadCalendarFile.mockResolvedValue({ kind: "signed_out" });
    const res = await call(ID);
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`https://kclcministries.org/portal/sign-in?next=%2Fportal%2Fcalendar%2F${ID}`);
  });

  it("is a 404 for a bad id without reading anything", async () => {
    const res = await call("not-a-uuid");
    expect(res.status).toBe(404);
    expect(loadCalendarFile).not.toHaveBeenCalled();
  });

  it("is a 404 for an event this person can't see, and 503 when the read fails", async () => {
    loadCalendarFile.mockResolvedValue({ kind: "not_found" });
    expect((await call(ID)).status).toBe(404);
    loadCalendarFile.mockResolvedValue({ kind: "error" });
    expect((await call(ID)).status).toBe(503);
  });
});

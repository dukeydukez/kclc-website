import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const { POST } = await import("./route");

const file = {
  url: "https://abc.public.blob.vercel-storage.com/announcements/2026-12-09/flyer-x1.png",
  pathname: "announcements/2026-12-09/flyer-x1.png",
  name: "flyer.png",
  size: 1000,
  contentType: "image/png",
};

const valid = {
  name: "Odette Fraser",
  email: "odette@example.com",
  ministry: "Youth",
  title: "Winter Retreat",
  description: "A weekend away.",
  nextStep: "Register online",
  startSunday: "2026-12-20",
  endSunday: "2027-01-03",
  placements: ["screens"],
  designChoice: "have",
  designFiles: [file],
  referenceFiles: [],
  audioChoice: "none",
  elapsedMs: 60_000,
};

let ipCounter = 0;
const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/announcements", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${++ipCounter}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  // Thursday 10 Dec 2026, noon Toronto: past Wednesday's cutoff, so earliest is 20 Dec.
  vi.setSystemTime(new Date("2026-12-10T12:00:00-05:00"));
  send.mockReset();
  send.mockResolvedValue({ data: { id: "x" }, error: null });
});
afterEach(() => vi.useRealTimers());

describe("POST /api/announcements", () => {
  it("silently accepts and drops honeypot submissions", async () => {
    const res = await post({ ...valid, website: "spam" });
    expect(res.status).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });

  it("treats a too-fast bot as success but still returns dates", async () => {
    const res = await post({ ...valid, elapsedMs: 500 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, startSunday: "2026-12-20" });
    expect(send).not.toHaveBeenCalled();
  });

  it("never treats a skewed client clock as a bot", async () => {
    expect((await post({ ...valid, elapsedMs: -300_000 })).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("does not spend the rate limit on invalid submissions", async () => {
    const req = (body: unknown) =>
      POST(new Request("http://localhost/api/announcements", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" },
        body: JSON.stringify(body),
      }));
    for (let i = 0; i < 12; i++) await req({ ...valid, placements: [] });
    expect((await req(valid)).status).toBe(200);
  });

  it("rejects files from a different Blob store", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_OurStore123_secret";
    const res = await post(valid); // valid uses abc.public.blob...
    delete process.env.BLOB_READ_WRITE_TOKEN;
    expect(res.status).toBe(400);
  });

  it("rejects malformed JSON and invalid bodies", async () => {
    expect((await post("{not json")).status).toBe(400);
    const res = await post({ ...valid, placements: [] });
    expect(res.status).toBe(400);
    expect((await res.json()).fieldErrors.placements).toBeDefined();
  });

  it("sends the media email and the confirmation", async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, startSunday: "2026-12-20", moved: false });
    expect(send).toHaveBeenCalledTimes(2);
    const [media, confirm] = send.mock.calls.map((c) => c[0]);
    expect(media.to).toEqual(["dholness@kclcministries.org"]);
    expect(media.replyTo).toBe("odette@example.com");
    expect(confirm.to).toEqual(["odette@example.com"]);
    expect(confirm.replyTo).toBe("dholness@kclcministries.org");
  });

  it("moves a late request and shifts the end to keep the run length", async () => {
    const res = await post({ ...valid, startSunday: "2026-12-13", endSunday: "2026-12-27" });
    expect(await res.json()).toMatchObject({ startSunday: "2026-12-20", endSunday: "2027-01-03", moved: true });
    expect(send.mock.calls[0][0].subject).toContain("(moved)");
  });

  it("returns 500 when the media email fails", async () => {
    send.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post(valid)).status).toBe(500);
  });

  it("still succeeds if only the confirmation fails", async () => {
    send
      .mockResolvedValueOnce({ data: { id: "x" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "bad address" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post(valid)).status).toBe(200);
  });
});

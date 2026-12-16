import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const allowFormSubmission = vi.fn();
vi.mock("@/lib/portal/auth/throttle", () => ({ allowFormSubmission }));

const { POST } = await import("./route");

const OLD_TS = () => Date.now() - 60_000;

const validMessage = () => ({
  name: "Odette Fraser",
  email: "odette@example.com",
  message: "Hello there.",
  formType: "message",
  website: "",
  _ts: OLD_TS(),
});

const postJson = (body: unknown) =>
  POST(
    new Request("http://localhost/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

function serviceForm(overrides: Record<string, string> = {}, file?: File): FormData {
  const fields: Record<string, string> = {
    name: "Odette Fraser",
    email: "odette@example.com",
    services: JSON.stringify(["Personal Prayer"]),
    details: "Thursday evenings work best.",
    formType: "service-request",
    website: "",
    _ts: String(OLD_TS()),
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  if (file) form.append("attachment", file, file.name);
  return form;
}

const postForm = (form: FormData) =>
  POST(new Request("http://localhost/api/contact", { method: "POST", body: form }));

const sentEmail = () => send.mock.calls[0][0] as { html: string; to: string[]; replyTo: string; attachments?: unknown[] };

const beehiivCalls = () =>
  vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes("api.beehiiv.com"));

beforeEach(() => {
  allowFormSubmission.mockReset();
  allowFormSubmission.mockResolvedValue("allowed");
  send.mockReset();
  send.mockResolvedValue({ data: { id: "x" }, error: null });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/contact (JSON)", () => {
  it("sends a valid message", async () => {
    const res = await postJson(validMessage());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(sentEmail().replyTo).toBe("odette@example.com");
  });

  it("rejects an oversize name with the usual 400 shape", async () => {
    const res = await postJson({ ...validMessage(), name: "a".repeat(121) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["error"]);
    expect(typeof body.error).toBe("string");
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects an oversize message", async () => {
    const res = await postJson({ ...validMessage(), message: "a".repeat(5001) });
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a bad email", async () => {
    const res = await postJson({ ...validMessage(), email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a missing name with the existing message", async () => {
    const res = await postJson({ ...validMessage(), name: "   " });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Name and email are required." });
  });

  it("rejects services that aren't on the list", async () => {
    const res = await postJson({ ...validMessage(), formType: "service-request", services: ["Free money"] });
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("returns 400 for a body that isn't JSON", async () => {
    const res = await postJson("{not json");
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("escapes HTML in the message, so a <script> is sent as text", async () => {
    const res = await postJson({ ...validMessage(), name: "<b>Eve</b>", message: "<script>alert(1)</script>" });
    expect(res.status).toBe(200);
    const { html } = sentEmail();
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Eve</b>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("silently accepts and drops honeypot submissions, even invalid ones", async () => {
    const res = await postJson({ ...validMessage(), email: "bad", website: "spam" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(send).not.toHaveBeenCalled();
  });

  it("silently drops a too-fast submission", async () => {
    const res = await postJson({ ...validMessage(), _ts: Date.now() - 500 });
    expect(res.status).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("POST /api/contact (multipart)", () => {
  it("sends a valid service request", async () => {
    const res = await postForm(serviceForm());
    expect(res.status).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);
    expect(sentEmail().html).toContain("<li>Personal Prayer</li>");
  });

  it("sends a wedding request with its attached form", async () => {
    const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "wedding.pdf", { type: "application/pdf" });
    const res = await postForm(serviceForm({ services: JSON.stringify(["Wedding Ceremony"]) }, file));
    expect(res.status).toBe(200);
    expect(sentEmail().attachments).toHaveLength(1);
  });

  it("escapes a <script> in the details", async () => {
    const res = await postForm(serviceForm({ details: "<script>alert(1)</script>" }));
    expect(res.status).toBe(200);
    const { html } = sentEmail();
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("rejects malformed services JSON", async () => {
    const res = await postForm(serviceForm({ services: "[not json" }));
    expect(res.status).toBe(400);
    expect(Object.keys(await res.json())).toEqual(["error"]);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects services JSON that isn't a list of known labels", async () => {
    const res = await postForm(serviceForm({ services: JSON.stringify({ a: 1 }) }));
    expect(res.status).toBe(400);
  });

  it("rejects oversize details", async () => {
    const res = await postForm(serviceForm({ details: "a".repeat(5001) }));
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a bad email", async () => {
    const res = await postForm(serviceForm({ email: "nope@" }));
    expect(res.status).toBe(400);
  });

  it("still requires the form for a wedding", async () => {
    const res = await postForm(serviceForm({ services: JSON.stringify(["Wedding Ceremony"]) }));
    expect(res.status).toBe(400);
  });

  it("still rejects an unsupported file type", async () => {
    const file = new File(["x"], "x.html", { type: "text/html" });
    const res = await postForm(serviceForm({}, file));
    expect(res.status).toBe(400);
  });

  it("silently drops a honeypot submission", async () => {
    const res = await postForm(serviceForm({ website: "spam", email: "bad" }));
    expect(res.status).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("POST /api/contact newsletter opt-in", () => {
  it("doesn't subscribe anyone who didn't tick the box", async () => {
    expect((await postJson(validMessage())).status).toBe(200);
    expect((await postForm(serviceForm())).status).toBe(200);
    expect(beehiivCalls()).toHaveLength(0);
    expect(sentEmail().html).not.toMatch(/opted in/i);
  });

  it("doesn't subscribe on an explicit false", async () => {
    await postJson({ ...validMessage(), newsletter: false });
    await postForm(serviceForm({ newsletter: "false" }));
    expect(beehiivCalls()).toHaveLength(0);
  });

  it("subscribes a ticked JSON message and records the consent in the staff email", async () => {
    const res = await postJson({ ...validMessage(), email: "Odette@Example.com ", newsletter: true });
    expect(res.status).toBe(200);
    const calls = beehiivCalls();
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String((calls[0][1] as RequestInit).body))).toMatchObject({
      email: "odette@example.com",
      // Never re-add someone who unsubscribed; new subscribers confirm by email.
      reactivate_existing: false,
      double_opt_override: "on",
    });
    expect(sentEmail().html).toMatch(/opted in to the KCLC newsletter/i);
    expect(sentEmail().html).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it.each(["on", "true"])("subscribes a service request whose box sends %s", async (value) => {
    const res = await postForm(serviceForm({ newsletter: value }));
    expect(res.status).toBe(200);
    expect(beehiivCalls()).toHaveLength(1);
    expect(sentEmail().html).toMatch(/opted in to the KCLC newsletter/i);
  });

  it("doesn't subscribe when the email fails to send", async () => {
    send.mockResolvedValue({ data: null, error: { message: "down" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await postJson({ ...validMessage(), newsletter: true });
    expect(res.status).toBe(500);
    expect(beehiivCalls()).toHaveLength(0);
  });
});

describe("POST /api/contact durable rate limit", () => {
  it("asks the throttle with the contact action and the client IP", async () => {
    await postJson(validMessage());
    expect(allowFormSubmission).toHaveBeenCalledWith("contact", "203.0.113.9");
  });

  it("returns 429 with a friendly message and sends nothing when refused", async () => {
    allowFormSubmission.mockResolvedValue("limited");
    const res = await postJson(validMessage());
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/try again/i);
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses a multipart request too", async () => {
    allowFormSubmission.mockResolvedValue("limited");
    const res = await postForm(serviceForm());
    expect(res.status).toBe(429);
    expect(send).not.toHaveBeenCalled();
  });

  it("returns 503 with a 'couldn't send' message, still sending nothing, when the check can't run", async () => {
    allowFormSubmission.mockResolvedValue("unavailable");
    const res = await postJson(validMessage());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: "We couldn't send that right now. Please try again in a few minutes.",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("gives bots their quiet success without touching the throttle", async () => {
    await postJson({ ...validMessage(), website: "spam" });
    await postJson({ ...validMessage(), _ts: Date.now() - 500 });
    await postForm(serviceForm({ website: "spam" }));
    expect(allowFormSubmission).not.toHaveBeenCalled();
  });

  it("doesn't count submissions that fail validation", async () => {
    await postJson({ ...validMessage(), email: "bad" });
    expect(allowFormSubmission).not.toHaveBeenCalled();
  });
});

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];
const DOCX = [0x50, 0x4b, 0x03, 0x04, 0x14, 0x00];
const OLE_DOC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("POST /api/contact attachment checks", () => {
  const attach = (name: string, type: string, bytes: number[] = PDF) =>
    postForm(
      serviceForm({ services: JSON.stringify(["Wedding Ceremony"]) }, new File([new Uint8Array(bytes)], name, { type })),
    );
  const sentAttachment = () => sentEmail().attachments?.[0] as { filename: string; content: Buffer };

  it.each([
    ["form.pdf", "application/pdf", PDF, "attachment.pdf"],
    ["form.DOCX", DOCX_TYPE, DOCX, "attachment.docx"],
    ["form.jpg", "image/jpeg", JPG, "attachment.jpg"],
    ["form.jpeg", "image/jpeg", JPG, "attachment.jpeg"],
    ["form.png", "image/png", PNG, "attachment.png"],
  ])("accepts %s and forwards it under a generated name", async (name, type, bytes, forwarded) => {
    const res = await attach(name, type, bytes);
    expect(res.status).toBe(200);
    expect(sentEmail().attachments).toHaveLength(1);
    expect(sentAttachment().filename).toBe(forwarded);
    expect([...sentAttachment().content]).toEqual(bytes);
  });

  // A file with no type (Windows often has none) reaches the server as
  // application/octet-stream: browsers and undici label an empty type that way.
  it.each(["", "application/octet-stream"])(
    "accepts a missing MIME type (%j) when the extension and bytes agree",
    async (type) => {
      const res = await attach("wedding.pdf", type, PDF);
      expect(res.status).toBe(200);
      expect(sentAttachment().filename).toBe("attachment.pdf");
    },
  );

  it("rejects an empty MIME type when the bytes don't match the extension", async () => {
    const res = await attach("wedding.pdf", "", PNG);
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a file whose bytes don't match its extension, whatever type it claims", async () => {
    for (const [name, type, bytes] of [
      ["wedding.pdf", "application/pdf", [0x4d, 0x5a, 0x90, 0x00]],
      ["photo.png", "image/png", JPG],
      ["form.docx", DOCX_TYPE, PDF],
      ["form.jpg", "image/jpeg", [0xff, 0xd8]],
    ] as const) {
      expect((await attach(name, type, [...bytes])).status).toBe(400);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a present MIME type that isn't on the list, even with good bytes", async () => {
    expect((await attach("wedding.pdf", "text/html", PDF)).status).toBe(400);
    expect((await attach("wedding.pdf", "application/x-msdownload", PDF)).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a listed MIME type that doesn't fit the extension", async () => {
    expect((await attach("wedding.pdf", "image/png", PDF)).status).toBe(400);
  });

  it("rejects legacy .doc files (macro risk)", async () => {
    const res = await attach("form.doc", "application/msword", OLE_DOC);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      "Unsupported file type. Please upload a PDF, a Word document (.docx), or a JPG or PNG image.",
    );
  });

  it("rejects an allowed MIME type with the wrong extension", async () => {
    const res = await attach("wedding.exe", "application/pdf");
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a file with no extension", async () => {
    expect((await attach("wedding", "application/pdf")).status).toBe(400);
  });

  it("puts the original name in the email body only: escaped, stripped of control and bidi characters, cut to 100", async () => {
    const res = await attach("<b>x</b>\u202Efdp.exe\u0007" + "a".repeat(200) + ".pdf", "application/pdf");
    expect(res.status).toBe(200);
    const { html } = sentEmail();
    expect(sentAttachment().filename).toBe("attachment.pdf");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;fdp.exe");
    expect(html).not.toContain("<b>x</b>");
    expect(html).not.toContain("\u202E");
    expect(html).not.toContain("\u0007");
    const shown = /Attached form:<\/strong> (.*?) \(sent as/.exec(html)?.[1] ?? "";
    expect(shown.replace(/&[a-z]+;/g, "_").length).toBeLessThanOrEqual(100);
  });
});

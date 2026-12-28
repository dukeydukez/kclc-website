import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Not viewing: the service-role guard allows. (view-as/service-role.test.ts covers the refusals.)
vi.mock("@/lib/portal/view-as/viewer", () => ({ serviceRoleRefusal: async () => null }));

const SENDER = "11111111-1111-4111-8111-111111111111";
const RECIPIENT = "22222222-2222-4222-8222-222222222222";

const rpc = vi.fn();
let caller: { uid: string; admin: boolean; leadership: boolean; supabase: unknown } | null;
const supabase = { schema: () => ({ rpc: (fn: string, args: unknown) => rpc(fn, args) }) };

vi.mock("../calendar/session", async () => {
  const real = await vi.importActual<typeof import("../calendar/session")>("../calendar/session");
  return { ...real, calendarCaller: async () => caller };
});

type Read = { table: string; columns: string; ids: unknown };
const reads: Read[] = [];
let people: { data: unknown; error: unknown };
function from(table: string) {
  const read: Read = { table, columns: "", ids: null };
  reads.push(read);
  const chain = {
    select(columns: string) {
      read.columns = columns;
      return chain;
    },
    in(_col: string, ids: unknown) {
      read.ids = ids;
      return chain;
    },
    then: (resolve: (v: unknown) => unknown) => resolve(people),
  };
  return chain;
}
const createPortalAdminClient = vi.fn(() => ({ from }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const sendPortalEmail = vi.fn();
vi.mock("../email/send", () => ({ sendPortalEmail }));

const { contactPerson } = await import("./actions");
const { CONTACT_LIMIT_MESSAGE } = await import("./schema");

const message = "Hi Ada, could the youth team help set up on Sunday?";
const input = { toProfileId: RECIPIENT, message };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  caller = { uid: SENDER, admin: false, leadership: false, supabase };
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  reads.length = 0;
  people = {
    data: [
      { id: SENDER, full_name: "Bo Chen", email: "bo@kclc.test", church_role: "leadership" },
      { id: RECIPIENT, full_name: "Ada Nwosu", email: "ada.private@kclc.test" },
    ],
    error: null,
  };
  createPortalAdminClient.mockClear();
  sendPortalEmail.mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("contactPerson", () => {
  it("message over 1,000 chars rejected", async () => {
    const out = await contactPerson({ toProfileId: RECIPIENT, message: "a".repeat(1001) });
    expect(out.ok).toBe(false);
    expect(out).toMatchObject({ fieldErrors: { message: expect.stringMatching(/1,000/) } });
    expect(rpc).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("accepts exactly 1,000 characters and counts after trimming", async () => {
    expect((await contactPerson({ toProfileId: RECIPIENT, message: "a".repeat(1000) })).ok).toBe(true);
    const short = await contactPerson({ toProfileId: RECIPIENT, message: "   short    " });
    expect(short).toMatchObject({ ok: false, fieldErrors: { message: expect.stringMatching(/10/) } });
  });

  it("rejects a recipient that isn't a uuid without touching the database", async () => {
    const out = await contactPerson({ toProfileId: "ada@kclc.test", message });
    expect(out.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("asks a signed-out person to sign in", async () => {
    caller = null;
    expect(await contactPerson(input)).toMatchObject({ ok: false, error: expect.stringMatching(/Sign in/) });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("records the contact as the caller, then emails the recipient with reply-to set to the sender", async () => {
    const out = await contactPerson(input);
    expect(out).toEqual({ ok: true, message: "Message sent. Their reply will come to your email." });
    expect(rpc).toHaveBeenCalledWith("record_contact", { p_to: RECIPIENT });
    expect(reads).toEqual([{ table: "profiles", columns: "id, full_name, email, church_role", ids: [SENDER, RECIPIENT] }]);
    expect(sendPortalEmail).toHaveBeenCalledTimes(1);
    const sent = sendPortalEmail.mock.calls[0][0];
    expect(sent.to).toBe("ada.private@kclc.test");
    expect(sent.replyTo).toBe("bo@kclc.test");
    expect(sent.subject).toContain("Bo Chen (Leadership)");
    expect(sent.text).toContain(message);
  });

  it("never returns the recipient's address to the sender", async () => {
    const out = await contactPerson(input);
    expect(JSON.stringify(out)).not.toContain("ada.private");
    sendPortalEmail.mockResolvedValue(false);
    expect(JSON.stringify(await contactPerson(input))).not.toContain("ada.private");
  });

  it("never reads with the admin client or sends when record_contact says no", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const out = await contactPerson(input);
    expect(out).toEqual({ ok: false, error: CONTACT_LIMIT_MESSAGE });
    expect(CONTACT_LIMIT_MESSAGE).toBe(
      "You’ve reached the limit of 5 messages an hour, or this person can’t be contacted. Try again later.",
    );
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("never reads with the admin client when record_contact errors", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    const out = await contactPerson(input);
    expect(out.ok).toBe(false);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("escapes the message in HTML and keeps CRLF out of the subject", async () => {
    people = {
      data: [
        { id: SENDER, full_name: "Bo\r\nBcc: evil@x.test", email: "bo@kclc.test" },
        { id: RECIPIENT, full_name: "Ada Nwosu", email: "ada.private@kclc.test" },
      ],
      error: null,
    };
    await contactPerson({ toProfileId: RECIPIENT, message: "<script>alert(1)</script> see you\nSunday" });
    const sent = sendPortalEmail.mock.calls[0][0];
    expect(sent.subject).not.toMatch(/[\r\n]/);
    expect(sent.html).not.toContain("<script>");
    expect(sent.html).toContain("&lt;script&gt;");
    expect(sent.html).toContain("see you<br>Sunday");
  });

  it("tells the sender when the email didn't go out, and logs it", async () => {
    sendPortalEmail.mockResolvedValue(false);
    const out = await contactPerson(input);
    expect(out).toEqual({ ok: false, error: "Your message didn’t go out. Please try again later." });
    expect(console.error).toHaveBeenCalled();
  });

  it("doesn't send when either address can't be read", async () => {
    people = { data: [{ id: SENDER, full_name: "Bo Chen", email: "bo@kclc.test", church_role: "leadership" }], error: null };
    expect((await contactPerson(input)).ok).toBe(false);
    people = { data: null, error: { code: "500" } };
    expect((await contactPerson(input)).ok).toBe(false);
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });
});

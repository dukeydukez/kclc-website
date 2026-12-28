// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn();
vi.mock("@/lib/portal/auth/actions", () => ({ signOut }));
const goTo = vi.fn();
vi.mock("./view-as/reload", () => ({ goTo: (href: string) => goTo(href), reloadPage: vi.fn() }));

const { SignOutButton } = await import("./SignOutButton");
const { ViewAsProvider } = await import("./view-as/ViewAsContext");
const { CELINE_BANNER } = await import("./view-as/fixtures");
const { VIEW_AS_EXIT_ROUTE } = await import("@/lib/portal/access");
const { OPTED_IN_KEY, PUSH_CHANGED_EVENT } = await import("./push/browser");
const { TEST_ENDPOINT, TEST_KEYS, restorePushBrowser, stubPushBrowser } = await import("./push/testing");

const M = "22222222-2222-4222-8222-222222222222";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  restorePushBrowser();
});

describe("SignOutButton", () => {
  it("clears every plan copy kept on this device when someone signs out, and nothing else", () => {
    localStorage.setItem(`kclc-plan-draft:u1:${M}`, "{}");
    localStorage.setItem(`kclc-plan-draft:${M}`, "{}");
    localStorage.setItem("kclc-other", "keep");
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(localStorage.getItem(`kclc-plan-draft:u1:${M}`)).toBeNull();
    expect(localStorage.getItem(`kclc-plan-draft:${M}`)).toBeNull();
    expect(localStorage.getItem("kclc-other")).toBe("keep");
  });

  it("clears nothing in a preview", () => {
    localStorage.setItem(`kclc-plan-draft:u1:${M}`, "{}");
    render(<SignOutButton preview />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(localStorage.getItem(`kclc-plan-draft:u1:${M}`)).toBe("{}");
  });
});

describe("SignOutButton tap target", () => {
  it("is at least 44 px tall on pages outside the shell", () => {
    render(<SignOutButton />);
    expect(screen.getByRole("button", { name: "Sign out" }).className).toMatch(/\bmin-h-11\b/);
  });
});

describe("SignOutButton and alerts", () => {
  const field = (name: string) => document.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`);

  it("fills all three hidden push fields from this device's subscription", async () => {
    stubPushBrowser({ permission: "granted", subscribed: true });
    render(<SignOutButton />);
    await waitFor(() => expect(field("push_endpoint")?.value).toBe(TEST_ENDPOINT));
    expect(field("push_p256dh")?.value).toBe(TEST_KEYS.p256dh);
    expect(field("push_auth")?.value).toBe(TEST_KEYS.auth);
  });

  it("on submit unsubscribes, clears the badge and the opt-in flag", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    const live = env.state.subscription;
    localStorage.setItem(OPTED_IN_KEY, "1");
    render(<SignOutButton />);
    await waitFor(() => expect(field("push_endpoint")?.value).toBe(TEST_ENDPOINT));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(live?.unsubscribe).toHaveBeenCalled());
    expect(env.clearAppBadge).toHaveBeenCalled();
    expect(localStorage.getItem(OPTED_IN_KEY)).toBeNull();
  });

  it("picks up alerts turned on after it mounted, then forgets and unsubscribes on submit", async () => {
    const env = stubPushBrowser({ permission: "granted" });
    render(<SignOutButton />);
    await waitFor(() => expect(env.getSubscription).toHaveBeenCalled());
    expect(field("push_endpoint")?.value).toBe("");
    // Turned on from Home or Account in the same visit: the hook announces the change.
    env.state.subscription = env.created;
    act(() => {
      window.dispatchEvent(new Event(PUSH_CHANGED_EVENT));
    });
    await waitFor(() => expect(field("push_endpoint")?.value).toBe(TEST_ENDPOINT));
    expect(field("push_p256dh")?.value).toBe(TEST_KEYS.p256dh);
    expect(field("push_auth")?.value).toBe(TEST_KEYS.auth);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(env.created.unsubscribe).toHaveBeenCalled());
  });

  it("empties the fields again when alerts are turned off in the same visit", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    render(<SignOutButton />);
    await waitFor(() => expect(field("push_endpoint")?.value).toBe(TEST_ENDPOINT));
    env.state.subscription = null;
    act(() => {
      window.dispatchEvent(new Event(PUSH_CHANGED_EVENT));
    });
    await waitFor(() => expect(field("push_endpoint")?.value).toBe(""));
  });

  it("leaves the fields empty with no subscription", async () => {
    const env = stubPushBrowser({ permission: "granted" });
    render(<SignOutButton />);
    await waitFor(() => expect(env.getSubscription).toHaveBeenCalled());
    expect(field("push_endpoint")?.value ?? "").toBe("");
  });

  it("no service worker: no throw, the submit proceeds", () => {
    Reflect.deleteProperty(navigator, "serviceWorker");
    expect(() => render(<SignOutButton />)).not.toThrow();
    const form = screen.getByRole("button", { name: "Sign out" }).closest("form");
    const submitted = vi.fn((e: Event) => e.preventDefault());
    form?.addEventListener("submit", submitted);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(submitted).toHaveBeenCalled();
  });

  it("a preview reads nothing from the browser", async () => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    render(<SignOutButton preview />);
    await new Promise((r) => setTimeout(r, 10));
    expect(env.getRegistration).not.toHaveBeenCalled();
  });
});

describe("SignOutButton while viewing as someone", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    signOut.mockClear();
    goTo.mockClear();
  });

  const viewing = () =>
    render(
      <ViewAsProvider value={CELINE_BANNER}>
        <SignOutButton />
      </ViewAsProvider>,
    );
  const ok = () => new Response(JSON.stringify({ next: "/portal/sign-in" }), { status: 200 });

  it("sign out while viewing posts sign_out to the exit route, then loads next, never the signOut action", async () => {
    let answer: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem(`kclc-plan-draft:u1:${M}`, "{}");
    viewing();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      VIEW_AS_EXIT_ROUTE,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "sign_out" }) }),
    );
    expect(goTo).not.toHaveBeenCalled();
    await act(async () => answer(ok()));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/portal/sign-in"));
    expect(signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem(`kclc-plan-draft:u1:${M}`)).toBeNull();
  });

  it("sends this device’s alert subscription with the sign-out", async () => {
    stubPushBrowser({ permission: "granted", subscribed: true });
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    viewing();
    await waitFor(() => expect(document.querySelector<HTMLInputElement>('input[name="push_endpoint"]')?.value).toBe(TEST_ENDPOINT));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(goTo).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      VIEW_AS_EXIT_ROUTE,
      expect.objectContaining({ body: JSON.stringify({ reason: "sign_out", device: { endpoint: TEST_ENDPOINT, keys: TEST_KEYS } }) }),
    );
  });

  it("when the request fails, says so, stays put and leaves the button usable", async () => {
    const fetchMock = vi.fn(async (): Promise<Response> => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetchMock);
    viewing();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "We couldn’t sign you out. Check your connection and try again.");
    expect(goTo).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    // Another try goes out again.
    fetchMock.mockImplementation(async () => ok());
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/portal/sign-in"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("an error answer counts as a failure too", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "forbidden" }), { status: 403 })));
    viewing();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("ignores a second tap while the first is on its way", async () => {
    let answer: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    viewing();
    const button = screen.getByRole("button", { name: "Sign out" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => answer(ok()));
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("guard: not viewing, Sign out posts nothing to the exit route", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

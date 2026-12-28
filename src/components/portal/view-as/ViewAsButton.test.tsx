// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CELINE_BANNER, CELINE_ID } from "./fixtures";
import { FakeChannel, restoreBroadcastChannel, stubBroadcastChannel } from "./testing";

const startViewAs = vi.fn();
vi.mock("@/lib/portal/view-as/actions", () => ({ startViewAs: (id: string) => startViewAs(id) }));
const goTo = vi.fn();
const reloadPage = vi.fn();
vi.mock("./reload", () => ({ goTo: (href: string) => goTo(href), reloadPage: () => reloadPage() }));

const { ViewAsButton } = await import("./ViewAsButton");
const { ViewAsProvider } = await import("./ViewAsContext");
const { VIEW_AS_CHANNEL, listenForViewChanges } = await import("./broadcast");

beforeEach(() => {
  vi.clearAllMocks();
  stubBroadcastChannel();
  startViewAs.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  restoreBroadcastChannel();
});

const start = () => {
  render(<ViewAsButton personId={CELINE_ID} name="Celine Robinson" />);
  fireEvent.click(screen.getByRole("button", { name: "View as Celine Robinson" }));
};

describe("ViewAsButton", () => {
  it("asks first, then starts and loads /portal in full", async () => {
    start();
    expect(startViewAs).not.toHaveBeenCalled();
    expect(screen.getByText(/See the portal as Celine R\., read-only, for 30 minutes\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/portal"));
    expect(startViewAs).toHaveBeenCalledWith(CELINE_ID);
  });

  it("a successful start tells the other open tabs", async () => {
    start();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(goTo).toHaveBeenCalled());
    expect(FakeChannel.posted).toEqual([{ name: VIEW_AS_CHANNEL, data: "started" }]);
  });

  it("shows a refusal and stays put", async () => {
    startViewAs.mockResolvedValue({ ok: false, error: "Only a Super Admin can view as someone." });
    start();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("Only a Super Admin can view as someone.")).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    expect(FakeChannel.posted).toEqual([]);
  });

  it("shows a try-again when the action throws, and stays put", async () => {
    startViewAs.mockRejectedValue(new Error("network"));
    start();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("We couldn’t start viewing as them. Please try again.")).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    expect(FakeChannel.posted).toEqual([]);
  });

  it("names a person with a blank stored name as this person", () => {
    render(<ViewAsButton personId={CELINE_ID} name="  " />);
    expect(screen.getByRole("button", { name: "View as this person" })).toBeTruthy();
  });

  it("Cancel goes back without starting", () => {
    start();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(startViewAs).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "View as Celine Robinson" })).toBeTruthy();
  });

  it("is 44 px tall", () => {
    render(<ViewAsButton personId={CELINE_ID} name="Celine Robinson" />);
    expect(screen.getByRole("button", { name: "View as Celine Robinson" }).className).toMatch(/\bmin-h-11\b/);
  });

  it("is not offered while already viewing as someone", () => {
    render(
      <ViewAsProvider value={CELINE_BANNER}>
        <ViewAsButton personId={CELINE_ID} name="Celine Robinson" />
      </ViewAsProvider>,
    );
    expect(screen.queryByRole("button", { name: /View as/ })).toBeNull();
  });
});

describe("view-as broadcast", () => {
  it("receiving a message from another tab calls back", () => {
    const heard = vi.fn();
    const stop = listenForViewChanges(heard);
    FakeChannel.fromAnotherTab(VIEW_AS_CHANNEL, "ended");
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    FakeChannel.fromAnotherTab(VIEW_AS_CHANNEL, "started");
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("ignores anything that isn’t a view change", () => {
    const heard = vi.fn();
    const stop = listenForViewChanges(heard);
    FakeChannel.fromAnotherTab(VIEW_AS_CHANNEL, { evil: true });
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it("does nothing without BroadcastChannel", () => {
    Reflect.deleteProperty(globalThis, "BroadcastChannel");
    const stop = listenForViewChanges(vi.fn());
    expect(() => stop()).not.toThrow();
  });

  it("shows the hint above the button and hides it while the confirm row is open", () => {
    const hint = "See the portal as they do, read-only, for up to 30 minutes.";
    render(<ViewAsButton personId={CELINE_ID} name="Celine Robinson" hint={hint} />);
    expect(screen.getByText(hint)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View as Celine Robinson" }));
    expect(screen.queryByText(hint)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(hint)).toBeTruthy();
  });
});

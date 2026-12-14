// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { summarize } from "@/lib/portal/forum/reactions";

const setReaction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/forum/actions", () => ({ setReaction }));

const { ReactionBar, HAND_TONE_KEY } = await import("./ReactionBar");

const THREAD = "00000000-0000-4000-8000-000000000701";
const REPLY = "00000000-0000-4000-8000-000000000702";
const THUMBS = "\u{1F44D}";
const HEART = "❤️";
const PRAY = "\u{1F64F}";
const MEDIUM = "\u{1F3FD}";
const DARK = "\u{1F3FF}";

const summary = summarize(
  [
    { emoji: THUMBS, skin_tone: DARK, user_id: "me" },
    { emoji: THUMBS, skin_tone: null, user_id: "x" },
    { emoji: HEART, skin_tone: null, user_id: "x" },
  ],
  "me",
);

beforeEach(() => {
  window.localStorage.clear();
  setReaction.mockReset();
  setReaction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

const bar = (label = "Reactions to the post") => screen.getByRole("group", { name: label });

describe("ReactionBar", () => {
  it("shows all five with counts, accessible names and the viewer's own pressed", () => {
    render(<ReactionBar threadId={THREAD} summary={summary} label="Reactions to the post" />);
    const buttons = within(bar()).getAllByRole("button", { name: /^React with/ });
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "React with heart (1)",
      "React with praying hands (0)",
      "React with thumbs up (2)",
      "React with raised hands (0)",
      "React with laughing (0)",
    ]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "true", "false", "false"]);
    for (const b of buttons) {
      expect(b.className).toMatch(/\bmin-h-11\b/);
      expect(b.className).toMatch(/\bmin-w-11\b/);
      expect(b.className).not.toMatch(/transition-all/);
    }
  });

  it("toggles on with the viewer's hand colour, optimistically", async () => {
    let finish: (v: unknown) => void = () => {};
    setReaction.mockReturnValue(new Promise((r) => (finish = r)));
    window.localStorage.setItem(HAND_TONE_KEY, MEDIUM);
    render(<ReactionBar threadId={THREAD} replyId={REPLY} summary={summary} label="Reactions to the post" />);
    fireEvent.click(screen.getByRole("button", { name: "React with praying hands (0)" }));
    expect(setReaction).toHaveBeenCalledWith({ threadId: THREAD, replyId: REPLY, emoji: PRAY, skinTone: MEDIUM, on: true });
    const pressed = await screen.findByRole("button", { name: "React with praying hands (1)" });
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    await act(async () => finish({ ok: true }));
  });

  it("toggles off a reaction the viewer already has, and never sends a tone for heart", () => {
    window.localStorage.setItem(HAND_TONE_KEY, DARK);
    render(<ReactionBar threadId={THREAD} summary={summary} label="Reactions to the post" />);
    fireEvent.click(screen.getByRole("button", { name: "React with thumbs up (2)" }));
    expect(setReaction).toHaveBeenLastCalledWith({ threadId: THREAD, replyId: undefined, emoji: THUMBS, skinTone: DARK, on: false });
    fireEvent.click(screen.getByRole("button", { name: "React with heart (1)" }));
    expect(setReaction).toHaveBeenLastCalledWith({ threadId: THREAD, replyId: undefined, emoji: HEART, skinTone: null, on: true });
  });

  it("shows the error when the server refuses", async () => {
    setReaction.mockResolvedValue({ ok: false, error: "You can’t react to this post." });
    render(<ReactionBar threadId={THREAD} summary={summary} label="Reactions to the post" />);
    fireEvent.click(screen.getByRole("button", { name: "React with heart (1)" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You can’t react to this post.");
  });

  it("draws hands in default yellow until a colour is chosen", () => {
    render(<ReactionBar threadId={THREAD} summary={summary} label="Reactions to the post" />);
    expect(screen.getByRole("button", { name: "React with thumbs up (2)" }).textContent).toContain(THUMBS);
    expect(screen.getByRole("button", { name: "React with thumbs up (2)" }).textContent).not.toMatch(/[\u{1F3FB}-\u{1F3FF}]/u);
    expect(screen.getByRole("button", { name: "React with heart (1)" }).textContent).toContain(HEART);
  });

  it("the hand colour picker opens from a small toggle, remembers the choice, and recolours every bar", async () => {
    render(
      <>
        <ReactionBar threadId={THREAD} summary={summary} label="Reactions to the post" />
        <ReactionBar threadId={THREAD} replyId={REPLY} summary={summary} label="Reactions to the reply" />
      </>,
    );
    const toggle = within(bar()).getByRole("button", { name: "Hand colour: Default" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(within(bar()).queryByRole("radiogroup")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const group = within(bar()).getByRole("radiogroup", { name: "Hand colour" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-label") ?? r.closest("label")?.textContent)).toHaveLength(6);
    for (const name of ["Default", "Light", "Medium-light", "Medium", "Medium-dark", "Dark"]) {
      expect(within(group).getByRole("radio", { name })).toBeTruthy();
    }
    expect((within(group).getByRole("radio", { name: "Default" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(group).getByRole("radio", { name: "Medium" }));
    expect(window.localStorage.getItem(HAND_TONE_KEY)).toBe(MEDIUM);
    await waitFor(() => expect(toggle.getAttribute("aria-label")).toBe("Hand colour: Medium"));
    expect(within(bar("Reactions to the reply")).getByRole("button", { name: "Hand colour: Medium" })).toBeTruthy();
    await waitFor(() =>
      expect(within(bar("Reactions to the reply")).getByRole("button", { name: "React with praying hands (0)" }).textContent).toContain(
        `${PRAY}${MEDIUM}`,
      ),
    );
    // Accessible names stay on the base reaction.
    expect(within(bar()).getByRole("button", { name: "React with thumbs up (2)" }).textContent).toContain(`${THUMBS}${MEDIUM}`);
    expect(within(bar()).getByRole("button", { name: "React with heart (1)" }).textContent).toContain(HEART);
    fireEvent.click(within(group).getByRole("radio", { name: "Default" }));
    expect(window.localStorage.getItem(HAND_TONE_KEY)).toBeNull();
  });

  it("ignores a stored value that isn't one of the five tones", () => {
    window.localStorage.setItem(HAND_TONE_KEY, "purple");
    render(<ReactionBar threadId={THREAD} summary={summary} label="Reactions to the post" />);
    expect(screen.getByRole("button", { name: "React with thumbs up (2)" }).textContent).not.toContain("purple");
  });

  it("is inert in the preview", () => {
    render(<ReactionBar threadId={THREAD} summary={summary} label="Reactions to the post" inert />);
    fireEvent.click(screen.getByRole("button", { name: "React with heart (1)" }));
    expect(setReaction).not.toHaveBeenCalled();
  });
});

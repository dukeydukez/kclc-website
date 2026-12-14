// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContactResult } from "@/lib/portal/directory/actions";

const contactPerson = vi.fn();
vi.mock("@/lib/portal/directory/actions", () => ({
  contactPerson: (...a: unknown[]) => contactPerson(...a),
}));

const { ContactDialog } = await import("./ContactDialog");

// jsdom has no modal dialog behaviour: open and close toggle the attribute and
// close fires the "close" event, as a browser would.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

const ANA = { id: "11111111-1111-4111-8111-111111111111", name: "Ana Brown" };
const BEN = { id: "22222222-2222-4222-8222-222222222222", name: "Ben Clarke" };
const MESSAGE = "Could we meet after service on Sunday to plan the food drive?";

function Harness({ target, onClose }: { target: typeof ANA | null; onClose: () => void }) {
  return <ContactDialog target={target} returnFocus={createRef<HTMLElement>()} onClose={onClose} />;
}

function box() {
  return screen.getByLabelText("Your message", { selector: "textarea" }) as HTMLTextAreaElement;
}

function dialog() {
  return document.querySelector("dialog") as HTMLDialogElement;
}

afterEach(cleanup);
beforeEach(() => contactPerson.mockReset());

describe("ContactDialog", () => {
  it("centres over an opaque, blurred backdrop so the page behind doesn’t read", () => {
    render(<Harness target={ANA} onClose={vi.fn()} />);
    const cls = (document.querySelector("dialog") as HTMLDialogElement).className;
    expect(cls).toMatch(/\bm-auto\b/);
    expect(cls).toMatch(/backdrop:bg-navy\/90/);
    expect(cls).toMatch(/backdrop:backdrop-blur-sm/);
    expect(cls).toMatch(/max-h-\[calc\(100dvh-2rem\)\]/);
  });

  it("clears the message and the counter when it closes", () => {
    const onClose = vi.fn();
    const view = render(<Harness target={ANA} onClose={onClose} />);
    fireEvent.change(box(), { target: { value: MESSAGE } });
    expect(screen.getByText(new RegExp(`${MESSAGE.length} used`))).toBeTruthy();

    act(() => dialog().close());
    view.rerender(<Harness target={null} onClose={onClose} />);
    view.rerender(<Harness target={BEN} onClose={onClose} />);

    expect(box().value).toBe("");
    expect(screen.getByText(/\b0 used/)).toBeTruthy();
  });

  it("drops a reply that lands after the dialog moved on to someone else", async () => {
    let resolve: (r: ContactResult) => void = () => {};
    contactPerson.mockReturnValue(new Promise<ContactResult>((r) => (resolve = r)));
    const onClose = vi.fn();
    const view = render(<Harness target={ANA} onClose={onClose} />);
    fireEvent.change(box(), { target: { value: MESSAGE } });
    fireEvent.submit(box().closest("form") as HTMLFormElement);
    expect(contactPerson).toHaveBeenCalledTimes(1);

    act(() => dialog().close());
    view.rerender(<Harness target={null} onClose={onClose} />);
    view.rerender(<Harness target={BEN} onClose={onClose} />);
    await act(async () => resolve({ ok: true, message: "Message sent. Their reply will come to your email." }));

    expect(screen.queryByText(/Message sent/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box()).toBeTruthy();
  });

  it("moves focus to the Done button once the message is sent", async () => {
    contactPerson.mockResolvedValue({ ok: true, message: "Message sent. Their reply will come to your email." });
    render(<Harness target={ANA} onClose={vi.fn()} />);
    fireEvent.change(box(), { target: { value: MESSAGE } });
    await act(async () => {
      fireEvent.submit(box().closest("form") as HTMLFormElement);
    });

    const done = await screen.findByRole("button", { name: "Done" });
    expect(document.activeElement).toBe(done);
  });
});

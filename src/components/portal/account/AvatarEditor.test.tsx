// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AVATAR_COPY } from "@/lib/portal/avatars/copy";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const actions = {
  beginOwnAvatarUpload: vi.fn(),
  saveOwnAvatar: vi.fn(),
  removeOwnAvatar: vi.fn(),
  beginAdminAvatarUpload: vi.fn(),
  saveAdminAvatar: vi.fn(),
  removeAdminAvatar: vi.fn(),
};
vi.mock("@/lib/portal/avatars/actions", () => actions);

const decodeForCrop = vi.fn();
const encodeAvatar = vi.fn();
vi.mock("@/lib/portal/avatars/encode", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal/avatars/encode")>()),
  decodeForCrop: (f: File) => decodeForCrop(f),
  encodeAvatar: (b: unknown, box: unknown) => encodeAvatar(b, box),
}));

const uploadToSignedUrl = vi.fn();
const storageFrom = vi.fn(() => ({ uploadToSignedUrl }));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: () => ({ storage: { from: storageFrom } }) }));

const { AvatarEditor } = await import("./AvatarEditor");

// jsdom has no modal dialog behaviour, no canvas and no object URLs.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = vi.fn();
  // jsdom has no PointerEvent, so pointer coordinates would be dropped.
  if (!("PointerEvent" in window)) {
    class TestPointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    Object.assign(window, { PointerEvent: TestPointerEvent });
  }
});

const OTHER = "33333333-3333-4333-8333-333333333333";
const PATH = "11111111-1111-4111-8111-111111111111/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp";
const BLOB = new Blob(["img"], { type: "image/webp" });
let bitmap: { width: number; height: number; close: ReturnType<typeof vi.fn> };

const photo = (type = "image/jpeg", size = 2000) => {
  const f = new File(["x"], "me.jpg", { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};

async function pick(file = photo()) {
  const input = screen.getByLabelText("Choose a photo") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    fireEvent.change(input);
  });
}

/** The save and remove message; the broken-picture note under the circle is a second status region. */
const messageRegion = () => screen.getAllByRole("status").find((r) => !r.id.endsWith("-picture-note")) as HTMLElement;

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

const dialog = () => document.querySelector("dialog") as HTMLDialogElement;

beforeEach(() => {
  vi.clearAllMocks();
  bitmap = { width: 4000, height: 3000, close: vi.fn() };
  decodeForCrop.mockResolvedValue(bitmap);
  encodeAvatar.mockResolvedValue({ blob: BLOB, ext: "webp" });
  uploadToSignedUrl.mockResolvedValue({ data: {}, error: null });
  actions.beginOwnAvatarUpload.mockResolvedValue({ ok: true, path: PATH, token: "tok" });
  actions.saveOwnAvatar.mockResolvedValue({ ok: true });
  actions.removeOwnAvatar.mockResolvedValue({ ok: true });
  actions.beginAdminAvatarUpload.mockResolvedValue({ ok: true, path: PATH, token: "tok" });
  actions.saveAdminAvatar.mockResolvedValue({ ok: true });
  actions.removeAdminAvatar.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe("AvatarEditor", () => {
  it("shows the unsupported-format copy when the photo won't decode, and uploads nothing", async () => {
    decodeForCrop.mockResolvedValue(null);
    render(<AvatarEditor mode="own" current={null} />);
    await pick(photo("image/jpeg"));
    expect(screen.getByRole("alert").textContent).toBe("This photo format isn’t supported. Try a JPEG or PNG.");
    expect(dialog().open).toBe(false);
    expect(actions.beginOwnAvatarUpload).not.toHaveBeenCalled();
  });

  it("refuses a photo over 10 MB before decoding it", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    await pick(photo("image/jpeg", 10 * 1024 * 1024 + 1));
    expect(screen.getByRole("alert").textContent).toBe(AVATAR_COPY.tooBig);
    expect(decodeForCrop).not.toHaveBeenCalled();
  });

  it("opens a labelled crop dialog with focus on the photo, then uploads, saves and announces", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    const add = screen.getByRole("button", { name: "Add a picture" });
    await pick();
    expect(dialog().open).toBe(true);
    expect(screen.getByRole("dialog", { name: "Crop your picture" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Photo position" }));

    await click("Save picture");
    expect(encodeAvatar).toHaveBeenCalledWith(bitmap, { x: 500, y: 0, size: 3000 });
    expect(actions.beginOwnAvatarUpload).toHaveBeenCalledWith("webp");
    expect(storageFrom).toHaveBeenCalledWith("portal-avatars");
    expect(uploadToSignedUrl).toHaveBeenCalledWith(PATH, "tok", BLOB, { contentType: "image/webp" });
    expect(actions.saveOwnAvatar).toHaveBeenCalledWith(PATH);
    expect(messageRegion().textContent).toBe("Picture saved.");
    expect(dialog().open).toBe(false);
    expect(bitmap.close).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    expect(document.activeElement).toBe(add);
    expect(add.textContent).toBe("Replace picture");
  });

  it("keeps the dialog open with the error when the upload fails, and never saves", async () => {
    uploadToSignedUrl.mockResolvedValue({ data: null, error: { message: "network" } });
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    await click("Save picture");
    expect(dialog().open).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe(AVATAR_COPY.uploadFailed);
    expect(actions.saveOwnAvatar).not.toHaveBeenCalled();
  });

  it("shows the action's refusal inside the dialog", async () => {
    actions.saveOwnAvatar.mockResolvedValue({ ok: false, error: AVATAR_COPY.notSaved });
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    await click("Save picture");
    expect(dialog().open).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe(AVATAR_COPY.notSaved);
  });

  it("moves the photo with the arrow keys, 8 px or 32 px with Shift, and zooms with the slider", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    const stage = screen.getByRole("group", { name: "Photo position" });
    // The stage shows 3000 source px across 320 CSS px: 8 px is 75 source px.
    fireEvent.keyDown(stage, { key: "ArrowLeft" });
    fireEvent.keyDown(stage, { key: "ArrowLeft", shiftKey: true });
    fireEvent.keyDown(stage, { key: "ArrowRight" });
    await click("Save picture");
    expect(encodeAvatar).toHaveBeenLastCalledWith(bitmap, { x: 800, y: 0, size: 3000 });
  });

  it("zooms around the centre with the labelled slider", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    const zoom = screen.getByLabelText("Zoom") as HTMLInputElement;
    expect(zoom.type).toBe("range");
    fireEvent.change(zoom, { target: { value: "2" } });
    expect(zoom.getAttribute("aria-valuetext")).toBe("200%");
    await click("Save picture");
    expect(encodeAvatar).toHaveBeenLastCalledWith(bitmap, { x: 1250, y: 750, size: 1500 });
  });

  it("draws a visible zoom track: navy fill up to the thumb, silver after it, edged in the line token", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    const zoom = screen.getByLabelText("Zoom") as HTMLInputElement;
    expect(zoom.className).toMatch(/\bzoom-range\b/);
    expect(zoom.style.getPropertyValue("--fill")).toBe("0%");
    fireEvent.change(zoom, { target: { value: String((1 + Number(zoom.max)) / 2) } });
    expect(zoom.style.getPropertyValue("--fill")).toBe("50%");
  });

  it("Cancel closes the dialog, frees the photo and calls nothing", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    await click("Cancel");
    expect(dialog().open).toBe(false);
    expect(bitmap.close).toHaveBeenCalled();
    expect(actions.beginOwnAvatarUpload).not.toHaveBeenCalled();
  });

  it("removes only after the confirm step, and announces it", async () => {
    render(<AvatarEditor mode="own" current="https://x.test/me.webp" />);
    expect(screen.getByRole("img", { name: "Your profile picture" })).toBeTruthy();
    await click("Remove picture");
    await click("Keep it");
    expect(actions.removeOwnAvatar).not.toHaveBeenCalled();
    await click("Remove picture");
    await click("Yes, remove");
    expect(actions.removeOwnAvatar).toHaveBeenCalled();
    expect(messageRegion().textContent).toBe("Picture removed.");
    expect(screen.queryByRole("button", { name: "Remove picture" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add a picture" }));
  });

  it("uses the admin actions and names the person in admin mode", async () => {
    render(<AvatarEditor mode="admin" profileId={OTHER} name="Jordan Clarke" current="https://x.test/j.webp" />);
    expect(screen.getByRole("img", { name: "Jordan Clarke’s profile picture" })).toBeTruthy();
    await pick();
    expect(screen.getByRole("dialog", { name: "Crop Jordan Clarke’s picture" })).toBeTruthy();
    await click("Save picture");
    expect(actions.beginAdminAvatarUpload).toHaveBeenCalledWith(OTHER, "webp");
    expect(actions.saveAdminAvatar).toHaveBeenCalledWith(OTHER, PATH);
    expect(actions.beginOwnAvatarUpload).not.toHaveBeenCalled();
    await click(/Remove picture/);
    await click("Yes, remove");
    expect(actions.removeAdminAvatar).toHaveBeenCalledWith(OTHER);
  });

  it("in preview never calls an action, and still shows the result", async () => {
    render(<AvatarEditor mode="own" current="https://x.test/me.webp" preview />);
    await pick();
    await click("Save picture");
    await click("Remove picture");
    await click("Yes, remove");
    for (const a of Object.values(actions)) expect(a).not.toHaveBeenCalled();
    expect(uploadToSignedUrl).not.toHaveBeenCalled();
    expect(messageRegion().textContent).toBe("Picture removed.");
  });

  it("moves the photo by pointer drag, in source pixels", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    const stage = screen.getByRole("group", { name: "Photo position" });
    // 40 CSS px right on a 320 px stage showing 3000 source px moves the crop 375 px left.
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 140, clientY: 100 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 140, clientY: 100 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 300, clientY: 100 });
    await click("Save picture");
    expect(encodeAvatar).toHaveBeenLastCalledWith(bitmap, { x: 125, y: 0, size: 3000 });
  });

  it("zooms in 5% steps from the keyboard", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    expect(screen.getByLabelText("Zoom").getAttribute("step")).toBe("0.05");
  });

  it("can't be cancelled while a save is running, and a stale error never comes back", async () => {
    let finish: (v: { data: unknown; error: unknown }) => void = () => undefined;
    uploadToSignedUrl.mockImplementation(() => new Promise((done) => (finish = done)));
    render(<AvatarEditor mode="own" current={null} />);
    await pick();
    await click("Save picture");
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
    const cancel = new Event("cancel", { cancelable: true });
    dialog().dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    await act(async () => finish({ data: null, error: { message: "network" } }));
    expect(screen.getByRole("alert").textContent).toBe(AVATAR_COPY.uploadFailed);
    await click("Cancel");
    await pick();
    expect(dialog().open).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers Remove whenever a picture is stored, even with no working link", async () => {
    render(<AvatarEditor mode="own" current={null} hasPicture />);
    expect(screen.getByRole("button", { name: "Replace picture" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove picture" })).toBeTruthy();
    cleanup();
    render(<AvatarEditor mode="own" current="https://x.test/expired.webp" hasPicture />);
    fireEvent.error(screen.getByRole("img", { name: "Your profile picture" }));
    expect(screen.queryByRole("img", { name: "Your profile picture" })).toBeNull();
    await click("Remove picture");
    await click("Yes, remove");
    expect(actions.removeOwnAvatar).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Remove picture" })).toBeNull();
  });

  it("frees the local preview once the server's signed link arrives", async () => {
    const view = render(<AvatarEditor mode="own" current={null} />);
    await pick();
    await click("Save picture");
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith("blob:preview");
    view.rerender(<AvatarEditor mode="own" current="https://x.test/new.webp" hasPicture />);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    expect((screen.getByRole("img", { name: "Your profile picture" }) as HTMLImageElement).src).toBe("https://x.test/new.webp");
  });

  it("uses the navy primary and 44 px controls", async () => {
    render(<AvatarEditor mode="own" current={null} />);
    const add = screen.getByRole("button", { name: "Add a picture" });
    expect(add.className).toMatch(/\bbg-navy\b/);
    expect(add.className).toMatch(/\bmin-h-11\b/);
    await pick();
    expect(screen.getByRole("button", { name: "Save picture" }).className).toMatch(/\bbg-navy\b/);
    expect((screen.getByLabelText("Zoom") as HTMLElement).className).toMatch(/\bmin-h-11\b/);
  });
});

describe("AvatarEditor initials", () => {
  it("shows your initials at 96 px when there's no picture, and keeps Add a picture", () => {
    const { container } = render(<AvatarEditor mode="own" name="Keisha Campbell-Richards" current={null} />);
    const circle = container.querySelector("[aria-hidden='true'].rounded-full") as HTMLElement;
    expect(circle.textContent).toBe("KC");
    expect(circle.className).toMatch(/\bbg-(navy|burgundy|gold|offwhite|navy-light)\b/);
    expect(screen.getByRole("button", { name: "Add a picture" })).toBeTruthy();
  });

  it("edges the 96 px initials circle with the line token, which clears 3:1 on the white card", () => {
    const { container } = render(<AvatarEditor mode="own" name="Keisha Campbell-Richards" current={null} />);
    const circle = container.querySelector("[aria-hidden='true'].rounded-full") as HTMLElement;
    expect(circle.className).toMatch(/\bborder border-line\b/);
  });

  it("uses the person's name for initials in admin mode", () => {
    const { container } = render(<AvatarEditor mode="admin" profileId="p" name="Jordan Clarke" current={null} />);
    expect((container.querySelector("[aria-hidden='true'].rounded-full") as HTMLElement).textContent).toBe("JC");
  });

  it("falls back to initials when the picture fails to load", () => {
    const { container } = render(<AvatarEditor mode="own" name="Bo Chen" current="https://x.test/expired.webp" hasPicture />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.textContent).toContain("BC");
    expect(screen.getByRole("button", { name: "Replace picture" })).toBeTruthy();
  });
});

describe("AvatarEditor consent line", () => {
  const formats = "JPEG, PNG or WebP, up to 10 MB.";

  it("asks for the person's OK by first name, above the formats line, in admin mode", () => {
    render(<AvatarEditor mode="admin" profileId={OTHER} name="Pastor Jordan Clarke" current={null} />);
    const consent = screen.getByText(AVATAR_COPY.consent("Pastor Jordan Clarke"));
    expect(consent.textContent).toBe("Add a picture only with Jordan’s OK. It should be a clear photo of them: no children, no group shots, no logos.");
    const formatLine = screen.getByText(formats);
    expect(consent.compareDocumentPosition(formatLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("isn't shown on My account, which keeps its own policy line", () => {
    render(<AvatarEditor mode="own" name="Jordan Clarke" current={null} />);
    expect(screen.queryByText(/only with/)).toBeNull();
    expect(screen.getByText(/A profile picture is a clear photo of you\./)).toBeTruthy();
  });
});

describe("AvatarEditor broken picture", () => {
  it("says your picture is saved but couldn't load when it's stored but not signed", () => {
    render(<AvatarEditor mode="own" name="Bo Chen" current={null} hasPicture />);
    expect(screen.getByText(AVATAR_COPY.brokenOwn)).toBeTruthy();
    expect(AVATAR_COPY.brokenOwn).toBe("Your picture is saved but couldn’t load. Try refreshing, or replace it.");
  });

  it("says it when a stored picture fails to load", () => {
    const { container } = render(<AvatarEditor mode="own" name="Bo Chen" current="https://x.test/expired.webp" hasPicture />);
    expect(screen.queryByText(AVATAR_COPY.brokenOwn)).toBeNull();
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(screen.getByText(AVATAR_COPY.brokenOwn)).toBeTruthy();
  });

  it("speaks of them, not you, in admin mode", () => {
    render(<AvatarEditor mode="admin" profileId="p" name="Jordan Clarke" current={null} hasPicture />);
    expect(screen.getByText(AVATAR_COPY.brokenAdmin)).toBeTruthy();
    expect(AVATAR_COPY.brokenAdmin).toBe("Their picture is saved but couldn’t load. Try refreshing, or replace it.");
    expect(screen.queryByText(AVATAR_COPY.brokenOwn)).toBeNull();
  });

  it("says nothing with no picture, or with one that loads", () => {
    render(<AvatarEditor mode="own" name="Bo Chen" current={null} />);
    expect(screen.queryByText(/couldn’t load/)).toBeNull();
    cleanup();
    render(<AvatarEditor mode="own" name="Bo Chen" current="https://x.test/ok.webp" hasPicture />);
    expect(screen.queryByText(/couldn’t load/)).toBeNull();
  });

  it("announces the line through a status region that is there from the start", () => {
    const { container } = render(<AvatarEditor mode="own" name="Bo Chen" current="https://x.test/expired.webp" hasPicture />);
    const region = screen.getAllByRole("status").find((r) => r.id.endsWith("-picture-note")) as HTMLElement;
    expect(region).toBeTruthy();
    expect(region.textContent).toBe("");
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(region.textContent).toBe(AVATAR_COPY.brokenOwn);
  });

  it("keeps the picture column at 96 px, with the note as the first line of the text column", () => {
    const { container } = render(<AvatarEditor mode="own" name="Bo Chen" current={null} hasPicture />);
    const note = container.querySelector("[id$='-picture-note']") as HTMLElement;
    const textColumn = note.parentElement as HTMLElement;
    expect(textColumn.firstElementChild).toBe(note);
    const pictureColumn = textColumn.previousElementSibling as HTMLElement;
    expect(pictureColumn.className).toMatch(/\bsm:w-24\b/);
    expect(pictureColumn.textContent).not.toContain("couldn’t load");
    expect(textColumn.parentElement?.className).toMatch(/\bsm:gap-8\b/);
  });

  it("keeps the note region in the accessibility tree while empty, with its spacing on the note", () => {
    const { container } = render(<AvatarEditor mode="own" name="Bo Chen" current="https://x.test/ok.webp" hasPicture />);
    const note = container.querySelector("[id$='-picture-note']") as HTMLElement;
    expect(note.className).not.toMatch(/empty:hidden/);
    expect(note.className).toMatch(/\bempty:mb-0\b/);
    expect(note.parentElement?.className).not.toMatch(/space-y/);
  });

  it("drops the line once the broken picture is removed", async () => {
    render(<AvatarEditor mode="own" name="Bo Chen" current={null} hasPicture />);
    actions.removeOwnAvatar.mockResolvedValue({ ok: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove picture" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
    });
    expect(screen.queryByText(/couldn’t load/)).toBeNull();
  });
});

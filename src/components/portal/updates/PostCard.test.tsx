// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PostEntry } from "@/lib/portal/updates/view";
import { renderPostMarkdown } from "@/lib/portal/updates/markdown";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/portal/files/actions", () => ({ beginUpload: vi.fn(), finishUpload: vi.fn(), abandonUpload: vi.fn(), downloadUrl: vi.fn(), deleteFile: vi.fn() }));
vi.mock("@/lib/portal/updates/actions", () => ({ togglePin: vi.fn() }));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: vi.fn() }));

const { PostCard } = await import("./PostCard");

const ID = "44444444-4444-4444-8444-444444444444";
const entry = (over: Partial<PostEntry> = {}): PostEntry => ({
  id: ID,
  title: "Youth retreat forms",
  html: renderPostMarkdown('Sign by **Friday**. <img src=x onerror="alert(1)">'),
  channel: "Youth",
  churchWide: false,
  ministrySlug: "youth",
  author: "Keisha",
  postedOn: "December 11, 2026",
  edited: false,
  pinned: false,
  priority: null,
  attachments: [],
  canEdit: false,
  canPin: false,
  attach: null,
  ...over,
});

afterEach(cleanup);

describe("PostCard", () => {
  it("caps the body at a 65-character measure", () => {
    render(<PostCard post={entry()} />);
    const body = screen.getByText("Friday").closest("div") as HTMLElement;
    expect(body.className).toMatch(/max-w-\[60ch\]/);
  });

  it("shows the attach control to the author, tied to the cleared folder", () => {
    render(<PostCard post={entry({ attach: { folderId: "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f", folderName: "Youth" } })} />);
    expect(screen.getByText("Attach a file")).toBeTruthy();
    expect(screen.getByLabelText("Choose a file")).toBeTruthy();
    expect(screen.getByText(/saved to Youth in the file library/)).toBeTruthy();
  });

  it("shows no attach control to anyone else", () => {
    render(<PostCard post={entry({ canEdit: true, canPin: true })} />);
    expect(screen.queryByText("Attach a file")).toBeNull();
    expect(screen.queryByLabelText("Choose a file")).toBeNull();
  });

  it("keeps each meta part whole, with a hidden dot clipped at a line start, so a wrapped line never starts or ends on \"·\"", () => {
    render(<PostCard post={entry({ edited: true })} showChannel />);
    const meta = screen.getByRole("heading", { name: "Youth retreat forms" }).nextElementSibling as HTMLElement;
    const parts = [...meta.querySelectorAll("[data-meta-part]")];
    expect(parts.map((p) => p.querySelector("[data-meta-text]")?.textContent)).toEqual(["Youth", "Keisha", "December 11, 2026", "Edited"]);
    for (const p of parts) expect(p.querySelector("[aria-hidden='true']")?.textContent).toBe("·");
    for (const p of parts) expect(p.className).toMatch(/\bwhitespace-nowrap\b/);
  });

  it("anchors the post for /portal/updates#post-<id> and marks edits", () => {
    const { container } = render(<PostCard post={entry({ edited: true, pinned: true })} />);
    expect(container.querySelector(`#post-${ID}`)).toBeTruthy();
    expect(screen.getByText(/Edited/)).toBeTruthy();
    expect(screen.getByText("Pinned")).toBeTruthy();
  });

  it("renders the safe Markdown and never a live image", () => {
    const { container } = render(<PostCard post={entry()} />);
    expect(container.querySelector("strong")?.textContent).toBe("Friday");
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("shows Edit and Pin only when allowed", () => {
    render(<PostCard post={entry()} />);
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Pin to top")).toBeNull();
    cleanup();
    render(<PostCard post={entry({ canEdit: true, canPin: true })} />);
    expect(screen.getByRole("link", { name: "Edit “Youth retreat forms”" }).getAttribute("href")).toBe(`/portal/updates/${ID}/edit`);
    expect(screen.getByRole("button", { name: "Pin “Youth retreat forms”" })).toBeTruthy();
  });
});

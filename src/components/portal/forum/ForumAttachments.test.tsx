// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/portal/forum/attachments", () => ({
  abandonForumAttachment: vi.fn(),
  beginForumAttachment: vi.fn(),
  finishForumAttachment: vi.fn(),
  forumAttachmentUrl: vi.fn(),
}));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: vi.fn() }));

import { ForumAttachments } from "./ForumAttachments";

afterEach(cleanup);

describe("ForumAttachments", () => {
  it("keeps the file limit with its noun so the count never ends a line", () => {
    render(<ForumAttachments threadId="t1" attachments={[]} canAttach preview />);
    expect(screen.getByText(/Up to 50 MB/).textContent).toContain("Up to 5 files a post.");
  });
});

describe("ForumAttachments heading", () => {
  const files = [{ id: "a1", name: "rota.pdf", kind: "PDF", size: "120 KB" }];

  it("is an h2 on the opening post, straight under the thread's h1", () => {
    render(<ForumAttachments threadId="t1" attachments={files} canAttach={false} preview />);
    expect(screen.getByRole("heading", { name: "Attachments", level: 2 })).toBeTruthy();
  });

  it("is an h3 on a reply, under the Replies h2", () => {
    render(<ForumAttachments threadId="t1" replyId="r1" attachments={files} canAttach={false} preview />);
    expect(screen.getByRole("heading", { name: "Attachments", level: 3 })).toBeTruthy();
  });
});

describe("ForumAttachments while viewing as someone", () => {
  const files = [{ id: "a1", name: "rota.pdf", kind: "PDF", size: "120 KB" }];

  it("downloads through the read-only route as a plain link", async () => {
    const { ViewAsProvider } = await import("../view-as/ViewAsContext");
    const banner = { id: "p", name: "Celine R.", firstName: "Celine", role: "staff" as const, ministries: [], expiresAt: "", warning: null };
    render(
      <ViewAsProvider value={banner}>
        <ForumAttachments threadId="t1" attachments={files} canAttach={false} />
      </ViewAsProvider>,
    );
    const link = screen.getByRole("link", { name: "Download rota.pdf" });
    expect(link.getAttribute("href")).toBe("/api/portal/view-as/file?source=forum&id=a1&kind=download");
    // No download attribute: the signed link carries the download disposition, and a
    // refused file must open the not-opened page rather than save it as a file.
    expect(link.hasAttribute("download")).toBe(false);
  });
});

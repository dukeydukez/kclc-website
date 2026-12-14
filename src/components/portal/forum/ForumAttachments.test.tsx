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

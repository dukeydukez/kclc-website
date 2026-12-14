// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { previewDirectory } from "@/app/portal/preview/directory/fixtures";
import { previewLibrary } from "@/app/portal/preview/files/fixtures";
import { previewList } from "@/app/portal/preview/forum/fixtures";
import { previewBoard } from "@/app/portal/preview/plans/fixtures";
import { MANIFEST_LINE } from "@/lib/portal/calendar/themes";
import { parseQuery } from "@/lib/portal/files/view";
import { AuthCard } from "./AuthCard";
import { DirectoryScreen } from "./directory/DirectoryScreen";
import { ForumScreen } from "./forum/ForumScreen";
import { PlansScreen } from "./plans/PlanBoard";
import { LibraryScreen } from "./files/LibraryScreen";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("next/image", async () => {
  const { createElement } = await import("react");
  return { default: ({ priority: _p, ...rest }: { alt: string; priority?: boolean }) => createElement("img", rest) };
});
vi.mock("@/lib/portal/directory/actions", () => ({ contactPerson: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/plans/actions", () => ({ updatePlan: vi.fn() }));
vi.mock("@/lib/portal/files/actions", () => ({ downloadUrl: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

// Files, directory and the signed-out cards (sign-in, pending and the rest share AuthCard).
const SCREENS = {
  files: () => <LibraryScreen basePath="/portal/files" data={previewLibrary(parseQuery(undefined))} />,
  directory: () => <DirectoryScreen data={previewDirectory()} />,
  forum: () => <ForumScreen basePath="/portal/forum" data={previewList(null, { admin: false, empty: false })} />,
  "forum category": () => <ForumScreen basePath="/portal/forum" data={previewList("prayer", { admin: false, empty: false })} />,
  plans: () => <PlansScreen board={previewBoard({ as: "leadership", form: true })} />,
  "plans as lead": () => <PlansScreen board={previewBoard({ as: "lead", form: false })} />,
  "plans error": () => <PlansScreen error="We couldn’t load the plans." />,
  "sign-in and pending (AuthCard)": () => (
    <AuthCard title="Sign in">
      <p>form</p>
    </AuthCard>
  ),
};

afterEach(cleanup);

describe("theme cue on files, directory, forum, plans, sign-in and pending in 2027", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-15T16:00:00Z"));
  });
  afterAll(() => vi.useRealTimers());

  for (const [name, Screen] of Object.entries(SCREENS)) {
    it(`${name} shows March 2027's theme, not the Manifest fallback`, () => {
      render(<Screen />);
      expect(screen.getByText("March theme: Life Management")).toBeTruthy();
      expect(screen.queryByText(MANIFEST_LINE)).toBeNull();
    });
  }
});

describe("theme cue before 2027", () => {
  it("uses home's exact Manifest wording", () => {
    expect(MANIFEST_LINE).toBe("Manifest Growth · Manifest Provision · Manifest Impact");
  });

  it("lets the files preview pin a 2027 date", () => {
    render(<LibraryScreen basePath="/portal/preview/files" data={previewLibrary(parseQuery(undefined))} themeDate={new Date("2027-03-15T17:00:00Z")} />);
    expect(screen.getByText("March theme: Life Management")).toBeTruthy();
  });

  it("lets the forum and plans previews pin a 2027 date", () => {
    const march = new Date("2027-03-15T17:00:00Z");
    render(<ForumScreen basePath="/portal/preview/forum" data={previewList(null, { admin: false, empty: false })} themeDate={march} />);
    expect(screen.getByText("March theme: Life Management")).toBeTruthy();
    cleanup();
    render(<PlansScreen board={previewBoard({ as: "lead", form: false })} themeDate={march} />);
    expect(screen.getByText("March theme: Life Management")).toBeTruthy();
  });
});

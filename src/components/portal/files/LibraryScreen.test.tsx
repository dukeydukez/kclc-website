// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHOTOS_URL } from "@/lib/portal/files/external";
import type { LibraryData } from "@/lib/portal/files/load";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...rest }: { href: string; prefetch?: boolean; children: import("react").ReactNode }) => (
    <a href={href} data-prefetch={String(prefetch)} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/portal/files/actions", () => ({ viewUrl: vi.fn(), downloadUrl: vi.fn(), deleteFile: vi.fn() }));

const { LibraryScreen } = await import("./LibraryScreen");

afterEach(cleanup);

const folder = { id: "f1", name: "Policies", owner: "Church-wide", churchWide: true, access: "All staff", sensitive: false };
const data = (over: Partial<LibraryData> = {}): LibraryData => ({ folders: [folder], query: "", results: null, ...over });
const photos = () => screen.queryByRole("link", { name: /^Photos/ });

describe("LibraryScreen Photos card", () => {
  it("links to the church photo library in a new tab, beside the folders", () => {
    render(<LibraryScreen basePath="/portal/files" data={data()} />);
    const link = photos();
    expect(link).toBeTruthy();
    expect(link?.getAttribute("href")).toBe(PHOTOS_URL);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link?.textContent).toContain("(opens in a new tab)");
    expect(link?.textContent).toContain("Church photo library on Google Drive. Ask Dwayne if it won’t open.");
    expect(link?.closest("ul")?.textContent).toContain("Policies");
  });

  it("still shows when there are no folders yet", () => {
    render(<LibraryScreen basePath="/portal/files" data={data({ folders: [] })} />);
    expect(photos()).toBeTruthy();
  });

  it("is not shown when the library fails to load", () => {
    render(<LibraryScreen basePath="/portal/files" error="We couldn’t load the files." />);
    expect(photos()).toBeNull();
  });

  it("the URL lives in one constant", () => {
    expect(PHOTOS_URL).toBe("https://drive.google.com/drive/folders/1Vq_o2di5an-9e--9x5q2V0tHzYtgupzQ?usp=drive_link");
  });
});

describe("LibraryScreen sensitive folder card", () => {
  const locked = { id: "s1", name: "Altar Call", owner: "Intercession", churchWide: false, access: "This ministry only", sensitive: true };

  it("shows the lock mark and Needs your code, with no file count and no prefetch", () => {
    render(<LibraryScreen basePath="/portal/files" data={data({ folders: [folder, locked] })} />);
    const card = screen.getByRole("link", { name: /Altar\sCall/ });
    expect(card.getAttribute("href")).toBe("/portal/files/s1");
    expect(card.getAttribute("data-prefetch")).toBe("false");
    expect(card.textContent).toContain("Needs your code");
    expect(card.textContent).not.toMatch(/\d+ files?/);
    expect(card.querySelector("[data-mark='lock']")).toBeTruthy();
  });

  it("guard: a normal folder card keeps the default prefetch and no hint", () => {
    render(<LibraryScreen basePath="/portal/files" data={data()} />);
    const card = screen.getByRole("link", { name: /Policies/ });
    expect(card.getAttribute("data-prefetch")).toBe("undefined");
    expect(card.textContent).not.toContain("Needs your code");
  });
});

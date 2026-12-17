// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SensitiveAccessData } from "@/lib/portal/admin/sensitive-access-load";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { SensitiveAccessScreen } = await import("./SensitiveAccessScreen");

afterEach(cleanup);

const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const data = (over: Partial<SensitiveAccessData> = {}): SensitiveAccessData => ({
  entries: [
    { id: 301, at: "2026-12-16T20:27:00Z", actorName: "Odette Fraser", actorEmail: "odette@kclc.test", kind: "download", folderName: "Altar Call", fileName: "names.pdf" },
    { id: 300, at: "2026-12-16T20:20:00Z", actorName: "Odette Fraser", actorEmail: null, kind: "unlock", folderName: "Altar Call", fileName: null },
  ],
  folders: [{ id: FOLDER, name: "Altar Call" }],
  folderId: null,
  older: null,
  ...over,
});

describe("SensitiveAccessScreen", () => {
  it("M3: shows the sign-in email beside the name snapshot, so a renamed profile can't pass as someone else", () => {
    render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={data()} />);
    const [, first, second] = screen.getAllByRole("row");
    expect(within(first).getByText("odette@kclc.test")).toBeTruthy();
    expect(within(second).getByText("Email not on file")).toBeTruthy();
  });

  it("lets an email break only after @ or a dot, and keeps a folder name whole", () => {
    const { container } = render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={data()} />);
    const email = screen.getByText("odette@kclc.test");
    expect(email.innerHTML).toBe("odette@<wbr>kclc.<wbr>test");
    // Wide: only the break points above. Phone: a long token with no dot or @ may still break rather than overflow.
    expect(email.className).toContain("sm:[overflow-wrap:normal]");
    expect(email.className).toContain("max-sm:[overflow-wrap:anywhere]");
    expect(container.textContent).toContain("Altar\u00a0Call");
  });

  it("never breaks a hyphenated word such as follow-up across lines", () => {
    const d = data();
    d.entries[0] = { ...d.entries[0], fileName: "Altar call follow-up list, December 2026.pdf" };
    render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={d} />);
    const word = screen.getByText("follow-up");
    expect(word.tagName).toBe("SPAN");
    expect(word.className).toContain("whitespace-nowrap");
  });

  it("binds the last two words of a long folder name, so a hyphenated tail never stands alone", () => {
    const d = data();
    d.entries[0] = { ...d.entries[0], folderName: "Intercession prayer requests and pastoral follow-up" };
    const { container } = render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={d} />);
    expect(container.textContent).toContain("pastoral\u00a0follow-up");
  });

  it("keeps each phone column label readable by screen readers (hidden from sm up by CSS only)", () => {
    render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={data()} />);
    const cells = within(screen.getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells.map((c) => c.querySelector("span")?.textContent?.trim())).toEqual([
      "When:",
      "Who:",
      "What happened:",
      "Folder:",
      "File:",
    ]);
    for (const cell of cells) expect(cell.querySelector("[aria-hidden]")).toBeNull();
  });

  it("lists When (Toronto), Who, What happened, Folder and File", () => {
    render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={data()} />);
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["When", "Who", "What happened", "Folder", "File"]);
    const first = screen.getAllByRole("row")[1];
    expect(within(first).getByText("December 16, 2026, 3:27 p.m.")).toBeTruthy();
    expect(within(first).getByText("Downloaded file")).toBeTruthy();
    expect(within(first).getByText("names.pdf")).toBeTruthy();
    expect(within(screen.getAllByRole("row")[2]).getByText("Unlocked with code")).toBeTruthy();
  });

  it("has a folder filter and no Older link on the last page", () => {
    render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={data({ folderId: FOLDER })} />);
    const select = screen.getByLabelText("Folder") as HTMLSelectElement;
    expect(select.value).toBe(FOLDER);
    expect(screen.queryByRole("link", { name: "Older" })).toBeNull();
  });

  it("links Older by id, keeping the filter", () => {
    render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={data({ folderId: FOLDER, older: 300 })} />);
    expect(screen.getByRole("link", { name: "Older" }).getAttribute("href")).toBe(
      `/portal/admin/sensitive-access?folder=${FOLDER}&before=300`,
    );
  });

  it("says when nothing is recorded", () => {
    render(<SensitiveAccessScreen basePath="/portal/admin/sensitive-access" data={data({ entries: [] })} />);
    expect(screen.getByText("Nothing recorded yet.")).toBeTruthy();
  });
});

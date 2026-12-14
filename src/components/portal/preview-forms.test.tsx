// @vitest-environment jsdom
// Previews never call the server: every form on the account, admin Ministries
// and offboard previews returns before its action when `preview` is set.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { previewOffboard } from "@/app/portal/preview/admin/offboard/fixtures";
import * as accountActions from "@/lib/portal/account/actions";
import * as contentActions from "@/lib/portal/admin/content-actions";
import * as offboardActions from "@/lib/portal/admin/offboard";
import { CalendarFeedSection } from "./account/CalendarFeedSection";
import { ProfileForm } from "./account/ProfileForm";
import { ActionButton } from "./admin/ActionButton";
import { MinistriesScreen } from "./admin/MinistriesScreen";
import { MinistryForm } from "./admin/MinistryForm";
import { MinistryMembers } from "./admin/MinistryMembers";
import { OffboardForm } from "./admin/OffboardForm";
import { OffboardScreen } from "./admin/OffboardScreen";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/account/actions", () => ({
  updateProfile: vi.fn(async () => ({ ok: true, message: "Saved." })),
  rotateCalendarFeedToken: vi.fn(async () => ({ ok: true, url: "https://example.test/feed" })),
  setFeedMinistries: vi.fn(async () => ({ ok: true, message: "Saved." })),
}));
vi.mock("@/lib/portal/admin/content-actions", () => ({
  createMinistry: vi.fn(async () => ({ ok: true, message: "Added." })),
  updateMinistry: vi.fn(async () => ({ ok: true, message: "Saved." })),
  addMinistryMember: vi.fn(async () => ({ ok: true, message: "Added." })),
  removeMinistryMember: vi.fn(async () => ({ ok: true, message: "Removed." })),
  setMinistryArchived: vi.fn(async () => ({ ok: true, message: "Archived." })),
}));
vi.mock("@/lib/portal/admin/offboard", () => ({
  offboardPerson: vi.fn(async () => ({ ok: true, banned: true, feedRevoked: true })),
  retryOffboardBan: vi.fn(async () => ({ ok: true, banned: true, feedRevoked: true })),
}));

const PROFILE = {
  fullName: "Keisha Campbell-Richards",
  phone: "416-555-0142",
  roleTitle: "Youth Pastor",
  directoryShowEmail: true,
  directoryShowPhone: true,
  emailAnnouncements: true,
  emailDigest: true,
};
const MINISTRY = { id: "youth", slug: "youth", name: "Youth", description: null, sortOrder: 1, archived: false, members: [{ profileId: "p-k", fullName: "Keisha Campbell-Richards", role: "lead" as const }] };
const PEOPLE = [{ id: "p-bo", name: "Bo Chen" }];

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("preview forms never call server actions", () => {
  it("ProfileForm", async () => {
    render(<ProfileForm initial={PROFILE} preview />);
    await click("Save profile");
    expect(accountActions.updateProfile).not.toHaveBeenCalled();
  });

  it("CalendarFeedSection: create link and save filter", async () => {
    const { unmount } = render(<CalendarFeedSection hasFeed={false} ministries={[]} selected={[]} preview />);
    await click("Create my calendar link");
    expect(accountActions.rotateCalendarFeedToken).not.toHaveBeenCalled();
    unmount();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<CalendarFeedSection hasFeed ministries={[{ id: "y", name: "Youth" }]} selected={[]} preview />);
    await click("Get a new link");
    await click("Save calendar filter");
    expect(accountActions.rotateCalendarFeedToken).not.toHaveBeenCalled();
    expect(accountActions.setFeedMinistries).not.toHaveBeenCalled();
  });

  it("MinistryForm: add and edit", async () => {
    render(<MinistryForm preview />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Prayer Team" } });
    await click("Add ministry");
    cleanup();
    render(<MinistryForm ministry={MINISTRY} preview />);
    await click("Save ministry");
    expect(contentActions.createMinistry).not.toHaveBeenCalled();
    expect(contentActions.updateMinistry).not.toHaveBeenCalled();
  });

  it("MinistryMembers: add and remove", async () => {
    render(<MinistryMembers ministry={MINISTRY} people={PEOPLE} preview />);
    fireEvent.change(screen.getByLabelText("Add or change a member"), { target: { value: "p-bo" } });
    await click("Save member");
    await click("Remove");
    await click("Confirm");
    expect(contentActions.addMinistryMember).not.toHaveBeenCalled();
    expect(contentActions.removeMinistryMember).not.toHaveBeenCalled();
  });

  it("ActionButton", async () => {
    const action = vi.fn(async () => ({ ok: true as const, message: "Done." }));
    render(<ActionButton label="Archive ministry" action={action} preview />);
    await click("Archive ministry");
    expect(action).not.toHaveBeenCalled();
  });

  it("MinistriesScreen passes preview to every form", async () => {
    render(<MinistriesScreen data={{ ministries: [MINISTRY], people: PEOPLE }} preview />);
    await click("Archive ministry");
    await click("Confirm");
    expect(contentActions.setMinistryArchived).not.toHaveBeenCalled();
  });

  it("OffboardForm: first run and retry", async () => {
    const person = { id: "p-j", fullName: "Jordan Clarke" };
    render(<OffboardForm person={person} successors={[]} preview />);
    await click("Offboard Jordan Clarke");
    await click("Confirm");
    cleanup();
    render(<OffboardForm person={person} successors={[]} again preview />);
    await click("Offboard Jordan Clarke again");
    await click("Confirm");
    expect(offboardActions.offboardPerson).not.toHaveBeenCalled();
    expect(offboardActions.retryOffboardBan).not.toHaveBeenCalled();
  });

  it("OffboardScreen passes preview to its form", async () => {
    render(<OffboardScreen data={previewOffboard("confirm")} preview />);
    await click(/^Offboard /);
    await click("Confirm");
    expect(offboardActions.offboardPerson).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
// Previews never call the server. Every case runs the same interaction twice:
// live (the action is called, so the interaction really reaches it) and with
// `preview` set (it isn't).
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Mock } from "vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { previewOffboard } from "@/app/portal/preview/admin/offboard/fixtures";
import * as accountActions from "@/lib/portal/account/actions";
import * as adminActions from "@/lib/portal/admin/actions";
import * as contentActions from "@/lib/portal/admin/content-actions";
import * as planActions from "@/lib/portal/plans/actions";
import * as digestActions from "@/lib/portal/admin/digest-actions";
import * as offboardActions from "@/lib/portal/admin/offboard";
import * as authActions from "@/lib/portal/auth/actions";
import * as avatarActions from "@/lib/portal/avatars/actions";
import * as birthdayActions from "@/lib/portal/birthdays/actions";
import * as forumActions from "@/lib/portal/forum/actions";
import * as forumAttachments from "@/lib/portal/forum/attachments";
import * as unlockActions from "@/lib/portal/files/unlock";
import { AvatarEditor } from "./account/AvatarEditor";
import { CalendarFeedSection } from "./account/CalendarFeedSection";
import { ProfileForm } from "./account/ProfileForm";
import { AboutYouForm } from "./birthdays/AboutYouForm";
import { DigestSendButton } from "./admin/DigestSendButton";
import { MinistriesScreen } from "./admin/MinistriesScreen";
import { MinistryForm } from "./admin/MinistryForm";
import { PlanDatesForm } from "./admin/PlanDatesForm";
import { MinistryMembers } from "./admin/MinistryMembers";
import { OffboardForm } from "./admin/OffboardForm";
import { OffboardScreen } from "./admin/OffboardScreen";
import { PeopleScreen } from "./admin/PeopleScreen";
import { PersonScreen } from "./admin/PersonScreen";
import { ForumAttachments } from "./forum/ForumAttachments";
import { ModerationBar } from "./forum/ModerationBar";
import { ReplyForm } from "./forum/ReplyForm";
import { ThreadForm } from "./forum/ThreadForm";
import { SensitiveUnlock } from "./files/SensitiveUnlock";
import { UnlockedBanner } from "./files/UnlockedBanner";
import { SignOutButton } from "./SignOutButton";
import { ACCOUNT_ALERT_STATES, HOME_ALERT_STATES, previewPushSettings } from "@/app/portal/preview/fixtures";
import * as pushActions from "@/lib/portal/push/actions";
import { PushOptInCard } from "./push/PushOptInCard";
import { PushSettingsSection } from "./push/PushSettingsSection";
import { TEST_VAPID_KEY, restorePushBrowser, stubPushBrowser } from "./push/testing";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/account/actions", () => ({
  updateProfile: vi.fn(async () => ({ ok: true, message: "Saved." })),
  rotateCalendarFeedToken: vi.fn(async () => ({ ok: true, url: "https://example.test/feed" })),
  setFeedMinistries: vi.fn(async () => ({ ok: true, message: "Saved." })),
  setFeedBirthdays: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/portal/birthdays/actions", () => ({ saveMyDetails: vi.fn(async () => ({ ok: true, message: "Saved." })) }));
vi.mock("@/lib/portal/admin/content-actions", () => ({
  createMinistry: vi.fn(async () => ({ ok: true, message: "Added." })),
  updateMinistry: vi.fn(async () => ({ ok: true, message: "Saved." })),
  addMinistryMember: vi.fn(async () => ({ ok: true, message: "Added." })),
  removeMinistryMember: vi.fn(async () => ({ ok: true, message: "Removed." })),
  setMinistryArchived: vi.fn(async () => ({ ok: true, message: "Archived." })),
}));
vi.mock("@/lib/portal/admin/actions", () => ({
  setChurchRole: vi.fn(async () => ({ ok: true, message: "Saved." })),
  setMfaRequiredFrom: vi.fn(async () => ({ ok: true, message: "Saved." })),
  suspendPerson: vi.fn(async () => ({ ok: true, message: "Suspended." })),
  reinstatePerson: vi.fn(async () => ({ ok: true, message: "Reinstated." })),
  resetTwoFactor: vi.fn(async () => ({ ok: true, message: "Reset." })),
  setPlanApprover: vi.fn(async () => ({ ok: true, message: "Saved." })),
  setMinistryWritesPlan: vi.fn(async () => ({ ok: true, message: "Saved." })),
  clearPreferredName: vi.fn(async () => ({ ok: true, message: "Cleared." })),
}));
vi.mock("@/lib/portal/plans/actions", () => ({ setPlanDates: vi.fn(async () => ({ ok: true, message: "Plan dates saved." })) }));
vi.mock("@/lib/portal/admin/digest-actions", () => ({ sendDigestNow: vi.fn(async () => ({ ok: true, message: "Sent." })) }));
vi.mock("@/lib/portal/admin/offboard", () => ({
  offboardPerson: vi.fn(async () => ({ ok: true, banned: true, feedRevoked: true })),
  retryOffboardBan: vi.fn(async () => ({ ok: true, banned: true, feedRevoked: true })),
}));
vi.mock("@/lib/portal/auth/actions", () => ({ signOut: vi.fn(async () => undefined) }));
vi.mock("@/lib/portal/avatars/actions", () => ({
  beginOwnAvatarUpload: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  saveOwnAvatar: vi.fn(),
  removeOwnAvatar: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  beginAdminAvatarUpload: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  saveAdminAvatar: vi.fn(),
  removeAdminAvatar: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
}));
// A decoded photo and its encoding, so the crop step opens without a canvas.
vi.mock("@/lib/portal/avatars/encode", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal/avatars/encode")>()),
  decodeForCrop: vi.fn(async () => ({ width: 1200, height: 900, close: () => undefined })),
  encodeAvatar: vi.fn(async () => ({ blob: new Blob(["img"], { type: "image/webp" }), ext: "webp" })),
}));
vi.mock("@/lib/portal/forum/actions", () => ({
  createThread: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  editThread: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  createReply: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  editReply: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  moderateThread: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  removeReply: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  restoreReply: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
}));
vi.mock("@/lib/portal/forum/attachments", () => ({
  beginForumAttachment: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
  finishForumAttachment: vi.fn(),
  abandonForumAttachment: vi.fn(),
  forumAttachmentUrl: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
}));
vi.mock("@/lib/portal/push/actions", () => ({
  savePushSubscription: vi.fn(async () => ({ ok: true, deviceId: null })),
  forgetPushDevice: vi.fn(async () => ({ ok: true })),
  removePushDevice: vi.fn(async () => ({ ok: true })),
  setPushPref: vi.fn(async () => ({ ok: true })),
  sendTestPush: vi.fn(async () => ({ ok: true, message: "Sent." })),
  touchPushDevice: vi.fn(async () => ({ ok: true, owned: true })),
  loadMyBadge: vi.fn(async () => null),
}));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: vi.fn() }));
vi.mock("@/lib/portal/files/actions", () => ({ downloadUrl: vi.fn(async () => ({ ok: false, error: "Stopped in test." })) }));
vi.mock("@/lib/portal/files/unlock", () => ({
  unlockSensitiveFolder: vi.fn(async () => ({ ok: false, reason: "wrong_code", message: "Stopped in test." })),
  lockSensitiveFolders: vi.fn(async () => ({ ok: false, error: "Stopped in test." })),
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
const MINISTRY = { id: "youth", slug: "youth", name: "Youth", description: null, sortOrder: 1, archived: false, writesPlan: true, sensitive: false, members: [{ profileId: "p-k", fullName: "Keisha Campbell-Richards", role: "lead" as const }] };
const PEOPLE = [{ id: "p-bo", name: "Bo Chen" }];
const PERSON = { id: "p-j", fullName: "Jordan Clarke" };
const FILE = { id: "a1", name: "rota.pdf", kind: "PDF", size: "120 KB" };

const pickPhoto = async () => {
  const input = screen.getByLabelText("Choose a photo") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [new File(["x"], "me.jpg", { type: "image/jpeg" })] });
  await act(async () => {
    fireEvent.change(input);
  });
};

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

type Case = { name: string; actions: () => Mock[]; run: (preview: boolean) => Promise<void> };

/** Live: a subscribed (or ready) browser and the real hook. Preview: a frozen state and no browser. */
async function renderAlerts(preview: boolean, state: "subscribed" | "ready") {
  const settings = { ...previewPushSettings(true), vapidKey: TEST_VAPID_KEY };
  if (preview) {
    render(<PushSettingsSection settings={settings} preview={state} />);
    return;
  }
  stubPushBrowser({ permission: state === "subscribed" ? "granted" : "default", subscribed: state === "subscribed" });
  render(<PushSettingsSection settings={settings} />);
  await screen.findByRole("button", { name: state === "subscribed" ? "Send me a test" : "Turn on alerts" });
}
const settle = () => act(async () => new Promise((r) => setTimeout(r, 10)));

const SENSITIVE_FOLDER = {
  id: "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f",
  name: "Altar Call",
  owner: "Intercession",
  churchWide: false,
  access: "This ministry only",
  sensitive: true,
};

const CASES: Case[] = [
  {
    name: "SensitiveUnlock: unlock folder",
    actions: () => [unlockActions.unlockSensitiveFolder as Mock],
    run: async (preview) => {
      render(<SensitiveUnlock basePath="/portal/files" folder={SENSITIVE_FOLDER} hasFactor preview={preview ? null : undefined} />);
      fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "123456" } });
      await click("Unlock folder");
    },
  },
  {
    name: "UnlockedBanner: Lock now",
    actions: () => [unlockActions.lockSensitiveFolders as Mock],
    run: async (preview) => {
      render(<UnlockedBanner lockAt={new Date(Date.now() + 15 * 60_000).toISOString()} preview={preview} />);
      await click("Lock now");
    },
  },
  {
    name: "DigestSendButton: send after confirm",
    actions: () => [digestActions.sendDigestNow as Mock],
    run: async (preview) => {
      render(<DigestSendButton weekStart="2027-03-15" count={12} preview={preview} />);
      await click("Send this week’s digest");
      expect(screen.getByText("Send to 12 people now?")).toBeTruthy();
      await click("Send now");
    },
  },
  {
    name: "ProfileForm",
    actions: () => [accountActions.updateProfile as Mock],
    run: async (preview) => {
      render(<ProfileForm initial={PROFILE} preview={preview} />);
      await click("Save profile");
    },
  },
  {
    name: "CalendarFeedSection: create link",
    actions: () => [accountActions.rotateCalendarFeedToken as Mock],
    run: async (preview) => {
      render(<CalendarFeedSection hasFeed={false} ministries={[]} selected={[]} preview={preview} />);
      await click("Create my calendar link");
    },
  },
  {
    name: "CalendarFeedSection: new link and save filter",
    actions: () => [accountActions.rotateCalendarFeedToken as Mock, accountActions.setFeedMinistries as Mock],
    run: async (preview) => {
      vi.spyOn(window, "confirm").mockReturnValue(true);
      render(<CalendarFeedSection hasFeed ministries={[{ id: "y", name: "Youth" }]} selected={[]} preview={preview} />);
      await click("Get a new link");
      await click("Save calendar filter");
    },
  },
  {
    name: "CalendarFeedSection: Include birthdays switch",
    actions: () => [accountActions.setFeedBirthdays as Mock],
    run: async (preview) => {
      render(<CalendarFeedSection hasFeed ministries={[]} selected={[]} preview={preview} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("switch", { name: "Include birthdays" }));
      });
    },
  },
  {
    name: "AboutYouForm (gate): save",
    actions: () => [birthdayActions.saveMyDetails as Mock],
    run: async (preview) => {
      const initial = { preferredName: null, month: null, day: null, year: null, answered: false };
      render(<AboutYouForm mode="gate" fullName="Keisha Campbell-Richards" initial={initial} next="/portal" preview={preview} />);
      fireEvent.click(screen.getByRole("radio", { name: "I\u2019d rather not share" }));
      await click("Save");
    },
  },
  {
    name: "AboutYouForm (account): save",
    actions: () => [birthdayActions.saveMyDetails as Mock],
    run: async (preview) => {
      const initial = { preferredName: null, month: 3, day: 4, year: null, answered: true };
      render(<AboutYouForm mode="account" fullName="Keisha Campbell-Richards" initial={initial} preview={preview} />);
      await click("Save about you");
    },
  },
  {
    name: "MinistryForm: add",
    actions: () => [contentActions.createMinistry as Mock],
    run: async (preview) => {
      render(<MinistryForm preview={preview} />);
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Prayer Team" } });
      await click("Add ministry");
    },
  },
  {
    name: "MinistryForm: edit",
    actions: () => [contentActions.updateMinistry as Mock],
    run: async (preview) => {
      render(<MinistryForm ministry={MINISTRY} preview={preview} />);
      await click("Save ministry");
    },
  },
  {
    name: "MinistryForm: Writes a 2027 plan switch",
    actions: () => [adminActions.setMinistryWritesPlan as Mock],
    run: async (preview) => {
      render(<MinistryForm ministry={MINISTRY} preview={preview} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("switch", { name: "Writes a 2027 plan" }));
      });
    },
  },
  {
    name: "PersonScreen: Can approve plans switch",
    actions: () => [adminActions.setPlanApprover as Mock],
    run: async (preview) => {
      const person = { id: "p-k", fullName: "Keisha Campbell-Richards", status: "approved" as const, avatarUrl: null, hasPicture: false, churchRole: "leadership" as const, approvesPlans: false, preferredName: null, birthday: "Not answered yet" };
      render(<PersonScreen data={{ person, isSelf: false }} preview={preview} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("switch", { name: "Can approve plans" }));
      });
    },
  },
  {
    name: "PersonScreen: Clear preferred name",
    actions: () => [adminActions.clearPreferredName as Mock],
    run: async (preview) => {
      const person = { id: "p-k", fullName: "Keisha Campbell-Richards", status: "approved" as const, avatarUrl: null, hasPicture: false, churchRole: "staff" as const, approvesPlans: false, preferredName: "Pastor Keisha", birthday: "March 4" };
      render(<PersonScreen data={{ person, isSelf: false }} preview={preview} />);
      await click("Clear preferred name");
    },
  },
  {
    name: "PlanDatesForm: save",
    actions: () => [planActions.setPlanDates as Mock],
    run: async (preview) => {
      render(<PlanDatesForm initial={{ initialDue: "2027-01-11", revisedDue: null, boardSignoff: null }} preview={preview} />);
      await click("Save plan dates");
    },
  },
  {
    name: "MinistryMembers: add and remove",
    actions: () => [contentActions.addMinistryMember as Mock, contentActions.removeMinistryMember as Mock],
    run: async (preview) => {
      render(<MinistryMembers ministry={MINISTRY} people={PEOPLE} preview={preview} />);
      fireEvent.change(screen.getByLabelText("Add or change a member"), { target: { value: "p-bo" } });
      await click("Save member");
      await click("Remove");
      await click("Confirm");
    },
  },
  {
    name: "MinistriesScreen passes preview to every form",
    actions: () => [contentActions.setMinistryArchived as Mock],
    run: async (preview) => {
      render(<MinistriesScreen data={{ ministries: [MINISTRY], people: PEOPLE }} preview={preview} />);
      await click("Archive ministry");
      await click("Confirm");
    },
  },
  {
    name: "PeopleScreen passes preview to every row control",
    actions: () => [adminActions.setChurchRole as Mock, adminActions.suspendPerson as Mock],
    run: async (preview) => {
      const bo = {
        id: "p-bo",
        fullName: "Bo Chen",
        roleTitle: null,
        status: "approved" as const,
        churchRole: "staff" as const,
        mfaRequiredFrom: null,
        ministries: [],
        avatarUrl: null,
      };
      render(<PeopleScreen people={[bo]} selfId="me" preview={preview} />);
      // Cards and table are both in the DOM (CSS shows one); drive the table.
      const table = within(screen.getByRole("table"));
      fireEvent.change(table.getByLabelText("Church role for Bo Chen"), { target: { value: "leadership" } });
      // The role control's Save comes first; the two-step date has its own.
      await act(async () => {
        fireEvent.click(table.getAllByRole("button", { name: "Save" })[0]);
      });
      await act(async () => {
        fireEvent.click(table.getByRole("button", { name: "Suspend" }));
      });
      await act(async () => {
        fireEvent.click(table.getByRole("button", { name: "Confirm" }));
      });
    },
  },
  {
    name: "PersonScreen passes preview to the two-step reset",
    actions: () => [adminActions.resetTwoFactor as Mock],
    run: async (preview) => {
      const person = { id: "p-bo", fullName: "Bo Chen", status: "approved" as const, avatarUrl: null, hasPicture: false, churchRole: "staff" as const, approvesPlans: false, preferredName: null, birthday: "Not answered yet" };
      render(<PersonScreen data={{ person, isSelf: false }} preview={preview} />);
      await click("Reset two-step sign-in");
      await click("Confirm");
    },
  },
  {
    name: "OffboardForm: first run",
    actions: () => [offboardActions.offboardPerson as Mock],
    run: async (preview) => {
      render(<OffboardForm person={PERSON} successors={[]} preview={preview} />);
      await click("Offboard Jordan Clarke");
      await click("Confirm");
    },
  },
  {
    name: "OffboardForm: retry",
    actions: () => [offboardActions.retryOffboardBan as Mock],
    run: async (preview) => {
      render(<OffboardForm person={PERSON} successors={[]} again preview={preview} />);
      await click("Offboard Jordan Clarke again");
      await click("Confirm");
    },
  },
  {
    name: "OffboardScreen passes preview to its form",
    actions: () => [offboardActions.offboardPerson as Mock],
    run: async (preview) => {
      render(<OffboardScreen data={previewOffboard("confirm")} preview={preview} />);
      await click(/^Offboard /);
      await click("Confirm");
    },
  },
  {
    name: "AvatarEditor (own): pick, crop and save",
    actions: () => [avatarActions.beginOwnAvatarUpload as Mock],
    run: async (preview) => {
      render(<AvatarEditor mode="own" current={null} preview={preview} />);
      await pickPhoto();
      await click("Save picture");
    },
  },
  {
    name: "AvatarEditor (own): remove after confirm",
    actions: () => [avatarActions.removeOwnAvatar as Mock],
    run: async (preview) => {
      render(<AvatarEditor mode="own" current="data:image/gif;base64,R0lGODlhAQABAAAAACw=" preview={preview} />);
      await click("Remove picture");
      await click("Yes, remove");
    },
  },
  {
    name: "AvatarEditor (admin): pick, crop and save",
    actions: () => [avatarActions.beginAdminAvatarUpload as Mock],
    run: async (preview) => {
      render(<AvatarEditor mode="admin" profileId="p-j" name="Jordan Clarke" current={null} preview={preview} />);
      await pickPhoto();
      await click("Save picture");
    },
  },
  {
    name: "PersonScreen passes preview to the picture editor",
    actions: () => [avatarActions.removeAdminAvatar as Mock],
    run: async (preview) => {
      const person = { id: "p-j", fullName: "Jordan Clarke", status: "approved" as const, avatarUrl: null, hasPicture: true, churchRole: "staff" as const, approvesPlans: false, preferredName: null, birthday: "Not answered yet" };
      render(<PersonScreen data={{ person, isSelf: false }} preview={preview} />);
      await click(/^Remove picture/);
      await click("Yes, remove");
    },
  },
  {
    name: "SignOutButton",
    actions: () => [authActions.signOut as Mock],
    run: async (preview) => {
      render(<SignOutButton preview={preview} />);
      await click("Sign out");
    },
  },
  {
    name: "PushSettingsSection: a switch",
    actions: () => [pushActions.setPushPref as Mock],
    run: async (preview) => {
      await renderAlerts(preview, "subscribed");
      await act(async () => {
        fireEvent.click(screen.getByRole("switch", { name: /Staff birthdays/ }));
      });
      await settle();
    },
  },
  {
    name: "PushSettingsSection: send me a test",
    actions: () => [pushActions.sendTestPush as Mock],
    run: async (preview) => {
      await renderAlerts(preview, "subscribed");
      await click("Send me a test");
      await settle();
    },
  },
  {
    name: "PushSettingsSection: remove a device",
    actions: () => [pushActions.removePushDevice as Mock],
    run: async (preview) => {
      await renderAlerts(preview, "subscribed");
      await click(/^Remove Mac/);
      await settle();
    },
  },
  {
    name: "PushSettingsSection: turn off on this device",
    actions: () => [pushActions.forgetPushDevice as Mock],
    run: async (preview) => {
      await renderAlerts(preview, "subscribed");
      await click("Turn off on this device");
      await settle();
    },
  },
  {
    name: "PushSettingsSection: turn on alerts",
    actions: () => [pushActions.savePushSubscription as Mock],
    run: async (preview) => {
      await renderAlerts(preview, "ready");
      await click("Turn on alerts");
      await settle();
    },
  },
  {
    name: "PushOptInCard: turn on alerts",
    actions: () => [pushActions.savePushSubscription as Mock],
    run: async (preview) => {
      if (!preview) stubPushBrowser();
      render(<PushOptInCard enabled vapidKey={TEST_VAPID_KEY} preview={preview ? "ready" : undefined} />);
      await screen.findByRole("button", { name: "Turn on alerts" });
      await click("Turn on alerts");
      await settle();
    },
  },
  {
    name: "ThreadForm: new thread",
    actions: () => [forumActions.createThread as Mock],
    run: async (preview) => {
      render(<ThreadForm basePath="/portal/forum" initial={{ category: "general", title: "Rota for the welcome table", body: "Who can cover the first Sunday?" }} preview={preview ? {} : undefined} />);
      await click("Post thread");
    },
  },
  {
    name: "ThreadForm: edit",
    actions: () => [forumActions.editThread as Mock],
    run: async (preview) => {
      render(<ThreadForm basePath="/portal/forum" threadId="t1" initial={{ category: "general", title: "Rota for the welcome table", body: "Who can cover?" }} preview={preview ? {} : undefined} />);
      await click("Save changes");
    },
  },
  {
    name: "ReplyForm: new reply",
    actions: () => [forumActions.createReply as Mock],
    run: async (preview) => {
      render(<ReplyForm threadId="t1" preview={preview ? {} : undefined} />);
      fireEvent.change(screen.getByLabelText("Your reply"), { target: { value: "I can do the first Sunday." } });
      await click("Post reply");
    },
  },
  {
    name: "ReplyForm: edit",
    actions: () => [forumActions.editReply as Mock],
    run: async (preview) => {
      render(<ReplyForm threadId="t1" replyId="r1" initialBody="I can do it." preview={preview ? {} : undefined} />);
      await click("Save changes");
    },
  },
  {
    name: "ModerationBar",
    actions: () => [forumActions.moderateThread as Mock],
    run: async (preview) => {
      render(<ModerationBar kind="thread" id="t1" label="Thread actions" flags={{ canEdit: false, canRemove: true, canModerate: true, removed: false }} listHref="/portal/forum" preview={preview} />);
      await click("Pin");
    },
  },
  {
    name: "ForumAttachments: download",
    actions: () => [forumAttachments.forumAttachmentUrl as Mock],
    run: async (preview) => {
      render(<ForumAttachments threadId="t1" attachments={[FILE]} canAttach={false} preview={preview} />);
      await click("Download rota.pdf");
    },
  },
  {
    name: "ForumAttachments: attach",
    actions: () => [forumAttachments.beginForumAttachment as Mock],
    run: async (preview) => {
      render(<ForumAttachments threadId="t1" attachments={[]} canAttach preview={preview} />);
      const input = screen.getByLabelText("Choose a file") as HTMLInputElement;
      Object.defineProperty(input, "files", { value: [new File(["%PDF"], "rota.pdf", { type: "application/pdf" })] });
      fireEvent.change(input);
      await click("Upload file");
    },
  },
];

// jsdom has no modal dialog behaviour or canvas.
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
  URL.revokeObjectURL = () => undefined;
});

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  restorePushBrowser();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("preview forms never call server actions", () => {
  describe.each(CASES)("$name", ({ actions, run }) => {
    it("calls the action when live", async () => {
      await run(false);
      for (const a of actions()) expect(a).toHaveBeenCalled();
    });

    it("never calls it in preview", async () => {
      await run(true);
      for (const a of actions()) expect(a).not.toHaveBeenCalled();
    });
  });
});

describe("alert preview states never call the server or read the browser", () => {
  const all = () => Object.values(pushActions).filter((v): v is Mock => typeof v === "function");

  it.each(Object.entries(ACCOUNT_ALERT_STATES))("Account ?alerts=%s", async (_param, state) => {
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    render(<PushSettingsSection settings={previewPushSettings(true)} preview={state} />);
    await settle();
    expect(document.body.textContent).not.toBe("");
    expect(env.getRegistration).not.toHaveBeenCalled();
    for (const fn of all()) expect(fn).not.toHaveBeenCalled();
  });

  it.each(Object.entries(HOME_ALERT_STATES))("Home ?alerts=%s", async (_param, state) => {
    const env = stubPushBrowser();
    render(<PushOptInCard enabled vapidKey={null} preview={state} />);
    await settle();
    expect(screen.getByText("Get alerts on this device")).toBeTruthy();
    expect(env.getRegistration).not.toHaveBeenCalled();
    for (const fn of all()) expect(fn).not.toHaveBeenCalled();
  });
});

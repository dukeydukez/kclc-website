import { PREVIEW_AVATARS } from "@/app/portal/preview/fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import type { PersonEntry } from "@/lib/portal/admin/load";

// The People preview's cast: the directory preview's people, with the same
// names, role titles and pictures, plus Nia Thompson, who is suspended. A
// suspended person never reaches the directory, so she has no card there, and
// her picture is never served. fixtures.test.ts holds the two previews together.
const person = (over: Partial<PersonEntry> & Pick<PersonEntry, "id" | "fullName">): PersonEntry => ({
  roleTitle: null,
  status: "approved",
  churchRole: "staff",
  mfaRequiredFrom: null,
  ministries: [],
  avatarUrl: null,
  ...over,
});

export const PREVIEW_PEOPLE: PersonEntry[] = [
  person({ id: "p-bo", fullName: "Bo Chen", roleTitle: "Camera Operator", ministries: ["Media"] }),
  person({ id: "p-chloe", fullName: "Chloé Dubois", ministries: ["Youth", "Hospitality and Welcome Team"] }),
  person({
    id: "p-grace",
    fullName: "Grace Adeyemi-Williamson",
    roleTitle: "Children’s Ministry Coordinator and Curriculum Lead",
    ministries: ["Children’s Ministry (lead)", "Hospitality and Welcome Team"],
    avatarUrl: PREVIEW_AVATARS.dots,
  }),
  person({ id: "p-jordan", fullName: "Jordan Clarke", roleTitle: "Media Lead", ministries: ["Media (lead)", "Youth"], avatarUrl: PREVIEW_AVATARS.weave }),
  person({ id: "p-nia", fullName: "Nia Thompson", roleTitle: "Greeter", status: "suspended", ministries: [] }),
  person({
    id: PREVIEW_VIEWER.id,
    fullName: PREVIEW_VIEWER.fullName,
    roleTitle: PREVIEW_VIEWER.roleTitle,
    churchRole: "admin",
    mfaRequiredFrom: "2026-12-28",
    ministries: ["Youth (lead)", "Worship"],
    avatarUrl: PREVIEW_AVATARS.arches,
  }),
  person({
    id: "p-marcus",
    fullName: "Marcus Reid",
    roleTitle: "Executive Pastor",
    churchRole: "leadership",
    mfaRequiredFrom: "2026-12-28",
    avatarUrl: PREVIEW_AVATARS.rays,
  }),
  person({ id: "p-sam", fullName: "Samuel Osei", roleTitle: "Worship Leader", ministries: ["Worship (lead)"] }),
];

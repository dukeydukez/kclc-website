import type { DirectoryData } from "@/lib/portal/directory/load";
import { directoryCards } from "@/lib/portal/directory/view";
import { PREVIEW_AVATARS } from "../fixtures";
import { PREVIEW_VIEWER as VIEWER } from "../viewer";

// Fictional people for the dev-only directory preview. Example.test addresses only.
// The preview cast is invented. Each person keeps one role on every preview
// screen: Pastor Marcus Reid (Executive Pastor), Odette Fraser (Operations
// Coordinator), Keisha Campbell-Richards (Youth Pastor), Samuel Osei (Worship
// Leader), Jordan Clarke (Media Lead).
const M = {
  youth: { ministryId: "m-youth", ministryName: "Youth" },
  worship: { ministryId: "m-worship", ministryName: "Worship" },
  media: { ministryId: "m-media", ministryName: "Media" },
  children: { ministryId: "m-children", ministryName: "Children’s Ministry" },
  hospitality: { ministryId: "m-hospitality", ministryName: "Hospitality and Welcome Team" },
};

const PREVIEW_VIEWER = VIEWER.id;
/** The person the contact-dialog states open on: the longest name, never the viewer. */
export const PREVIEW_CONTACT = "p-grace";

/** Shared birthdays for some of the cast. The home preview's January 4 shout-outs (Keisha, Samuel, Grace) match these. `years` adds birth years, as birth_years() would for a super admin. */
function birthday(month: number, day: number, year: number, years: boolean) {
  return { birthdayMonth: month, birthdayDay: day, ...(years ? { birthYear: year } : {}) };
}

export function previewDirectory(empty = false, years = false): DirectoryData {
  if (empty) return { cards: [], ministries: [], viewerId: PREVIEW_VIEWER };
  const cards = directoryCards(
    [
      { id: PREVIEW_VIEWER, fullName: VIEWER.fullName, roleTitle: VIEWER.roleTitle, showEmail: true, showPhone: true, email: "keisha.campbell-richards@example.test", phone: "416-555-0142", avatarUrl: PREVIEW_AVATARS.arches, ...birthday(1, 4, 1990, years) },
      { id: "p-marcus", fullName: "Marcus Reid", roleTitle: "Executive Pastor", showEmail: true, showPhone: false, email: "marcus.reid@example.test", phone: null, avatarUrl: PREVIEW_AVATARS.rays, preferredName: "Pastor Marcus", ...birthday(3, 4, 1975, years) },
      { id: "p-odette", fullName: "Odette Fraser", roleTitle: "Operations Coordinator", showEmail: false, showPhone: true, phone: "416-555-0187" },
      { id: "p-bo", fullName: "Bo Chen", roleTitle: "Camera Operator", showEmail: true, showPhone: false, email: "bo.chen.media.department@example.test", phone: null },
      { id: "p-chloe", fullName: "Chloé Dubois", roleTitle: null, showEmail: false, showPhone: false },
      { id: "p-jordan", fullName: "Jordan Clarke", roleTitle: "Media Lead", showEmail: false, showPhone: true, phone: "705-555-0199", avatarUrl: PREVIEW_AVATARS.weave },
      { id: "p-grace", fullName: "Grace Adeyemi-Williamson", roleTitle: "Children’s Ministry Coordinator and Curriculum Lead", showEmail: false, showPhone: false, avatarUrl: PREVIEW_AVATARS.dots, preferredName: "Sis. Grace", ...birthday(1, 4, 1988, years) },
      { id: "p-sam", fullName: "Samuel Osei", roleTitle: "Worship Leader", showEmail: false, showPhone: true, phone: "647-555-0110", ...birthday(1, 4, 1992, years) },
      // A long first name, so the Home row's truncated label gets looked at.
      { id: "p-oluwaseun", fullName: "Oluwaseun Adebayo-Clarke", roleTitle: "Hospitality Volunteer", showEmail: false, showPhone: false },
    ],
    [
      { profileId: PREVIEW_VIEWER, role: "lead", ...M.youth },
      { profileId: PREVIEW_VIEWER, role: "team", ...M.worship },
      { profileId: "p-bo", role: "team", ...M.media },
      { profileId: "p-chloe", role: "team", ...M.youth },
      { profileId: "p-chloe", role: "team", ...M.hospitality },
      { profileId: "p-jordan", role: "team", ...M.youth },
      { profileId: "p-jordan", role: "lead", ...M.media },
      { profileId: "p-grace", role: "lead", ...M.children },
      { profileId: "p-grace", role: "team", ...M.hospitality },
      { profileId: "p-sam", role: "lead", ...M.worship },
    ],
  );
  const ministries = Object.values(M)
    .map((m) => ({ id: m.ministryId, name: m.ministryName }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-CA"));
  return { cards, ministries, viewerId: PREVIEW_VIEWER };
}

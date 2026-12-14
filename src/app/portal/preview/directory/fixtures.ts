import type { DirectoryData } from "@/lib/portal/directory/load";
import { directoryCards } from "@/lib/portal/directory/view";

// Fictional people for the dev-only directory preview. Example.test addresses only.
const M = {
  youth: { ministryId: "m-youth", ministryName: "Youth" },
  worship: { ministryId: "m-worship", ministryName: "Worship" },
  media: { ministryId: "m-media", ministryName: "Media" },
  children: { ministryId: "m-children", ministryName: "Children’s Ministry" },
  hospitality: { ministryId: "m-hospitality", ministryName: "Hospitality and Welcome Team" },
};

export const PREVIEW_VIEWER = "p-dwayne";

export function previewDirectory(empty = false): DirectoryData {
  if (empty) return { cards: [], ministries: [], viewerId: PREVIEW_VIEWER };
  const cards = directoryCards(
    [
      { id: "p-ada", fullName: "Ada Brown", roleTitle: "Youth Pastor", showEmail: true, showPhone: true, email: "ada.brown@example.test", phone: "416-555-0142" },
      { id: "p-bo", fullName: "Bo Chen", roleTitle: "Media Director", showEmail: true, showPhone: false, email: "bo.chen.media.department@example.test", phone: null },
      { id: "p-chloe", fullName: "Chloé Dubois", roleTitle: null, showEmail: false, showPhone: false },
      { id: PREVIEW_VIEWER, fullName: "Dwayne Holness", roleTitle: "Media Lead", showEmail: false, showPhone: true, phone: "705-555-0199" },
      { id: "p-grace", fullName: "Grace Adeyemi-Williamson", roleTitle: "Children’s Ministry Coordinator and Volunteer Trainer", showEmail: false, showPhone: false },
      { id: "p-sam", fullName: "Samuel Osei", roleTitle: "Worship Leader", showEmail: false, showPhone: true, phone: "647-555-0110" },
    ],
    [
      { profileId: "p-ada", role: "lead", ...M.youth },
      { profileId: "p-ada", role: "team", ...M.worship },
      { profileId: "p-bo", role: "lead", ...M.media },
      { profileId: "p-chloe", role: "team", ...M.youth },
      { profileId: "p-chloe", role: "team", ...M.hospitality },
      { profileId: PREVIEW_VIEWER, role: "team", ...M.youth },
      { profileId: PREVIEW_VIEWER, role: "lead", ...M.media },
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

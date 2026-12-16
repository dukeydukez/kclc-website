import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { type MinistriesData, MinistriesScreen } from "@/components/portal/admin/MinistriesScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// The same cast and memberships as the directory preview. Hospitality and
// Welcome Team has team members but no lead, so it carries the "No lead" badge.
// Intercession owns a sensitive folder: a super admin (the default) keeps the
// member controls; ?as=content shows a content admin the notice instead.
// The forms run in preview mode and call no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ministry = (
  id: string,
  name: string,
  sortOrder: number,
  members: MinistriesData["ministries"][number]["members"],
  archived = false,
  sensitive = false,
) => ({
  id,
  slug: id,
  name,
  description: null,
  sortOrder,
  archived,
  writesPlan: !archived,
  sensitive,
  members,
});

const KEISHA = { profileId: "p-keisha", fullName: PREVIEW_VIEWER.fullName };
const CHLOE = { profileId: "p-chloe", fullName: "Chloé Dubois" };
const JORDAN = { profileId: "p-jordan", fullName: "Jordan Clarke" };
const GRACE = { profileId: "p-grace", fullName: "Grace Adeyemi-Williamson" };

const DATA: MinistriesData = {
  ministries: [
    ministry("children", "Children’s Ministry", 1, [{ ...GRACE, role: "lead" }]),
    ministry("hospitality", "Hospitality and Welcome Team", 2, [{ ...CHLOE, role: "team" }, { ...GRACE, role: "team" }]),
    ministry("intercession", "Intercession", 3, [{ profileId: "p-odette", fullName: "Odette Fraser", role: "lead" }, { ...JORDAN, role: "team" }], false, true),
    ministry("media", "Media", 3, [{ ...JORDAN, role: "lead" }, { profileId: "p-bo", fullName: "Bo Chen", role: "team" }]),
    ministry("worship", "Worship", 4, [{ profileId: "p-sam", fullName: "Samuel Osei", role: "lead" }, { ...KEISHA, role: "team" }]),
    ministry("youth", "Youth", 5, [{ ...KEISHA, role: "lead" }, { ...CHLOE, role: "team" }, { ...JORDAN, role: "team" }]),
  ],
  people: [
    { id: "p-bo", name: "Bo Chen" },
    { id: "p-chloe", name: "Chloé Dubois" },
    { id: "p-grace", name: "Grace Adeyemi-Williamson" },
    { id: "p-jordan", name: "Jordan Clarke" },
    { id: "p-keisha", name: PREVIEW_VIEWER.fullName },
    { id: "p-marcus", name: "Marcus Reid" },
    { id: "p-odette", name: "Odette Fraser" },
    { id: "p-sam", name: "Samuel Osei" },
  ],
};

export default async function AdminMinistriesPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const superAdmin = (await searchParams).as !== "content";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title="Ministries" current="/portal/admin/ministries" load={{ kind: "ok", superAdmin }}>
        <MinistriesScreen data={DATA} superAdmin={superAdmin} preview />
      </AdminFrame>
    </PortalShell>
  );
}

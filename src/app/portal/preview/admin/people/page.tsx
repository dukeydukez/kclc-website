import { notFound } from "next/navigation";
import { PREVIEW_AVATARS } from "@/app/portal/preview/fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { PeopleScreen } from "@/components/portal/admin/PeopleScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import type { PersonEntry } from "@/lib/portal/admin/load";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// The same cast as the directory preview, with pictures for some and initials
// for the rest. Jordan Clarke is suspended, so his picture is never served.
// ?state=empty shows nobody. The controls run in preview mode and call no server action.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const person = (over: Partial<PersonEntry> & Pick<PersonEntry, "id" | "fullName">): PersonEntry => ({
  roleTitle: null,
  status: "approved",
  churchRole: "staff",
  mfaRequiredFrom: null,
  ministries: [],
  avatarUrl: null,
  ...over,
});

const PEOPLE: PersonEntry[] = [
  person({ id: "p-bo", fullName: "Bo Chen", roleTitle: "Camera Operator", ministries: ["Media"] }),
  person({ id: "p-chloe", fullName: "Chloé Dubois", ministries: ["Youth", "Hospitality and Welcome Team"] }),
  person({
    id: "p-grace",
    fullName: "Grace Adeyemi-Williamson",
    roleTitle: "Children’s Ministry Coordinator and Curriculum Lead",
    ministries: ["Children’s Ministry (lead)", "Hospitality and Welcome Team"],
    avatarUrl: PREVIEW_AVATARS.dots,
  }),
  person({ id: "p-jordan", fullName: "Jordan Clarke", roleTitle: "Media Lead", status: "suspended", ministries: [] }),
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

export default async function PeoplePreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const empty = (await searchParams).state === "empty";
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title="People" current="/portal/admin/people" load={{ kind: "ok" }}>
        <PeopleScreen people={empty ? [] : PEOPLE} selfId={PREVIEW_VIEWER.id} preview />
      </AdminFrame>
    </PortalShell>
  );
}

import { notFound } from "next/navigation";
import { AdminFrame, Panel } from "@/components/portal/admin/AdminFrame";
import { FoldersTable } from "@/components/portal/admin/FolderEditor";
import { PortalShell } from "@/components/portal/PortalShell";
import type { FolderEntry, MinistryOption } from "@/lib/portal/admin/load";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// The Admin > Folders table as a super admin sees it: the Sensitive switch shows on ministry folders only.
// ?state=off shows the switch off on Altar Call. Nothing here calls the server.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const folder = (id: string, name: string, visibility: FolderEntry["visibility"], ministryId: string | null, sortOrder: number, sensitive = false): FolderEntry => ({
  id: `00000000-0000-4000-8000-0000000004${id}`,
  name,
  visibility,
  ministryId,
  sortOrder,
  sensitive,
});

const MINISTRIES: MinistryOption[] = [
  { id: "a", name: "Intercession" },
  { id: "b", name: "Hospitality and Welcome Team" },
];

export default async function AdminFoldersPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const altarOn = (await searchParams).state !== "off";
  const folders = [
    folder("01", "Altar Call", "ministry", "a", 0, altarOn),
    folder("02", "Hospitality schedules", "ministry", "b", 1),
    folder("03", "Board & Finance", "leadership", null, 2),
    folder("04", "Policies", "all", null, 3),
  ];
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title="Folders" current="/portal/admin/folders" load={{ kind: "ok", superAdmin: true }}>
        <Panel title="All folders">
          <p className="mb-3 text-sm text-subtext">
            Who can see a folder is set when it’s made. To change it, make a new folder and move the files.
          </p>
          <FoldersTable folders={folders} ministries={MINISTRIES} superAdmin preview />
        </Panel>
      </AdminFrame>
    </PortalShell>
  );
}

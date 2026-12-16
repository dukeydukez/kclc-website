import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { SensitiveAccessScreen } from "@/components/portal/admin/SensitiveAccessScreen";
import { PortalShell } from "@/components/portal/PortalShell";
import type { SensitiveAccessData, SensitiveAccessEntry } from "@/lib/portal/admin/sensitive-access-load";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?folder=<id> filters to one folder (the Altar Call id below); ?state=empty shows no rows.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BASE = "/portal/preview/admin/sensitive-access";
const ALTAR = "00000000-0000-4000-8000-000000000310";
const NOTES = "00000000-0000-4000-8000-000000000311";

const FOLDERS = [
  { id: ALTAR, name: "Altar Call" },
  { id: NOTES, name: "Intercession prayer requests and pastoral follow-up" },
];

const entry = (id: number, at: string, actorName: string, kind: SensitiveAccessEntry["kind"], folder: string, fileName: string | null = null) => ({
  id,
  at,
  actorName,
  // A long address, to check the cell wraps at 390.
  actorEmail: actorName.startsWith("Pastor") ? "marcus.reid.pastoral.care@kclcministries.org" : "odette.fraser@kclc.test",
  kind,
  folderName: FOLDERS.find((f) => f.id === folder)?.name ?? "",
  fileName,
  folder,
});

const ENTRIES = [
  entry(318, "2026-12-16T20:31:00Z", "Odette Fraser", "lock", ALTAR),
  entry(317, "2026-12-16T20:29:00Z", "Odette Fraser", "download", ALTAR, "Altar call follow-up list, December 2026.pdf"),
  entry(316, "2026-12-16T20:28:00Z", "Odette Fraser", "view", ALTAR, "Salvation card scans.jpg"),
  entry(315, "2026-12-16T20:27:00Z", "Odette Fraser", "folder_open", ALTAR),
  entry(314, "2026-12-16T20:27:00Z", "Odette Fraser", "unlock", ALTAR),
  entry(313, "2026-12-16T20:26:00Z", "Odette Fraser", "unlock_failed", ALTAR),
  entry(312, "2026-12-16T20:26:00Z", "Odette Fraser", "unlock_attempt", ALTAR),
  entry(311, "2026-12-15T15:02:00Z", "Pastor Marcus Reid", "upload", NOTES, "Hospital visit notes for the week of December 14 (Brampton Civic and Sunnybrook).docx"),
  entry(310, "2026-12-15T14:58:00Z", "Pastor Marcus Reid", "delete", NOTES, "Old prayer list.pdf"),
  entry(309, "2026-12-14T19:02:00Z", "Odette Fraser", "unlock_refused", ALTAR),
];

export default async function SensitiveAccessPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const folderId = FOLDERS.some((f) => f.id === params.folder) ? (params.folder as string) : null;
  const rows = params.state === "empty" ? [] : ENTRIES.filter((e) => !folderId || e.folder === folderId);
  const data: SensitiveAccessData = {
    entries: rows.map(({ folder: _folder, ...e }) => e),
    folders: FOLDERS,
    folderId,
    older: rows.length > 0 && !folderId ? 310 : null,
  };
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
      <AdminFrame title="Sensitive folder record" current="/portal/admin/sensitive-access" load={{ kind: "ok", superAdmin: true }}>
        <SensitiveAccessScreen basePath={BASE} data={data} />
      </AdminFrame>
    </PortalShell>
  );
}

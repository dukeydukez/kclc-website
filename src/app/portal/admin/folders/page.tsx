import { AdminFrame, Empty, Panel } from "@/components/portal/admin/AdminFrame";
import { FoldersTable, NewFolderForm } from "@/components/portal/admin/FolderEditor";
import { loadFolders } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

export default async function FoldersPage() {
  const load = await loadFolders();
  return (
    <AdminFrame title="Folders" current="/portal/admin/folders" load={load}>
      {load.kind === "ok" ? (
        <>
          <Panel title="Add a folder">
            <NewFolderForm ministries={load.data.ministries} />
          </Panel>
          <Panel title="All folders">
            <p className="mb-3 text-sm text-subtext">
              Who can see a folder is set when it’s made. To change it, make a new folder and move the files.
            </p>
            {load.data.folders.length === 0 ? (
              <Empty>No folders yet.</Empty>
            ) : (
              <FoldersTable folders={load.data.folders} ministries={load.data.ministries} superAdmin={load.superAdmin} />
            )}
          </Panel>
        </>
      ) : null}
    </AdminFrame>
  );
}

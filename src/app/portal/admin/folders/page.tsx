import { AdminFrame, Empty, Panel } from "@/components/portal/admin/AdminFrame";
import { FolderRow, NewFolderForm } from "@/components/portal/admin/FolderEditor";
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
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left">
                  <caption className="sr-only">Folders, who can see them and their order</caption>
                  <thead className="text-xs uppercase tracking-wide text-burgundy">
                    <tr>
                      <th scope="col" className="pb-2 pr-3">Name</th>
                      <th scope="col" className="pb-2 pr-3">Who can see it</th>
                      <th scope="col" className="pb-2 pr-3">Ministry</th>
                      <th scope="col" className="pb-2 pr-3">Order</th>
                      <th scope="col" className="pb-2"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {load.data.folders.map((f) => (
                      <FolderRow
                        key={f.id}
                        folder={f}
                        superAdmin={load.superAdmin}
                        ministryName={f.ministryId ? (load.data.ministries.find((m) => m.id === f.ministryId)?.name ?? "Archived ministry") : "Church-wide"}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      ) : null}
    </AdminFrame>
  );
}

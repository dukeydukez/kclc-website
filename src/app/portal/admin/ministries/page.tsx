import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { MinistriesScreen } from "@/components/portal/admin/MinistriesScreen";
import { loadMinistries } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

export default async function MinistriesPage() {
  const load = await loadMinistries();
  return (
    <AdminFrame title="Ministries" current="/portal/admin/ministries" load={load}>
      {load.kind === "ok" ? <MinistriesScreen data={load.data} superAdmin={load.superAdmin} /> : null}
    </AdminFrame>
  );
}

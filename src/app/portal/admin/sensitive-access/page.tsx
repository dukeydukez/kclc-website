import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { SensitiveAccessScreen } from "@/components/portal/admin/SensitiveAccessScreen";
import { loadSensitiveAccess } from "@/lib/portal/admin/sensitive-access-load";

export const dynamic = "force-dynamic";

const BASE = "/portal/admin/sensitive-access";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || undefined;

export default async function SensitiveAccessPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const load = await loadSensitiveAccess({ folderId: first(params.folder), before: first(params.before) });
  return (
    <AdminFrame title="Sensitive folder record" current={BASE} load={load}>
      {load.kind === "ok" ? <SensitiveAccessScreen basePath={BASE} data={load.data} /> : null}
    </AdminFrame>
  );
}

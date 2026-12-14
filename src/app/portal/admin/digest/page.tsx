import { AdminFrame } from "@/components/portal/admin/AdminFrame";
import { DigestPreview } from "@/components/portal/admin/DigestPreview";
import { loadDigestPage } from "@/lib/portal/admin/digest-load";

export const dynamic = "force-dynamic";

const PATH = "/portal/admin/digest";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function DigestPage({ searchParams }: { searchParams: SearchParams }) {
  const asStaff = (await searchParams).as === "staff";
  const load = await loadDigestPage(asStaff);
  return (
    <AdminFrame title="Weekly digest" current={PATH} load={load}>
      {load.kind === "ok" ? <DigestPreview model={load.data} basePath={PATH} /> : null}
    </AdminFrame>
  );
}

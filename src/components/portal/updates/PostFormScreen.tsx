import Link from "next/link";
import type { PostFormData } from "@/lib/portal/updates/load";
import { Alert } from "../ui";
import { PostForm } from "./PostForm";

const BACK =
  "inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = {
  basePath: string;
  data?: PostFormData;
  error?: string;
  preview?: Parameters<typeof PostForm>[0]["preview"];
};

export function PostFormScreen({ basePath, data, error, preview }: Props) {
  const editing = Boolean(data?.postId);
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <Link href={basePath} className={BACK}>
        <span aria-hidden="true">←</span> All updates
      </Link>
      <h1 className="mb-6 mt-3 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">
        {editing ? "Edit update" : "New update"}
      </h1>
      {error ? <Alert>{error}</Alert> : null}
      {data && !editing && data.channels.length === 0 ? (
        <p className="rounded-lg bg-white p-6 text-subtext shadow-sm ring-1 ring-navy/5">
          Ministry leads post updates for their ministry, and leadership and admins post church-wide. Ask your ministry lead to share your news.
        </p>
      ) : data ? (
        <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
          <PostForm basePath={basePath} data={data} preview={preview} />
        </div>
      ) : null}
    </main>
  );
}

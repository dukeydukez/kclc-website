import type { FeedData } from "@/lib/portal/updates/load";
import { INPUT } from "../calendar/FormControls";
import { Alert, Button, ButtonLink, EmptyState } from "../ui";
import { PostCard } from "./PostCard";

type Props = {
  basePath: string;
  data?: FeedData;
  error?: string;
};

/** A plain GET form: works without JavaScript and keeps the filter in the URL. */
function ChannelFilter({ basePath, data }: { basePath: string; data: FeedData }) {
  return (
    <form method="get" action={basePath} className="flex flex-wrap items-end gap-3" role="search" aria-label="Filter updates">
      <div className="min-w-0 flex-1 basis-56 sm:max-w-xs">
        <label htmlFor="update-channel" className="mb-1 block text-sm font-semibold text-navy">
          Show
        </label>
        <select id="update-channel" name="ministry" defaultValue={data.channel} className={`${INPUT} border-line`}>
          <option value="">All updates</option>
          {data.channels.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="secondary">
        Apply
      </Button>
    </form>
  );
}

export function UpdatesScreen({ basePath, data, error }: Props) {
  const label = data?.channels.find((c) => c.value === data.channel)?.label;
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Ministry news</p>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Updates</h1>
        </div>
        {data?.canPost ? (
          <ButtonLink href={`${basePath}/new`} variant="primary">
            New update
          </ButtonLink>
        ) : null}
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {data ? (
        <>
          <ChannelFilter basePath={basePath} data={data} />
          <h2 className="sr-only">{label ? `${label} updates` : "All updates"}</h2>
          <div className="mt-6 space-y-5">
            {data.posts.length > 0 ? (
              data.posts.map((p) => <PostCard key={p.id} post={p} headingLevel={3} />)
            ) : (
              <EmptyState title={label ? `No ${label} updates yet.` : "No updates yet."}>
                {data.canPost ? "Post the first one with New update." : "Updates from ministry leads and leadership appear here."}
              </EmptyState>
            )}
          </div>
        </>
      ) : null}
    </main>
  );
}

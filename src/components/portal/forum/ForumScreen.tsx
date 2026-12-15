import Link from "next/link";
import { categoryInfo } from "@/lib/portal/forum/categories";
import type { ForumListPage } from "@/lib/portal/forum/load";
import type { ThreadListEntry } from "@/lib/portal/forum/view";
import { Avatar } from "../Avatar";
import { ThemeLine } from "../ThemeLine";
import { Alert, ButtonLink, EmptyState, buttonClass, pageClass } from "../ui";
import { INPUT } from "../calendar/FormControls";
import { CategoryGuidance, CategoryTabs, forumListHref } from "./CategoryTabs";
import { MetaLine } from "./MetaLine";
import { unbreakableName } from "@/lib/portal/names";

const TITLE_LINK =
  "inline-flex min-h-11 items-center rounded text-balance [overflow-wrap:anywhere] hover:text-burgundy hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type Props = {
  basePath: string;
  data?: ForumListPage;
  error?: string;
  /** Where a thread opens. Defaults to `${basePath}/<id>`; the dev preview overrides it. */
  threadHref?: (id: string) => string;
  /** Pins the theme line's month (the dev preview's ?date=). Defaults to today. */
  themeDate?: Date;
  /** The Word This Week drafts waiting for a decision. The page passes it only to an admin at aal2, only when some wait. */
  draftsWaiting?: { count: number; href: string };
};

const replies = (n: number) => (n === 1 ? "1 reply" : `${n} replies`);

/**
 * Pinned, locked and removed are spelled out, never shown by colour alone, as
 * the first parts of the meta line ("Pinned · General · Elena Rossiter"), so
 * the title always opens the row and the avatar lines up with it.
 */
function stateParts(thread: ThreadListEntry) {
  return [
    ...(thread.removed ? [{ key: "removed", content: "Removed", className: "font-semibold text-burgundy" }] : []),
    ...(thread.pinned ? [{ key: "pinned", content: "Pinned", className: "font-semibold text-navy" }] : []),
    ...(thread.locked ? [{ key: "locked", content: "Locked", className: "font-semibold text-navy" }] : []),
  ];
}

function ThreadRow({ thread, href, showCategory }: { thread: ThreadListEntry; href: string; showCategory: boolean }) {
  return (
    <li className={`flex gap-3 px-5 py-4 sm:px-6 ${thread.removed ? "bg-offwhite/70" : ""}`}>
      {/* 6px down: the 32px circle's centre meets the first line of the 44px title link. */}
      <span className="shrink-0 pt-1.5">
        <Avatar name={thread.author} src={thread.authorAvatarUrl} size="sm" unknown={!thread.authorKnown} />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-[family-name:var(--font-display)] text-xl text-navy">
          <Link href={href} className={TITLE_LINK}>
            {thread.title}
          </Link>
        </h3>
        {/* Two short lines: who and where, then how lively. Beside the avatar column a long date can wrap at 390. */}
        <MetaLine
          className="text-sm text-pretty text-subtext"
          parts={[
            ...stateParts(thread),
            ...(showCategory ? [{ key: "category", content: thread.categoryLabel, className: "font-semibold text-burgundy" }] : []),
            { key: "author", content: unbreakableName(thread.author) },
          ]}
        />
        <MetaLine
          className="text-sm text-pretty text-subtext"
          parts={[
            { key: "replies", content: replies(thread.replyCount) },
            { key: "last", content: `Last activity ${thread.lastActivityOn}` },
          ]}
        />
      </div>
    </li>
  );
}

function Pager({ basePath, data }: { basePath: string; data: ForumListPage }) {
  if (data.page <= 1 && !data.hasMore) return null;
  return (
    <nav aria-label="Pages" className="mt-6 flex flex-wrap items-center justify-between gap-3">
      {data.page > 1 ? (
        <Link href={forumListHref(basePath, data.category, data.page - 1, data.q)} className={buttonClass("secondary")}>
          Newer threads
        </Link>
      ) : (
        <span />
      )}
      {data.hasMore ? (
        <Link href={forumListHref(basePath, data.category, data.page + 1, data.q)} className={buttonClass("secondary")}>
          Older threads
        </Link>
      ) : null}
    </nav>
  );
}

/** A plain GET form, so it works without JavaScript; the category rides along as a hidden field. */
function SearchForm({ basePath, data }: { basePath: string; data: ForumListPage }) {
  return (
    <form method="get" action={basePath} role="search" className="flex gap-2">
      {data.category ? <input type="hidden" name="category" value={categoryInfo(data.category).slug} /> : null}
      <label htmlFor="forum-search" className="sr-only">
        Search the forum
      </label>
      <input
        id="forum-search"
        type="search"
        name="q"
        defaultValue={data.q ?? ""}
        placeholder="Search the forum"
        minLength={2}
        maxLength={100}
        autoComplete="off"
        className={`${INPUT} min-w-0 flex-1 border-line placeholder:text-subtext`}
      />
      <button type="submit" className={`${buttonClass("secondary")} min-h-11 shrink-0`}>
        Search
      </button>
    </form>
  );
}

export function ForumScreen({ basePath, data, error, threadHref, themeDate, draftsWaiting }: Props) {
  const hrefOf = threadHref ?? ((id: string) => `${basePath}/${id}`);
  const newHref = data?.category ? `${basePath}/new?category=${categoryInfo(data.category).slug}` : `${basePath}/new`;
  return (
    <div className={pageClass("4xl")}>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff conversation</p>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-balance text-navy sm:text-4xl">Forum</h1>
          <ThemeLine date={themeDate} className="mt-1" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {draftsWaiting && draftsWaiting.count > 0 ? (
            <ButtonLink href={draftsWaiting.href} variant="secondary">
              Drafts waiting ({draftsWaiting.count})
            </ButtonLink>
          ) : null}
          {data ? (
            <ButtonLink href={newHref} variant="primary">
              New thread
            </ButtonLink>
          ) : null}
        </div>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {data ? (
        <div className="space-y-5">
          <SearchForm basePath={basePath} data={data} />
          <CategoryTabs basePath={basePath} current={data.category} q={data.q} />
          <CategoryGuidance category={data.category} />
          <section aria-labelledby="forum-threads">
            {data.q ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
                <h2 id="forum-threads" className="font-[family-name:var(--font-display)] text-xl text-balance [overflow-wrap:anywhere] text-navy">
                  Threads matching “{data.q}”
                </h2>
                <Link
                  href={forumListHref(basePath, data.category)}
                  className="inline-flex min-h-11 items-center rounded font-semibold text-navy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
                >
                  Clear search
                </Link>
              </div>
            ) : (
              <h2 id="forum-threads" className="sr-only">
                Threads
              </h2>
            )}
            {data.threads.length > 0 ? (
              <ul className="divide-y divide-silver/70 overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-navy/5">
                {data.threads.map((t) => (
                  <ThreadRow key={t.id} thread={t} href={hrefOf(t.id)} showCategory={data.category === null} />
                ))}
              </ul>
            ) : data.q ? (
              <EmptyState title={`No threads match “${data.q}”.`} />
            ) : (
              <EmptyState title="No threads here yet. Start the first one." />
            )}
            <Pager basePath={basePath} data={data} />
          </section>
        </div>
      ) : null}
    </div>
  );
}

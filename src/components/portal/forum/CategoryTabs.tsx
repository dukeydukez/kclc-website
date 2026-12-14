import Link from "next/link";
import type { ForumCategory } from "@/lib/portal/database.aliases";
import { FORUM_CATEGORIES, categoryInfo } from "@/lib/portal/forum/categories";

/** The list URL for a category (null for All), page and search; page 1 stays off the URL. */
export function forumListHref(basePath: string, category: ForumCategory | null, page = 1, q: string | null = null): string {
  const params = new URLSearchParams();
  if (category) params.set("category", categoryInfo(category).slug);
  if (page > 1) params.set("page", String(page));
  if (q) params.set("q", q);
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

const TAB =
  "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/**
 * All plus the five categories, as links so the filter lives in the URL and
 * works without JavaScript. The current one carries aria-current and a filled
 * style, so the state isn't colour alone. The chips wrap: at 390 that's two
 * rows, and every category stays in view instead of hiding past the edge.
 */
export function CategoryTabs({ basePath, current, q = null }: { basePath: string; current: ForumCategory | null; q?: string | null }) {
  const tabs = [{ key: null, label: "All" }, ...FORUM_CATEGORIES.map((c) => ({ key: c.key, label: c.label }))];
  return (
    <nav aria-label="Forum categories">
      <ul className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = t.key === current;
          return (
            <li key={t.label}>
              <Link
                href={forumListHref(basePath, t.key, 1, q)}
                aria-current={active ? "page" : undefined}
                className={`${TAB} ${active ? "bg-navy font-semibold text-white" : "bg-white text-navy ring-1 ring-inset ring-silver hover:ring-navy"}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The category's guidance line (Prayer & Needs only), shown above its list and its new-thread form. */
export function CategoryGuidance({ category }: { category: ForumCategory | null }) {
  const info = category ? categoryInfo(category) : null;
  if (!info?.guidance) return null;
  return (
    <p className="max-w-[56ch] rounded border-l-4 border-gold bg-gold/10 px-4 py-3 text-sm text-pretty text-navy">
      <span className="font-semibold">{info.label}: </span>
      {info.guidance}
    </p>
  );
}

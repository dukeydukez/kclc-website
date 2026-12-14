// The forum's five categories, in the order the screens show them. Keys are
// the public.forum_category enum values; slugs are what the URL carries.
import type { ForumCategory } from "../database.aliases";

export const PRAYER_GUIDANCE = "Please don’t post anyone’s private details without their permission.";

export type ForumCategoryInfo = { key: ForumCategory; label: string; slug: string; guidance: string | null };

export const FORUM_CATEGORIES: readonly ForumCategoryInfo[] = [
  { key: "general", label: "General", slug: "general", guidance: null },
  { key: "prayer", label: "Prayer & Needs", slug: "prayer-and-needs", guidance: PRAYER_GUIDANCE },
  { key: "ideas", label: "Ideas", slug: "ideas", guidance: null },
  { key: "upcoming", label: "Upcoming", slug: "upcoming", guidance: null },
  { key: "help", label: "Help & Questions", slug: "help-and-questions", guidance: null },
];

/** The enum values, for zod. */
export const FORUM_CATEGORY_KEYS = ["general", "prayer", "ideas", "upcoming", "help"] as const satisfies readonly ForumCategory[];

export function categoryBySlug(slug: string): ForumCategory | null {
  return FORUM_CATEGORIES.find((c) => c.slug === slug)?.key ?? null;
}

export function categoryInfo(key: ForumCategory): ForumCategoryInfo {
  return FORUM_CATEGORIES.find((c) => c.key === key) ?? FORUM_CATEGORIES[0];
}

import "server-only";

// Portal-wide search, made as the signed-in person so RLS decides what's
// visible. The query goes only to the RPC as an argument, never into a
// PostgREST filter string. Fails closed: any read error is "error".
import { normalizeQuery } from "../forum/load";
import { logPortalFailure } from "../log";
import { SECTIONS, type Section, hrefFor } from "../seen/sections";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer } from "../view-as/viewer";

export const PER_SECTION = 10;

export type SearchHit = { section: Section; id: string; title: string; at: Date; href: string };
export type SearchGroup = { hits: SearchHit[]; more: boolean };
export type SearchGroups = Record<Section, SearchGroup>;

export type PortalSearch =
  | { kind: "ok"; groups: SearchGroups }
  | { kind: "too_short" }
  | { kind: "error" }
  | { kind: "signed_out" };

type Row = { section: Section; id: string; title: string; at: string; rank: number };

/** Best match first, then newest; the RPC returns one extra row per section so `more` is exact. */
export function groupRows(rows: readonly Row[]): SearchGroups {
  const groups = {} as SearchGroups;
  for (const section of SECTIONS) {
    const sorted = rows
      .filter((r) => r.section === section)
      .sort((a, b) => b.rank - a.rank || new Date(b.at).getTime() - new Date(a.at).getTime());
    groups[section] = {
      hits: sorted.slice(0, PER_SECTION).map((r) => ({
        section, id: r.id, title: r.title, at: new Date(r.at), href: hrefFor(section, r.id),
      })),
      more: sorted.length > PER_SECTION,
    };
  }
  return groups;
}

/** Searches updates, events and the forum. A query outside 2 to 100 characters runs nothing. */
export async function searchPortal(raw: string): Promise<PortalSearch> {
  const q = normalizeQuery(raw);
  if (q === null) return { kind: "too_short" };
  try {
    if (!(await getPortalViewer())) return { kind: "signed_out" };
    const supabase = await createPortalServerClient();
    const { data, error } = await supabase.schema("portal").rpc("search_portal", { p_q: q, p_per_section: PER_SECTION });
    if (error) {
      logPortalFailure("portal search", error);
      return { kind: "error" };
    }
    return { kind: "ok", groups: groupRows((data ?? []) as Row[]) };
  } catch (err) {
    logPortalFailure("portal search", err);
    return { kind: "error" };
  }
}

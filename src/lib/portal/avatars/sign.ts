import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountStatus } from "../database.aliases";
import type { Database } from "../database.types";
import { logPortalFailure } from "../log";
import { AVATAR_BUCKET } from "./paths";

/** Signed read links for pictures last an hour. */
export const AVATAR_URL_SECONDS = 3600;

/**
 * The picture path to serve for someone, or null. Only approved people's
 * pictures are shown to anyone: the storage policy hides the rest from staff,
 * and this keeps admins' reads in line too.
 */
export function shownAvatarPath(person: { status: AccountStatus; avatar_path: string | null }): string | null {
  return person.status === "approved" ? person.avatar_path : null;
}

/** The signed link for someone from a signAvatarUrls Map, or null for initials. Approved people only. */
export function servedAvatarUrl(
  person: { status: AccountStatus; avatar_path: string | null },
  urls: ReadonlyMap<string, string>,
): string | null {
  const path = shownAvatarPath(person);
  return path ? (urls.get(path) ?? null) : null;
}

/**
 * Read links for a page's pictures in one call, signed as the caller so the
 * storage policies decide. Duplicates and nulls are dropped. On any failure
 * the Map is empty, which the screens show as initials. Never throws.
 */
export async function signAvatarUrls(
  supabase: SupabaseClient<Database>,
  paths: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (wanted.length === 0) return new Map();
  try {
    const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrls(wanted, AVATAR_URL_SECONDS);
    if (error || !data) {
      logPortalFailure("avatar signing", error);
      return new Map();
    }
    return new Map(data.flatMap((d) => (d.path && d.signedUrl && !d.error ? [[d.path, d.signedUrl] as const] : [])));
  } catch (err) {
    logPortalFailure("avatar signing", err);
    return new Map();
  }
}

/** One picture's read link, or null when there's no picture or storage refuses. */
export async function signAvatarUrl(supabase: SupabaseClient<Database>, path: string | null): Promise<string | null> {
  if (!path) return null;
  return (await signAvatarUrls(supabase, [path])).get(path) ?? null;
}
